import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { parse as parseYaml } from 'yaml';
import { run } from '../../core/exec';
import { authStatus, ghAvailable } from '../../core/gh';
import type { WebviewMessage, WorkflowRun } from '../../core/types';
import { createWebviewPanel, getWorkspaceRoot } from '../../core/webviewHost';
import {
  buildWorkflowRunArgs,
  extractDispatchInputs,
  formatRunStatusLabel,
  isRunActive,
  type DispatchInput,
} from './logic';
import { getLatestRuns, RunsTreeDataProvider, RunTreeItem } from './tree';

export { getLatestRuns };

const LOGS_CHANNEL_NAME = 'GitHub Workflow Studio Logs';

interface RunDispatchInitPayload {
  fileName: string;
  relativePath: string;
  workflowName: string;
  defaultRef: string;
  hasDispatch: boolean;
  inputs: DispatchInput[];
}

interface RunWorkflowRequestPayload {
  fileName?: string;
  ref?: string;
  inputs?: Record<string, string>;
}

let treeProvider: RunsTreeDataProvider | undefined;
let logsChannel: vscode.OutputChannel | undefined;
const pendingRefreshTimers = new Set<ReturnType<typeof setTimeout>>();

export function refresh(): void {
  treeProvider?.refresh();
}

export function register(context: vscode.ExtensionContext): void {
  treeProvider = new RunsTreeDataProvider();
  const treeView = vscode.window.createTreeView('workflowStudio.runs', {
    treeDataProvider: treeProvider,
    showCollapseAll: false,
  });

  context.subscriptions.push(
    treeProvider,
    treeView,
    {
      dispose: () => {
        for (const timer of pendingRefreshTimers) {
          clearTimeout(timer);
        }
        pendingRefreshTimers.clear();
        treeProvider = undefined;
      },
    },
    vscode.commands.registerCommand('workflowStudio.runWorkflow', (arg?: unknown) =>
      handleRunWorkflow(context, arg)
    ),
    vscode.commands.registerCommand('workflowStudio.viewLogs', (arg?: unknown) =>
      handleViewLogs(arg)
    ),
    vscode.commands.registerCommand('workflowStudio.rerunWorkflow', (arg?: unknown) =>
      handleRerunWorkflow(arg)
    ),
    vscode.commands.registerCommand('workflowStudio.cancelRun', (arg?: unknown) =>
      handleCancelRun(arg)
    )
  );
}

function getLogsChannel(): vscode.OutputChannel {
  if (!logsChannel) {
    logsChannel = vscode.window.createOutputChannel(LOGS_CHANNEL_NAME);
  }
  return logsChannel;
}

function scheduleDelayedRefresh(delayMs = 2000): void {
  const timer = setTimeout(() => {
    pendingRefreshTimers.delete(timer);
    refresh();
  }, delayMs);
  pendingRefreshTimers.add(timer);
}

async function handleRunWorkflow(
  context: vscode.ExtensionContext,
  arg?: unknown
): Promise<void> {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace folder to run a workflow.');
    return;
  }

  const workflowPath = await resolveWorkflowPath(arg, root);
  if (!workflowPath) {
    return;
  }

  let yamlText: string;
  try {
    yamlText = await fs.readFile(workflowPath, 'utf8');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showErrorMessage(`Failed to read workflow file: ${message}`);
    return;
  }

  const fileName = path.basename(workflowPath);
  const relativePath = path.relative(root, workflowPath).replace(/\\/g, '/');
  const dispatchSpec = extractDispatchInputs(yamlText);
  const workflowName = readWorkflowName(yamlText, fileName);
  const defaultRef = await detectDefaultRef(root);

  const initPayload: RunDispatchInitPayload = {
    fileName,
    relativePath,
    workflowName,
    defaultRef,
    hasDispatch: dispatchSpec.hasDispatch,
    inputs: dispatchSpec.inputs,
  };

  createWebviewPanel({
    extensionUri: context.extensionUri,
    viewType: 'workflowStudio.runDispatcher',
    title: `Run Workflow: ${fileName}`,
    view: 'runs',
    onMessage: async (msg: WebviewMessage, panel: vscode.WebviewPanel) => {
      if (msg.type === 'ready') {
        await panel.webview.postMessage({ type: 'init', payload: initPayload });
        return;
      }

      if (msg.type === 'runWorkflow') {
        const req = (msg.payload ?? {}) as RunWorkflowRequestPayload;
        const targetFile =
          typeof req.fileName === 'string' && req.fileName.trim()
            ? req.fileName.trim()
            : fileName;
        const ref = typeof req.ref === 'string' ? req.ref.trim() : '';
        const inputs = normalizeInputMap(req.inputs);
        const args = buildWorkflowRunArgs(targetFile, ref, inputs);
        const commandText = `gh ${args.join(' ')}`;

        const gh = await ghAvailable();
        if (!gh.ok) {
          await panel.webview.postMessage({
            type: 'runResult',
            payload: {
              ok: false,
              command: commandText,
              stdout: '',
              stderr: 'GitHub CLI (gh) is not installed or not available on PATH.',
              code: 1,
            },
          });
          return;
        }

        const auth = await authStatus();
        if (!auth.ok) {
          await panel.webview.postMessage({
            type: 'runResult',
            payload: {
              ok: false,
              command: commandText,
              stdout: '',
              stderr: 'GitHub CLI is not authenticated. Run "gh auth login" first.',
              code: 1,
            },
          });
          return;
        }

        const res = await run('gh', args, root);
        await panel.webview.postMessage({
          type: 'runResult',
          payload: {
            ok: res.code === 0,
            command: commandText,
            stdout: res.stdout,
            stderr: res.stderr,
            code: res.code,
          },
        });

        if (res.code === 0) {
          refresh();
          scheduleDelayedRefresh(2000);
        }
      }
    },
  });
}

