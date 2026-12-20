import { describe, expect, it } from 'vitest';
import type { WorkflowFile, WorkflowRun } from '../../src/core/types';
import {
  computeRunStats,
  computeWorkflowStats,
  parseDashboardRuns,
} from '../../src/modules/dashboard/logic';

function makeWorkflow(
  overrides: Partial<WorkflowFile> & Pick<WorkflowFile, 'fileName' | 'kind'>
): WorkflowFile {
  return {
    path: `/repo/.github/workflows/${overrides.fileName}`,
    relativePath: `.github/workflows/${overrides.fileName}`,
    name: overrides.fileName,
    triggers: ['push'],
    ...overrides,
  };
}

describe('computeWorkflowStats', () => {
  it('returns zeroed counts for an empty list', () => {
    expect(computeWorkflowStats([])).toEqual({
      total: 0,
      actions: 0,
      agentic: 0,
      compiled: 0,
      uncompiled: 0,
    });
  });

  it('counts actions, agentic, compiled, and uncompiled workflows accurately', () => {
    const workflows: WorkflowFile[] = [
      makeWorkflow({ fileName: 'ci.yml', kind: 'actions' }),
      makeWorkflow({ fileName: 'release.yaml', kind: 'actions' }),
      makeWorkflow({
        fileName: 'triage.md',
        kind: 'agentic',
        lockStatus: { compiled: true, upToDate: true },
      }),
      makeWorkflow({
        fileName: 'review.md',
        kind: 'agentic',
        lockStatus: { compiled: false },
      }),
      makeWorkflow({
        fileName: 'nightly.md',
        kind: 'agentic',
      }),
    ];

    expect(computeWorkflowStats(workflows)).toEqual({
      total: 5,
      actions: 2,
      agentic: 3,
      compiled: 1,
      uncompiled: 2,
    });
  });
});

describe('parseDashboardRuns', () => {
  it('returns empty array for blank or invalid JSON output', () => {
    expect(parseDashboardRuns('')).toEqual([]);
    expect(parseDashboardRuns('   \n  ')).toEqual([]);
    expect(parseDashboardRuns('not json')).toEqual([]);
    expect(parseDashboardRuns('{"databaseId": 1}')).toEqual([]);
  });

  it('parses gh run list JSON output including active runs with null conclusion', () => {
    const raw = JSON.stringify([
      {
        databaseId: 101,
        name: 'feat: add dashboard',
        workflowName: 'CI',
        status: 'completed',
        conclusion: 'success',
        headBranch: 'main',
        createdAt: '2026-12-20T10:00:00Z',
        url: 'https://github.com/org/repo/actions/runs/101',
      },
      {
        databaseId: 102,
        name: 'chore: triage',
        workflowName: '',
        status: 'in_progress',
        conclusion: null,
        headBranch: 'dev',
        createdAt: '2026-12-20T11:00:00Z',
      },
    ]);

    expect(parseDashboardRuns(raw)).toEqual([
      {
        databaseId: 101,
        name: 'feat: add dashboard',
        workflowName: 'CI',
        status: 'completed',
        conclusion: 'success',
        headBranch: 'main',
        createdAt: '2026-12-20T10:00:00Z',
        url: 'https://github.com/org/repo/actions/runs/101',
      },
      {
        databaseId: 102,
        name: 'chore: triage',
        workflowName: 'chore: triage',
        status: 'in_progress',
        conclusion: '',
        headBranch: 'dev',
        createdAt: '2026-12-20T11:00:00Z',
      },
    ]);
  });
});

describe('computeRunStats', () => {
  it('returns zeroed counts for empty runs', () => {
    expect(computeRunStats([])).toEqual({
      total: 0,
      success: 0,
      failure: 0,
      active: 0,
    });
  });

  it('counts success, failure, and active runs across statuses and conclusions', () => {
    const runs: WorkflowRun[] = [
      {
        databaseId: 1,
        name: 'run 1',
        workflowName: 'CI',
        status: 'completed',
        conclusion: 'success',
        headBranch: 'main',
        createdAt: '2026-12-20T08:00:00Z',
      },
      {
        databaseId: 2,
        name: 'run 2',
        workflowName: 'CI',
        status: 'completed',
        conclusion: 'failure',
        headBranch: 'feat/a',
        createdAt: '2026-12-20T09:00:00Z',
      },
      {
        databaseId: 3,
        name: 'run 3',
        workflowName: 'Deploy',
        status: 'completed',
        conclusion: 'timed_out',
        headBranch: 'main',
        createdAt: '2026-12-20T09:30:00Z',
      },
      {
        databaseId: 4,
        name: 'run 4',
        workflowName: 'Lint',
        status: 'in_progress',
        conclusion: '',
        headBranch: 'feat/b',
        createdAt: '2026-12-20T10:00:00Z',
      },
      {
        databaseId: 5,
        name: 'run 5',
        workflowName: 'Agentic',
        status: 'queued',
        conclusion: '',
        headBranch: 'main',
        createdAt: '2026-12-20T10:15:00Z',
      },
      {
        databaseId: 6,
        name: 'run 6',
        workflowName: 'Old',
        status: 'completed',
        conclusion: 'cancelled',
        headBranch: 'main',
        createdAt: '2026-12-20T07:00:00Z',
      },
    ];

    expect(computeRunStats(runs)).toEqual({
      total: 6,
      success: 1,
      failure: 2,
      active: 2,
    });
  });
});
