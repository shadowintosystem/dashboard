export type AutoModRuleType =
  | 'spam'
  | 'repeated_messages'
  | 'excessive_mentions'
  | 'suspicious_links'
  | 'prohibited_terms'
  | 'raid_pattern';

export type AutoModAction = 'delete' | 'warn' | 'timeout' | 'escalate';

export interface AutoModRuleConfig {
  id: string;
  name: string;
  type: AutoModRuleType;
  enabled: boolean;
  action: AutoModAction;
  threshold: number;
  terms?: string[];
  exemptRoleIds?: string[];
  exemptChannelIds?: string[];
  timeoutSeconds?: number;
}

export interface AutoModInput {
  content: string;
  authorId: string;
  authorRoleIds: string[];
  channelId: string;
  mentionCount: number;
  recentMessageCountIn10s: number;
  recentIdenticalCount: number;
  recentJoinsIn60s?: number;
}

export interface AutoModMatch {
  ruleId: string;
  ruleName: string;
  type: AutoModRuleType;
  action: AutoModAction;
  confidence: 'high' | 'medium';
  reason: string;
}

const SUSPICIOUS_LINK_PATTERNS = [
  /discord\.gg\/[a-z0-9-]+/i,
  /bit\.ly\/|tinyurl\.com\/|t\.co\//i,
  /free[-_]?nitro|steam[-_]?gift|airdrop[-_]?claim/i,
];

/**
 * Evaluates a message or join burst against enabled Auto-Moderation rules.
 * Guarantees exemptions are respected and uncertain/medium-confidence detections
 * never trigger severe irreversible punishments (capped at delete/warn/escalate).
 */
export function evaluateAutoMod(
  rules: AutoModRuleConfig[],
  input: AutoModInput
): AutoModMatch[] {
  const matches: AutoModMatch[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.exemptChannelIds?.includes(input.channelId)) continue;
    if (rule.exemptRoleIds?.some((r) => input.authorRoleIds.includes(r))) continue;

    switch (rule.type) {
      case 'spam': {
        if (input.recentMessageCountIn10s >= rule.threshold) {
          matches.push({
            ruleId: rule.id,
            ruleName: rule.name,
            type: rule.type,
            action: rule.action,
            confidence: 'high',
            reason: `Message burst (${input.recentMessageCountIn10s} messages in 10s >= threshold ${rule.threshold})`,
          });
        }
        break;
      }
      case 'repeated_messages': {
        if (input.recentIdenticalCount >= rule.threshold) {
          matches.push({
            ruleId: rule.id,
            ruleName: rule.name,
            type: rule.type,
            action: rule.action,
            confidence: 'high',
            reason: `Repeated identical message (${input.recentIdenticalCount}x >= threshold ${rule.threshold})`,
          });
        }
        break;
      }
      case 'excessive_mentions': {
        if (input.mentionCount >= rule.threshold) {
          matches.push({
            ruleId: rule.id,
            ruleName: rule.name,
            type: rule.type,
            action: rule.action,
            confidence: 'high',
            reason: `Excessive mentions (${input.mentionCount} >= threshold ${rule.threshold})`,
          });
        }
        break;
      }
      case 'suspicious_links': {
        const hit = SUSPICIOUS_LINK_PATTERNS.find((re) => re.test(input.content));
        if (hit) {
          // Uncertain link heuristics escalate or delete safely rather than harsh timeouts
          const safeAction: AutoModAction = rule.action === 'timeout' ? 'escalate' : rule.action;
          matches.push({
            ruleId: rule.id,
            ruleName: rule.name,
            type: rule.type,
            action: safeAction,
            confidence: 'medium',
            reason: `Suspicious link pattern matched (${hit.source})`,
          });
        }
        break;
      }
      case 'prohibited_terms': {
        const terms = (rule.terms ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
        const lower = input.content.toLowerCase();
        const found = terms.find((t) => lower.includes(t));
        if (found) {
          matches.push({
            ruleId: rule.id,
            ruleName: rule.name,
            type: rule.type,
            action: rule.action,
            confidence: 'high',
            reason: `Prohibited term detected ("${found}")`,
          });
        }
        break;
      }
      case 'raid_pattern': {
        const joins = input.recentJoinsIn60s ?? 0;
        if (joins >= rule.threshold) {
          matches.push({
            ruleId: rule.id,
            ruleName: rule.name,
            type: rule.type,
            action: 'escalate', // Raid alerts always route to Safe Containment & Staff review
            confidence: 'high',
            reason: `Join velocity spike (${joins} joins in 60s >= threshold ${rule.threshold})`,
          });
        }
        break;
      }
    }
  }

  return matches;
}
