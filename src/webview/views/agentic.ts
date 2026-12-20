import * as yaml from 'yaml';
import {
  type AgenticModel,
  type AgenticTemplate,
  serializeAgentic,
} from '../../modules/agentic/agenticModel';
import type { LockStatus } from '../../core/types';
import type { VsCodeApi } from '../main';

interface ToolStatusPayload {
  ghAwInstalled: boolean;
  ghAwVersion?: string;
}

interface InitPayload {
  filePath?: string;
  fileName: string;
  relativePath?: string;
  isNew: boolean;
  model: AgenticModel;
  serialized: string;
  templates: AgenticTemplate[];
  initialTab?: 'editor' | 'console';
  toolStatus: ToolStatusPayload;
}

interface PreviewPayload {
  templateId?: string;
  fileName?: string;
  model?: AgenticModel;
  serialized: string;
  error?: string;
}

interface SavedPayload {
  ok: boolean;
  filePath?: string;
  fileName?: string;
  relativePath?: string;
  serialized?: string;
  error?: string;
}

interface CommandResultPayload {
  action: 'compile' | 'status' | 'logs' | 'audit';
  ok: boolean;
  command: string;
  output: string;
  statuses?: Record<string, LockStatus>;
  missingTool?: boolean;
  timestamp: string;
}

interface WebviewState {
  activeTab: 'editor' | 'console';
  filePath?: string;
  fileName: string;
  relativePath: string;
  isNew: boolean;
  model: AgenticModel;
  templates: AgenticTemplate[];
  toolStatus: ToolStatusPayload;
  statuses?: Record<string, LockStatus>;
  lastCommand?: CommandResultPayload;
}

const KNOWN_ENGINES = ['copilot', 'claude', 'codex', 'gemini'] as const;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function formatYamlBlock(value: Record<string, unknown> | undefined): string {
  if (!value || Object.keys(value).length === 0) {
    return '';
  }
  return yaml.stringify(value, { lineWidth: 0 }).trimEnd();
}

function parseYamlRecord(
  text: string,
  fieldLabel: string
): { ok: true; value: Record<string, unknown> | undefined } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: true, value: undefined };
  }
  try {
    const parsed: unknown = yaml.parse(trimmed);
    if (parsed === null || parsed === undefined) {
      return { ok: true, value: undefined };
    }
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: `${fieldLabel} must be a YAML/JSON key-value mapping.` };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `${fieldLabel}: ${message}` };
  }
}

