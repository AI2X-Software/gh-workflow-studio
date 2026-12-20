import type {
  EnvironmentItem,
  RulesetItem,
  SecretItem,
  VariableItem,
} from '../../core/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Parses `gh secret list --json name,updatedAt` stdout into SecretItem[].
 */
export function parseSecretsJson(stdout: string, scope: string): SecretItem[] {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const items: SecretItem[] = [];
    for (const entry of parsed) {
      if (!isRecord(entry) || typeof entry.name !== 'string' || !entry.name) {
        continue;
      }
      const updatedAt =
        typeof entry.updatedAt === 'string'
          ? entry.updatedAt
          : typeof entry.updated_at === 'string'
            ? entry.updated_at
            : '';
      items.push({
        name: entry.name,
        scope,
        updatedAt,
      });
    }
    return items;
  } catch {
    return [];
  }
}

/**
 * Parses `gh variable list --json name,value,updatedAt` stdout into VariableItem[].
 */
export function parseVariablesJson(stdout: string, scope: string): VariableItem[] {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const items: VariableItem[] = [];
    for (const entry of parsed) {
      if (!isRecord(entry) || typeof entry.name !== 'string' || !entry.name) {
        continue;
      }
      const updatedAt =
        typeof entry.updatedAt === 'string'
          ? entry.updatedAt
          : typeof entry.updated_at === 'string'
            ? entry.updated_at
            : '';
      items.push({
        name: entry.name,
        value: typeof entry.value === 'string' ? entry.value : String(entry.value ?? ''),
        scope,
        updatedAt,
      });
    }
    return items;
  } catch {
    return [];
  }
}

/**
 * Parses GitHub REST API `GET /repos/{owner}/{repo}/environments` response.
 */
export function parseEnvironmentsResponse(data: unknown): EnvironmentItem[] {
  let rawList: unknown[];
  if (Array.isArray(data)) {
    rawList = data;
  } else if (isRecord(data) && Array.isArray(data.environments)) {
    rawList = data.environments;
  } else {
    return [];
  }

  const items: EnvironmentItem[] = [];
  for (const env of rawList) {
    if (!isRecord(env) || typeof env.name !== 'string' || !env.name) {
      continue;
    }

    const rules = Array.isArray(env.protection_rules) ? env.protection_rules : [];
    let waitTimer: number | undefined;
    let reviewersCount: number | undefined;
    let hasBranchPolicyRule = false;

    for (const rule of rules) {
      if (!isRecord(rule) || typeof rule.type !== 'string') {
        continue;
      }
      if (rule.type === 'wait_timer' && typeof rule.wait_timer === 'number') {
        waitTimer = rule.wait_timer;
      } else if (rule.type === 'required_reviewers' && Array.isArray(rule.reviewers)) {
        reviewersCount = rule.reviewers.length;
      } else if (rule.type === 'branch_policy') {
        hasBranchPolicyRule = true;
      }
    }

    let protectedBranches: boolean | undefined;
    if (isRecord(env.deployment_branch_policy) && typeof env.deployment_branch_policy.protected_branches === 'boolean') {
      protectedBranches = env.deployment_branch_policy.protected_branches;
    } else if (hasBranchPolicyRule) {
      protectedBranches = true;
    }

    const url =
      typeof env.html_url === 'string'
        ? env.html_url
        : typeof env.url === 'string'
          ? env.url
          : undefined;

    items.push({
      name: env.name,
      id: typeof env.id === 'number' ? env.id : undefined,
      url,
      waitTimer,
      reviewersCount,
      protectedBranches,
    });
  }
  return items;
}

/**
 * Parses a raw GitHub Ruleset API object into a RulesetItem, preserving `raw` for round-trip updates.
 */
export function parseRuleset(raw: Record<string, unknown>): RulesetItem {
  const target: 'branch' | 'tag' = raw.target === 'tag' ? 'tag' : 'branch';
  const enforcement: 'active' | 'disabled' | 'evaluate' =
    raw.enforcement === 'disabled' || raw.enforcement === 'evaluate'
      ? raw.enforcement
      : 'active';

  let branches: string[] = [];
  if (isRecord(raw.conditions) && isRecord(raw.conditions.ref_name) && Array.isArray(raw.conditions.ref_name.include)) {
    branches = raw.conditions.ref_name.include.filter((b): b is string => typeof b === 'string');
  }

  const rules = Array.isArray(raw.rules) ? raw.rules : [];
  let requiredReviewCount = 0;
  let requiredStatusChecks: string[] = [];
  let blockForcePush = false;
  let requireLinearHistory = false;

  for (const rule of rules) {
    if (!isRecord(rule) || typeof rule.type !== 'string') {
      continue;
    }
    if (rule.type === 'pull_request' && isRecord(rule.parameters)) {
      if (typeof rule.parameters.required_approving_review_count === 'number') {
        requiredReviewCount = rule.parameters.required_approving_review_count;
      }
    } else if (rule.type === 'required_status_checks' && isRecord(rule.parameters)) {
      if (Array.isArray(rule.parameters.required_status_checks)) {
        requiredStatusChecks = rule.parameters.required_status_checks
          .filter((chk): chk is Record<string, unknown> => isRecord(chk) && typeof chk.context === 'string')
          .map((chk) => String(chk.context));
      }
    } else if (rule.type === 'non_fast_forward') {
      blockForcePush = true;
    } else if (rule.type === 'required_linear_history') {
      requireLinearHistory = true;
    }
  }

  return {
    id: typeof raw.id === 'number' ? raw.id : undefined,
    name: typeof raw.name === 'string' ? raw.name : '',
    target,
    enforcement,
    branches,
    requiredReviewCount,
    requiredStatusChecks,
    blockForcePush,
    requireLinearHistory,
    raw,
  };
}

