import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { ghAwAvailable } from '../../core/gh';
import type { LockStatus, WebviewMessage } from '../../core/types';
import { createWebviewPanel, getWorkspaceRoot } from '../../core/webviewHost';
import {
  AGENTIC_TEMPLATES,
  type AgenticModel,
  parseAgentic,
  serializeAgentic,
} from './agenticModel';
import {
  auditAgenticRun,
  compileAgentic,
  ensureGhAwOrHint,
  getAgenticLogs,
  getAgenticStatus,
} from './cli';

export type AgenticCommandAction = 'compile' | 'status' | 'logs' | 'audit';

export interface AgenticCommandOutputPayload {
  action: AgenticCommandAction;
  ok: boolean;
  command: string;
  output: string;
  statuses?: Record<string, LockStatus>;
  missingTool?: boolean;
  timestamp: string;
}

export interface OpenAgenticEditorOptions {
  extensionUri: vscode.Uri;
  filePath?: string;
  templateId?: string;
  initialTab?: 'editor' | 'console';
  initialCommandResult?: AgenticCommandOutputPayload;
}

interface PanelSession {
  panel: vscode.WebviewPanel;
  key: string;
  filePath?: string;
  fileName: string;
  isNew: boolean;
  model: AgenticModel;
  initialTab: 'editor' | 'console';
  pendingCommandResult?: AgenticCommandOutputPayload;
  ready: boolean;
}

const activeSessions = new Map<string, PanelSession>();

function toWorkflowSlug(fileNameOrPath?: string): string | undefined {
  if (!fileNameOrPath) {
    return undefined;
  }
  const base = path.basename(fileNameOrPath.trim());
  if (!base) {
    return undefined;
  }
  return base.replace(/\.lock\.ya?ml$/i, '').replace(/\.md$/i, '');
}

function sanitizeMarkdownFileName(rawName: string): { ok: true; fileName: string } | { ok: false; error: string } {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return { ok: false, error: 'File name is required.' };
  }
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    return { ok: false, error: 'File name must not contain path separators or "..".' };
  }
  const withExt = trimmed.toLowerCase().endsWith('.md') ? trimmed : `${trimmed}.md`;
  if (!/^[a-zA-Z0-9._-]+$/.test(withExt)) {
    return {
      ok: false,
      error: 'File name may only contain letters, numbers, dots, underscores, and hyphens.',
    };
  }
  return { ok: true, fileName: withExt };
}

function getRelativeWorkflowPath(cwd: string | undefined, filePath: string | undefined, fileName: string): string {
  if (cwd && filePath) {
    const rel = path.relative(cwd, filePath).replace(/\\/g, '/');
    if (rel && !rel.startsWith('..')) {
      return rel;
    }
  }
  return `.github/workflows/${fileName}`;
}

async function sendToolStatus(panel: vscode.WebviewPanel): Promise<{ ghAwInstalled: boolean; ghAwVersion?: string }> {
  const aw = await ghAwAvailable();
  const status = {
    ghAwInstalled: aw.ok,
    ...(aw.version ? { ghAwVersion: aw.version } : {}),
  };
  void panel.webview.postMessage({ type: 'toolStatus', payload: status });
  return status;
}

async function loadInitialSessionState(options: OpenAgenticEditorOptions): Promise<{
  filePath?: string;
  fileName: string;
  isNew: boolean;
  model: AgenticModel;
}> {
  if (options.filePath) {
    const resolved = path.resolve(options.filePath);
    const content = await fs.readFile(resolved, 'utf8');
    return {
      filePath: resolved,
      fileName: path.basename(resolved),
      isNew: false,
      model: parseAgentic(content),
    };
  }

  const tpl =
    AGENTIC_TEMPLATES.find((t) => t.id === options.templateId) ?? AGENTIC_TEMPLATES[0];

  return {
    filePath: undefined,
    fileName: tpl.fileName,
    isNew: true,
    model: structuredClone(tpl.model),
  };
}