async function handleViewLogs(arg?: unknown): Promise<void> {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace folder to view run logs.');
    return;
  }

  const runId = await resolveRunId(arg, root, { activeOnly: false, placeHolder: 'Select a workflow run to view logs' });
  if (!runId) {
    return;
  }

  const res = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Fetching logs for run #${runId}...`,
      cancellable: false,
    },
    () => run('gh', ['run', 'view', String(runId), '--log'], root)
  );

  const channel = getLogsChannel();
  channel.clear();
  channel.appendLine(`=== Workflow Run #${runId} Logs ===`);
  channel.appendLine('');

  if (res.code !== 0) {
    const errText = res.stderr || res.stdout || 'Failed to fetch run logs.';
    channel.appendLine(errText);
    channel.show(true);
    void vscode.window.showErrorMessage(`Failed to load logs for run #${runId}: ${errText}`);
    return;
  }

  channel.appendLine(res.stdout || '(No log output)');
  channel.show(true);
}

async function handleRerunWorkflow(arg?: unknown): Promise<void> {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace folder to rerun a workflow.');
    return;
  }

  const runId = await resolveRunId(arg, root, { activeOnly: false, placeHolder: 'Select a workflow run to rerun' });
  if (!runId) {
    return;
  }

  const choice = await vscode.window.showQuickPick(
    [
      {
        label: 'Rerun failed jobs only',
        description: `gh run rerun ${runId} --failed`,
        failedOnly: true,
      },
      {
        label: 'Rerun all jobs',
        description: `gh run rerun ${runId}`,
        failedOnly: false,
      },
    ],
    {
      title: `Rerun Workflow Run #${runId}`,
      placeHolder: 'Choose how to rerun this workflow',
    }
  );

  if (!choice) {
    return;
  }

  const args = choice.failedOnly
    ? ['run', 'rerun', String(runId), '--failed']
    : ['run', 'rerun', String(runId)];

  const res = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Rerunning workflow run #${runId}...`,
      cancellable: false,
    },
    () => run('gh', args, root)
  );

  if (res.code !== 0) {
    void vscode.window.showErrorMessage(
      `Failed to rerun #${runId}: ${res.stderr || res.stdout || 'Unknown error'}`
    );
    return;
  }

  void vscode.window.showInformationMessage(`Triggered rerun for workflow run #${runId}.`);
  refresh();
  scheduleDelayedRefresh(1500);
}

async function handleCancelRun(arg?: unknown): Promise<void> {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace folder to cancel a workflow run.');
    return;
  }

  const runId = await resolveRunId(arg, root, { activeOnly: true, placeHolder: 'Select an active workflow run to cancel' });
  if (!runId) {
    return;
  }

  const confirmation = await vscode.window.showWarningMessage(
    `Cancel workflow run #${runId}?`,
    { modal: true },
    'Cancel Run'
  );
  if (confirmation !== 'Cancel Run') {
    return;
  }

  const res = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Cancelling workflow run #${runId}...`,
      cancellable: false,
    },
    () => run('gh', ['run', 'cancel', String(runId)], root)
  );

  if (res.code !== 0) {
    void vscode.window.showErrorMessage(
      `Failed to cancel #${runId}: ${res.stderr || res.stdout || 'Unknown error'}`
    );
    return;
  }

  void vscode.window.showInformationMessage(`Cancelled workflow run #${runId}.`);
  refresh();
  scheduleDelayedRefresh(1500);
}

