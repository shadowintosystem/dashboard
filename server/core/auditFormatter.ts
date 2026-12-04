export type AuditCategory = 'roles' | 'config' | 'moderation' | 'security' | 'other';

export interface RawAuditLogRow {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  resource_type: string;
  resource_id: string;
  previous_value_json: string | null;
  new_value_json: string | null;
  result: 'success' | 'denied' | 'failed';
  context_json: string | null;
  created_at: string;
}

export interface UserLookupInfo {
  id: string;
  displayName: string;
  username: string;
}

export interface RoleLookupInfo {
  id: string;
  name: string;
}

export interface FormattedAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  targetUserId: string | null;
  targetUserName: string | null;
  targetUsername: string | null;
  targetLabel: string;
  action: string;
  category: AuditCategory;
  descriptionAr: string;
  descriptionEn: string;
  resourceType: string;
  resourceId: string;
  result: 'success' | 'denied' | 'failed';
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
}

function safeParseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return null;
  }
}

export function classifyAuditCategory(action: string, resourceType: string): AuditCategory {
  const act = action.toLowerCase();
  const res = resourceType.toLowerCase();

  if (
    act.startsWith('role.') ||
    act.startsWith('permissions.') ||
    res === 'role' ||
    res === 'user_permission'
  ) {
    return 'roles';
  }
  if (
    act.startsWith('config.') ||
    act.startsWith('automod.') ||
    act.startsWith('automation.') ||
    act.startsWith('bot.') ||
    act.startsWith('backup.') ||
    act === 'system.initialized' ||
    res === 'guild_config'
  ) {
    return 'config';
  }
  if (
    act.startsWith('moderation.') ||
    act.startsWith('quick_action.') ||
    res === 'moderation_action'
  ) {
    return 'moderation';
  }
  if (
    act.startsWith('security.') ||
    act.startsWith('auth.') ||
    act.startsWith('permission.denied') ||
    res === 'security_incident'
  ) {
    return 'security';
  }
  return 'other';
}

const CONFIG_SECTION_LABELS: Record<string, { ar: string; en: string }> = {
  systems: { ar: 'الأنظمة المفعّلة', en: 'Modular Systems' },
  maintenanceMode: { ar: 'وضع الصيانة', en: 'Maintenance Mode' },
  safeMode: { ar: 'وضع الأمان المشدد', en: 'Safe Mode' },
  activePreset: { ar: 'القالب التشغيلي', en: 'Active Preset' },
  guildName: { ar: 'اسم السيرفر', en: 'Server Name' },
  welcome: { ar: 'إعدادات الترحيب المتحرك', en: 'Welcome Studio' },
  tempVoice: { ar: 'الغرف الصوتية المؤقتة', en: 'Temporary Voice' },
  study: { ar: 'نظام الدراسة والخبرة', en: 'Study & XP System' },
  ai: { ar: 'مساعد الدراسة الذكي', en: 'Study AI Provider' },
  security: { ar: 'إعدادات الأمان والحماية', en: 'Security Thresholds' },
  moderation: { ar: 'إعدادات الإشراف', en: 'Moderation Settings' },
};

