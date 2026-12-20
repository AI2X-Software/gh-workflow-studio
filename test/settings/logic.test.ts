import { describe, expect, it } from 'vitest';
import {
  buildRulesetPayload,
  lintMissingSecrets,
  parseEnvironmentsResponse,
  parseRuleset,
  parseSecretsJson,
  parseVariablesJson,
} from '../../src/modules/settings/logic';

describe('parseSecretsJson', () => {
  it('parses gh secret list JSON output with scope', () => {
    const stdout = JSON.stringify([
      { name: 'DEPLOY_KEY', updatedAt: '2025-01-10T12:00:00Z' },
      { name: 'NPM_TOKEN', updatedAt: '2025-02-01T08:30:00Z' },
    ]);

    expect(parseSecretsJson(stdout, 'repo')).toEqual([
      { name: 'DEPLOY_KEY', scope: 'repo', updatedAt: '2025-01-10T12:00:00Z' },
      { name: 'NPM_TOKEN', scope: 'repo', updatedAt: '2025-02-01T08:30:00Z' },
    ]);
  });

  it('handles environment scope and empty/invalid inputs', () => {
    const stdout = JSON.stringify([{ name: 'ENV_SECRET', updated_at: '2025-03-01T00:00:00Z' }]);
    expect(parseSecretsJson(stdout, 'production')).toEqual([
      { name: 'ENV_SECRET', scope: 'production', updatedAt: '2025-03-01T00:00:00Z' },
    ]);
    expect(parseSecretsJson('', 'repo')).toEqual([]);
    expect(parseSecretsJson('not-json', 'repo')).toEqual([]);
    expect(parseSecretsJson('{}', 'repo')).toEqual([]);
  });
});

describe('parseVariablesJson', () => {
  it('parses gh variable list JSON output with values and scope', () => {
    const stdout = JSON.stringify([
      { name: 'NODE_ENV', value: 'production', updatedAt: '2025-01-15T10:00:00Z' },
      { name: 'FEATURE_FLAG', value: '', updatedAt: '2025-01-16T10:00:00Z' },
    ]);

    expect(parseVariablesJson(stdout, 'staging')).toEqual([
      { name: 'NODE_ENV', value: 'production', scope: 'staging', updatedAt: '2025-01-15T10:00:00Z' },
      { name: 'FEATURE_FLAG', value: '', scope: 'staging', updatedAt: '2025-01-16T10:00:00Z' },
    ]);
  });

  it('returns empty array on empty or invalid JSON', () => {
    expect(parseVariablesJson('  ', 'repo')).toEqual([]);
    expect(parseVariablesJson('{bad', 'repo')).toEqual([]);
  });
});

describe('parseEnvironmentsResponse', () => {
  it('parses GitHub environments API response including protection rules', () => {
    const data = {
      total_count: 2,
      environments: [
        {
          id: 101,
          name: 'production',
          html_url: 'https://github.com/org/repo/deployments/activity_log?environment=production',
          protection_rules: [
            { id: 1, type: 'wait_timer', wait_timer: 15 },
            { id: 2, type: 'required_reviewers', reviewers: [{ id: 1 }, { id: 2 }] },
            { id: 3, type: 'branch_policy' },
          ],
          deployment_branch_policy: {
            protected_branches: true,
            custom_branch_policies: false,
          },
        },
        {
          id: 102,
          name: 'staging',
          url: 'https://api.github.com/repos/org/repo/environments/staging',
          protection_rules: [],
        },
      ],
    };

    expect(parseEnvironmentsResponse(data)).toEqual([
      {
        id: 101,
        name: 'production',
        url: 'https://github.com/org/repo/deployments/activity_log?environment=production',
        waitTimer: 15,
        reviewersCount: 2,
        protectedBranches: true,
      },
      {
        id: 102,
        name: 'staging',
        url: 'https://api.github.com/repos/org/repo/environments/staging',
        waitTimer: undefined,
        reviewersCount: undefined,
        protectedBranches: undefined,
      },
    ]);
  });

  it('returns empty array for unexpected payloads', () => {
    expect(parseEnvironmentsResponse(null)).toEqual([]);
    expect(parseEnvironmentsResponse({})).toEqual([]);
  });
});

