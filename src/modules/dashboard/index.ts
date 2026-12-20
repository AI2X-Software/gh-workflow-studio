import * as vscode from 'vscode';
import { run } from '../../core/exec';
import { getToolStatus } from '../../core/gh';
import type { WebviewMessage, WorkflowFile, WorkflowRun } from '../../core/types';
import { createWebviewPanel, getWorkspaceRoot } from '../../core/webviewHost';
import { scanWorkflows } from '../workflows/scanner';
import {
  computeRunStats,
  computeWorkflowStats,
  parseDashboardRuns,
  type DashboardState,
} from './logic';

const ALLOWED_COMMANDS = new Set<string>([
  'workflowStudio.openWizard',
  'workflowStudio.wizardCI',
  'workflowStudio.wizardCD',
  'workflowStudio.wizardAgentic',
  'workflowStudio.wizardProtection',
  'workflowStudio.wizardSecrets',
  'workflowStudio.newWorkflow',
  'workflowStudio.newAgenticWorkflow',
  'workflowStudio.agenticStatus',
  'workflowStudio.compileAgentic',
  'workflowStudio.manageSecrets',
  'workflowStudio.manageRulesets',
  'workflowStudio.openSettings',
  'workflowStudio.runWorkflow',
  'workflowStudio.refresh',
  'workflowStudio.openDashboard',
]);

let currentPanel: vscode.WebviewPanel | undefined;

async function safeScanWorkflows(cwd: string | undefined): Promise<WorkflowFile[]> {
  if (!cwd) {
    return [];
  }
  try {
    return await scanWorkflows(cwd);
  } catch {
    return [];
  }
}

async function fetchRecentRuns(
  cwd: string | undefined,
  ghInstalled: boolean,
  authenticated: boolean,
  repoSlug?: string
): Promise<{ runs: WorkflowRun[]; message?: string }> {
  if (!ghInstalled) {
    return {
      runs: [],
      message: 'GitHub CLI (gh) is not installed. Install gh to view recent workflow runs.',
    };
  }
  if (!authenticated) {
    return {
      runs: [],
      message: 'GitHub CLI is not authenticated. Run "gh auth login" to view recent workflow runs.',
    };
  }
  if (!cwd) {
    return {
      runs: [],
      message: 'Open a workspace folder with a GitHub repository to view recent workflow runs.',
    };
  }
  if (!repoSlug) {
    return {
      runs: [],
      message: 'No GitHub repository detected in the current workspace.',
    };
  }

  try {
    const res = await run(
      'gh',
      [
        'run',
        'list',
        '--json',
        'databaseId,name,status,conclusion,headBranch,createdAt,workflowName,url',
        '--limit',
        '10',
      ],
      cwd
    );
    if (res.code !== 0) {
      const detail = res.stderr.trim();
      return {
        runs: [],
        message: detail || 'Unable to load workflow runs from GitHub.',
      };
    }
    const runs = parseDashboardRuns(res.stdout);
    return { runs };
  } catch {
    return {
      runs: [],
      message: 'Unable to load workflow runs from GitHub.',
    };
  }
}

async function collectDashboardState(): Promise<DashboardState> {
  const cwd = getWorkspaceRoot();
  const [toolStatus, workflows] = await Promise.all([
    getToolStatus(cwd),
    safeScanWorkflows(cwd),
  ]);

  const { runs, message } = await fetchRecentRuns(
    cwd,
    toolStatus.ghInstalled,
    toolStatus.authenticated,
    toolStatus.repoSlug
  );

  return {
    toolStatus,
    workflowStats: computeWorkflowStats(workflows),
    workflows,
    runStats: computeRunStats(runs),
    runs,
    runsMessage: message,
    workspacePresent: Boolean(cwd),
    refreshedAt: new Date().toISOString(),
  };
}

async function postDashboardState(panel: vscode.WebviewPanel): Promise<void> {
  const state = await collectDashboardState();
  if (currentPanel !== panel) {
    return;
  }
  await panel.webview.postMessage({
    type: 'dashboard:state',
    payload: state,
  });
}

async function handleWebviewMessage(
  msg: WebviewMessage,
  panel: vscode.WebviewPanel
): Promise<void> {
  switch (msg.type) {
    case 'ready':
    case 'refresh': {
      await postDashboardState(panel);
      break;
    }
    case 'execCommand': {
      const commandId =
        typeof msg.payload === 'string' ? msg.payload : undefined;
      if (!commandId || !ALLOWED_COMMANDS.has(commandId)) {
        return;
      }
      await vscode.commands.executeCommand(commandId);
      break;
    }
    case 'copyText': {
      const text = typeof msg.payload === 'string' ? msg.payload : undefined;
      if (!text) {
        return;
      }
      await vscode.env.clipboard.writeText(text);
      void vscode.window.showInformationMessage(`Copied to clipboard: ${text}`);
      break;
    }
    default:
      break;
  }
}

export function register(context: vscode.ExtensionContext): void {
  const disposable = vscode.commands.registerCommand(
    'workflowStudio.openDashboard',
    () => {
      if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.One);
        void postDashboardState(currentPanel);
        return;
      }

      const panel = createWebviewPanel({
        extensionUri: context.extensionUri,
        viewType: 'workflowStudio.dashboard',
        title: 'Workflow Studio Dashboard',
        view: 'dashboard',
        column: vscode.ViewColumn.One,
        onMessage: handleWebviewMessage,
      });

      currentPanel = panel;
      panel.onDidDispose(
        () => {
          if (currentPanel === panel) {
            currentPanel = undefined;
          }
        },
        undefined,
        context.subscriptions
      );
    }
  );

  context.subscriptions.push(disposable);
}