function readString(obj: Record<string, unknown> | null, key: string): string | null {
  if (!obj) return null;
  const val = obj[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function readNumber(obj: Record<string, unknown> | null, key: string): number | null {
  if (!obj) return null;
  const val = obj[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function formatAuditLogEntry(
  row: RawAuditLogRow,
  usersById: ReadonlyMap<string, UserLookupInfo>,
  rolesById: ReadonlyMap<string, RoleLookupInfo>
): FormattedAuditEntry {
  const prevObj = safeParseJsonObject(row.previous_value_json);
  const newObj = safeParseJsonObject(row.new_value_json);
  const ctxObj = safeParseJsonObject(row.context_json);
  const category = classifyAuditCategory(row.action, row.resource_type);

  // Resolve target user if applicable
  let targetUserId: string | null = null;
  if (row.resource_type === 'member' || row.resource_type === 'user') {
    targetUserId = row.resource_id;
  } else if (row.resource_type === 'user_permission') {
    targetUserId = row.resource_id.includes(':') ? row.resource_id.split(':')[0] : row.resource_id;
  } else if (readString(newObj, 'targetUserId')) {
    targetUserId = readString(newObj, 'targetUserId');
  } else if (readString(ctxObj, 'targetUserId')) {
    targetUserId = readString(ctxObj, 'targetUserId');
  }

  const matchedUser = targetUserId ? usersById.get(targetUserId) : undefined;
  const fallbackTargetName =
    readString(newObj, 'member') ||
    readString(newObj, 'target') ||
    readString(newObj, 'targetName') ||
    readString(ctxObj, 'targetName') ||
    null;

  const targetUserName = matchedUser?.displayName ?? fallbackTargetName;
  const targetUsername = matchedUser?.username ?? null;

  const roleInfo =
    row.resource_type === 'role'
      ? rolesById.get(row.resource_id)
      : readString(newObj, 'roleId')
        ? rolesById.get(readString(newObj, 'roleId')!)
        : undefined;
  const roleName = readString(newObj, 'roleName') ?? roleInfo?.name ?? row.resource_id;
  const channelName = readString(newObj, 'channelName') ?? readString(prevObj, 'channelName') ?? row.resource_id;

  let targetLabel = targetUserName ?? '—';
  if (!targetUserName) {
    if (row.resource_type === 'role') {
      targetLabel = roleName;
    } else if (row.resource_type === 'channel') {
      targetLabel = channelName.startsWith('#') ? channelName : `#${channelName}`;
    } else if (row.resource_type === 'guild_config') {
      targetLabel = row.resource_id;
    } else if (row.resource_type === 'session') {
      targetLabel = row.actor_name;
    }
  }

  const reason = readString(newObj, 'reason') ?? readString(ctxObj, 'reason');
  const duration = readNumber(newObj, 'durationMinutes');
  const clearedCount = readNumber(newObj, 'clearedCount');
  const slowSeconds = readNumber(newObj, 'slowModeSeconds');

  let descriptionAr = '';
  let descriptionEn = '';

  const action = row.action;

  if (action === 'role.assign') {
    descriptionAr = `منح رتبة "${roleName}" للعضو ${targetUserName || row.resource_id}`;
    descriptionEn = `Assigned role "${roleName}" to ${targetUserName || row.resource_id}`;
  } else if (action === 'role.remove') {
    descriptionAr = `إزالة رتبة "${roleName}" من العضو ${targetUserName || row.resource_id}`;
    descriptionEn = `Removed role "${roleName}" from ${targetUserName || row.resource_id}`;
  } else if (action === 'role.escalation_blocked') {
    descriptionAr = `تم صد محاولة تعديل رتبة "${roleName}" خارج التسلسل الهرمي للعضو ${targetUserName || row.resource_id}`;
    descriptionEn = `Blocked hierarchy escalation attempt on role "${roleName}" for ${targetUserName || row.resource_id}`;
  } else if (action === 'permissions.role_updated') {
    const dashCount = Array.isArray(newObj?.dashboardPermissions) ? newObj.dashboardPermissions.length : null;
    const discCount = Array.isArray(newObj?.discordPermissions) ? newObj.discordPermissions.length : null;
    const countsAr = dashCount !== null && discCount !== null ? ` (${dashCount} لوحة، ${discCount} ديسكورد)` : '';
    const countsEn = dashCount !== null && discCount !== null ? ` (${dashCount} dashboard, ${discCount} Discord)` : '';
    descriptionAr = `تحديث صلاحيات الرتبة "${roleName}"${countsAr}`;
    descriptionEn = `Updated permissions for role "${roleName}"${countsEn}`;
  } else if (action === 'permissions.user_override') {
    const perm = readString(newObj, 'permission') || row.resource_id.split(':')[1] || 'permission';
    const effect = readString(newObj, 'effect') || 'updated';
    const effectAr = effect === 'allow' ? 'سماح' : effect === 'deny' ? 'منع' : 'إزالة الاستثناء';
    descriptionAr = `تعديل استثناء صلاحية (${perm}: ${effectAr}) للعضو ${targetUserName || targetUserId || ''}`;
    descriptionEn = `Set user permission override (${perm}: ${effect}) for ${targetUserName || targetUserId || ''}`;
  } else if (action === 'permissions.user_bulk_updated') {
    const count = readNumber(newObj, 'count') ?? 0;
    descriptionAr = `تحديث مجمّع لصلاحيات العضو ${targetUserName || row.resource_id} (${count} قاعدة)`;
    descriptionEn = `Bulk-updated ${count} permission override(s) for ${targetUserName || row.resource_id}`;
  } else if (action === 'moderation.kick') {
    descriptionAr = `طرد العضو ${targetUserName || row.resource_id}${reason ? ` — السبب: ${reason}` : ''}`;
    descriptionEn = `Kicked member ${targetUserName || row.resource_id}${reason ? ` — Reason: ${reason}` : ''}`;
  } else if (action === 'moderation.ban') {
    descriptionAr = `حظر العضو ${targetUserName || row.resource_id}${reason ? ` — السبب: ${reason}` : ''}`;
    descriptionEn = `Banned member ${targetUserName || row.resource_id}${reason ? ` — Reason: ${reason}` : ''}`;
  } else if (action === 'moderation.unban') {
    descriptionAr = `رفع الحظر عن العضو ${targetUserName || row.resource_id}`;
    descriptionEn = `Unbanned member ${targetUserName || row.resource_id}`;
  } else if (action === 'moderation.timeout') {
    descriptionAr = `إسكات مؤقت للعضو ${targetUserName || row.resource_id}${duration ? ` (${duration} دقيقة)` : ''}${reason ? ` — ${reason}` : ''}`;
    descriptionEn = `Timed out ${targetUserName || row.resource_id}${duration ? ` (${duration}m)` : ''}${reason ? ` — ${reason}` : ''}`;
  } else if (action === 'moderation.warn') {
    descriptionAr = `إصدار تحذير للعضو ${targetUserName || row.resource_id}${reason ? ` — ${reason}` : ''}`;
    descriptionEn = `Warned ${targetUserName || row.resource_id}${reason ? ` — ${reason}` : ''}`;
  } else if (action === 'moderation.restrict') {
    descriptionAr = `تقييد العضو ${targetUserName || row.resource_id}${duration ? ` (${duration} دقيقة)` : ''}${reason ? ` — ${reason}` : ''}`;
    descriptionEn = `Restricted ${targetUserName || row.resource_id}${duration ? ` (${duration}m)` : ''}${reason ? ` — ${reason}` : ''}`;
  } else if (action === 'moderation.reversed') {
    descriptionAr = `عكس وإلغاء إجراء إشرافي سابق (${row.resource_id})`;
    descriptionEn = `Reversed prior moderation action (${row.resource_id})`;
  } else if (action === 'moderation.clear_chat' || action === 'quick_action.clear_chat') {
    descriptionAr = `تنظيف ${clearedCount ?? 25} رسالة من قناة #${channelName}`;
    descriptionEn = `Cleared ${clearedCount ?? 25} messages in #${channelName}`;
  } else if (action === 'moderation.slow_mode' || action === 'quick_action.slow_mode') {
    if (slowSeconds && slowSeconds > 0) {
      descriptionAr = `تفعيل الوضع البطيء (${slowSeconds} ثانية) في قناة #${channelName}`;
      descriptionEn = `Enabled slow mode (${slowSeconds}s) in #${channelName}`;
    } else {
      descriptionAr = `إيقاف الوضع البطيء في قناة #${channelName}`;
      descriptionEn = `Disabled slow mode in #${channelName}`;
    }
  } else if (action.startsWith('config.updated')) {
    const section = action.includes('config.updated.') ? action.replace('config.updated.', '') : row.resource_id;
    const secLabel = CONFIG_SECTION_LABELS[section];
    descriptionAr = `تحديث إعدادات ${secLabel ? secLabel.ar : section} (${section})`;
    descriptionEn = `Updated configuration for ${secLabel ? secLabel.en : section} (${section})`;
  } else if (action === 'automod.rule_updated') {
    descriptionAr = `تحديث قاعدة الحماية التلقائية (${row.resource_id})`;
    descriptionEn = `Updated Auto-Mod rule (${row.resource_id})`;
  } else if (action === 'system.initialized') {
    descriptionAr = 'تهيئة قاعدة بيانات منظومة غراب والرتب الأساسية';
    descriptionEn = 'Initialized Ghrab ecosystem schema and baseline roles';
  } else if (action === 'auth.owner_bootstrap' || action === 'auth.owner_claimed') {
    descriptionAr = 'تفعيل حساب المالك وتسجيل الدخول الأولي';
    descriptionEn = 'Claimed owner credentials and signed in';
  } else if (action === 'auth.owner_signin') {
    descriptionAr = 'تسجيل دخول المالك إلى لوحة التحكم';
    descriptionEn = 'Owner signed in to control center';
  } else if (action === 'auth.logout') {
    descriptionAr = 'تسجيل خروج من جلسة لوحة التحكم';
    descriptionEn = 'Signed out of dashboard session';
  } else if (action.startsWith('permission.denied.')) {
    const deniedPerm = action.replace('permission.denied.', '');
    descriptionAr = `رفض وصول غير مصرّح للصلاحية (${deniedPerm}) على ${row.resource_id}`;
    descriptionEn = `Denied unauthorized access for permission (${deniedPerm}) on ${row.resource_id}`;
  } else if (action.startsWith('security.')) {
    descriptionAr = `إجراء أمني (${action}) على الحادث ${row.resource_id}`;
    descriptionEn = `Security action (${action}) on incident ${row.resource_id}`;
  } else if (action.startsWith('backup.')) {
    descriptionAr = `عملية نسخة احتياطية (${action}) — ${row.resource_id}`;
    descriptionEn = `Backup operation (${action}) — ${row.resource_id}`;
  } else {
    descriptionAr = `تنفيذ ${action} على ${row.resource_type} (${row.resource_id})`;
    descriptionEn = `Executed ${action} on ${row.resource_type} (${row.resource_id})`;
  }

  return {
    id: row.id,
    timestamp: row.created_at,
    actorId: row.actor_id,
    actorName: row.actor_name,
    targetUserId,
    targetUserName,
    targetUsername,
    targetLabel,
    action: row.action,
    category,
    descriptionAr,
    descriptionEn,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    result: row.result,
    previousValue: prevObj,
    newValue: newObj,
  };
}

export function validateQuickClearCount(count: number): { valid: boolean; value: number; error?: string } {
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    return { valid: false, value: 0, error: 'Clear count must be an integer between 1 and 100 messages.' };
  }
  return { valid: true, value: count };
}

export function validateSlowModeSeconds(seconds: number): { valid: boolean; value: number; error?: string } {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 21600) {
    return { valid: false, value: 0, error: 'Slow mode delay must be between 0 and 21600 seconds.' };
  }
  return { valid: true, value: seconds };
}
