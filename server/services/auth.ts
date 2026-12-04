import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database';
import {
  resolveEffectivePermissions,
  hasPermission,
  hasAnyPermission,
  type PermissionKey,
  type RoleRecord,
  type UserPermissionOverride,
  type EffectivePermissionResult,
} from '../core/permissions';
import { hashPassword, verifyPassword } from '../core/security';
import { recordAudit } from './audit';

const SESSION_COOKIE_NAME = 'grab_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes

// Ephemeral fallback key for local dev when JWT_SECRET / SESSION_SECRET is unset
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return (process.env.JWT_SECRET || process.env.SESSION_SECRET || '').trim() || EPHEMERAL_FALLBACK_SECRET;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

interface JwtPayload {
  sub: string;
  jti: string;
  typ: 'session' | 'oauth_state';
  iat: number;
  exp: number;
}

/**
 * Signs a compact HS256 JWT (zero MemoryStore — 100% Vercel Serverless compatible).
 */
export function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>, ttlSeconds: number): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyJwt(token: string, expectedType: 'session' | 'oauth_state'): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64)) as JwtPayload;
    if (payload.typ !== expectedType) return null;
    if (typeof payload.exp !== 'number' || Math.floor(Date.now() / 1000) > payload.exp) return null;
    if (!payload.sub || !payload.jti) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface AuthUser {
  id: string;
  discordId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  language: 'en' | 'ar';
  roles: RoleRecord[];
  effectivePermissions: EffectivePermissionResult;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser | null;
      sessionToken?: string | null;
    }
  }
}

/**
 * Resolves Discord OAuth2 Redirect URI dynamically from REDIRECT_URI / APP_URL / VERCEL_URL.
 */
export function getDiscordOAuthConfig(originOverride?: string) {
  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  const envRedirectUri = (process.env.REDIRECT_URI || process.env.DISCORD_REDIRECT_URI || '').trim();

  let redirectUri = envRedirectUri;
  if (!redirectUri) {
    const base =
      originOverride?.trim() ||
      process.env.APP_URL?.trim() ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
      `http://localhost:${process.env.PORT || 3000}`;
    redirectUri = `${base.replace(/\/$/, '')}/auth/callback`;
  }

  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUri,
  };
}

/**
 * Generates a stateless HMAC-signed OAuth2 state token so callbacks work across
 * independent Vercel Serverless instances without MemoryStore.
 */
export function buildDiscordAuthUrl(originOverride?: string): { url: string; state: string; redirectUri: string } {
  const cfg = getDiscordOAuthConfig(originOverride);
  const state = signJwt(
    { sub: 'discord_oauth', jti: crypto.randomBytes(12).toString('hex'), typ: 'oauth_state' },
    OAUTH_STATE_TTL_SECONDS
  );

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: 'identify guilds guilds.members.read',
    state,
    prompt: 'consent',
  });

  return {
    url: `https://discord.com/oauth2/authorize?${params.toString()}`,
    state,
    redirectUri: cfg.redirectUri,
  };
}

export function consumeOAuthState(state: string): boolean {
  return verifyJwt(state, 'oauth_state') !== null;
}

