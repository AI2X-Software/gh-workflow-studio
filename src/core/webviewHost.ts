import * as vscode from 'vscode';
import * as crypto from 'node:crypto';
import type { WebviewMessage } from './types';

export interface WebviewHostOptions {
  extensionUri: vscode.Uri;
  viewType: string;
  title: string;
  /** Passed to dist/webview.js via data-view attribute */
  view: string;
  /** Passed to dist/webview.js via data-lang attribute (defaults to vscode.env.language) */
  lang?: string;
  column?: vscode.ViewColumn;
  onMessage?: (
    msg: WebviewMessage,
    panel: vscode.WebviewPanel
  ) => void | Promise<void>;
}

export function createNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

export function createWebviewPanel(options: WebviewHostOptions): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    options.viewType,
    options.title,
    options.column ?? vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(options.extensionUri, 'dist')],
    }
  );

  const scriptUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(options.extensionUri, 'dist', 'webview.js')
  );
  const nonce = createNonce();
  const lang = options.lang ?? vscode.env.language ?? 'en';
  const csp = [
    "default-src 'none'",
    `style-src ${panel.webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${panel.webview.cspSource} data:`,
    `font-src ${panel.webview.cspSource}`,
  ].join('; ');

  panel.webview.html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <title>${escapeHtml(options.title)}</title>
  <style>
    :root {
      color-scheme: light dark;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px 20px;
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
      line-height: 1.45;
    }
    h1, h2, h3 { margin: 0 0 10px 0; font-weight: 600; }
    h1 { font-size: 1.35em; }
    h2 { font-size: 1.1em; }
    h3 { font-size: 0.98em; }
    .card {
      background: var(--vscode-sideBar-background, var(--vscode-editorWidget-background));
      border: 1px solid var(--vscode-panel-border, var(--vscode-widget-border));
      border-radius: 6px;
      padding: 14px 16px;
      margin-bottom: 14px;
    }
    .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .space-between { justify-content: space-between; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .grid-split { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 16px; align-items: start; }
    @media (max-width: 900px) { .grid-split { grid-template-columns: 1fr; } }
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: 1px solid transparent;
      border-radius: 4px;
      padding: 6px 12px;
      cursor: pointer;
      font-family: inherit;
      font-size: inherit;
    }
    button:hover { background: var(--vscode-button-hoverBackground); }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    button.secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
    button.danger {
      background: var(--vscode-inputValidation-errorBackground, #5a1d1d);
      color: var(--vscode-errorForeground, #fff);
      border-color: var(--vscode-inputValidation-errorBorder, #be1100);
    }
    input, select, textarea {
      width: 100%;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
      border-radius: 4px;
      padding: 5px 8px;
      font-family: inherit;
      font-size: inherit;
    }
    textarea { font-family: var(--vscode-editor-font-family, monospace); resize: vertical; }
    input[type="checkbox"] { width: auto; }
    label { display: block; margin-bottom: 4px; font-weight: 500; font-size: 0.92em; }
    .field { margin-bottom: 10px; }
    .muted { color: var(--vscode-descriptionForeground); }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 0.8em;
      font-weight: 600;
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
    }
    .badge.ok { background: #1e6f43; color: #ffffff; }
    .badge.warn { background: #9a6700; color: #ffffff; }
    .badge.err { background: #a4262c; color: #ffffff; }
    .tabs {
      display: flex;
      gap: 4px;
      border-bottom: 1px solid var(--vscode-panel-border, var(--vscode-widget-border));
      margin-bottom: 14px;
    }
    .tab {
      background: transparent;
      color: var(--vscode-descriptionForeground);
      border: none;
      border-bottom: 2px solid transparent;
      border-radius: 0;
      padding: 8px 14px;
    }
    .tab.active {
      color: var(--vscode-foreground);
      border-bottom-color: var(--vscode-focusBorder, var(--vscode-button-background));
    }
    pre {
      background: var(--vscode-textCodeBlock-background, var(--vscode-sideBar-background));
      border: 1px solid var(--vscode-panel-border, var(--vscode-widget-border));
      border-radius: 4px;
      padding: 10px 12px;
      overflow: auto;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 0.9em;
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
    }
    table { width: 100%; border-collapse: collapse; }
    th, td {
      text-align: left;
      padding: 7px 8px;
      border-bottom: 1px solid var(--vscode-panel-border, var(--vscode-widget-border));
    }
    th { color: var(--vscode-descriptionForeground); font-weight: 600; font-size: 0.88em; }
    .banner {
      padding: 8px 12px;
      border-radius: 4px;
      margin-bottom: 12px;
      border: 1px solid var(--vscode-inputValidation-warningBorder, #9a6700);
      background: var(--vscode-inputValidation-warningBackground, rgba(154,103,0,0.15));
    }
    .banner.error {
      border-color: var(--vscode-inputValidation-errorBorder, #be1100);
      background: var(--vscode-inputValidation-errorBackground, rgba(190,17,0,0.15));
    }
    .banner.info {
      border-color: var(--vscode-inputValidation-infoBorder, #3794ff);
      background: var(--vscode-inputValidation-infoBackground, rgba(55,148,255,0.15));
    }
    .info-box {
      border-left: 3px solid var(--vscode-focusBorder, var(--vscode-button-background));
      background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background));
      padding: 10px 12px;
      border-radius: 0 4px 4px 0;
      margin-bottom: 12px;
    }
    .helper {
      display: block;
      font-size: 0.85em;
      color: var(--vscode-descriptionForeground);
      margin-top: 2px;
    }
    .tip-icon {
      display: inline-block;
      margin-left: 4px;
      cursor: help;
      color: var(--vscode-descriptionForeground);
      font-weight: 400;
    }
    .choice-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    .choice-card {
      background: var(--vscode-sideBar-background, var(--vscode-editorWidget-background));
      border: 2px solid var(--vscode-panel-border, var(--vscode-widget-border));
      border-radius: 6px;
      padding: 12px;
      cursor: pointer;
      text-align: left;
      color: var(--vscode-foreground);
    }
    .choice-card:hover {
      border-color: var(--vscode-focusBorder, var(--vscode-button-background));
    }
    .choice-card.selected {
      border-color: var(--vscode-focusBorder, var(--vscode-button-background));
      background: var(--vscode-list-activeSelectionBackground, rgba(55,148,255,0.18));
      color: var(--vscode-list-activeSelectionForeground, var(--vscode-foreground));
    }
    .progress-track {
      width: 100%;
      height: 6px;
      background: var(--vscode-panel-border, rgba(128,128,128,0.3));
      border-radius: 3px;
      overflow: hidden;
      margin: 8px 0 14px 0;
    }
    .progress-fill {
      height: 100%;
      background: var(--vscode-progressBar-background, var(--vscode-button-background));
      transition: width 0.2s ease;
    }
  </style>
</head>
<body>
  <div id="app" data-view="${escapeHtml(options.view)}" data-lang="${escapeHtml(lang)}">Loading...</div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;

  if (options.onMessage) {
    const handler = options.onMessage;
    panel.webview.onDidReceiveMessage((msg: WebviewMessage) => {
      void handler(msg, panel);
    });
  }

  return panel;
}

export function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
