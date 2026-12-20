import * as vscode from 'vscode';
import { run } from '../../core/exec';
import { authStatus, ghAvailable } from '../../core/gh';
import type { WorkflowRun } from '../../core/types';
import { getWorkspaceRoot } from '../../core/webviewHost';
import { formatRunStatusLabel, hasActiveRuns, isRunActive, parseRunsList } from './logic';

const RUN_JSON_FIELDS =
  'databaseId,name,status,conclusion,headBranch,createdAt,workflowName,url';
const AUTO_REFRESH_INTERVAL_MS = 15_000;

export class RunTreeItem extends vscode.TreeItem {
  public readonly run: WorkflowRun;

  constructor(workflowRun: WorkflowRun) {
    const title = workflowRun.name || workflowRun.workflowName || `Run #${workflowRun.databaseId}`;
    super(title, vscode.TreeItemCollapsibleState.None);

    this.run = workflowRun;
    const statusLabel = formatRunStatusLabel(workflowRun);
    const branchPart = workflowRun.headBranch ? ` · ${workflowRun.headBranch}` : '';
    this.description = `${statusLabel}${branchPart} · #${workflowRun.databaseId}`;
    this.contextValue = isRunActive(workflowRun) ? 'workflowRunActive' : 'workflowRun';
    this.iconPath = getRunIcon(workflowRun);

    const tooltipLines = [
      `Workflow: ${workflowRun.workflowName || title}`,
      `Run: #${workflowRun.databaseId}`,
      `Status: ${statusLabel}`,
      `Branch: ${workflowRun.headBranch || 'unknown'}`,
    ];
    if (workflowRun.createdAt) {
      tooltipLines.push(`Created: ${workflowRun.createdAt}`);
    }
    if (workflowRun.url) {
      tooltipLines.push(`URL: ${workflowRun.url}`);
    }
    this.tooltip = tooltipLines.join('\n');
  }
}

class StatusMessageTreeItem extends vscode.TreeItem {
  constructor(label: string, iconId: string, tooltip?: string) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.contextValue = 'workflowRunMessage';
    this.iconPath = new vscode.ThemeIcon(iconId);
    if (tooltip) {
      this.tooltip = tooltip;
    }
  }
}

/**
 * Fetches the latest workflow runs for a repository using `gh run list`.
 */
export async function getLatestRuns(cwd: string, limit = 10): Promise<WorkflowRun[]> {
  try {
    const res = await run(
      'gh',
      ['run', 'list', '--json', RUN_JSON_FIELDS, '--limit', String(limit)],
      cwd
    );
    if (res.code !== 0) {
      return [];
    }
    return parseRunsList(res.stdout);
  } catch {
    return [];
  }
}

export class RunsTreeDataProvider
  implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    vscode.TreeItem | undefined | void
  >();
  public readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private refreshTimer: ReturnType<typeof setInterval> | undefined;
  private disposed = false;

  public refresh(): void {
    if (this.disposed) {
      return;
    }
    this._onDidChangeTreeData.fire();
  }

  public getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  public async getChildren(element?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
    if (element || this.disposed) {
      return [];
    }

    const cwd = getWorkspaceRoot();
    if (!cwd) {
      this.stopAutoRefresh();
      return [
        new StatusMessageTreeItem(
          'Open a workspace folder to view runs',
          'folder-opened'
        ),
      ];
    }

    try {
      const gh = await ghAvailable();
      if (!gh.ok) {
        this.stopAutoRefresh();
        return [
          new StatusMessageTreeItem(
            'GitHub CLI (gh) not found',
            'warning',
            'Install GitHub CLI (gh) and ensure it is on your PATH.'
          ),
        ];
      }

      const auth = await authStatus();
      if (!auth.ok) {
        this.stopAutoRefresh();
        return [
          new StatusMessageTreeItem(
            'Sign in with "gh auth login" to view runs',
            'account',
            auth.summary
          ),
        ];
      }

      const res = await run(
        'gh',
        ['run', 'list', '--json', RUN_JSON_FIELDS, '--limit', '30'],
        cwd
      );

      if (res.code !== 0) {
        this.stopAutoRefresh();
        return [
          new StatusMessageTreeItem(
            'Unable to load workflow runs',
            'error',
            res.stderr || 'gh run list failed'
          ),
        ];
      }

      const runs = parseRunsList(res.stdout);
      this.syncAutoRefresh(runs);

      if (runs.length === 0) {
        return [new StatusMessageTreeItem('No workflow runs found', 'info')];
      }

      return runs.map((item) => new RunTreeItem(item));
    } catch (err) {
      this.stopAutoRefresh();
      const message = err instanceof Error ? err.message : String(err);
      return [new StatusMessageTreeItem('Unable to load workflow runs', 'error', message)];
    }
  }

  private syncAutoRefresh(runs: WorkflowRun[]): void {
    if (this.disposed) {
      this.stopAutoRefresh();
      return;
    }

    if (hasActiveRuns(runs)) {
      if (!this.refreshTimer) {
        this.refreshTimer = setInterval(() => {
          this.refresh();
        }, AUTO_REFRESH_INTERVAL_MS);
      }
    } else {
      this.stopAutoRefresh();
    }
  }

  private stopAutoRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = undefined;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopAutoRefresh();
    this._onDidChangeTreeData.dispose();
  }
}

function getRunIcon(workflowRun: WorkflowRun): vscode.ThemeIcon {
  const status = (workflowRun.status ?? '').trim().toLowerCase();
  const conclusion = (workflowRun.conclusion ?? '').trim().toLowerCase();

  if (status === 'queued') {
    return new vscode.ThemeIcon('clock', new vscode.ThemeColor('charts.yellow'));
  }

  if (isRunActive(workflowRun)) {
    return new vscode.ThemeIcon('sync~spin', new vscode.ThemeColor('charts.yellow'));
  }

  switch (conclusion) {
    case 'success':
      return new vscode.ThemeIcon('pass', new vscode.ThemeColor('testing.iconPassed'));
    case 'failure':
    case 'timed_out':
    case 'startup_failure':
      return new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
    case 'cancelled':
    case 'skipped':
      return new vscode.ThemeIcon('circle-slash', new vscode.ThemeColor('disabledForeground'));
    default:
      return new vscode.ThemeIcon('circle-outline');
  }
}
