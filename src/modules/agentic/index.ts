import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { LockStatus, WorkflowFile } from '../../core/types';
import { getWorkspaceRoot } from '../../core/webviewHost';
import { AGENTIC_TEMPLATES, parseAgentic } from './agenticModel';
import {
  auditAgenticRun,
  compileAgentic,
  ensureGhAwOrHint,
  getAgenticLogs,
  getAgenticStatus,
} from './cli';
import { openAgenticEditor, showAgenticCommandOutput } from './editor';

interface DiscoveredAgenticFile {
  filePath: string;
  fileName: string;
  slug: string;
  displayName: string;
}

function isWorkflowFileLike(value: unknown): value is WorkflowFile {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as WorkflowFile).path === 'string' &&
    typeof (value as WorkflowFile).fileName === 'string'
  );
}

function extractTargetPath(arg: unknown): string | undefined {
  if (!arg) {
    return undefined;
  }
  if (typeof arg === 'string') {
    return arg;
  }
  if (arg instanceof vscode.Uri) {
    return arg.fsPath;
  }
  if (isWorkflowFileLike(arg)) {
    return arg.path;
  }
  if (typeof arg === 'object') {
    const obj = arg as Record<string, unknown>;
    if (isWorkflowFileLike(obj.workflow)) {
      return obj.workflow.path;
    }
    if (isWorkflowFileLike(obj.workflowFile)) {
      return obj.workflowFile.path;
    }
    if (obj.resourceUri instanceof vscode.Uri) {
      return obj.resourceUri.fsPath;
    }
    if (typeof obj.filePath === 'string') {
      return obj.filePath;
    }
    if (typeof obj.path === 'string') {
      return obj.path;
    }
  }
  return undefined;
}

async function discoverAgenticMarkdownFiles(cwd: string): Promise<DiscoveredAgenticFile[]> {
  const dir = path.join(cwd, '.github', 'workflows');
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return [];
  }

  const mdFiles = entries.filter((name) => name.toLowerCase().endsWith('.md')).sort();
  const discovered: DiscoveredAgenticFile[] = [];

  for (const fileName of mdFiles) {
    const filePath = path.join(dir, fileName);
    const slug = fileName.replace(/\.md$/i, '');
    let displayName = slug;
    try {
      const content = await fs.readFile(filePath, 'utf8');
      const parsed = parseAgentic(content);
      if (parsed.name) {
        displayName = parsed.name;
      }
    } catch {
      // Ignore read errors and fall back to slug
    }
    discovered.push({ filePath, fileName, slug, displayName });
  }

  return discovered;
}

async function pickAgenticWorkflowSlug(
  cwd: string,
  placeHolder: string,
  allowAllOption: boolean
): Promise<{ cancelled: boolean; slug?: string }> {
  const files = await discoverAgenticMarkdownFiles(cwd);
  if (files.length === 0) {
    if (allowAllOption) {
      return { cancelled: false, slug: undefined };
    }
    void vscode.window.showInformationMessage(
      'No agentic workflow (.md) files found in .github/workflows.'
    );
    return { cancelled: true };
  }

  interface WorkflowPickItem extends vscode.QuickPickItem {
    slug?: string;
  }

  const items: WorkflowPickItem[] = [];
  if (allowAllOption) {
    items.push({
      label: '$(layers) All Agentic Workflows',
      description: 'Run against every .md workflow in .github/workflows',
      slug: undefined,
    });
  }

  for (const file of files) {
    items.push({
      label: file.displayName,
      description: file.fileName,
      detail: `.github/workflows/${file.fileName}`,
      slug: file.slug,
    });
  }

  const picked = await vscode.window.showQuickPick(items, { placeHolder });
  if (!picked) {
    return { cancelled: true };
  }
  return { cancelled: false, slug: picked.slug };
}

/**
 * Helper exported for other modules (e.g. Workflows TreeView) to inspect lock/compile status.
 */
export async function getAgenticStatusMap(cwd: string): Promise<Record<string, LockStatus>> {
  try {
    const res = await getAgenticStatus(cwd);
    return res.statuses;
  } catch {
    return {};
  }
}