function postCommandResult(session: PanelSession, result: AgenticCommandOutputPayload): void {
  if (!session.ready) {
    session.pendingCommandResult = result;
    return;
  }
  void session.panel.webview.postMessage({
    type: 'commandResult',
    payload: result,
  });
}

async function handleWebviewMessage(
  session: PanelSession,
  msg: WebviewMessage
): Promise<void> {
  const cwd = getWorkspaceRoot();

  switch (msg.type) {
    case 'ready': {
      session.ready = true;
      if (session.filePath) {
        try {
          const latest = await fs.readFile(session.filePath, 'utf8');
          session.model = parseAgentic(latest);
        } catch {
          // Keep current in-memory model if file cannot be re-read
        }
      }
      const toolStatus = await sendToolStatus(session.panel);
      await session.panel.webview.postMessage({
        type: 'init',
        payload: {
          filePath: session.filePath,
          fileName: session.fileName,
          relativePath: getRelativeWorkflowPath(cwd, session.filePath, session.fileName),
          isNew: session.isNew,
          model: session.model,
          serialized: serializeAgentic(session.model),
          templates: AGENTIC_TEMPLATES,
          initialTab: session.initialTab,
          toolStatus,
        },
      });
      if (session.pendingCommandResult) {
        const pending = session.pendingCommandResult;
        session.pendingCommandResult = undefined;
        postCommandResult(session, pending);
      }
      break;
    }

    case 'applyTemplate': {
      const payload = (msg.payload ?? {}) as { templateId?: string };
      const tpl = AGENTIC_TEMPLATES.find((t) => t.id === payload.templateId);
      if (!tpl) {
        return;
      }
      session.model = structuredClone(tpl.model);
      if (session.isNew) {
        session.fileName = tpl.fileName;
      }
      const serialized = serializeAgentic(session.model);
      await session.panel.webview.postMessage({
        type: 'preview',
        payload: {
          templateId: tpl.id,
          fileName: session.isNew ? tpl.fileName : session.fileName,
          model: session.model,
          serialized,
        },
      });
      break;
    }

    case 'save': {
      const payload = (msg.payload ?? {}) as {
        fileName?: string;
        model?: AgenticModel;
        rawMarkdown?: string;
      };

      if (!cwd) {
        const err = 'Open a workspace folder before saving an agentic workflow.';
        void vscode.window.showErrorMessage(err);
        await session.panel.webview.postMessage({
          type: 'saved',
          payload: { ok: false, error: err },
        });
        return;
      }

      const nameCheck = sanitizeMarkdownFileName(payload.fileName ?? session.fileName);
      if (!nameCheck.ok) {
        void vscode.window.showErrorMessage(nameCheck.error);
        await session.panel.webview.postMessage({
          type: 'saved',
          payload: { ok: false, error: nameCheck.error },
        });
        return;
      }

      const workflowsDir = path.join(cwd, '.github', 'workflows');
      const targetPath = path.join(workflowsDir, nameCheck.fileName);

      // Guard against overwriting an unrelated existing workflow file
      const isSameTarget =
        session.filePath && path.resolve(session.filePath) === path.resolve(targetPath);
      if (!isSameTarget) {
        try {
          await fs.access(targetPath);
          const answer = await vscode.window.showWarningMessage(
            `File ".github/workflows/${nameCheck.fileName}" already exists. Overwrite it?`,
            { modal: true },
            'Overwrite'
          );
          if (answer !== 'Overwrite') {
            await session.panel.webview.postMessage({
              type: 'saved',
              payload: { ok: false, error: 'Save cancelled.' },
            });
            return;
          }
        } catch {
          // File does not exist yet — safe to create
        }
      }

      const nextModel = payload.model ?? (payload.rawMarkdown ? parseAgentic(payload.rawMarkdown) : session.model);
      const serialized = serializeAgentic(nextModel);

      await fs.mkdir(workflowsDir, { recursive: true });
      await fs.writeFile(targetPath, serialized, 'utf8');

      // Re-key active session map if path changed
      if (session.key !== targetPath) {
        activeSessions.delete(session.key);
        session.key = targetPath;
        activeSessions.set(targetPath, session);
      }

      session.filePath = targetPath;
      session.fileName = nameCheck.fileName;
      session.isNew = false;
      session.model = nextModel;
      session.panel.title = `Agentic: ${nameCheck.fileName}`;

      const relativePath = getRelativeWorkflowPath(cwd, targetPath, nameCheck.fileName);
      await session.panel.webview.postMessage({
        type: 'saved',
        payload: {
          ok: true,
          filePath: targetPath,
          fileName: nameCheck.fileName,
          relativePath,
          serialized,
        },
      });
      await session.panel.webview.postMessage({
        type: 'preview',
        payload: {
          fileName: nameCheck.fileName,
          model: nextModel,
          serialized,
        },
      });

      void vscode.window.showInformationMessage(`Saved ${relativePath}`);
      break;
    }

    case 'compile': {
      if (!cwd) {
        postCommandResult(session, {
          action: 'compile',
          ok: false,
          command: 'gh aw compile --strict',
          output: 'Open a workspace folder to compile agentic workflows.',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const payload = (msg.payload ?? {}) as { workflowName?: string; fileName?: string };
      const slug =
        payload.workflowName?.trim() ||
        toWorkflowSlug(payload.fileName || session.filePath || session.fileName);

      const available = await ensureGhAwOrHint();
      await sendToolStatus(session.panel);
      if (!available) {
        postCommandResult(session, {
          action: 'compile',
          ok: false,
          command: `gh aw compile ${slug ? `${slug} ` : ''}--strict`,
          output: 'gh-aw is not installed. Run: gh extension install github/gh-aw',
          missingTool: true,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const res = await compileAgentic(cwd, slug);
      postCommandResult(session, {
        action: 'compile',
        ok: res.ok,
        command: res.command,
        output: res.output,
        missingTool: res.missingTool,
        timestamp: new Date().toISOString(),
      });
      break;
    }

    case 'status': {
      if (!cwd) {
        postCommandResult(session, {
          action: 'status',
          ok: false,
          command: 'gh aw status',
          output: 'Open a workspace folder to check agentic workflow status.',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const available = await ensureGhAwOrHint();
      await sendToolStatus(session.panel);
      if (!available) {
        postCommandResult(session, {
          action: 'status',
          ok: false,
          command: 'gh aw status --json',
          output: 'gh-aw is not installed. Run: gh extension install github/gh-aw',
          missingTool: true,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const res = await getAgenticStatus(cwd);
      postCommandResult(session, {
        action: 'status',
        ok: res.ok,
        command: res.command,
        output: res.rawOutput,
        statuses: res.statuses,
        missingTool: res.missingTool,
        timestamp: new Date().toISOString(),
      });
      break;
    }

    case 'logs': {
      if (!cwd) {
        postCommandResult(session, {
          action: 'logs',
          ok: false,
          command: 'gh aw logs',
          output: 'Open a workspace folder to view agentic workflow logs.',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const payload = (msg.payload ?? {}) as { workflowName?: string; fileName?: string };
      const slug =
        payload.workflowName?.trim() ||
        toWorkflowSlug(payload.fileName || session.filePath);

      const available = await ensureGhAwOrHint();
      await sendToolStatus(session.panel);
      if (!available) {
        postCommandResult(session, {
          action: 'logs',
          ok: false,
          command: `gh aw logs${slug ? ` ${slug}` : ''}`,
          output: 'gh-aw is not installed. Run: gh extension install github/gh-aw',
          missingTool: true,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const res = await getAgenticLogs(cwd, slug);
      postCommandResult(session, {
        action: 'logs',
        ok: res.ok,
        command: res.command,
        output: res.output,
        missingTool: res.missingTool,
        timestamp: new Date().toISOString(),
      });
      break;
    }

    case 'audit': {
      if (!cwd) {
        postCommandResult(session, {
          action: 'audit',
          ok: false,
          command: 'gh aw audit',
          output: 'Open a workspace folder to audit an agentic workflow run.',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const payload = (msg.payload ?? {}) as { runId?: string };
      const runId = (payload.runId ?? '').trim();
      if (!runId) {
        postCommandResult(session, {
          action: 'audit',
          ok: false,
          command: 'gh aw audit <runId>',
          output: 'Please provide a Run ID to audit.',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const available = await ensureGhAwOrHint();
      await sendToolStatus(session.panel);
      if (!available) {
        postCommandResult(session, {
          action: 'audit',
          ok: false,
          command: `gh aw audit ${runId}`,
          output: 'gh-aw is not installed. Run: gh extension install github/gh-aw',
          missingTool: true,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const res = await auditAgenticRun(cwd, runId);
      postCommandResult(session, {
        action: 'audit',
        ok: res.ok,
        command: res.command,
        output: res.output,
        missingTool: res.missingTool,
        timestamp: new Date().toISOString(),
      });
      break;
    }

    case 'openRaw': {
      const payload = (msg.payload ?? {}) as { filePath?: string; rawMarkdown?: string };
      const target = payload.filePath ?? session.filePath;
      if (target) {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
        await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
      } else {
        const content = payload.rawMarkdown ?? serializeAgentic(session.model);
        const doc = await vscode.workspace.openTextDocument({
          language: 'markdown',
          content,
        });
        await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
      }
      break;
    }
  }
}

/**
 * Opens or focuses the Agentic Workflow Studio webview editor/console.
 */
export async function openAgenticEditor(
  options: OpenAgenticEditorOptions
): Promise<vscode.WebviewPanel> {
  const sessionKey = options.filePath
    ? path.resolve(options.filePath)
    : options.initialTab === 'console'
      ? '__console__'
      : `__new__:${options.templateId ?? 'default'}`;

  const existing = activeSessions.get(sessionKey);
  if (existing) {
    existing.panel.reveal(vscode.ViewColumn.One);
    if (options.initialCommandResult) {
      postCommandResult(existing, options.initialCommandResult);
    }
    return existing.panel;
  }

  const initial = await loadInitialSessionState(options);
  const title = initial.isNew
    ? options.initialTab === 'console'
      ? 'Agentic Workflows Console'
      : 'New Agentic Workflow'
    : `Agentic: ${initial.fileName}`;

  let session!: PanelSession;

  const panel = createWebviewPanel({
    extensionUri: options.extensionUri,
    viewType: 'workflowStudio.agenticEditor',
    title,
    view: 'agentic',
    onMessage: (msg) => handleWebviewMessage(session, msg),
  });

  session = {
    panel,
    key: sessionKey,
    filePath: initial.filePath,
    fileName: initial.fileName,
    isNew: initial.isNew,
    model: initial.model,
    initialTab: options.initialTab ?? 'editor',
    pendingCommandResult: options.initialCommandResult,
    ready: false,
  };

  activeSessions.set(sessionKey, session);
  panel.onDidDispose(() => {
    activeSessions.delete(session.key);
  });

  return panel;
}

/**
 * Displays a command result in an existing Agentic panel if one is open,
 * or opens the Agentic Console panel to show it cleanly.
 */
export async function showAgenticCommandOutput(
  extensionUri: vscode.Uri,
  result: AgenticCommandOutputPayload
): Promise<void> {
  const firstSession = activeSessions.values().next().value as PanelSession | undefined;
  if (firstSession) {
    firstSession.panel.reveal(vscode.ViewColumn.One);
    postCommandResult(firstSession, result);
    return;
  }

  await openAgenticEditor({
    extensionUri,
    initialTab: 'console',
    initialCommandResult: result,
  });
}
