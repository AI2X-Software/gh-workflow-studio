import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { WebviewMessage } from '../../core/types';
import { createWebviewPanel, getWorkspaceRoot } from '../../core/webviewHost';
import {
  WORKFLOW_TEMPLATES,
  createEmptyModel,
  fromYaml,
  toYaml,
  type WorkflowModel,
  type WorkflowTemplate,
} from './yamlModel';

export interface OpenActionsEditorOptions {
  extensionUri: vscode.Uri;
  filePath?: string;
  templateId?: string;
  onSaved?: () => void;
}

interface EditorState {
  model: WorkflowModel;
  filePath: string;
  fileName: string;
  isNew: boolean;
}

type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'preview'; payload: { model: WorkflowModel } }
  | { type: 'save'; payload: { model: WorkflowModel; fileName: string } }
  | { type: 'applyTemplate'; payload: { templateId: string } }
  | { type: 'openRaw'; payload?: { filePath?: string; model?: WorkflowModel } };

const openPanels = new Map<string, vscode.WebviewPanel>();

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName.trim()).replace(/[<>:"/\\|?*]/g, '-');
  if (!base) {
    return 'workflow.yml';
  }
  if (/\.ya?ml$/i.test(base)) {
    return base;
  }
  return `${base}.yml`;
}

function getTemplateSummaries(): Array<Pick<WorkflowTemplate, 'id' | 'label' | 'description' | 'fileName'>> {
  return WORKFLOW_TEMPLATES.map(({ id, label, description, fileName }) => ({
    id,
    label,
    description,
    fileName,
  }));
}

function cloneModel(model: WorkflowModel): WorkflowModel {
  return JSON.parse(JSON.stringify(model)) as WorkflowModel;
}

export async function openActionsEditor(options: OpenActionsEditorOptions): Promise<void> {
  const repoRoot = getWorkspaceRoot();
  let state: EditorState;

  if (options.filePath) {
    const existingPath = options.filePath;
    const panelKey = path.resolve(existingPath);
    const existingPanel = openPanels.get(panelKey);
    if (existingPanel) {
      existingPanel.reveal(vscode.ViewColumn.One);
      return;
    }

    let content = '';
    try {
      content = await fs.readFile(existingPath, 'utf8');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      void vscode.window.showErrorMessage(`Failed to read workflow file: ${msg}`);
      return;
    }

    state = {
      model: fromYaml(content),
      filePath: existingPath,
      fileName: path.basename(existingPath),
      isNew: false,
    };
  } else {
    const template = options.templateId
      ? WORKFLOW_TEMPLATES.find((t) => t.id === options.templateId)
      : undefined;

    const model = template ? cloneModel(template.model) : createEmptyModel('CI');
    const fileName = template ? template.fileName : 'ci.yml';
    const targetPath = repoRoot
      ? path.join(repoRoot, '.github', 'workflows', fileName)
      : fileName;

    state = {
      model,
      filePath: targetPath,
      fileName,
      isNew: true,
    };
  }

  let currentKey = state.isNew ? `new:${Date.now()}:${state.fileName}` : path.resolve(state.filePath);

  const postInit = (panel: vscode.WebviewPanel) => {
    void panel.webview.postMessage({
      type: 'init',
      payload: {
        model: state.model,
        filePath: state.filePath,
        fileName: state.fileName,
        templates: getTemplateSummaries(),
        isNew: state.isNew,
        yamlPreview: toYaml(state.model),
      },
    });
  };

  const panel = createWebviewPanel({
    extensionUri: options.extensionUri,
    viewType: 'workflowStudio.actionsEditor',
    title: state.isNew ? `New Workflow (${state.fileName})` : `Workflow: ${state.fileName}`,
    view: 'workflows',
    column: vscode.ViewColumn.One,
    onMessage: async (rawMsg: WebviewMessage, targetPanel: vscode.WebviewPanel) => {
      const msg = rawMsg as WebviewToHostMessage;
      switch (msg.type) {
        case 'ready': {
          postInit(targetPanel);
          break;
        }
        case 'preview': {
          if (msg.payload?.model) {
            state.model = msg.payload.model;
            void targetPanel.webview.postMessage({
              type: 'preview',
              payload: { yamlPreview: toYaml(state.model) },
            });
          }
          break;
        }
        case 'applyTemplate': {
          const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === msg.payload?.templateId);
          if (!tpl) {
            return;
          }
          state.model = cloneModel(tpl.model);
          if (state.isNew) {
            state.fileName = tpl.fileName;
            if (repoRoot) {
              state.filePath = path.join(repoRoot, '.github', 'workflows', tpl.fileName);
            }
          }
          postInit(targetPanel);
          break;
        }
        case 'save': {
          const currentRoot = getWorkspaceRoot();
          if (!currentRoot && state.isNew) {
            const errMsg = 'Open a workspace folder before saving a workflow.';
            void targetPanel.webview.postMessage({
              type: 'error',
              payload: { message: errMsg },
            });
            void vscode.window.showErrorMessage(errMsg);
            return;
          }

          const modelToSave = msg.payload?.model ?? state.model;
          const requestedName = msg.payload?.fileName || state.fileName;
          const safeFileName = sanitizeFileName(requestedName);

          let destPath: string;
          if (!state.isNew && safeFileName === path.basename(state.filePath)) {
            destPath = state.filePath;
          } else if (currentRoot) {
            const workflowsDir = path.join(currentRoot, '.github', 'workflows');
            await fs.mkdir(workflowsDir, { recursive: true });
            destPath = path.join(workflowsDir, safeFileName);
          } else {
            destPath = path.join(path.dirname(state.filePath), safeFileName);
          }

          const yamlText = toYaml(modelToSave);
          try {
            await fs.mkdir(path.dirname(destPath), { recursive: true });
            await fs.writeFile(destPath, yamlText, 'utf8');
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            void targetPanel.webview.postMessage({
              type: 'error',
              payload: { message: `Failed to save workflow: ${errMsg}` },
            });
            void vscode.window.showErrorMessage(`Failed to save workflow: ${errMsg}`);
            return;
          }

          const newKey = path.resolve(destPath);
          if (newKey !== currentKey) {
            openPanels.delete(currentKey);
            currentKey = newKey;
            openPanels.set(currentKey, targetPanel);
          }

          state = {
            model: modelToSave,
            filePath: destPath,
            fileName: safeFileName,
            isNew: false,
          };
          targetPanel.title = `Workflow: ${safeFileName}`;

          options.onSaved?.();

          void targetPanel.webview.postMessage({
            type: 'saved',
            payload: {
              filePath: destPath,
              fileName: safeFileName,
              yamlPreview: yamlText,
            },
          });
          void vscode.window.showInformationMessage(`Saved workflow ${safeFileName}`);
          break;
        }
        case 'openRaw': {
          if (!state.isNew && state.filePath) {
            const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(state.filePath));
            await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
          } else {
            const yamlText = toYaml(msg.payload?.model ?? state.model);
            const doc = await vscode.workspace.openTextDocument({
              language: 'yaml',
              content: yamlText,
            });
            await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
          }
          break;
        }
      }
    },
  });

  openPanels.set(currentKey, panel);
  panel.onDidDispose(() => {
    openPanels.delete(currentKey);
  });
}
