import { parse, stringify } from 'yaml';

export interface WorkflowDispatchInput {
  name: string;
  description?: string;
  required?: boolean;
  type?: string;
  default?: string | boolean | number;
  options?: string[];
  extra?: Record<string, unknown>;
}

export interface PushTriggerConfig {
  enabled: boolean;
  branches: string[];
  paths: string[];
  extra?: Record<string, unknown>;
}

export interface PullRequestTriggerConfig {
  enabled: boolean;
  branches: string[];
  extra?: Record<string, unknown>;
}

export interface WorkflowDispatchTriggerConfig {
  enabled: boolean;
  inputs: WorkflowDispatchInput[];
  extra?: Record<string, unknown>;
}

export interface WorkflowTriggers {
  push: PushTriggerConfig;
  pull_request: PullRequestTriggerConfig;
  workflow_dispatch: WorkflowDispatchTriggerConfig;
  schedule: string[];
  extra?: Record<string, unknown>;
}

export interface WorkflowStep {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, string | number | boolean>;
  env?: Record<string, string | number | boolean>;
  extra?: Record<string, unknown>;
}

export interface WorkflowJob {
  id: string;
  name?: string;
  runsOn: string;
  needs: string[];
  steps: WorkflowStep[];
  extra?: Record<string, unknown>;
}

export interface WorkflowModel {
  name: string;
  triggers: WorkflowTriggers;
  jobs: WorkflowJob[];
  extra?: Record<string, unknown>;
}

export interface WorkflowTemplate {
  id: string;
  label: string;
  description: string;
  fileName: string;
  model: WorkflowModel;
}

const TOP_LEVEL_KNOWN_KEYS = new Set(['name', 'on', 'jobs']);
const ON_KNOWN_KEYS = new Set(['push', 'pull_request', 'workflow_dispatch', 'schedule']);
const PUSH_KNOWN_KEYS = new Set(['branches', 'paths']);
const PR_KNOWN_KEYS = new Set(['branches']);
const DISPATCH_KNOWN_KEYS = new Set(['inputs']);
const INPUT_KNOWN_KEYS = new Set(['description', 'required', 'type', 'default', 'options']);
const JOB_KNOWN_KEYS = new Set(['name', 'runs-on', 'needs', 'steps']);
const STEP_KNOWN_KEYS = new Set(['name', 'uses', 'run', 'with', 'env']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).filter((s) => s.length > 0);
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return [value.trim()];
  }
  return [];
}

function pickExtra(
  obj: Record<string, unknown>,
  knownKeys: Set<string>
): Record<string, unknown> | undefined {
  const extra: Record<string, unknown> = {};
  let hasExtra = false;
  for (const [key, val] of Object.entries(obj)) {
    if (!knownKeys.has(key)) {
      extra[key] = val;
      hasExtra = true;
    }
  }
  return hasExtra ? extra : undefined;
}

function toScalarRecord(
  value: unknown
): Record<string, string | number | boolean> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const result: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      result[k] = v;
      count++;
    } else if (v !== undefined && v !== null) {
      result[k] = String(v);
      count++;
    }
  }
  return count > 0 ? result : undefined;
}

export function createEmptyTriggers(): WorkflowTriggers {
  return {
    push: { enabled: false, branches: [], paths: [] },
    pull_request: { enabled: false, branches: [] },
    workflow_dispatch: { enabled: false, inputs: [] },
    schedule: [],
  };
}

export function createEmptyModel(name = 'CI'): WorkflowModel {
  return {
    name,
    triggers: createEmptyTriggers(),
    jobs: [],
  };
}

export function fromYaml(text: string): WorkflowModel {
  let parsed: unknown;
  try {
    parsed = parse(text);
  } catch {
    return createEmptyModel('');
  }

  if (!isRecord(parsed)) {
    return createEmptyModel('');
  }

  const name = typeof parsed.name === 'string' ? parsed.name : '';
  const extra = pickExtra(parsed, TOP_LEVEL_KNOWN_KEYS);
  const triggers = parseTriggers(parsed.on);
  const jobs = parseJobs(parsed.jobs);

  const model: WorkflowModel = {
    name,
    triggers,
    jobs,
  };
  if (extra) {
    model.extra = extra;
  }
  return model;
}

