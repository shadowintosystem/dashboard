import crypto from 'crypto';
import path from 'path';

export type ThreatRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface ThreatAssessment {
  riskLevel: ThreatRiskLevel;
  recommendedContainment: string;
  requiresOwnerConfirmation: boolean;
  reversible: boolean;
}

/**
 * Evaluates a detected security signal through the GRAB pipeline:
 * Threat Detection -> Risk Assessment -> Alert -> Safe Containment -> Audit.
 */
export function assessSecurityThreat(params: {
  threatType:
    | 'suspicious_joins'
    | 'raid_pattern'
    | 'spam_attack'
    | 'unusual_role_change'
    | 'channel_perm_change'
    | 'suspicious_admin_action'
    | 'unauthorized_access'
    | 'webhook_misuse';
  eventCount: number;
}): ThreatAssessment {
  switch (params.threatType) {
    case 'raid_pattern':
      return {
        riskLevel: params.eventCount >= 10 ? 'critical' : 'high',
        recommendedContainment: 'Enable temporary verification slowmode & pause newcomer invites (reversible).',
        requiresOwnerConfirmation: false,
        reversible: true,
      };
    case 'unusual_role_change':
    case 'suspicious_admin_action':
      return {
        riskLevel: 'critical',
        recommendedContainment: 'Freeze dashboard config edits (Safe Mode) and request Owner review before revoking admin roles.',
        requiresOwnerConfirmation: true,
        reversible: true,
      };
    case 'webhook_misuse':
    case 'channel_perm_change':
      return {
        riskLevel: 'high',
        recommendedContainment: 'Pause affected automation & flag webhook/channel overwrites for staff audit.',
        requiresOwnerConfirmation: false,
        reversible: true,
      };
    case 'unauthorized_access':
      return {
        riskLevel: 'high',
        recommendedContainment: 'Rate-limit actor IP/session and emit security alert.',
        requiresOwnerConfirmation: false,
        reversible: true,
      };
    case 'spam_attack':
      return {
        riskLevel: params.eventCount >= 15 ? 'high' : 'medium',
        recommendedContainment: 'Apply 10s channel slowmode and delete burst messages.',
        requiresOwnerConfirmation: false,
        reversible: true,
      };
    default:
      return {
        riskLevel: 'medium',
        recommendedContainment: 'Log incident and notify Staff channel.',
        requiresOwnerConfirmation: false,
        reversible: true,
      };
  }
}

/**
 * Safe scrypt password hashing for first-run local Owner bootstrap credentials.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Validates outbound URLs against SSRF (blocks non-http/s, loopback, private & link-local ranges).
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Verifies a resolved file path remains strictly inside baseDir.
 */
export function resolveConfinedPath(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName !== fileName) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}
