import type { WorkflowRun } from '../../core/types';
import type { DashboardState } from '../../modules/dashboard/logic';
import type { VsCodeApi } from '../main';

interface QuickAction {
  label: string;
  command: string;
  secondary?: boolean;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'New Actions Workflow', command: 'workflowStudio.newWorkflow' },
  { label: 'New Agentic Workflow', command: 'workflowStudio.newAgenticWorkflow' },
  { label: 'Compile Agentic', command: 'workflowStudio.compileAgentic', secondary: true },
  { label: 'Agentic Status', command: 'workflowStudio.agenticStatus', secondary: true },
  { label: 'Manage Secrets', command: 'workflowStudio.manageSecrets', secondary: true },
  { label: 'Manage Rulesets', command: 'workflowStudio.manageRulesets', secondary: true },
  { label: 'Open Settings', command: 'workflowStudio.openSettings', secondary: true },
];

const GH_AW_INSTALL_CMD = 'gh extension install github/gh-aw';
const GH_AUTH_LOGIN_CMD = 'gh auth login';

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

function makeBadge(text: string, variant?: 'ok' | 'warn' | 'err'): HTMLElement {
  const cls = variant ? `badge ${variant}` : 'badge';
  return el('span', cls, text);
}

function makeCopySnippet(
  command: string,
  vscode: VsCodeApi
): HTMLElement {
  const wrap = el('div', 'row');
  wrap.style.marginTop = '6px';

  const code = el('code', undefined, command);
  code.style.padding = '3px 8px';
  code.style.borderRadius = '4px';
  code.style.background =
    'var(--vscode-textCodeBlock-background, var(--vscode-sideBar-background))';
  code.style.border =
    '1px solid var(--vscode-panel-border, var(--vscode-widget-border))';
  code.style.fontFamily = 'var(--vscode-editor-font-family, monospace)';
  code.style.fontSize = '0.9em';

  const copyBtn = el('button', 'secondary', 'Copy');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'copyText', payload: command });
    copyBtn.textContent = 'Copied';
    window.setTimeout(() => {
      copyBtn.textContent = 'Copy';
    }, 1500);
  });

  wrap.append(code, copyBtn);
  return wrap;
}

function makeStatCard(
  title: string,
  value: string,
  subtitle?: string
): HTMLElement {
  const card = el('div', 'card');
  card.style.marginBottom = '0';

  const label = el('div', 'muted', title);
  label.style.fontSize = '0.88em';
  label.style.marginBottom = '4px';

  const num = el('div', undefined, value);
  num.style.fontSize = '1.6em';
  num.style.fontWeight = '600';

  card.append(label, num);

  if (subtitle) {
    const sub = el('div', 'muted', subtitle);
    sub.style.fontSize = '0.84em';
    sub.style.marginTop = '4px';
    card.append(sub);
  }

  return card;
}