function parseTriggers(rawOn: unknown): WorkflowTriggers {
  const triggers = createEmptyTriggers();

  if (typeof rawOn === 'string') {
    applyTriggerName(triggers, rawOn);
    return triggers;
  }

  if (Array.isArray(rawOn)) {
    for (const entry of rawOn) {
      if (typeof entry === 'string') {
        applyTriggerName(triggers, entry);
      }
    }
    return triggers;
  }

  if (!isRecord(rawOn)) {
    return triggers;
  }

  if (Object.prototype.hasOwnProperty.call(rawOn, 'push')) {
    const pushVal = rawOn.push;
    triggers.push.enabled = true;
    if (isRecord(pushVal)) {
      triggers.push.branches = toStringArray(pushVal.branches);
      triggers.push.paths = toStringArray(pushVal.paths);
      const pushExtra = pickExtra(pushVal, PUSH_KNOWN_KEYS);
      if (pushExtra) {
        triggers.push.extra = pushExtra;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawOn, 'pull_request')) {
    const prVal = rawOn.pull_request;
    triggers.pull_request.enabled = true;
    if (isRecord(prVal)) {
      triggers.pull_request.branches = toStringArray(prVal.branches);
      const prExtra = pickExtra(prVal, PR_KNOWN_KEYS);
      if (prExtra) {
        triggers.pull_request.extra = prExtra;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawOn, 'workflow_dispatch')) {
    const dispatchVal = rawOn.workflow_dispatch;
    triggers.workflow_dispatch.enabled = true;
    if (isRecord(dispatchVal)) {
      if (isRecord(dispatchVal.inputs)) {
        const inputs: WorkflowDispatchInput[] = [];
        for (const [inputName, inputDef] of Object.entries(dispatchVal.inputs)) {
          if (isRecord(inputDef)) {
            const item: WorkflowDispatchInput = {
              name: inputName,
              description: typeof inputDef.description === 'string' ? inputDef.description : undefined,
              required: typeof inputDef.required === 'boolean' ? inputDef.required : undefined,
              type: typeof inputDef.type === 'string' ? inputDef.type : undefined,
              default:
                typeof inputDef.default === 'string' ||
                typeof inputDef.default === 'boolean' ||
                typeof inputDef.default === 'number'
                  ? inputDef.default
                  : undefined,
              options: Array.isArray(inputDef.options)
                ? inputDef.options.map((o) => String(o))
                : undefined,
            };
            const inputExtra = pickExtra(inputDef, INPUT_KNOWN_KEYS);
            if (inputExtra) {
              item.extra = inputExtra;
            }
            inputs.push(item);
          } else {
            inputs.push({ name: inputName });
          }
        }
        triggers.workflow_dispatch.inputs = inputs;
      }
      const dispatchExtra = pickExtra(dispatchVal, DISPATCH_KNOWN_KEYS);
      if (dispatchExtra) {
        triggers.workflow_dispatch.extra = dispatchExtra;
      }
    }
  }

  if (Array.isArray(rawOn.schedule)) {
    triggers.schedule = rawOn.schedule
      .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.cron === 'string')
      .map((item) => String(item.cron));
  }

  const onExtra = pickExtra(rawOn, ON_KNOWN_KEYS);
  if (onExtra) {
    triggers.extra = onExtra;
  }

  return triggers;
}

function applyTriggerName(triggers: WorkflowTriggers, triggerName: string): void {
  if (triggerName === 'push') {
    triggers.push.enabled = true;
  } else if (triggerName === 'pull_request') {
    triggers.pull_request.enabled = true;
  } else if (triggerName === 'workflow_dispatch') {
    triggers.workflow_dispatch.enabled = true;
  } else if (triggerName.length > 0) {
    triggers.extra = triggers.extra ?? {};
    triggers.extra[triggerName] = null;
  }
}

function parseJobs(rawJobs: unknown): WorkflowJob[] {
  if (!isRecord(rawJobs)) {
    return [];
  }

  const jobs: WorkflowJob[] = [];
  for (const [jobId, rawJob] of Object.entries(rawJobs)) {
    if (!isRecord(rawJob)) {
      continue;
    }

    const rawRunsOn = rawJob['runs-on'];
    let runsOn = 'ubuntu-latest';
    if (typeof rawRunsOn === 'string') {
      runsOn = rawRunsOn;
    } else if (Array.isArray(rawRunsOn)) {
      runsOn = rawRunsOn.map((item) => String(item)).join(', ');
    }

    const steps = Array.isArray(rawJob.steps)
      ? rawJob.steps.filter(isRecord).map(parseStep)
      : [];

    const job: WorkflowJob = {
      id: jobId,
      name: typeof rawJob.name === 'string' ? rawJob.name : undefined,
      runsOn,
      needs: toStringArray(rawJob.needs),
      steps,
    };

    const jobExtra = pickExtra(rawJob, JOB_KNOWN_KEYS);
    if (jobExtra) {
      job.extra = jobExtra;
    }
    jobs.push(job);
  }

  return jobs;
}

function parseStep(rawStep: Record<string, unknown>): WorkflowStep {
  const step: WorkflowStep = {};

  if (typeof rawStep.name === 'string') {
    step.name = rawStep.name;
  }
  if (typeof rawStep.uses === 'string') {
    step.uses = rawStep.uses;
  }
  if (typeof rawStep.run === 'string') {
    step.run = rawStep.run;
  }

  const stepWith = toScalarRecord(rawStep.with);
  if (stepWith) {
    step.with = stepWith;
  }

  const stepEnv = toScalarRecord(rawStep.env);
  if (stepEnv) {
    step.env = stepEnv;
  }

  const stepExtra = pickExtra(rawStep, STEP_KNOWN_KEYS);
  if (stepExtra) {
    step.extra = stepExtra;
  }

  return step;
}

export function toYaml(model: WorkflowModel): string {
  const doc: Record<string, unknown> = {};

  if (model.name && model.name.trim().length > 0) {
    doc.name = model.name;
  }

  const onObj = serializeTriggers(model.triggers);
  if (Object.keys(onObj).length > 0) {
    doc.on = onObj;
  }

  if (model.extra) {
    for (const [k, v] of Object.entries(model.extra)) {
      if (!TOP_LEVEL_KNOWN_KEYS.has(k)) {
        doc[k] = v;
      }
    }
  }

  const jobsObj: Record<string, unknown> = {};
  for (const job of model.jobs) {
    const jobId = (job.id || '').trim();
    if (!jobId) {
      continue;
    }
    const serializedJob: Record<string, unknown> = {};
    if (job.name && job.name.trim().length > 0) {
      serializedJob.name = job.name;
    }
    if (job.needs.length === 1) {
      serializedJob.needs = job.needs[0];
    } else if (job.needs.length > 1) {
      serializedJob.needs = [...job.needs];
    }
    serializedJob['runs-on'] = job.runsOn || 'ubuntu-latest';

    if (job.extra) {
      for (const [k, v] of Object.entries(job.extra)) {
        if (!JOB_KNOWN_KEYS.has(k)) {
          serializedJob[k] = v;
        }
      }
    }

    serializedJob.steps = job.steps.map(serializeStep);
    jobsObj[jobId] = serializedJob;
  }

  if (Object.keys(jobsObj).length > 0) {
    doc.jobs = jobsObj;
  }

  return stringify(doc, { lineWidth: 0 });
}

function serializeTriggers(triggers: WorkflowTriggers): Record<string, unknown> {
  const onObj: Record<string, unknown> = {};

  if (triggers.push.enabled) {
    const pushObj: Record<string, unknown> = {};
    if (triggers.push.branches.length > 0) {
      pushObj.branches = [...triggers.push.branches];
    }
    if (triggers.push.paths.length > 0) {
      pushObj.paths = [...triggers.push.paths];
    }
    if (triggers.push.extra) {
      for (const [k, v] of Object.entries(triggers.push.extra)) {
        if (!PUSH_KNOWN_KEYS.has(k)) {
          pushObj[k] = v;
        }
      }
    }
    onObj.push = Object.keys(pushObj).length > 0 ? pushObj : null;
  }

  if (triggers.pull_request.enabled) {
    const prObj: Record<string, unknown> = {};
    if (triggers.pull_request.branches.length > 0) {
      prObj.branches = [...triggers.pull_request.branches];
    }
    if (triggers.pull_request.extra) {
      for (const [k, v] of Object.entries(triggers.pull_request.extra)) {
        if (!PR_KNOWN_KEYS.has(k)) {
          prObj[k] = v;
        }
      }
    }
    onObj.pull_request = Object.keys(prObj).length > 0 ? prObj : null;
  }

  if (triggers.schedule.length > 0) {
    const validCrons = triggers.schedule.map((c) => c.trim()).filter((c) => c.length > 0);
    if (validCrons.length > 0) {
      onObj.schedule = validCrons.map((cron) => ({ cron }));
    }
  }

  if (triggers.workflow_dispatch.enabled) {
    const dispatchObj: Record<string, unknown> = {};
    if (triggers.workflow_dispatch.inputs.length > 0) {
      const inputsObj: Record<string, unknown> = {};
      for (const input of triggers.workflow_dispatch.inputs) {
        const inputName = input.name.trim();
        if (!inputName) {
          continue;
        }
        const def: Record<string, unknown> = {};
        if (input.description !== undefined && input.description !== '') {
          def.description = input.description;
        }
        if (input.required !== undefined) {
          def.required = input.required;
        }
        if (input.type !== undefined && input.type !== '') {
          def.type = input.type;
        }
        if (input.default !== undefined && input.default !== '') {
          def.default = input.default;
        }
        if (input.options && input.options.length > 0) {
          def.options = [...input.options];
        }
        if (input.extra) {
          for (const [k, v] of Object.entries(input.extra)) {
            if (!INPUT_KNOWN_KEYS.has(k)) {
              def[k] = v;
            }
          }
        }
        inputsObj[inputName] = def;
      }
      if (Object.keys(inputsObj).length > 0) {
        dispatchObj.inputs = inputsObj;
      }
    }
    if (triggers.workflow_dispatch.extra) {
      for (const [k, v] of Object.entries(triggers.workflow_dispatch.extra)) {
        if (!DISPATCH_KNOWN_KEYS.has(k)) {
          dispatchObj[k] = v;
        }
      }
    }
    onObj.workflow_dispatch = Object.keys(dispatchObj).length > 0 ? dispatchObj : null;
  }

  if (triggers.extra) {
    for (const [k, v] of Object.entries(triggers.extra)) {
      if (!ON_KNOWN_KEYS.has(k)) {
        onObj[k] = v;
      }
    }
  }

  return onObj;
}

function serializeStep(step: WorkflowStep): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  if (step.name !== undefined && step.name.trim().length > 0) {
    out.name = step.name;
  }

  if (step.extra) {
    for (const [k, v] of Object.entries(step.extra)) {
      if (!STEP_KNOWN_KEYS.has(k)) {
        out[k] = v;
      }
    }
  }

  if (step.uses !== undefined && step.uses.trim().length > 0) {
    out.uses = step.uses;
  } else if (step.run !== undefined && step.run.length > 0) {
    out.run = step.run;
  }

  if (step.with && Object.keys(step.with).length > 0) {
    out.with = { ...step.with };
  }

  if (step.env && Object.keys(step.env).length > 0) {
    out.env = { ...step.env };
  }

  return out;
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'node-ci',
    label: 'Node CI',
    description: 'Install dependencies, lint, test, and build a Node.js project.',
    fileName: 'node-ci.yml',
    model: {
      name: 'Node CI',
      triggers: {
        push: { enabled: true, branches: ['main'], paths: [] },
        pull_request: { enabled: true, branches: ['main'] },
        workflow_dispatch: { enabled: false, inputs: [] },
        schedule: [],
      },
      jobs: [
        {
          id: 'build',
          name: 'Build and Test',
          runsOn: 'ubuntu-latest',
          needs: [],
          steps: [
            { name: 'Checkout repository', uses: 'actions/checkout@v4' },
            {
              name: 'Setup Node.js',
              uses: 'actions/setup-node@v4',
              with: { 'node-version': '20', cache: 'npm' },
            },
            { name: 'Install dependencies', run: 'npm ci' },
            { name: 'Run tests', run: 'npm test' },
            { name: 'Build project', run: 'npm run build' },
          ],
        },
      ],
    },
  },
  {
    id: 'python-ci',
    label: 'Python CI',
    description: 'Set up Python, install dependencies, and run pytest.',
    fileName: 'python-ci.yml',
    model: {
      name: 'Python CI',
      triggers: {
        push: { enabled: true, branches: ['main'], paths: [] },
        pull_request: { enabled: true, branches: ['main'] },
        workflow_dispatch: { enabled: false, inputs: [] },
        schedule: [],
      },
      jobs: [
        {
          id: 'test',
          name: 'Test Python Package',
          runsOn: 'ubuntu-latest',
          needs: [],
          steps: [
            { name: 'Checkout repository', uses: 'actions/checkout@v4' },
            {
              name: 'Setup Python',
              uses: 'actions/setup-python@v5',
              with: { 'python-version': '3.12' },
            },
            {
              name: 'Install dependencies',
              run: 'python -m pip install --upgrade pip\npip install -r requirements.txt',
            },
            { name: 'Run pytest', run: 'pytest' },
          ],
        },
      ],
    },
  },
  {
    id: 'docker-build',
    label: 'Docker build',
    description: 'Build and optionally push a Docker image using Buildx.',
    fileName: 'docker-build.yml',
    model: {
      name: 'Docker Build',
      triggers: {
        push: { enabled: true, branches: ['main'], paths: [] },
        pull_request: { enabled: true, branches: ['main'] },
        workflow_dispatch: { enabled: true, inputs: [] },
        schedule: [],
      },
      jobs: [
        {
          id: 'docker',
          name: 'Build Container Image',
          runsOn: 'ubuntu-latest',
          needs: [],
          steps: [
            { name: 'Checkout repository', uses: 'actions/checkout@v4' },
            { name: 'Set up Docker Buildx', uses: 'docker/setup-buildx-action@v3' },
            {
              name: 'Log in to Container Registry',
              uses: 'docker/login-action@v3',
              with: {
                registry: 'ghcr.io',
                username: '${{ github.actor }}',
                password: '${{ secrets.GITHUB_TOKEN }}',
              },
            },
            {
              name: 'Build image',
              uses: 'docker/build-push-action@v6',
              with: {
                context: '.',
                push: false,
                tags: 'ghcr.io/${{ github.repository }}:latest',
              },
            },
          ],
        },
      ],
    },
  },
  {
    id: 'deploy-pages',
    label: 'Deploy to Pages',
    description: 'Build static assets and deploy them to GitHub Pages.',
    fileName: 'deploy-pages.yml',
    model: {
      name: 'Deploy to Pages',
      triggers: {
        push: { enabled: true, branches: ['main'], paths: [] },
        pull_request: { enabled: false, branches: [] },
        workflow_dispatch: { enabled: true, inputs: [] },
        schedule: [],
      },
      extra: {
        permissions: {
          contents: 'read',
          pages: 'write',
          'id-token': 'write',
        },
        concurrency: {
          group: 'pages',
          'cancel-in-progress': false,
        },
      },
      jobs: [
        {
          id: 'build',
          name: 'Build site',
          runsOn: 'ubuntu-latest',
          needs: [],
          steps: [
            { name: 'Checkout repository', uses: 'actions/checkout@v4' },
            { name: 'Setup Pages', uses: 'actions/configure-pages@v5' },
            { name: 'Build static site', run: 'npm ci && npm run build' },
            {
              name: 'Upload artifact',
              uses: 'actions/upload-pages-artifact@v3',
              with: { path: './dist' },
            },
          ],
        },
        {
          id: 'deploy',
          name: 'Deploy to GitHub Pages',
          runsOn: 'ubuntu-latest',
          needs: ['build'],
          extra: {
            environment: {
              name: 'github-pages',
              url: '${{ steps.deployment.outputs.page_url }}',
            },
          },
          steps: [
            {
              name: 'Deploy to GitHub Pages',
              uses: 'actions/deploy-pages@v4',
              extra: { id: 'deployment' },
            },
          ],
        },
      ],
    },
  },
];