export async function loadAuthUserById(userId: string): Promise<AuthUser | null> {
  const db = await getDb();
  const u = await db.get<{
    id: string;
    discord_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_owner: number;
    language: string;
  }>('SELECT * FROM users WHERE id = ?', userId);
  if (!u) return null;

  const roleRows = await db.all<{
    id: string;
    name: string;
    hierarchy: number;
    discord_permissions_json: string;
    dashboard_permissions_json: string;
  }>(
    `SELECT r.* FROM roles r
     INNER JOIN user_roles ur ON ur.role_id = r.id
     WHERE ur.user_id = ?
     ORDER BY r.hierarchy DESC`,
    u.id
  );

  const roles: RoleRecord[] = roleRows.map((r) => ({
    id: r.id,
    name: r.name,
    hierarchy: r.hierarchy,
    discordPermissions: JSON.parse(r.discord_permissions_json || '[]'),
    dashboardPermissions: JSON.parse(r.dashboard_permissions_json || '[]'),
  }));

  const overrideRows = await db.all<{ permission: PermissionKey; effect: 'allow' | 'deny' }>(
    'SELECT permission, effect FROM user_permissions WHERE user_id = ?',
    u.id
  );

  const overrides: UserPermissionOverride[] = overrideRows.map((o) => ({
    permission: o.permission,
    effect: o.effect,
  }));

  const effectivePermissions = resolveEffectivePermissions({
    isOwner: Boolean(u.is_owner),
    roles,
    overrides,
  });

  return {
    id: u.id,
    discordId: u.discord_id,
    username: u.username,
    displayName: u.display_name,
    avatarUrl: u.avatar_url,
    isOwner: Boolean(u.is_owner),
    language: u.language === 'ar' ? 'ar' : 'en',
    roles,
    effectivePermissions,
  };
}

/**
 * Issues a signed HS256 JWT stored in an HttpOnly, Secure cookie (zero MemoryStore)
 * AND records the session JTI in the shared DB so explicit logout revokes immediately.
 */
