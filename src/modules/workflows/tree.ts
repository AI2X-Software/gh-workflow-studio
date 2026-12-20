import * as vscode from 'vscode';
import type { WorkflowFile } from '../../core/types';
import { getWorkspaceRoot } from '../../core/webviewHost';
import { scanWorkflows } from './scanner';

export class WorkflowTreeItem extends vscode.TreeItem {
  constructor(public readonly workflow: WorkflowFile) {
    super(workflow.name || workflow.fileName, vscode.TreeItemCollapsibleState.None);

    const isAgentic = workflow.kind === 'agentic';
    this.contextValue = isAgentic ? 'agenticWorkflow' : 'actionsWorkflow';
    this.resourceUri = vscode.Uri.file(workflow.path);

    const triggersLabel =
      workflow.triggers.length > 0 ? workflow.triggers.join(', ') : 'manual';

    if (isAgentic) {
      const lockBadge = workflow.lockStatus?.compiled ? 'compiled' : 'needs compile';
      this.description = `Agentic • ${lockBadge}`;
      this.iconPath = new vscode.ThemeIcon('sparkle');
    } else {
      this.description = `Actions • ${triggersLabel}`;
      this.iconPath = new vscode.ThemeIcon('play-circle');
    }

    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${escapeMarkdown(workflow.name)}** (\`${escapeMarkdown(workflow.relativePath)}\`)\n\n`);
    md.appendMarkdown(`- **Type:** ${isAgentic ? 'Agentic Workflow (gh-aw)' : 'GitHub Actions'}\n`);
    md.appendMarkdown(`- **Triggers:** ${workflow.triggers.length > 0 ? workflow.triggers.map(escapeMarkdown).join(', ') : '_none_'}\n`);
    if (!isAgentic && workflow.jobs && workflow.jobs.length > 0) {
      md.appendMarkdown(`- **Jobs:** ${workflow.jobs.map(escapeMarkdown).join(', ')}\n`);
    }
    if (isAgentic) {
      md.appendMarkdown(
        `- **Lock file:** ${workflow.lockStatus?.compiled ? 'Compiled' : 'Not compiled'}\n`
      );
    }
    if (workflow.secretRefs && workflow.secretRefs.length > 0) {
      md.appendMarkdown(`- **Secrets:** ${workflow.secretRefs.map(escapeMarkdown).join(', ')}\n`);
    }
    this.tooltip = md;

    this.command = {
      command: 'workflowStudio.openEditor',
      title: 'Open Visual Editor',
      arguments: [workflow],
    };
  }
}

function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}[\]()#+\-.!]/g, '\\$&');
}

export class WorkflowsTreeProvider implements vscode.TreeDataProvider<WorkflowTreeItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<WorkflowTreeItem | undefined | void>();
  readonly onDidChangeTreeData: vscode.Event<WorkflowTreeItem | undefined | void> =
    this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: WorkflowTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: WorkflowTreeItem): Promise<WorkflowTreeItem[]> {
    if (element) {
      return [];
    }

    const repoRoot = getWorkspaceRoot();
    if (!repoRoot) {
      return [];
    }

    const workflows = await scanWorkflows(repoRoot);
    return workflows.map((wf) => new WorkflowTreeItem(wf));
  }

  dispose(): void {
    this._onDidChangeTreeData.dispose();
  }
}
