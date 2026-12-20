import { parse as parseYaml } from 'yaml';
import type { WorkflowRun } from '../../core/types';

export type DispatchInputType = 'string' | 'boolean' | 'choice' | 'number' | 'environment';

export interface DispatchInput {
  name: string;
  type: DispatchInputType;
  description?: string;
  required: boolean;
  default?: string | boolean | number;
  options?: string[];
}

export interface DispatchSpec {
  hasDispatch: boolean;
  inputs: DispatchInput[];
}

const ACTIVE_STATUSES = new Set([
  'in_progress',
  'queued',
  'waiting',
  'pending',
  'requested',
]);

const VALID_INPUT_TYPES = new Set<DispatchInputType>([
  'string',
  'boolean',
  'choice',
  'number',
  'environment',
]);

/**
 * Parses the JSON stdout from `gh run list --json ...`.
 * Returns an empty array on empty, malformed, or non-array output.
 */
export function parseRunsList(stdout: string): WorkflowRun[] {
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
    const databaseId = Number(record.databaseId);
    if (!Number.isFinite(databaseId) || databaseId <= 0) {
      continue;
    }

    const url = typeof record.url === 'string' && record.url.trim() ? record.url : undefined;
    runs.push({
      databaseId,
      name: asString(record.name),
      workflowName: asString(record.workflowName),
      status: asString(record.status),
      conclusion: asString(record.conclusion),
      headBranch: asString(record.headBranch),
      createdAt: asString(record.createdAt),
      ...(url ? { url } : {}),
    });
  }

  return runs;
}

/**
 * Returns true if the workflow run is currently active (not yet completed).
 */
export function isRunActive(run: WorkflowRun): boolean {
  const status = (run.status ?? '').trim().toLowerCase();
  return ACTIVE_STATUSES.has(status);
}

/**
 * Returns true if at least one run in the list is active.
 */
export function hasActiveRuns(runs: WorkflowRun[]): boolean {
  return runs.some(isRunActive);
}

/**
 * Builds an argument array for `gh workflow run` without shell interpolation.
 * Empty optional input values are omitted.
 */
export function buildWorkflowRunArgs(
  fileName: string,
  ref: string,
  inputs: Record<string, string>
): string[] {
  const args: string[] = ['workflow', 'run', fileName];

  const trimmedRef = ref.trim();
  if (trimmedRef) {
    args.push('--ref', trimmedRef);
  }

  for (const [key, rawValue] of Object.entries(inputs)) {
    const trimmedKey = key.trim();
    if (!trimmedKey || rawValue === undefined || rawValue === null) {
      continue;
    }
    const value = String(rawValue);
    if (value === '') {
      continue;
    }
    args.push('-f', `${trimmedKey}=${value}`);
  }

  return args;
}

/**
 * Extracts `on.workflow_dispatch` metadata and inputs from a workflow YAML file.
 */
export function extractDispatchInputs(yamlText: string): DispatchSpec {
  if (!yamlText.trim()) {
    return { hasDispatch: false, inputs: [] };
  }

  let doc: unknown;
  try {
    doc = parseYaml(yamlText);
  } catch {
    return { hasDispatch: false, inputs: [] };
  }

  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { hasDispatch: false, inputs: [] };
  }

  const root = doc as Record<string, unknown>;
  const onSection = root.on;

  if (typeof onSection === 'string') {
    return {
      hasDispatch: onSection.trim() === 'workflow_dispatch',
      inputs: [],
    };
  }

  if (Array.isArray(onSection)) {
    const hasDispatch = onSection.some(
      (entry) => typeof entry === 'string' && entry.trim() === 'workflow_dispatch'
    );
    return { hasDispatch, inputs: [] };
  }

  if (!onSection || typeof onSection !== 'object') {
    return { hasDispatch: false, inputs: [] };
  }

  const onObj = onSection as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(onObj, 'workflow_dispatch')) {
    return { hasDispatch: false, inputs: [] };
  }

  const dispatchConfig = onObj.workflow_dispatch;
  if (!dispatchConfig || typeof dispatchConfig !== 'object' || Array.isArray(dispatchConfig)) {
    return { hasDispatch: true, inputs: [] };
  }

  const rawInputs = (dispatchConfig as Record<string, unknown>).inputs;
  if (!rawInputs || typeof rawInputs !== 'object' || Array.isArray(rawInputs)) {
    return { hasDispatch: true, inputs: [] };
  }

  const inputs: DispatchInput[] = [];
  for (const [name, rawDef] of Object.entries(rawInputs as Record<string, unknown>)) {
    const def =
      rawDef && typeof rawDef === 'object' && !Array.isArray(rawDef)
        ? (rawDef as Record<string, unknown>)
        : {};

    const rawType = typeof def.type === 'string' ? def.type.trim().toLowerCase() : 'string';
    const type: DispatchInputType = VALID_INPUT_TYPES.has(rawType as DispatchInputType)
      ? (rawType as DispatchInputType)
      : 'string';

    const input: DispatchInput = {
      name,
      type,
      required: Boolean(def.required),
    };

    if (typeof def.description === 'string' && def.description.trim()) {
      input.description = def.description;
    }

    if (
      typeof def.default === 'string' ||
      typeof def.default === 'boolean' ||
      typeof def.default === 'number'
    ) {
      input.default = def.default;
    }

    if (Array.isArray(def.options)) {
      input.options = def.options
        .filter((opt) => opt !== null && opt !== undefined)
        .map((opt) => String(opt));
    }

    inputs.push(input);
  }

  return { hasDispatch: true, inputs };
}

/**
 * Formats a human-readable status label for a workflow run.
 */
export function formatRunStatusLabel(run: WorkflowRun): string {
  const status = (run.status ?? '').trim().toLowerCase();
  const conclusion = (run.conclusion ?? '').trim().toLowerCase();

  if (isRunActive(run)) {
    return toTitleLabel(status || 'in_progress');
  }

  if (conclusion) {
    return toTitleLabel(conclusion);
  }

  if (status) {
    return toTitleLabel(status);
  }

  return 'Unknown';
}

function asString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

function toTitleLabel(raw: string): string {
  return raw
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