const READ_ONLY_RULESET_FIELDS = new Set([
  'id',
  'node_id',
  'source_type',
  'source',
  'created_at',
  'updated_at',
  '_links',
  'current_user_can_bypass',
]);

/**
 * Builds a GitHub Ruleset API create/update payload while preserving untouched fields and rules from `item.raw`.
 */
export function buildRulesetPayload(item: RulesetItem): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  if (isRecord(item.raw)) {
    const clonedRaw = deepClone(item.raw);
    for (const [key, value] of Object.entries(clonedRaw)) {
      if (!READ_ONLY_RULESET_FIELDS.has(key)) {
        payload[key] = value;
      }
    }
  }

  payload.name = item.name;
  payload.target = item.target;
  payload.enforcement = item.enforcement;

  const rawConditions = isRecord(payload.conditions) ? payload.conditions : {};
  const rawRefName = isRecord(rawConditions.ref_name) ? rawConditions.ref_name : {};
  payload.conditions = {
    ...rawConditions,
    ref_name: {
      exclude: [],
      ...rawRefName,
      include: [...item.branches],
    },
  };

  const existingRules = Array.isArray(payload.rules) ? payload.rules : [];
  const nextRules: Record<string, unknown>[] = [];
  let handledPullRequest = false;
  let handledStatusChecks = false;
  let handledNonFastForward = false;
  let handledLinearHistory = false;

  for (const rawRule of existingRules) {
    if (!isRecord(rawRule) || typeof rawRule.type !== 'string') {
      continue;
    }

    if (rawRule.type === 'pull_request') {
      handledPullRequest = true;
      if (item.requiredReviewCount > 0) {
        const existingParams = isRecord(rawRule.parameters) ? rawRule.parameters : {};
        nextRules.push({
          ...rawRule,
          type: 'pull_request',
          parameters: {
            dismiss_stale_reviews_on_push: false,
            require_code_owner_review: false,
            require_last_push_approval: false,
            required_review_thread_resolution: false,
            ...existingParams,
            required_approving_review_count: item.requiredReviewCount,
          },
        });
      }
    } else if (rawRule.type === 'required_status_checks') {
      handledStatusChecks = true;
      if (item.requiredStatusChecks.length > 0) {
        const existingParams = isRecord(rawRule.parameters) ? rawRule.parameters : {};
        const existingChecks = Array.isArray(existingParams.required_status_checks)
          ? existingParams.required_status_checks
          : [];
        const checkByContext = new Map<string, Record<string, unknown>>();
        for (const chk of existingChecks) {
          if (isRecord(chk) && typeof chk.context === 'string') {
            checkByContext.set(chk.context, chk);
          }
        }
        nextRules.push({
          ...rawRule,
          type: 'required_status_checks',
          parameters: {
            strict_required_status_checks_policy: false,
            ...existingParams,
            required_status_checks: item.requiredStatusChecks.map(
              (context) => checkByContext.get(context) ?? { context }
            ),
          },
        });
      }
    } else if (rawRule.type === 'non_fast_forward') {
      handledNonFastForward = true;
      if (item.blockForcePush) {
        nextRules.push({ ...rawRule, type: 'non_fast_forward' });
      }
    } else if (rawRule.type === 'required_linear_history') {
      handledLinearHistory = true;
      if (item.requireLinearHistory) {
        nextRules.push({ ...rawRule, type: 'required_linear_history' });
      }
    } else {
      nextRules.push(rawRule);
    }
  }

  if (!handledPullRequest && item.requiredReviewCount > 0) {
    nextRules.push({
      type: 'pull_request',
      parameters: {
        required_approving_review_count: item.requiredReviewCount,
        dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
      },
    });
  }

  if (!handledStatusChecks && item.requiredStatusChecks.length > 0) {
    nextRules.push({
      type: 'required_status_checks',
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: item.requiredStatusChecks.map((context) => ({ context })),
      },
    });
  }

  if (!handledNonFastForward && item.blockForcePush) {
    nextRules.push({ type: 'non_fast_forward' });
  }

  if (!handledLinearHistory && item.requireLinearHistory) {
    nextRules.push({ type: 'required_linear_history' });
  }

  payload.rules = nextRules;
  return payload;
}

/**
 * Finds secret references in workflows that are not defined in `definedSecrets`.
 * GitHub Actions secret names are case-insensitive, and built-in `GITHUB_TOKEN` is ignored.
 */
export function lintMissingSecrets(
  secretRefsByWorkflow: Array<{ workflow: string; refs: string[] }>,
  definedSecrets: string[]
): Array<{ workflow: string; secret: string }> {
  const definedUpper = new Set(definedSecrets.map((s) => s.trim().toUpperCase()).filter(Boolean));
  const warnings: Array<{ workflow: string; secret: string }> = [];

  for (const entry of secretRefsByWorkflow) {
    const seenInWorkflow = new Set<string>();
    for (const ref of entry.refs) {
      const trimmed = ref.trim();
      if (!trimmed) {
        continue;
      }
      const upper = trimmed.toUpperCase();
      if (upper === 'GITHUB_TOKEN') {
        continue;
      }
      if (seenInWorkflow.has(upper)) {
        continue;
      }
      seenInWorkflow.add(upper);
      if (!definedUpper.has(upper)) {
        warnings.push({
          workflow: entry.workflow,
          secret: trimmed,
        });
      }
    }
  }

  return warnings;
}
