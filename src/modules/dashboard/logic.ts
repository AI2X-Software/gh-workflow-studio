import type { ToolStatus, WorkflowFile, WorkflowRun } from '../../core/types';

export interface WorkflowStats {
  total: number;
  actions: number;
  agentic: number;
  compiled: number;
  uncompiled: number;
}

export interface RunStats {
  total: number;
  success: number;
  failure: number;
  active: number;
}

export interface DashboardState {
  toolStatus: ToolStatus;
  workflowStats: WorkflowStats;
  workflows?: WorkflowFile[];
  runStats: RunStats;
  runs: WorkflowRun[];
  runsMessage?: string;
  workspacePresent: boolean;
  refreshedAt: string;
}

const ACTIVE_RUN_STATUSES = new Set([
  'queued',
  'in_progress',
  'waiting',
  'pending',
  'requested',
]);

const FAILURE_CONCLUSIONS = new Set([
  'failure',
  'timed_out',
  'startup_failure',
  'action_required',
]);

/**
 * Computes summary counts across discovered Actions and Agentic workflows.
 */
export function computeWorkflowStats(workflows: WorkflowFile[]): WorkflowStats {
  let actions = 0;
  let agentic = 0;
  let compiled = 0;
  let uncompiled = 0;

  for (const wf of workflows) {
    if (wf.kind === 'actions') {
      actions += 1;
    } else if (wf.kind === 'agentic') {
      agentic += 1;
      if (wf.lockStatus?.compiled === true) {
        compiled += 1;
      } else {
        uncompiled += 1;
      }
    }
  }

  return {
    total: workflows.length,
    actions,
    agentic,
    compiled,
    uncompiled,
  };
}

/**
 * Parses stdout from:
 * `gh run list --json databaseId,name,status,conclusion,headBranch,createdAt,workflowName,url --limit 10`
 */
export function parseDashboardRuns(stdout: string): WorkflowRun[] {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const runs: WorkflowRun[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    const rawId = record.databaseId;
    const databaseId =
      typeof rawId === 'number' && Number.isFinite(rawId)
        ? rawId
        : Number(rawId) || 0;

    const name = typeof record.name === 'string' ? record.name : '';
    const workflowName =
      typeof record.workflowName === 'string' && record.workflowName.length > 0
        ? record.workflowName
        : name;
    const status = typeof record.status === 'string' ? record.status : '';
    const conclusion =
      typeof record.conclusion === 'string' ? record.conclusion : '';
    const headBranch =
      typeof record.headBranch === 'string' ? record.headBranch : '';
    const createdAt =
      typeof record.createdAt === 'string' ? record.createdAt : '';
    const url = typeof record.url === 'string' ? record.url : undefined;

    runs.push({
      databaseId,
      name,
      workflowName,
      status,
      conclusion,
      headBranch,
      createdAt,
      ...(url ? { url } : {}),
    });
  }

  return runs;
}

/**
 * Computes summary counts for recent workflow runs.
 */
export function computeRunStats(runs: WorkflowRun[]): RunStats {
  let success = 0;
  let failure = 0;
  let active = 0;

  for (const run of runs) {
    const status = run.status.trim().toLowerCase();
    const conclusion = run.conclusion.trim().toLowerCase();

    if (ACTIVE_RUN_STATUSES.has(status)) {
      active += 1;
      continue;
    }

    if (conclusion === 'success') {
      success += 1;
    } else if (FAILURE_CONCLUSIONS.has(conclusion)) {
      failure += 1;
    }
  }

  return {
    total: runs.length,
    success,
    failure,
    active,
  };
}