export function register(context: vscode.ExtensionContext): void {
  const newWorkflowCmd = vscode.commands.registerCommand(
    'workflowStudio.newAgenticWorkflow',
    async () => {
      interface TemplatePickItem extends vscode.QuickPickItem {
        templateId: string;
      }
      const items: TemplatePickItem[] = AGENTIC_TEMPLATES.map((tpl) => ({
        label: `$(sparkle) ${tpl.label}`,
        description: tpl.fileName,
        detail: tpl.summary,
        templateId: tpl.id,
      }));

      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: 'Choose a starter template for your new Agentic Workflow',
      });
      if (!picked) {
        return;
      }

      await openAgenticEditor({
        extensionUri: context.extensionUri,
        templateId: picked.templateId,
      });
    }
  );

  const openEditorCmd = vscode.commands.registerCommand(
    'workflowStudio.openAgenticEditor',
    async (arg?: unknown) => {
      const targetPath = extractTargetPath(arg);
      if (targetPath) {
        await openAgenticEditor({
          extensionUri: context.extensionUri,
          filePath: targetPath,
        });
        return;
      }

      const cwd = getWorkspaceRoot();
      if (!cwd) {
        await openAgenticEditor({ extensionUri: context.extensionUri });
        return;
      }

      const files = await discoverAgenticMarkdownFiles(cwd);
      if (files.length === 0) {
        await openAgenticEditor({ extensionUri: context.extensionUri });
        return;
      }

      interface OpenPickItem extends vscode.QuickPickItem {
        filePath?: string;
      }

      const items: OpenPickItem[] = [
        {
          label: '$(add) Create New Agentic Workflow',
          description: 'Start from a template',
        },
        ...files.map((f) => ({
          label: f.displayName,
          description: f.fileName,
          detail: `.github/workflows/${f.fileName}`,
          filePath: f.filePath,
        })),
      ];

      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select an agentic workflow to edit',
      });
      if (!picked) {
        return;
      }

      await openAgenticEditor({
        extensionUri: context.extensionUri,
        filePath: picked.filePath,
      });
    }
  );

  const compileCmd = vscode.commands.registerCommand(
    'workflowStudio.compileAgentic',
    async (arg?: unknown) => {
      const cwd = getWorkspaceRoot();
      if (!cwd) {
        void vscode.window.showErrorMessage('Open a workspace folder to compile agentic workflows.');
        return;
      }

      const available = await ensureGhAwOrHint();
      if (!available) {
        return;
      }

      const targetPath = extractTargetPath(arg);
      let workflowSlug: string | undefined;

      if (targetPath) {
        workflowSlug = path.basename(targetPath).replace(/\.lock\.ya?ml$/i, '').replace(/\.md$/i, '');
      } else {
        const selection = await pickAgenticWorkflowSlug(
          cwd,
          'Select an agentic workflow to compile (--strict)',
          true
        );
        if (selection.cancelled) {
          return;
        }
        workflowSlug = selection.slug;
      }

      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: workflowSlug
            ? `Compiling agentic workflow "${workflowSlug}"...`
            : 'Compiling all agentic workflows...',
          cancellable: false,
        },
        () => compileAgentic(cwd, workflowSlug)
      );

      await showAgenticCommandOutput(context.extensionUri, {
        action: 'compile',
        ok: result.ok,
        command: result.command,
        output: result.output,
        missingTool: result.missingTool,
        timestamp: new Date().toISOString(),
      });

      if (result.ok) {
        void vscode.window.showInformationMessage(
          workflowSlug
            ? `Compiled "${workflowSlug}" successfully.`
            : 'Compiled agentic workflows successfully.'
        );
      } else {
        void vscode.window.showErrorMessage(
          `Agentic workflow compilation failed (exit code ${result.code}). See console output for details.`
        );
      }
    }
  );

  const statusCmd = vscode.commands.registerCommand(
    'workflowStudio.agenticStatus',
    async () => {
      const cwd = getWorkspaceRoot();
      if (!cwd) {
        void vscode.window.showErrorMessage('Open a workspace folder to check agentic status.');
        return;
      }

      const available = await ensureGhAwOrHint();
      if (!available) {
        return;
      }

      const result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Checking agentic workflow status...',
          cancellable: false,
        },
        () => getAgenticStatus(cwd)
      );

      await showAgenticCommandOutput(context.extensionUri, {
        action: 'status',
        ok: result.ok,
        command: result.command,
        output: result.rawOutput,
        statuses: result.statuses,
        missingTool: result.missingTool,
        timestamp: new Date().toISOString(),
      });
    }
  );

  const logsCmd = vscode.commands.registerCommand(
    'workflowStudio.agenticLogs',
    async (arg?: unknown) => {
      const cwd = getWorkspaceRoot();
      if (!cwd) {
        void vscode.window.showErrorMessage('Open a workspace folder to view agentic logs.');
        return;
      }

      const available = await ensureGhAwOrHint();
      if (!available) {
        return;
      }

      const targetPath = extractTargetPath(arg);
      let workflowSlug = targetPath
        ? path.basename(targetPath).replace(/\.lock\.ya?ml$/i, '').replace(/\.md$/i, '')
        : undefined;

      if (!workflowSlug) {
        const selection = await pickAgenticWorkflowSlug(
          cwd,
          'Select an agentic workflow for logs (or All)',
          true
        );
        if (selection.cancelled) {
          return;
        }
        workflowSlug = selection.slug;
      }

      const logsResult = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: workflowSlug
            ? `Fetching agentic logs for "${workflowSlug}"...`
            : 'Fetching agentic workflow logs...',
          cancellable: false,
        },
        () => getAgenticLogs(cwd, workflowSlug)
      );

      await showAgenticCommandOutput(context.extensionUri, {
        action: 'logs',
        ok: logsResult.ok,
        command: logsResult.command,
        output: logsResult.output,
        missingTool: logsResult.missingTool,
        timestamp: new Date().toISOString(),
      });

      const runId = await vscode.window.showInputBox({
        title: 'Audit Agentic Run (Optional)',
        prompt: 'Enter a Run ID to run "gh aw audit <runId>", or press Escape to skip',
        placeHolder: 'e.g. 1234567890',
      });

      if (runId && runId.trim()) {
        const auditResult = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Auditing run ${runId.trim()}...`,
            cancellable: false,
          },
          () => auditAgenticRun(cwd, runId.trim())
        );

        await showAgenticCommandOutput(context.extensionUri, {
          action: 'audit',
          ok: auditResult.ok,
          command: auditResult.command,
          output: auditResult.output,
          missingTool: auditResult.missingTool,
          timestamp: new Date().toISOString(),
        });
      }
    }
  );

  context.subscriptions.push(
    newWorkflowCmd,
    openEditorCmd,
    compileCmd,
    statusCmd,
    logsCmd
  );
}
