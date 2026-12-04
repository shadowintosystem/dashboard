export type AutomationTrigger =
  | 'member.joined'
  | 'study.completed'
  | 'achievement.unlocked'
  | 'ticket.opened'
  | 'security.threshold'
  | 'voice.room_created'
  | 'schedule.daily';

export type AutomationActionType =
  | 'send_welcome'
  | 'update_stats'
  | 'notify_member'
  | 'notify_staff'
  | 'create_security_alert'
  | 'post_announcement'
  | 'assign_role';

export interface AutomationRuleDef {
  id: string;
  name: string;
  trigger: AutomationTrigger;
  conditionKey?: string;
  conditionValue?: string;
  actionType: AutomationActionType;
  delaySeconds: number;
  maxRunsPerMinute: number;
  enabled: boolean;
}

export interface AutomationValidationResult {
  valid: boolean;
  errors: string[];
}

const TRIGGER_TO_CONFLICTING_ACTIONS: Partial<Record<AutomationTrigger, AutomationActionType[]>> = {
  'security.threshold': ['create_security_alert'],
};

/**
 * Prevents infinite self-triggering loops and excessive execution frequency.
 */
export function validateAutomationRule(rule: AutomationRuleDef): AutomationValidationResult {
  const errors: string[] = [];

  if (!rule.name || rule.name.trim().length < 2) {
    errors.push('Rule name must be at least 2 characters.');
  }
  if (rule.delaySeconds < 0 || rule.delaySeconds > 86400) {
    errors.push('Delay must be between 0 and 86,400 seconds.');
  }
  if (rule.maxRunsPerMinute < 1 || rule.maxRunsPerMinute > 60) {
    errors.push('Rate limit must be between 1 and 60 runs per minute.');
  }

  // Prevent direct recursive loop where a security alert creates another security alert recursively
  const conflicting = TRIGGER_TO_CONFLICTING_ACTIONS[rule.trigger];
  if (conflicting?.includes(rule.actionType) && rule.maxRunsPerMinute > 10) {
    errors.push('Security threshold rules creating alerts must enforce a strict rate limit (<= 10/min) to prevent alert storms.');
  }

  return { valid: errors.length === 0, errors };
}

export class AutomationRateLimiter {
  private buckets = new Map<string, number[]>();

  public canExecute(ruleId: string, maxRunsPerMinute: number, nowMs = Date.now()): boolean {
    const windowStart = nowMs - 60_000;
    const history = (this.buckets.get(ruleId) ?? []).filter((ts) => ts >= windowStart);
    if (history.length >= maxRunsPerMinute) {
      this.buckets.set(ruleId, history);
      return false;
    }
    history.push(nowMs);
    this.buckets.set(ruleId, history);
    return true;
  }
}

export function evaluateAutomationCondition(
  rule: AutomationRuleDef,
  payload: Record<string, unknown>
): boolean {
  if (!rule.conditionKey || !rule.conditionValue) return true;
  const actual = payload[rule.conditionKey];
  if (actual === undefined || actual === null) return false;

  if (rule.conditionValue.startsWith('>=')) {
    const num = Number(rule.conditionValue.slice(2));
    return !Number.isNaN(num) && Number(actual) >= num;
  }
  if (rule.conditionValue.startsWith('>')) {
    const num = Number(rule.conditionValue.slice(1));
    return !Number.isNaN(num) && Number(actual) > num;
  }
  return String(actual).toLowerCase() === rule.conditionValue.toLowerCase();
}