function formatTimestamp(iso: string): string {
  if (!iso) {
    return '-';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
}

function getRunBadge(run: WorkflowRun): {
  label: string;
  variant?: 'ok' | 'warn' | 'err';
} {
  const status = run.status.trim().toLowerCase();
  const conclusion = run.conclusion.trim().toLowerCase();

  if (status && status !== 'completed') {
    return { label: run.status, variant: 'warn' };
  }

  switch (conclusion) {
    case 'success':
      return { label: 'success', variant: 'ok' };
    case 'failure':
    case 'timed_out':
    case 'startup_failure':
    case 'action_required':
      return { label: conclusion, variant: 'err' };
    case 'cancelled':
    case 'skipped':
    case 'neutral':
      return { label: conclusion };
    default:
      return { label: run.conclusion || run.status || 'unknown' };
  }
}

function renderToolStatusCard(
  state: DashboardState,
  vscode: VsCodeApi
): HTMLElement {
  const card = el('div', 'card');
  const heading = el('h2', undefined, 'Tool & Repository Status');
  card.append(heading);

  const grid = el('div', 'grid-2');
  const { toolStatus } = state;

  // gh CLI
  const ghRow = el('div');
  const ghHeader = el('div', 'row');
  ghHeader.append(
    el('strong', undefined, 'GitHub CLI (gh):'),
    toolStatus.ghInstalled
      ? makeBadge('Installed', 'ok')
      : makeBadge('Missing', 'err')
  );
  ghRow.append(ghHeader);
  if (toolStatus.ghVersion) {
    const ver = el('div', 'muted', toolStatus.ghVersion);
    ver.style.marginTop = '4px';
    ghRow.append(ver);
  } else if (!toolStatus.ghInstalled) {
    const hint = el(
      'div',
      'muted',
      'Install GitHub CLI from https://cli.github.com and restart VS Code.'
    );
    hint.style.marginTop = '4px';
    ghRow.append(hint);
  }
  grid.append(ghRow);

  // gh auth
  const authRow = el('div');
  const authHeader = el('div', 'row');
  authHeader.append(
    el('strong', undefined, 'GitHub Auth:'),
    toolStatus.authenticated
      ? makeBadge('Authenticated', 'ok')
      : makeBadge('Not authenticated', 'warn')
  );
  authRow.append(authHeader);
  if (toolStatus.authenticated && toolStatus.authSummary) {
    const firstLine = toolStatus.authSummary.split(/\r?\n/)[0] ?? '';
    const summary = el('div', 'muted', firstLine);
    summary.style.marginTop = '4px';
    authRow.append(summary);
  } else if (toolStatus.ghInstalled && !toolStatus.authenticated) {
    const hint = el('div', 'muted', 'Authenticate with GitHub CLI:');
    hint.style.marginTop = '4px';
    authRow.append(hint, makeCopySnippet(GH_AUTH_LOGIN_CMD, vscode));
  }
  grid.append(authRow);

  // gh-aw extension
  const awRow = el('div');
  const awHeader = el('div', 'row');
  awHeader.append(
    el('strong', undefined, 'Agentic Extension (gh-aw):'),
    toolStatus.ghAwInstalled
      ? makeBadge('Installed', 'ok')
      : makeBadge('Optional · Missing', 'warn')
  );
  awRow.append(awHeader);
  if (toolStatus.ghAwInstalled && toolStatus.ghAwVersion) {
    const ver = el('div', 'muted', toolStatus.ghAwVersion);
    ver.style.marginTop = '4px';
    awRow.append(ver);
  } else if (!toolStatus.ghAwInstalled) {
    const hint = el('div', 'muted', 'Install the gh-aw extension to compile & audit agentic workflows:');
    hint.style.marginTop = '4px';
    awRow.append(hint, makeCopySnippet(GH_AW_INSTALL_CMD, vscode));
  }
  grid.append(awRow);

  // Repository slug
  const repoRow = el('div');
  const repoHeader = el('div', 'row');
  repoHeader.append(
    el('strong', undefined, 'Repository:'),
    toolStatus.repoSlug
      ? makeBadge(toolStatus.repoSlug, 'ok')
      : makeBadge(state.workspacePresent ? 'Not detected' : 'No workspace')
  );
  repoRow.append(repoHeader);
  if (!toolStatus.repoSlug) {
    const hint = el(
      'div',
      'muted',
      state.workspacePresent
        ? 'Open a folder linked to a GitHub remote to enable repository queries.'
        : 'Open a workspace folder to manage workflows.'
    );
    hint.style.marginTop = '4px';
    repoRow.append(hint);
  }
  grid.append(repoRow);

  card.append(grid);
  return card;
}

function renderWorkflowSummarySection(state: DashboardState): HTMLElement {
  const section = el('div', 'card');
  const heading = el('h2', undefined, 'Workflow Summary');
  section.append(heading);

  const grid = el('div', 'grid-2');
  const { workflowStats } = state;

  grid.append(
    makeStatCard('Total Workflows', String(workflowStats.total)),
    makeStatCard('Actions (.yml / .yaml)', String(workflowStats.actions)),
    makeStatCard('Agentic (.md)', String(workflowStats.agentic)),
    makeStatCard(
      'Agentic Lock Status',
      `${workflowStats.compiled} / ${workflowStats.agentic}`,
      `${workflowStats.compiled} compiled · ${workflowStats.uncompiled} uncompiled`
    )
  );

  section.append(grid);
  return section;
}

function renderQuickActionsCard(vscode: VsCodeApi): HTMLElement {
  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Quick Actions'));

  const row = el('div', 'row');
  for (const action of QUICK_ACTIONS) {
    const btn = el(
      'button',
      action.secondary ? 'secondary' : undefined,
      action.label
    );
    btn.type = 'button';
    btn.addEventListener('click', () => {
      vscode.postMessage({ type: 'execCommand', payload: action.command });
    });
    row.append(btn);
  }

  card.append(row);
  return card;
}

function renderRecentRunsCard(state: DashboardState): HTMLElement {
  const card = el('div', 'card');

  const headerRow = el('div', 'row space-between');
  headerRow.style.marginBottom = '10px';
  const heading = el('h2', undefined, 'Recent Runs (Last 10)');
  heading.style.marginBottom = '0';
  headerRow.append(heading);

  if (state.runs.length > 0) {
    const statsRow = el('div', 'row');
    statsRow.append(
      makeBadge(`Total: ${state.runStats.total}`),
      makeBadge(`Success: ${state.runStats.success}`, 'ok'),
      makeBadge(`Failure: ${state.runStats.failure}`, state.runStats.failure > 0 ? 'err' : undefined),
      makeBadge(`Active: ${state.runStats.active}`, state.runStats.active > 0 ? 'warn' : undefined)
    );
    headerRow.append(statsRow);
  }

  card.append(headerRow);

  if (state.runs.length === 0) {
    const message =
      state.runsMessage ?? 'No recent workflow runs found for this repository.';
    const banner = el(
      'div',
      state.toolStatus.ghInstalled && state.toolStatus.authenticated
        ? 'banner info'
        : 'banner',
      message
    );
    banner.style.marginBottom = '0';
    card.append(banner);
    return card;
  }

  const table = el('table');
  const thead = el('thead');
  const headRow = el('tr');
  for (const col of ['Workflow', 'Branch', 'Status / Conclusion', 'Created']) {
    headRow.append(el('th', undefined, col));
  }
  thead.append(headRow);

  const tbody = el('tbody');
  for (const run of state.runs) {
    const tr = el('tr');
    const wfName = run.workflowName || run.name || `#${run.databaseId}`;
    const nameCell = el('td', undefined, wfName);
    if (run.name && run.workflowName && run.name !== run.workflowName) {
      const titleSub = el('div', 'muted', run.name);
      titleSub.style.fontSize = '0.85em';
      nameCell.append(titleSub);
    }

    const branchCell = el('td', undefined, run.headBranch || '-');

    const statusCell = el('td');
    const badgeInfo = getRunBadge(run);
    statusCell.append(makeBadge(badgeInfo.label, badgeInfo.variant));

    const createdCell = el('td', 'muted', formatTimestamp(run.createdAt));
    if (run.createdAt) {
      createdCell.title = run.createdAt;
    }

    tr.append(nameCell, branchCell, statusCell, createdCell);
    tbody.append(tr);
  }

  table.append(thead, tbody);
  card.append(table);
  return card;
}

export function mountDashboardView(root: HTMLElement, vscode: VsCodeApi): void {
  let loading = true;
  let currentState: DashboardState | undefined = vscode.getState<DashboardState>();
  if (currentState) {
    loading = false;
  }

  const render = (): void => {
    root.replaceChildren();

    const header = el('div', 'row space-between');
    header.style.marginBottom = '14px';

    const titleGroup = el('div');
    const title = el('h1', undefined, 'GitHub Workflow Studio');
    title.style.marginBottom = '2px';
    const subtitleText = currentState?.refreshedAt
      ? `Last updated: ${formatTimestamp(currentState.refreshedAt)}`
      : 'Overview of tools, workflows, and recent GitHub Actions runs';
    const subtitle = el('div', 'muted', subtitleText);
    subtitle.style.fontSize = '0.88em';
    titleGroup.append(title, subtitle);

    const refreshBtn = el('button', undefined, loading ? 'Refreshing...' : 'Refresh');
    refreshBtn.type = 'button';
    refreshBtn.disabled = loading;
    refreshBtn.addEventListener('click', () => {
      loading = true;
      render();
      vscode.postMessage({ type: 'refresh' });
    });

    header.append(titleGroup, refreshBtn);
    root.append(header);

    if (!currentState) {
      const loadingCard = el('div', 'card');
      loadingCard.append(el('div', 'muted', 'Loading dashboard status...'));
      root.append(loadingCard);
      return;
    }

    root.append(
      renderToolStatusCard(currentState, vscode),
      renderWorkflowSummarySection(currentState),
      renderQuickActionsCard(vscode),
      renderRecentRunsCard(currentState)
    );
  };

  window.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data as { type?: string; payload?: unknown } | undefined;
    if (!msg || msg.type !== 'dashboard:state' || !msg.payload) {
      return;
    }
    currentState = msg.payload as DashboardState;
    loading = false;
    vscode.setState(currentState);
    render();
  });

  render();
  vscode.postMessage({ type: 'ready' });
}