export async function createSession(userId: string, res: Response): Promise<string> {
  const db = await getDb();
  const jti = crypto.randomBytes(16).toString('hex');
  const jwtToken = signJwt({ sub: userId, jti, typ: 'session' }, SESSION_TTL_SECONDS);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  await db.run(
    'INSERT OR REPLACE INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    jti,
    userId,
    expires.toISOString(),
    now.toISOString()
  );

  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${jwtToken}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${SESSION_TTL_SECONDS}`
  );
  return jwtToken;
}

export async function clearSession(token: string | null | undefined, res: Response): Promise<void> {
  if (token) {
    const db = await getDb();
    const verified = verifyJwt(token, 'session');
    const lookupKey = verified?.jti || token;
    await db.run('DELETE FROM sessions WHERE token = ?', lookupKey);
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

export async function getOwnerBootstrapStatus(): Promise<{
  claimed: boolean;
  envPasscodeSet: boolean;
  discordOAuthConfigured: boolean;
  callbackUrl: string;
}> {
  const db = await getDb();
  const owner = await db.get<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE is_owner = 1 LIMIT 1');
  const oauth = getDiscordOAuthConfig();
  return {
    claimed: Boolean(owner?.password_hash),
    envPasscodeSet: Boolean(process.env.OWNER_PASSCODE && process.env.OWNER_PASSCODE.trim().length > 0),
    discordOAuthConfigured: oauth.configured,
    callbackUrl: oauth.redirectUri,
  };
}

export async function claimOrLoginOwner(params: {
  password: string;
  displayName?: string;
}): Promise<{ ok: boolean; user?: AuthUser; error?: string; mode?: 'claimed' | 'verified' }> {
  const db = await getDb();
  const envPasscode = process.env.OWNER_PASSCODE?.trim();
  const owner = await db.get<{ id: string; password_hash: string | null; display_name: string }>(
    'SELECT id, password_hash, display_name FROM users WHERE is_owner = 1 LIMIT 1'
  );

  if (!owner) {
    return { ok: false, error: 'Owner account record is missing.' };
  }

  if (envPasscode) {
    const a = Buffer.from(params.password);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Invalid owner passcode.' };
    }
    const user = (await loadAuthUserById(owner.id))!;
    return { ok: true, user, mode: 'verified' };
  }

  if (!owner.password_hash) {
    if (params.password.length < 8) {
      return { ok: false, error: 'Owner passcode must be at least 8 characters.' };
    }
    const hashed = hashPassword(params.password);
    const updatedName = params.displayName?.trim() || owner.display_name;
    const result = await db.run(
      'UPDATE users SET password_hash = ?, display_name = ? WHERE id = ? AND password_hash IS NULL',
      hashed,
      updatedName,
      owner.id
    );
    if (result.changes === 0) {
      return { ok: false, error: 'Owner account was already claimed. Please sign in.' };
    }
    const user = (await loadAuthUserById(owner.id))!;
    await recordAudit({
      actorId: user.id,
      actorName: user.displayName,
      action: 'auth.owner_claimed',
      resourceType: 'user',
      resourceId: user.id,
      result: 'success',
    });
    return { ok: true, user, mode: 'claimed' };
  }

  if (!verifyPassword(params.password, owner.password_hash)) {
    return { ok: false, error: 'Invalid owner passcode.' };
  }
  const user = (await loadAuthUserById(owner.id))!;
  return { ok: true, user, mode: 'verified' };
}

export async function attachAuthMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookieToken = typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string' ? req.cookies[SESSION_COOKIE_NAME] : null;
    const token = bearerToken || cookieToken;

    req.sessionToken = token;
    req.authUser = null;

    if (!token) {
      next();
      return;
    }

    const verified = verifyJwt(token, 'session');
    if (!verified) {
      next();
      return;
    }

    const db = await getDb();
    const row = await db.get<{ user_id: string; expires_at: string }>(
      'SELECT user_id, expires_at FROM sessions WHERE token = ?',
      verified.jti
    );

    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      if (row) await db.run('DELETE FROM sessions WHERE token = ?', verified.jti);
      next();
      return;
    }

    req.authUser = await loadAuthUserById(verified.sub);
    next();
  } catch (err) {
    next(err);
  }
}

export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  const hasCustomHeader = req.headers['x-requested-with'] === 'GRAB-Client';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;

  if (hasBearer || hasCustomHeader) {
    next();
    return;
  }

  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        next();
        return;
      }
    } catch {
      // Fall through to reject
    }
  }

  res.status(403).json({ error: 'CSRF validation failed. Include X-Requested-With header.' });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (!req.authUser.isOwner) {
    void recordAudit({
      actorId: req.authUser.id,
      actorName: req.authUser.displayName,
      action: 'permission.denied.owner_only',
      resourceType: 'endpoint',
      resourceId: req.path,
      result: 'denied',
    });
    res.status(403).json({
      error: 'هذه الصفحة متاحة لمالك السيرفر فقط. | Owner-only access required.',
      ownerOnly: true,
    });
    return;
  }
  next();
}

export function requirePermission(permission: PermissionKey) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.authUser.effectivePermissions, permission)) {
      void recordAudit({
        actorId: req.authUser.id,
        actorName: req.authUser.displayName,
        action: `permission.denied.${permission}`,
        resourceType: 'endpoint',
        resourceId: req.path,
        result: 'denied',
      });
      res.status(403).json({
        error: `Missing required permission: ${permission}`,
        requiredPermission: permission,
      });
      return;
    }
    next();
  };
}

export function requireAnyPermission(permissions: PermissionKey[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasAnyPermission(req.authUser.effectivePermissions, permissions)) {
      void recordAudit({
        actorId: req.authUser.id,
        actorName: req.authUser.displayName,
        action: `permission.denied.${permissions[0] || 'unknown'}`,
        resourceType: 'endpoint',
        resourceId: req.path,
        result: 'denied',
      });
      res.status(403).json({
        error: `Missing required permission: ${permissions.join(' or ')}`,
        requiredPermissions: permissions,
      });
      return;
    }
    next();
  };
}

const rateBuckets = new Map<string, number[]>();
export function rateLimitMiddleware(maxRequestsPerMinute = 180) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const history = (rateBuckets.get(ip) ?? []).filter((ts) => ts >= now - 60_000);
    if (history.length >= maxRequestsPerMinute) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
      return;
    }
    history.push(now);
    rateBuckets.set(ip, history);
    next();
  };
}
