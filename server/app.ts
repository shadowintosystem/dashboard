import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { getDb } from './db/database';
import { apiRouter } from './routes/api';
import {
  attachAuthMiddleware,
  consumeOAuthState,
  createSession,
  csrfProtectionMiddleware,
  getDiscordOAuthConfig,
  rateLimitMiddleware,
} from './services/auth';
import { recordAudit } from './services/audit';

export function createDashboardApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));
  app.use('/assets/uploads', express.static(path.resolve(process.cwd(), 'public', 'assets', 'uploads')));
  app.use('/api', rateLimitMiddleware(240));
  app.use('/api', attachAuthMiddleware);
  app.use('/api', csrfProtectionMiddleware);

  // Discord OAuth2 Callback (Vercel Serverless-safe: stateless signed state + dynamic REDIRECT_URI)
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !consumeOAuthState(state)) {
      res
        .status(400)
        .send('<html><body><p>Invalid or expired Discord OAuth2 state. Please close this window and retry.</p></body></html>');
      return;
    }

    const requestOrigin = req.headers.host
      ? `${(req.headers['x-forwarded-proto'] as string) || req.protocol || 'https'}://${req.headers.host}`
      : undefined;
    const oauth = getDiscordOAuthConfig(requestOrigin);

    if (!oauth.configured) {
      res
        .status(500)
        .send('<html><body><p>Discord OAuth2 credentials are not configured on the server.</p></body></html>');
      return;
    }

    try {
      const tokenResp = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: oauth.clientId,
          client_secret: oauth.clientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: oauth.redirectUri,
        }),
      });
      if (!tokenResp.ok) {
        throw new Error(`Discord token exchange failed (${tokenResp.status}).`);
      }
      const tokenData = (await tokenResp.json()) as { access_token: string };

      const userResp = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!userResp.ok) {
        throw new Error(`Discord user fetch failed (${userResp.status}).`);
      }
      const discordUser = (await userResp.json()) as {
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
      };

      const db = await getDb();
      const avatarUrl = discordUser.avatar
        ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
        : null;
      const isOwner = Boolean(process.env.DISCORD_OWNER_ID && process.env.DISCORD_OWNER_ID === discordUser.id);
      const nowIso = new Date().toISOString();

      const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE discord_id = ?', discordUser.id);
      let userId = existing?.id;

      if (!userId) {
        userId = `usr_dc_${discordUser.id}`;
        await db.transaction(async (tx) => {
          await tx.run(
            `INSERT INTO users (id, discord_id, username, display_name, avatar_url, is_owner, is_bot, status, language, joined_at, last_active_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, 'online', 'ar', ?, ?)`,
            userId,
            discordUser.id,
            discordUser.username,
            discordUser.global_name || discordUser.username,
            avatarUrl,
            isOwner ? 1 : 0,
            nowIso,
            nowIso
          );
          await tx.run('INSERT OR IGNORE INTO member_profiles (user_id) VALUES (?)', userId);
          await tx.run(
            'INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)',
            userId,
            isOwner ? 'role_owner' : 'role_member',
            nowIso
          );
        });
      } else {
        await db.run(
          'UPDATE users SET username = ?, display_name = ?, avatar_url = ?, last_active_at = ? WHERE id = ?',
          discordUser.username,
          discordUser.global_name || discordUser.username,
          avatarUrl,
          nowIso,
          userId
        );
      }

      const sessionToken = await createSession(userId, res);
      await recordAudit({
        actorId: userId,
        actorName: discordUser.global_name || discordUser.username,
        action: 'auth.discord_oauth_login',
        resourceType: 'session',
        resourceId: userId,
        result: 'success',
      });

      res.send(`<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Ghrab Authentication</title></head>
  <body style="background:#070708;color:#EFEFF2;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', token: ${JSON.stringify(sessionToken)} }, window.location.origin);
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
    <p>Discord authentication succeeded. Returning to Ghrab Dashboard...</p>
  </body>
</html>`);
    } catch (err) {
      res.status(500).send(
        `<html><body style="background:#070708;color:#EFEFF2;font-family:sans-serif;padding:2rem;"><p>Authentication error: ${
          err instanceof Error ? err.message.replace(/</g, '&lt;') : 'Unknown error'
        }</p></body></html>`
      );
    }
  });

  // Mount decoupled REST API
  app.use('/api', apiRouter);

  return app;
}