async function resolveWorkflowPath(arg: unknown, root: string): Promise<string | undefined> {
  const directPath = extractPathFromArg(arg, root);
  if (directPath) {
    return directPath;
  }

  const workflowsDir = path.join(root, '.github', 'workflows');
  let entries: string[] = [];
  try {
    const dirEntries = await fs.readdir(workflowsDir, { withFileTypes: true });
    entries = dirEntries
      .filter((entry) => entry.isFile() && /\.(ya?ml)$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    entries = [];
  }

  if (entries.length === 0) {
    void vscode.window.showWarningMessage(
      'No workflow YAML files found in .github/workflows.'
    );
    return undefined;
  }

  const picked = await vscode.window.showQuickPick(
    entries.map((name) => ({
      label: name,
      description: `.github/workflows/${name}`,
      filePath: path.join(workflowsDir, name),
    })),
    {
      title: 'Run GitHub Actions Workflow',
      placeHolder: 'Select a workflow file to dispatch',
    }
  );

  return picked?.filePath;
}

function extractPathFromArg(arg: unknown, root: string): string | undefined {
  if (!arg) {
    return undefined;
  }

  if (arg instanceof vscode.Uri) {
    return arg.fsPath;
  }

  if (typeof arg === 'string') {
    return path.isAbsolute(arg) ? arg : path.resolve(root, arg);
  }

  if (typeof arg === 'object') {
    const obj = arg as Record<string, unknown>;
    const candidateObjects = [obj.workflow, obj.file, obj.workflowFile, obj];
    for (const candidate of candidateObjects) {
      if (!candidate || typeof candidate !== 'object') {
        continue;
      }
      const record = candidate as Record<string, unknown>;
      if (typeof record.path === 'string' && record.path.trim()) {
        return path.isAbsolute(record.path)
          ? record.path
          : path.resolve(root, record.path);
      }
      if (typeof record.filePath === 'string' && record.filePath.trim()) {
        return path.isAbsolute(record.filePath)
          ? record.filePath
          : path.resolve(root, record.filePath);
      }
      if (typeof record.fileName === 'string' && record.fileName.trim()) {
        return path.join(root, '.github', 'workflows', record.fileName.trim());
      }
    }

    if (obj.resourceUri instanceof vscode.Uri) {
      return obj.resourceUri.fsPath;
    }
  }

  return undefined;
}

async function resolveRunId(
  arg: unknown,
  root: string,
  options: { activeOnly: boolean; placeHolder: string }
): Promise<number | undefined> {
  const direct = extractRunId(arg);
  if (direct) {
    return direct;
  }

  const runs = await getLatestRuns(root, 30);
  const filtered = options.activeOnly ? runs.filter(isRunActive) : runs;

  if (filtered.length === 0) {
    void vscode.window.showInformationMessage(
      options.activeOnly
        ? 'No active workflow runs found.'
        : 'No workflow runs found.'
    );
    return undefined;
  }

  const picked = await vscode.window.showQuickPick(
    filtered.map((item: WorkflowRun) => ({
      label: `#${item.databaseId} · ${item.name || item.workflowName || 'Workflow Run'}`,
      description: `${formatRunStatusLabel(item)} · ${item.headBranch || 'unknown'}`,
      detail: item.workflowName || undefined,
      runId: item.databaseId,
    })),
    {
      placeHolder: options.placeHolder,
    }
  );

  return picked?.runId;
}

function extractRunId(arg: unknown): number | undefined {
  if (arg instanceof RunTreeItem) {
    return arg.run.databaseId;
  }

  if (typeof arg === 'number' && Number.isFinite(arg) && arg > 0) {
    return arg;
  }

  if (typeof arg === 'string' && /^\d+$/.test(arg.trim())) {
    return Number(arg.trim());
  }

  if (arg && typeof arg === 'object') {
    const record = arg as Record<string, unknown>;
    if (record.run && typeof record.run === 'object') {
      const id = Number((record.run as Record<string, unknown>).databaseId);
      if (Number.isFinite(id) && id > 0) {
        return id;
      }
    }
    if (record.databaseId !== undefined) {
      const id = Number(record.databaseId);
      if (Number.isFinite(id) && id > 0) {
        return id;
      }
    }
    if (record.runId !== undefined) {
      const id = Number(record.runId);
      if (Number.isFinite(id) && id > 0) {
        return id;
      }
    }
  }

  return undefined;
}

function readWorkflowName(yamlText: string, fallback: string): string {
  try {
    const doc = parseYaml(yamlText) as Record<string, unknown> | null;
    if (doc && typeof doc.name === 'string' && doc.name.trim()) {
      return doc.name.trim();
    }
  } catch {
    // Fall back to filename
  }
  return fallback;
}

async function detectDefaultRef(root: string): Promise<string> {
  const res = await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], root);
  if (res.code === 0) {
    const branch = res.stdout.trim();
    if (branch && branch !== 'HEAD') {
      return branch;
    }
  }
  return 'main';
}

function normalizeInputMap(raw: Record<string, string> | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') {
    return result;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined && v !== null) {
      result[k] = String(v);
    }
  }
  return result;
}