export function mountAgenticView(root: HTMLElement, vscode: VsCodeApi): void {
  const state: WebviewState = {
    activeTab: 'editor',
    fileName: 'issue-triage.md',
    relativePath: '.github/workflows/issue-triage.md',
    isNew: true,
    model: { body: '' },
    templates: [],
    toolStatus: { ghAwInstalled: true },
  };

  root.replaceChildren();

  // Top Header Card
  const headerCard = el('div', 'card');
  const headerTop = el('div', 'row space-between');
  const titleWrap = el('div');
  const titleEl = el('h1', undefined, 'Agentic Workflow Studio');
  const subtitleEl = el('div', 'muted', '.github/workflows/issue-triage.md');
  titleWrap.append(titleEl, subtitleEl);

  const actionRow = el('div', 'row');
  const saveBtn = el('button', undefined, 'Save Workflow');
  const compileBtn = el('button', 'secondary', 'Compile (--strict)');
  const statusBtn = el('button', 'secondary', 'Check Status');
  const logsBtn = el('button', 'secondary', 'View Logs');
  const openRawBtn = el('button', 'secondary', 'Open Raw');
  actionRow.append(saveBtn, compileBtn, statusBtn, logsBtn, openRawBtn);

  headerTop.append(titleWrap, actionRow);
  headerCard.append(headerTop);

  // Missing gh-aw banner
  const missingBanner = el('div', 'banner');
  missingBanner.style.display = 'none';
  const missingRow = el('div', 'row space-between');
  const missingMsg = el('div');
  const missingTitle = el('strong', undefined, 'GitHub Agentic Workflows CLI (gh-aw) is not installed.');
  const missingHint = el('div', 'muted', 'Install the extension with: ');
  const missingCode = el('code', undefined, 'gh extension install github/gh-aw');
  missingHint.append(missingCode);
  missingMsg.append(missingTitle, missingHint);

  const copyInstallBtn = el('button', 'secondary', 'Copy Install Command');
  copyInstallBtn.addEventListener('click', () => {
    const cmd = 'gh extension install github/gh-aw';
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd).then(() => {
        copyInstallBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyInstallBtn.textContent = 'Copy Install Command';
        }, 1800);
      });
    }
  });
  missingRow.append(missingMsg, copyInstallBtn);
  missingBanner.append(missingRow);

  // Feedback banner (save result, validation errors)
  const feedbackBanner = el('div', 'banner info');
  feedbackBanner.style.display = 'none';

  // Tabs
  const tabsBar = el('div', 'tabs');
  const editorTabBtn = el('button', 'tab active', 'Visual Editor & Preview');
  const consoleTabBtn = el('button', 'tab', 'Console & Status');
  tabsBar.append(editorTabBtn, consoleTabBtn);

  // Editor Pane
  const editorPane = el('div', 'grid-split');
  const formCol = el('div');
  const previewCol = el('div');

  // Template + File Card
  const metaCard = el('div', 'card');
  const metaHeading = el('h2', undefined, 'Workflow Metadata');
  metaCard.append(metaHeading);

  const templateField = el('div', 'field');
  const templateLabel = el('label', undefined, 'Starter Template');
  const templateRow = el('div', 'row');
  const templateSelect = el('select');
  templateSelect.style.flex = '1';
  const applyTemplateBtn = el('button', 'secondary', 'Apply Template');
  templateRow.append(templateSelect, applyTemplateBtn);
  templateField.append(templateLabel, templateRow);
  metaCard.append(templateField);

  const fileGrid = el('div', 'grid-2');
  const fileNameField = el('div', 'field');
  const fileNameLabel = el('label', undefined, 'File Name (.md)');
  const fileNameInput = el('input');
  fileNameInput.placeholder = 'issue-triage.md';
  fileNameField.append(fileNameLabel, fileNameInput);

  const engineField = el('div', 'field');
  const engineLabel = el('label', undefined, 'AI Engine');
  const engineSelect = el('select');
  for (const eng of KNOWN_ENGINES) {
    const opt = el('option', undefined, eng);
    opt.value = eng;
    engineSelect.append(opt);
  }
  const customEngineOpt = el('option', undefined, 'Custom...');
  customEngineOpt.value = '__custom__';
  engineSelect.append(customEngineOpt);

  const customEngineInput = el('input');
  customEngineInput.placeholder = 'Custom engine identifier';
  customEngineInput.style.marginTop = '6px';
  customEngineInput.style.display = 'none';

  engineField.append(engineLabel, engineSelect, customEngineInput);
  fileGrid.append(fileNameField, engineField);
  metaCard.append(fileGrid);

  const nameField = el('div', 'field');
  const nameLabel = el('label', undefined, 'Workflow Name');
  const nameInput = el('input');
  nameInput.placeholder = 'Issue Triage Agent';
  nameField.append(nameLabel, nameInput);

  const descField = el('div', 'field');
  const descLabel = el('label', undefined, 'Description');
  const descInput = el('input');
  descInput.placeholder = 'Short summary of what this agentic workflow does';
  descField.append(descLabel, descInput);

  const extraNote = el('div', 'muted');
  extraNote.style.fontSize = '0.85em';
  extraNote.style.display = 'none';

  metaCard.append(nameField, descField, extraNote);
  formCol.append(metaCard);

  // Configuration Card (Triggers, Permissions, Tools, Safe Outputs)
  const configCard = el('div', 'card');
  configCard.append(el('h2', undefined, 'Frontmatter Configuration (YAML)'));

  // Triggers
  const onField = el('div', 'field');
  const onHeader = el('div', 'row space-between');
  onHeader.append(el('label', undefined, 'Triggers (on)'));
  const onPresets = el('div', 'row');
  const presetIssuesBtn = el('button', 'secondary', 'Issues');
  const presetPrBtn = el('button', 'secondary', 'Pull Request');
  const presetScheduleBtn = el('button', 'secondary', 'Schedule');
  for (const btn of [presetIssuesBtn, presetPrBtn, presetScheduleBtn]) {
    btn.style.padding = '2px 8px';
    btn.style.fontSize = '0.82em';
  }
  onPresets.append(presetIssuesBtn, presetPrBtn, presetScheduleBtn);
  onHeader.append(onPresets);
  const onTextarea = el('textarea');
  onTextarea.rows = 4;
  onTextarea.placeholder = 'issues:\n  types:\n    - opened';
  onField.append(onHeader, onTextarea);

  // Permissions
  const permField = el('div', 'field');
  const permHeader = el('div', 'row space-between');
  permHeader.append(el('label', undefined, 'Permissions'));
  const permPresets = el('div', 'row');
  const permReadContentsBtn = el('button', 'secondary', 'Contents Read');
  const permReadIssuesPrBtn = el('button', 'secondary', 'Issues & PRs Read');
  for (const btn of [permReadContentsBtn, permReadIssuesPrBtn]) {
    btn.style.padding = '2px 8px';
    btn.style.fontSize = '0.82em';
  }
  permPresets.append(permReadContentsBtn, permReadIssuesPrBtn);
  permHeader.append(permPresets);
  const permTextarea = el('textarea');
  permTextarea.rows = 4;
  permTextarea.placeholder = 'contents: read\nissues: read';
  permField.append(permHeader, permTextarea);

  // Tools
  const toolsField = el('div', 'field');
  toolsField.append(el('label', undefined, 'Tools (tools)'));
  const toolsTextarea = el('textarea');
  toolsTextarea.rows = 4;
  toolsTextarea.placeholder = 'github:\n  toolsets:\n    - issues\n    - labels';
  toolsField.append(toolsTextarea);

  // Safe Outputs
  const safeOutputsField = el('div', 'field');
  safeOutputsField.append(el('label', undefined, 'Safe Outputs (safe-outputs)'));
  const safeOutputsTextarea = el('textarea');
  safeOutputsTextarea.rows = 5;
  safeOutputsTextarea.placeholder = 'add-comment:\n  max: 1';
  safeOutputsField.append(safeOutputsTextarea);

  configCard.append(onField, permField, toolsField, safeOutputsField);
  formCol.append(configCard);

  // Prompt Body Card
  const bodyCard = el('div', 'card');
  bodyCard.append(el('h2', undefined, 'Markdown Prompt Body'));
  const bodyTextarea = el('textarea');
  bodyTextarea.rows = 12;
  bodyTextarea.placeholder = '# Agent Instructions\n\nDescribe what the AI agent should do...';
  bodyCard.append(bodyTextarea);
  formCol.append(bodyCard);

  // Live Preview Column
  const previewCard = el('div', 'card');
  const previewHeader = el('div', 'row space-between');
  previewHeader.append(el('h2', undefined, 'Live Markdown Preview'));
  const previewBadge = el('span', 'badge ok', 'Valid YAML');
  previewHeader.append(previewBadge);

  const previewValidation = el('div', 'banner error');
  previewValidation.style.display = 'none';

  const previewPre = el('pre');
  previewPre.style.maxHeight = '72vh';
  previewCard.append(previewHeader, previewValidation, previewPre);
  previewCol.append(previewCard);

  editorPane.append(formCol, previewCol);

  // Console & Output Pane
  const consolePane = el('div');
  consolePane.style.display = 'none';

  const consoleActionsCard = el('div', 'card');
  const consoleHeader = el('div', 'row space-between');
  consoleHeader.append(el('h2', undefined, 'Agentic CLI & Audit Console'));

  const consoleBtnRow = el('div', 'row');
  const cCompileBtn = el('button', undefined, 'Compile (--strict)');
  const cStatusBtn = el('button', 'secondary', 'Check Status');
  const cLogsBtn = el('button', 'secondary', 'View Logs');
  const cClearBtn = el('button', 'secondary', 'Clear Output');
  consoleBtnRow.append(cCompileBtn, cStatusBtn, cLogsBtn, cClearBtn);
  consoleHeader.append(consoleBtnRow);

  const auditRow = el('div', 'row');
  auditRow.style.marginTop = '10px';
  const auditInput = el('input');
  auditInput.placeholder = 'Enter Run ID for gh aw audit <runId> (e.g. 1234567890)';
  auditInput.style.flex = '1';
  const auditBtn = el('button', 'secondary', 'Audit Run ID');
  auditRow.append(auditInput, auditBtn);

  consoleActionsCard.append(consoleHeader, auditRow);

  const statusTableCard = el('div', 'card');
  statusTableCard.style.display = 'none';
  statusTableCard.append(el('h2', undefined, 'Workflow Lock Status'));
  const statusTableContainer = el('div');
  statusTableCard.append(statusTableContainer);

  const consoleOutputCard = el('div', 'card');
  const consoleMetaRow = el('div', 'row space-between');
  consoleMetaRow.style.marginBottom = '8px';
  const consoleCommandLabel = el('code', undefined, 'No command executed yet.');
  const consoleStatusBadge = el('span', 'badge', 'Idle');
  consoleMetaRow.append(consoleCommandLabel, consoleStatusBadge);
  const consoleOutputPre = el('pre', undefined, 'Run Compile, Check Status, View Logs, or Audit Run ID to inspect CLI output.');
  consoleOutputPre.style.minHeight = '220px';
  consoleOutputPre.style.maxHeight = '60vh';
  consoleOutputCard.append(consoleMetaRow, consoleOutputPre);

  consolePane.append(consoleActionsCard, statusTableCard, consoleOutputCard);

  root.append(headerCard, missingBanner, feedbackBanner, tabsBar, editorPane, consolePane);

  function setTab(tab: 'editor' | 'console'): void {
    state.activeTab = tab;
    if (tab === 'editor') {
      editorTabBtn.classList.add('active');
      consoleTabBtn.classList.remove('active');
      editorPane.style.display = 'grid';
      consolePane.style.display = 'none';
    } else {
      consoleTabBtn.classList.add('active');
      editorTabBtn.classList.remove('active');
      editorPane.style.display = 'none';
      consolePane.style.display = 'block';
    }
  }

  function showFeedback(kind: 'info' | 'error' | 'warn', message: string): void {
    feedbackBanner.className = kind === 'error' ? 'banner error' : kind === 'info' ? 'banner info' : 'banner';
    feedbackBanner.textContent = message;
    feedbackBanner.style.display = 'block';
  }

  function hideFeedback(): void {
    feedbackBanner.style.display = 'none';
  }

  function updateToolStatusBanner(status: ToolStatusPayload): void {
    state.toolStatus = status;
    missingBanner.style.display = status.ghAwInstalled ? 'none' : 'block';
  }

  function readModelFromForm(): { ok: true; model: AgenticModel } | { ok: false; errors: string[] } {
    const errors: string[] = [];

    const onRes = parseYamlRecord(onTextarea.value, 'Triggers (on)');
    if (!onRes.ok) errors.push(onRes.error);

    const permRes = parseYamlRecord(permTextarea.value, 'Permissions');
    if (!permRes.ok) errors.push(permRes.error);

    const toolsRes = parseYamlRecord(toolsTextarea.value, 'Tools');
    if (!toolsRes.ok) errors.push(toolsRes.error);

    const safeRes = parseYamlRecord(safeOutputsTextarea.value, 'Safe Outputs');
    if (!safeRes.ok) errors.push(safeRes.error);

    if (errors.length > 0) {
      return { ok: false, errors };
    }

    const selectedEngine =
      engineSelect.value === '__custom__' ? customEngineInput.value.trim() : engineSelect.value;

    const model: AgenticModel = {
      ...(nameInput.value.trim() ? { name: nameInput.value.trim() } : {}),
      ...(descInput.value.trim() ? { description: descInput.value.trim() } : {}),
      ...(onRes.ok && onRes.value ? { on: onRes.value } : {}),
      ...(permRes.ok && permRes.value ? { permissions: permRes.value } : {}),
      ...(selectedEngine ? { engine: selectedEngine } : {}),
      ...(toolsRes.ok && toolsRes.value ? { tools: toolsRes.value } : {}),
      ...(safeRes.ok && safeRes.value ? { safeOutputs: safeRes.value } : {}),
      ...(state.model.extraFrontmatter ? { extraFrontmatter: state.model.extraFrontmatter } : {}),
      body: bodyTextarea.value,
    };

    return { ok: true, model };
  }

  function refreshLivePreview(): void {
    const res = readModelFromForm();
    if (!res.ok) {
      previewBadge.className = 'badge err';
      previewBadge.textContent = 'Invalid YAML';
      previewValidation.textContent = res.errors.join(' | ');
      previewValidation.style.display = 'block';
      return;
    }

    state.model = res.model;
    previewBadge.className = 'badge ok';
    previewBadge.textContent = 'Valid YAML';
    previewValidation.style.display = 'none';
    previewPre.textContent = serializeAgentic(res.model);
  }

  function populateFormFromModel(model: AgenticModel, fileName?: string): void {
    state.model = model;
    if (fileName !== undefined) {
      state.fileName = fileName;
      fileNameInput.value = fileName;
      subtitleEl.textContent = state.relativePath || `.github/workflows/${fileName}`;
    }

    nameInput.value = model.name ?? '';
    descInput.value = model.description ?? '';

    const engine = model.engine ?? 'copilot';
    if ((KNOWN_ENGINES as readonly string[]).includes(engine)) {
      engineSelect.value = engine;
      customEngineInput.style.display = 'none';
      customEngineInput.value = '';
    } else {
      engineSelect.value = '__custom__';
      customEngineInput.style.display = 'block';
      customEngineInput.value = engine;
    }

    onTextarea.value = formatYamlBlock(model.on);
    permTextarea.value = formatYamlBlock(model.permissions);
    toolsTextarea.value = formatYamlBlock(model.tools);
    safeOutputsTextarea.value = formatYamlBlock(model.safeOutputs);
    bodyTextarea.value = model.body ?? '';

    if (model.extraFrontmatter && Object.keys(model.extraFrontmatter).length > 0) {
      extraNote.textContent = `Preserved custom frontmatter keys: ${Object.keys(model.extraFrontmatter).join(', ')}`;
      extraNote.style.display = 'block';
    } else {
      extraNote.style.display = 'none';
    }

    refreshLivePreview();
  }

  function renderStatusTable(statuses: Record<string, LockStatus> | undefined): void {
    if (!statuses || Object.keys(statuses).length === 0) {
      statusTableCard.style.display = 'none';
      statusTableContainer.replaceChildren();
      return;
    }

    statusTableCard.style.display = 'block';
    const table = el('table');
    const thead = el('thead');
    const headRow = el('tr');
    for (const heading of ['Workflow', 'Compiled', 'Up-to-Date', 'Enabled', 'Engine']) {
      headRow.append(el('th', undefined, heading));
    }
    thead.append(headRow);

    const tbody = el('tbody');
    for (const [slug, st] of Object.entries(statuses)) {
      const tr = el('tr');
      tr.append(el('td', undefined, slug));

      const compiledTd = el('td');
      compiledTd.append(
        el('span', st.compiled ? 'badge ok' : 'badge err', st.compiled ? 'Compiled' : 'Missing Lock')
      );
      tr.append(compiledTd);

      const upToDateTd = el('td');
      if (st.upToDate === true) {
        upToDateTd.append(el('span', 'badge ok', 'Up-to-Date'));
      } else if (st.upToDate === false) {
        upToDateTd.append(el('span', 'badge warn', 'Outdated'));
      } else {
        upToDateTd.append(el('span', 'muted', '—'));
      }
      tr.append(upToDateTd);

      const enabledTd = el('td');
      if (st.enabled === true) {
        enabledTd.append(el('span', 'badge ok', 'Enabled'));
      } else if (st.enabled === false) {
        enabledTd.append(el('span', 'badge warn', 'Disabled'));
      } else {
        enabledTd.append(el('span', 'muted', '—'));
      }
      tr.append(enabledTd);

      tr.append(el('td', undefined, st.engine ?? '—'));
      tbody.append(tr);
    }

    table.append(thead, tbody);
    statusTableContainer.replaceChildren(table);
  }

  function renderCommandResult(payload: CommandResultPayload): void {
    state.lastCommand = payload;
    consoleCommandLabel.textContent = `${payload.command} (${new Date(payload.timestamp).toLocaleTimeString()})`;
    consoleStatusBadge.className = payload.ok ? 'badge ok' : 'badge err';
    consoleStatusBadge.textContent = payload.ok ? 'Succeeded' : 'Failed';
    consoleOutputPre.textContent = payload.output || '(no output)';

    if (payload.action === 'status') {
      renderStatusTable(payload.statuses);
    }

    if (payload.missingTool) {
      updateToolStatusBanner({ ghAwInstalled: false });
    }

    setTab('console');
  }

  // Event Listeners
  editorTabBtn.addEventListener('click', () => setTab('editor'));
  consoleTabBtn.addEventListener('click', () => setTab('console'));

  engineSelect.addEventListener('change', () => {
    customEngineInput.style.display = engineSelect.value === '__custom__' ? 'block' : 'none';
    refreshLivePreview();
  });

  for (const input of [
    fileNameInput,
    customEngineInput,
    nameInput,
    descInput,
    onTextarea,
    permTextarea,
    toolsTextarea,
    safeOutputsTextarea,
    bodyTextarea,
  ]) {
    input.addEventListener('input', () => {
      hideFeedback();
      refreshLivePreview();
    });
  }

  presetIssuesBtn.addEventListener('click', () => {
    onTextarea.value = 'issues:\n  types:\n    - opened\n    - reopened';
    refreshLivePreview();
  });
  presetPrBtn.addEventListener('click', () => {
    onTextarea.value = 'pull_request:\n  types:\n    - opened\n    - synchronize\n    - reopened';
    refreshLivePreview();
  });
  presetScheduleBtn.addEventListener('click', () => {
    onTextarea.value = 'schedule:\n  - cron: "0 9 * * 1-5"\nworkflow_dispatch: {}';
    refreshLivePreview();
  });

  permReadContentsBtn.addEventListener('click', () => {
    permTextarea.value = 'contents: read';
    refreshLivePreview();
  });
  permReadIssuesPrBtn.addEventListener('click', () => {
    permTextarea.value = 'contents: read\nissues: read\npull_requests: read';
    refreshLivePreview();
  });

  applyTemplateBtn.addEventListener('click', () => {
    const templateId = templateSelect.value;
    if (!templateId) return;
    hideFeedback();
    vscode.postMessage({ type: 'applyTemplate', payload: { templateId } });
  });

  function triggerSave(): void {
    const res = readModelFromForm();
    if (!res.ok) {
      showFeedback('error', `Fix YAML syntax errors before saving: ${res.errors.join(' | ')}`);
      return;
    }
    hideFeedback();
    const fileName = fileNameInput.value.trim() || state.fileName;
    vscode.postMessage({
      type: 'save',
      payload: {
        fileName,
        model: res.model,
      },
    });
  }

  function triggerCompile(): void {
    const fileName = fileNameInput.value.trim() || state.fileName;
    consoleStatusBadge.className = 'badge warn';
    consoleStatusBadge.textContent = 'Running...';
    setTab('console');
    vscode.postMessage({ type: 'compile', payload: { fileName } });
  }

  function triggerStatus(): void {
    consoleStatusBadge.className = 'badge warn';
    consoleStatusBadge.textContent = 'Running...';
    setTab('console');
    vscode.postMessage({ type: 'status' });
  }

  function triggerLogs(): void {
    const fileName = fileNameInput.value.trim() || state.fileName;
    consoleStatusBadge.className = 'badge warn';
    consoleStatusBadge.textContent = 'Running...';
    setTab('console');
    vscode.postMessage({ type: 'logs', payload: { fileName } });
  }

  function triggerAudit(): void {
    const runId = auditInput.value.trim();
    if (!runId) {
      showFeedback('error', 'Enter a Run ID before clicking Audit Run ID.');
      return;
    }
    hideFeedback();
    consoleStatusBadge.className = 'badge warn';
    consoleStatusBadge.textContent = 'Running...';
    setTab('console');
    vscode.postMessage({ type: 'audit', payload: { runId } });
  }

  saveBtn.addEventListener('click', triggerSave);
  compileBtn.addEventListener('click', triggerCompile);
  cCompileBtn.addEventListener('click', triggerCompile);
  statusBtn.addEventListener('click', triggerStatus);
  cStatusBtn.addEventListener('click', triggerStatus);
  logsBtn.addEventListener('click', triggerLogs);
  cLogsBtn.addEventListener('click', triggerLogs);
  auditBtn.addEventListener('click', triggerAudit);

  cClearBtn.addEventListener('click', () => {
    consoleCommandLabel.textContent = 'Output cleared.';
    consoleStatusBadge.className = 'badge';
    consoleStatusBadge.textContent = 'Idle';
    consoleOutputPre.textContent = '';
    renderStatusTable(undefined);
  });

  openRawBtn.addEventListener('click', () => {
    vscode.postMessage({
      type: 'openRaw',
      payload: {
        filePath: state.filePath,
        rawMarkdown: previewPre.textContent ?? serializeAgentic(state.model),
      },
    });
  });

  // Host message listener
  window.addEventListener('message', (event: MessageEvent<{ type: string; payload?: unknown }>) => {
    const msg = event.data;
    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    switch (msg.type) {
      case 'init': {
        const payload = msg.payload as InitPayload;
        state.filePath = payload.filePath;
        state.fileName = payload.fileName;
        state.relativePath = payload.relativePath ?? `.github/workflows/${payload.fileName}`;
        state.isNew = payload.isNew;
        state.templates = payload.templates ?? [];

        templateSelect.replaceChildren();
        for (const tpl of state.templates) {
          const opt = el('option', undefined, `${tpl.label} (${tpl.fileName})`);
          opt.value = tpl.id;
          templateSelect.append(opt);
        }

        titleEl.textContent = payload.isNew
          ? 'New Agentic Workflow'
          : `Edit Agentic Workflow: ${payload.fileName}`;
        updateToolStatusBanner(payload.toolStatus ?? { ghAwInstalled: true });
        populateFormFromModel(payload.model, payload.fileName);
        if (payload.serialized) {
          previewPre.textContent = payload.serialized;
        }
        setTab(payload.initialTab ?? 'editor');
        break;
      }

      case 'toolStatus': {
        updateToolStatusBanner((msg.payload ?? { ghAwInstalled: false }) as ToolStatusPayload);
        break;
      }

      case 'preview': {
        const payload = msg.payload as PreviewPayload;
        if (payload.error) {
          showFeedback('error', payload.error);
          return;
        }
        if (payload.model) {
          populateFormFromModel(payload.model, payload.fileName);
        }
        if (payload.serialized) {
          previewPre.textContent = payload.serialized;
        }
        break;
      }

      case 'saved': {
        const payload = msg.payload as SavedPayload;
        if (!payload.ok) {
          if (payload.error && payload.error !== 'Save cancelled.') {
            showFeedback('error', payload.error);
          }
          return;
        }
        state.filePath = payload.filePath;
        state.fileName = payload.fileName ?? state.fileName;
        state.relativePath = payload.relativePath ?? state.relativePath;
        state.isNew = false;
        titleEl.textContent = `Edit Agentic Workflow: ${state.fileName}`;
        subtitleEl.textContent = state.relativePath;
        if (payload.serialized) {
          previewPre.textContent = payload.serialized;
        }
        showFeedback('info', `Saved ${state.relativePath}`);
        break;
      }

      case 'commandResult': {
        renderCommandResult(msg.payload as CommandResultPayload);
        break;
      }
    }
  });

  vscode.postMessage({ type: 'ready' });
}
