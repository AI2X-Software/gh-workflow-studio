import * as vscode from 'vscode';
import type { WorkflowFile } from '../../core/types';
import { getWorkspaceRoot } from '../../core/webviewHost';
import { openActionsEditor } from './editor';
import { scanWorkflows } from './scanner';
import { WorkflowTreeItem, WorkflowsTreeProvider } from './tree';
import { WORKFLOW_TEMPLATES } from './yamlModel';

let treeProvider: WorkflowsTreeProvider | undefined;

export function refresh(): void {
  treeProvider?.refresh();
}

interface ResolvedTarget {
  filePath: string;
  kind?: WorkflowFile['kind'];
}

function resolveCommandTarget(arg: unknown): ResolvedTarget | undefined {
  if (!arg) {
    return undefined;
  }
  if (arg instanceof WorkflowTreeItem) {
    return { filePath: arg.workflow.path, kind: arg.workflow.kind };
  }
  if (arg instanceof vscode.Uri) {
    return { filePath: arg.fsPath };
  }
  if (typeof arg === 'string') {
    return { filePath: arg };
  }
  if (typeof arg === 'object') {
    const record = arg as Partial<WorkflowFile> & { workflow?: WorkflowFile; resourceUri?: vscode.Uri };
    if (record.workflow && typeof record.workflow.path === 'string') {
      return { filePath: record.workflow.path, kind: record.workflow.kind };
    }
    if (typeof record.path === 'string') {
      return { filePath: record.path, kind: record.kind };
    }
    if (record.resourceUri instanceof vscode.Uri) {
      return { filePath: record.resourceUri.fsPath };
    }
  }
  return undefined;
}

export function register(context: vscode.ExtensionContext): void {
  treeProvider = new WorkflowsTreeProvider();

  const treeView = vscode.window.createTreeView('workflowStudio.workflows', {
    treeDataProvider: treeProvider,
    showCollapseAll: false,
  });

  const watcher = vscode.workspace.createFileSystemWatcher('**/.github/workflows/*');
  watcher.onDidCreate(() => refresh());
  watcher.onDidChange(() => refresh());
  watcher.onDidDelete(() => refresh());

  const refreshCmd = vscode.commands.registerCommand('workflowStudio.refreshWorkflows', () => {
    refresh();
  });

  const newWorkflowCmd = vscode.commands.registerCommand('workflowStudio.newWorkflow', async () => {
    const items: Array<vscode.QuickPickItem & { templateId?: string }> = [
      ...WORKFLOW_TEMPLATES.map((tpl) => ({
        label: tpl.label,
        description: tpl.fileName,
        detail: tpl.description,
        templateId: tpl.id,
      })),
      {
        label: 'Blank Workflow',
        description: 'ci.yml',
        detail: 'Start with an empty GitHub Actions workflow.',
        templateId: undefined,
      },
    ];

    const picked = await vscode.window.showQuickPick(items, {
      title: 'New GitHub Actions Workflow',
      placeHolder: 'Choose a workflow template',
    });

    if (!picked) {
      return;
    }

    await openActionsEditor({
      extensionUri: context.extensionUri,
      templateId: picked.templateId,
      onSaved: refresh,
    });
  });

  const openEditorCmd = vscode.commands.registerCommand(
    'workflowStudio.openEditor',
    async (arg?: unknown) => {
      let target = resolveCommandTarget(arg);

      if (!target) {
        const repoRoot = getWorkspaceRoot();
        if (!repoRoot) {
          void vscode.window.showWarningMessage('Open a workspace folder to edit workflows.');
          return;
        }
        const workflows = await scanWorkflows(repoRoot);
        if (workflows.length === 0) {
          const choice = await vscode.window.showInformationMessage(
            'No workflows found in .github/workflows. Create a new workflow?',
            'New Workflow'
          );
          if (choice === 'New Workflow') {
            await vscode.commands.executeCommand('workflowStudio.newWorkflow');
          }
          return;
        }

        const picked = await vscode.window.showQuickPick(
          workflows.map((wf) => ({
            label: wf.name || wf.fileName,
            description: `${wf.kind === 'agentic' ? 'Agentic' : 'Actions'} • ${wf.relativePath}`,
            workflow: wf,
          })),
          {
            title: 'Open Workflow Editor',
            placeHolder: 'Select a workflow to edit',
          }
        );

        if (!picked) {
          return;
        }
        target = { filePath: picked.workflow.path, kind: picked.workflow.kind };
      }

      const isAgentic =
        target.kind === 'agentic' || target.filePath.toLowerCase().endsWith('.md');

      if (isAgentic) {
        const registeredCommands = await vscode.commands.getCommands(true);
        if (registeredCommands.includes('workflowStudio.openAgenticEditor')) {
          await vscode.commands.executeCommand(
            'workflowStudio.openAgenticEditor',
            target.filePath
          );
        } else {
          const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(target.filePath));
          await vscode.window.showTextDocument(doc);
        }
        return;
      }

      await openActionsEditor({
        extensionUri: context.extensionUri,
        filePath: target.filePath,
        onSaved: refresh,
      });
    }
  );

  context.subscriptions.push(
    treeProvider,
    treeView,
    watcher,
    refreshCmd,
    newWorkflowCmd,
    openEditorCmd
  );
}