describe('parseRuleset and buildRulesetPayload', () => {
  it('parses ruleset fields and round-trips preserving unknown rules and fields from raw', () => {
    const raw: Record<string, unknown> = {
      id: 42,
      node_id: 'RS_kwDO123',
      name: 'Protect Main',
      target: 'branch',
      enforcement: 'active',
      bypass_actors: [
        { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
      ],
      conditions: {
        ref_name: {
          include: ['refs/heads/main', '~DEFAULT_BRANCH'],
          exclude: ['refs/heads/legacy/*'],
        },
      },
      rules: [
        { type: 'deletion' },
        {
          type: 'pull_request',
          parameters: {
            required_approving_review_count: 2,
            dismiss_stale_reviews_on_push: true,
            require_code_owner_review: true,
          },
        },
        {
          type: 'required_status_checks',
          parameters: {
            strict_required_status_checks_policy: true,
            required_status_checks: [
              { context: 'build', integration_id: 15368 },
              { context: 'test' },
            ],
          },
        },
        { type: 'non_fast_forward' },
        { type: 'required_signatures' },
      ],
    };

    const parsed = parseRuleset(raw);
    expect(parsed).toEqual({
      id: 42,
      name: 'Protect Main',
      target: 'branch',
      enforcement: 'active',
      branches: ['refs/heads/main', '~DEFAULT_BRANCH'],
      requiredReviewCount: 2,
      requiredStatusChecks: ['build', 'test'],
      blockForcePush: true,
      requireLinearHistory: false,
      raw,
    });

    // Update a few fields and round-trip
    parsed.enforcement = 'evaluate';
    parsed.requiredReviewCount = 1;
    parsed.requiredStatusChecks = ['build', 'lint'];
    parsed.requireLinearHistory = true;

    const payload = buildRulesetPayload(parsed);

    expect(payload.id).toBeUndefined();
    expect(payload.node_id).toBeUndefined();
    expect(payload.name).toBe('Protect Main');
    expect(payload.enforcement).toBe('evaluate');
    expect(payload.bypass_actors).toEqual([
      { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
    ]);
    expect(payload.conditions).toEqual({
      ref_name: {
        include: ['refs/heads/main', '~DEFAULT_BRANCH'],
        exclude: ['refs/heads/legacy/*'],
      },
    });
    expect(payload.rules).toEqual([
      { type: 'deletion' },
      {
        type: 'pull_request',
        parameters: {
          dismiss_stale_reviews_on_push: true,
          require_code_owner_review: true,
          require_last_push_approval: false,
          required_review_thread_resolution: false,
          required_approving_review_count: 1,
        },
      },
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: true,
          required_status_checks: [
            { context: 'build', integration_id: 15368 },
            { context: 'lint' },
          ],
        },
      },
      { type: 'non_fast_forward' },
      { type: 'required_signatures' },
      { type: 'required_linear_history' },
    ]);
  });

  it('builds a clean payload for a new ruleset and drops disabled managed rules', () => {
    const payload = buildRulesetPayload({
      name: 'Tag Protection',
      target: 'tag',
      enforcement: 'active',
      branches: ['refs/tags/v*'],
      requiredReviewCount: 0,
      requiredStatusChecks: [],
      blockForcePush: true,
      requireLinearHistory: false,
    });

    expect(payload).toEqual({
      name: 'Tag Protection',
      target: 'tag',
      enforcement: 'active',
      conditions: {
        ref_name: {
          include: ['refs/tags/v*'],
          exclude: [],
        },
      },
      rules: [{ type: 'non_fast_forward' }],
    });
  });
});

describe('lintMissingSecrets', () => {
  it('ignores GITHUB_TOKEN and detects missing secrets', () => {
    const warnings = lintMissingSecrets(
      [
        { workflow: '.github/workflows/ci.yml', refs: ['GITHUB_TOKEN', 'NPM_TOKEN', 'DEPLOY_KEY'] },
        { workflow: '.github/workflows/release.yml', refs: ['NPM_TOKEN', 'SIGNING_KEY'] },
      ],
      ['NPM_TOKEN']
    );

    expect(warnings).toEqual([
      { workflow: '.github/workflows/ci.yml', secret: 'DEPLOY_KEY' },
      { workflow: '.github/workflows/release.yml', secret: 'SIGNING_KEY' },
    ]);
  });

  it('handles case sensitivity matching GitHub Actions secret semantics and deduplicates per workflow', () => {
    const warnings = lintMissingSecrets(
      [
        {
          workflow: 'ci.yml',
          refs: ['github_token', 'GitHub_Token', 'api_key', 'API_KEY', 'missing_One', 'MISSING_ONE'],
        },
      ],
      ['Api_Key']
    );

    expect(warnings).toEqual([{ workflow: 'ci.yml', secret: 'missing_One' }]);
  });
});
