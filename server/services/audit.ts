import crypto from 'crypto';
import { getDb } from '../db/database';
import { realtimeHub } from './realtime';

export interface AuditEntryInput {
  actorId: string;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string;
  previousValue?: unknown;
  newValue?: unknown;
  result: 'success' | 'denied' | 'failed';
  context?: Record<string, unknown>;
}

/**
 * Append-only immutable audit log writer backed by shared DATABASE_URL.
 */
export async function recordAudit(entry: AuditEntryInput): Promise<string> {
  const db = await getDb();
  const id = `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  await db.run(
    `INSERT INTO audit_logs (
      id, actor_id, actor_name, action, resource_type, resource_id,
      previous_value_json, new_value_json, result, context_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    entry.actorId,
    entry.actorName,
    entry.action,
    entry.resourceType,
    entry.resourceId,
    entry.previousValue !== undefined ? JSON.stringify(entry.previousValue) : null,
    entry.newValue !== undefined ? JSON.stringify(entry.newValue) : null,
    entry.result,
    JSON.stringify(entry.context ?? {}),
    createdAt
  );

  realtimeHub.broadcast('audit.recorded', {
    id,
    actorName: entry.actorName,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    result: entry.result,
    createdAt,
  });

  return id;
}
