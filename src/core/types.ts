export type WorkflowKind = 'actions' | 'agentic';

export interface LockStatus {
  compiled: boolean;
  upToDate?: boolean;
  enabled?: boolean;
  engine?: string;
  lockFile?: string;
  raw?: string;
}

export interface WorkflowFile {
  /** Absolute path on disk */
  path: string;
  /** Filename only, e.g. ci.yml or triage.md */
  fileName: string;
  /** Relative path from repo root, e.g. .github/workflows/ci.yml */
  relativePath: string;
  kind: WorkflowKind;
  name: string;
  triggers: string[];
  /** Job IDs / names discovered in Actions YAML */
  jobs?: string[];
  /** Referenced secret names like FOO from ${{ secrets.FOO }} */
  secretRefs?: string[];
  lockStatus?: LockStatus;
}

export interface WorkflowRun {
  databaseId: number;
  name: string;
  workflowName: string;
  status: string;
  conclusion: string;
  headBranch: string;
  createdAt: string;
  url?: string;
}

export interface SecretItem {
  name: string;
  /** 'repo' or environment name */
  scope: string;
  updatedAt: string;
}

export interface VariableItem {
  name: string;
  value: string;
  scope: string;
  updatedAt: string;
}

export interface EnvironmentItem {
  name: string;
  id?: number;
  url?: string;
  waitTimer?: number;
  reviewersCount?: number;
  protectedBranches?: boolean;
}

export interface RulesetItem {
  id?: number;
  name: string;
  target: 'branch' | 'tag';
  enforcement: 'active' | 'disabled' | 'evaluate';
  branches: string[];
  requiredReviewCount: number;
  requiredStatusChecks: string[];
  blockForcePush: boolean;
  requireLinearHistory: boolean;
  /** Preserved raw object from GitHub API for safe round-trip updates */
  raw?: Record<string, unknown>;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number;
}

export interface WebviewMessage<T = unknown> {
  type: string;
  payload?: T;
}

export interface ToolStatus {
  ghInstalled: boolean;
  ghVersion?: string;
  ghAwInstalled: boolean;
  ghAwVersion?: string;
  authenticated: boolean;
  authSummary?: string;
  repoSlug?: string;
}
