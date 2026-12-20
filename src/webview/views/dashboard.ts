import type { WorkflowFile, WorkflowRun } from '../../core/types';
import type { DashboardState } from '../../modules/dashboard/logic';
import { t } from '../i18n';
import type { VsCodeApi } from '../main';

type DashboardStateWithWorkflows = DashboardState & {
  workflows?: WorkflowFile[];
};

interface WizardCardDef {
  titleKey: string;
  descKey: string;
  command: string;
}

interface QuickAction {
  labelKey: string;
  command: string;
  secondary?: boolean;
}

const WIZARD_CARDS: WizardCardDef[] = [
  {
    titleKey: 'dashboard.getStarted.ci.title',
    descKey: 'dashboard.getStarted.ci.desc',
    command: 'workflowStudio.wizardCI',
  },
  {
    titleKey: 'dashboard.getStarted.cd.title',
    descKey: 'dashboard.getStarted.cd.desc',
    command: 'workflowStudio.wizardCD',
  },
  {
    titleKey: 'dashboard.getStarted.agentic.title',
    descKey: 'dashboard.getStarted.agentic.desc',
    command: 'workflowStudio.wizardAgentic',
  },
  {
    titleKey: 'dashboard.getStarted.protection.title',
    descKey: 'dashboard.getStarted.protection.desc',
    command: 'workflowStudio.wizardProtection',
  },
];

const QUICK_ACTIONS: QuickAction[] = [
  { labelKey: 'dashboard.actions.newWorkflow', command: 'workflowStudio.newWorkflow' },
  { labelKey: 'dashboard.actions.newAgentic', command: 'workflowStudio.newAgenticWorkflow' },
  {
    labelKey: 'dashboard.actions.compileAgentic',
    command: 'workflowStudio.compileAgentic',
    secondary: true,
  },
  {
    labelKey: 'dashboard.actions.agenticStatus',
    command: 'workflowStudio.agenticStatus',
    secondary: true,
  },
  {
    labelKey: 'dashboard.actions.manageSecrets',
    command: 'workflowStudio.manageSecrets',
    secondary: true,
  },
  {
    labelKey: 'dashboard.actions.manageRulesets',
    command: 'workflowStudio.manageRulesets',
    secondary: true,
  },
  {
    labelKey: 'dashboard.actions.openSettings',
    command: 'workflowStudio.openSettings',
    secondary: true,
  },
];

const GH_AW_INSTALL_CMD = 'gh extension install github/gh-aw';
const GH_AUTH_LOGIN_CMD = 'gh auth login';

const CI_WORKFLOW_RE = /(^|[^a-z])(ci|test|tests|build)([^a-z]|$)/i;
const CD_WORKFLOW_RE =
  /(^|[^a-z])(cd|deploy|deployment|release|pages|docker)([^a-z]|$)/i;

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

function execCommand(vscode: VsCodeApi, command: string): void {
  vscode.postMessage({ type: 'execCommand', payload: command });
}

function makeCopySnippet(command: string, vscode: VsCodeApi): HTMLElement {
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

  const copyBtn = el('button', 'secondary', t('common.copy'));
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'copyText', payload: command });
    copyBtn.textContent = t('common.copied');
    window.setTimeout(() => {
      copyBtn.textContent = t('common.copy');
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
      return { label: t('dashboard.runs.badge.success'), variant: 'ok' };
    case 'failure':
      return { label: t('dashboard.runs.badge.failure'), variant: 'err' };
    case 'timed_out':
      return { label: t('dashboard.runs.badge.timed_out'), variant: 'err' };
    case 'startup_failure':
      return {
        label: t('dashboard.runs.badge.startup_failure'),
        variant: 'err',
      };
    case 'action_required':
      return {
        label: t('dashboard.runs.badge.action_required'),
        variant: 'err',
      };
    case 'cancelled':
      return { label: t('dashboard.runs.badge.cancelled') };
    case 'skipped':
      return { label: t('dashboard.runs.badge.skipped') };
    case 'neutral':
      return { label: t('dashboard.runs.badge.neutral') };
    default:
      return {
        label:
          run.conclusion || run.status || t('dashboard.runs.badge.unknown'),
      };
  }
}

function hasCiWorkflow(state: DashboardStateWithWorkflows): boolean {
  if (state.workflowStats.actions > 0) {
    return true;
  }
  if (
    state.workflows?.some(
      (wf) => CI_WORKFLOW_RE.test(wf.fileName) || CI_WORKFLOW_RE.test(wf.name)
    )
  ) {
    return true;
  }
  return state.runs.some(
    (run) =>
      CI_WORKFLOW_RE.test(run.workflowName) || CI_WORKFLOW_RE.test(run.name)
  );
}

function hasCdWorkflow(state: DashboardStateWithWorkflows): boolean {
  if (
    state.workflows?.some(
      (wf) => CD_WORKFLOW_RE.test(wf.fileName) || CD_WORKFLOW_RE.test(wf.name)
    )
  ) {
    return true;
  }
  return state.runs.some(
    (run) =>
      CD_WORKFLOW_RE.test(run.workflowName) || CD_WORKFLOW_RE.test(run.name)
  );
}

function hasAgenticWorkflow(state: DashboardStateWithWorkflows): boolean {
  if (state.workflowStats.agentic > 0) {
    return true;
  }
  return Boolean(state.workflows?.some((wf) => wf.kind === 'agentic'));
}

function renderGetStartedCard(vscode: VsCodeApi): HTMLElement {
  const card = el('div', 'card');
  card.append(el('h2', undefined, t('dashboard.getStarted.title')));
  const subtitle = el('p', 'muted', t('dashboard.getStarted.subtitle'));
  subtitle.style.marginTop = '0';
  subtitle.style.marginBottom = '12px';
  card.append(subtitle);

  const grid = el('div', 'choice-grid');
  for (const item of WIZARD_CARDS) {
    const btn = el('button', 'choice-card');
    btn.type = 'button';

    const title = el('strong', undefined, t(item.titleKey));
    title.style.display = 'block';
    title.style.marginBottom = '4px';

    const desc = el('span', 'muted', t(item.descKey));
    desc.style.fontSize = '0.88em';

    btn.append(title, desc);
    btn.addEventListener('click', () => {
      execCommand(vscode, item.command);
    });
    grid.append(btn);
  }

  card.append(grid);
  return card;
}

function makeChecklistRow(opts: {
  done?: boolean;
  label: string;
  badgeText: string;
  badgeVariant?: 'ok' | 'warn' | 'err';
  hint?: string;
  actions?: HTMLElement[];
}): HTMLElement {
  const rowWrap = el('div');
  rowWrap.style.padding = '8px 0';
  rowWrap.style.borderBottom =
    '1px solid var(--vscode-panel-border, var(--vscode-widget-border))';

  const top = el('div', 'row space-between');
  const left = el('div', 'row');
  const icon = el(
    'span',
    undefined,
    opts.done === true ? '✓' : opts.done === false ? '○' : '•'
  );
  icon.style.fontWeight = '700';
  icon.style.minWidth = '14px';

  left.append(icon, el('strong', undefined, opts.label));

  const right = el('div', 'row');
  right.append(makeBadge(opts.badgeText, opts.badgeVariant));
  if (opts.actions) {
    for (const actionEl of opts.actions) {
      right.append(actionEl);
    }
  }

  top.append(left, right);
  rowWrap.append(top);

  if (opts.hint) {
    const hintEl = el('div', 'muted', opts.hint);
    hintEl.style.fontSize = '0.86em';
    hintEl.style.marginTop = '4px';
    hintEl.style.paddingLeft = '24px';
    rowWrap.append(hintEl);
  }

  return rowWrap;
}

function renderSetupChecklistCard(
  state: DashboardStateWithWorkflows,
  vscode: VsCodeApi
): HTMLElement {
  const card = el('div', 'card');

  const ghOk = state.toolStatus.ghInstalled;
  const authOk = state.toolStatus.authenticated;
  const ciOk = hasCiWorkflow(state);
  const cdOk = hasCdWorkflow(state);
  const agenticOk = hasAgenticWorkflow(state);

  const coreDoneCount = [ghOk, authOk, ciOk, cdOk].filter(Boolean).length;
  const coreTotal = 4;

  const headerRow = el('div', 'row space-between');
  const heading = el('h2', undefined, t('dashboard.checklist.title'));
  heading.style.marginBottom = '0';
  headerRow.append(
    heading,
    el(
      'span',
      'muted',
      t('dashboard.checklist.progress', {
        done: coreDoneCount,
        total: coreTotal,
      })
    )
  );
  card.append(headerRow);

  const track = el('div', 'progress-track');
  const fill = el('div', 'progress-fill');
  fill.style.width = `${Math.round((coreDoneCount / coreTotal) * 100)}%`;
  track.append(fill);
  card.append(track);

  const list = el('div');

  // 1. gh CLI installed
  list.append(
    makeChecklistRow({
      done: ghOk,
      label: t('dashboard.checklist.gh.label'),
      badgeText: ghOk
        ? t('dashboard.checklist.gh.ok')
        : t('dashboard.checklist.gh.missing'),
      badgeVariant: ghOk ? 'ok' : 'err',
      hint: ghOk ? undefined : t('dashboard.checklist.gh.hint'),
    })
  );

  // 2. Logged in to GitHub
  list.append(
    makeChecklistRow({
      done: authOk,
      label: t('dashboard.checklist.auth.label'),
      badgeText: authOk
        ? t('dashboard.checklist.auth.ok')
        : t('dashboard.checklist.auth.missing'),
      badgeVariant: authOk ? 'ok' : 'warn',
      hint: authOk ? undefined : t('dashboard.checklist.auth.hint'),
    })
  );

  // 3. CI workflow exists
  const ciActions: HTMLElement[] = [];
  if (!ciOk) {
    const btn = el('button', 'secondary', t('dashboard.checklist.ci.cta'));
    btn.type = 'button';
    btn.addEventListener('click', () =>
      execCommand(vscode, 'workflowStudio.wizardCI')
    );
    ciActions.push(btn);
  }
  list.append(
    makeChecklistRow({
      done: ciOk,
      label: t('dashboard.checklist.ci.label'),
      badgeText: ciOk
        ? t('dashboard.checklist.ci.ok')
        : t('dashboard.checklist.ci.missing'),
      badgeVariant: ciOk ? 'ok' : 'warn',
      actions: ciActions,
    })
  );

  // 4. CD workflow exists
  const cdActions: HTMLElement[] = [];
  if (!cdOk) {
    const btn = el('button', 'secondary', t('dashboard.checklist.cd.cta'));
    btn.type = 'button';
    btn.addEventListener('click', () =>
      execCommand(vscode, 'workflowStudio.wizardCD')
    );
    cdActions.push(btn);
  }
  list.append(
    makeChecklistRow({
      done: cdOk,
      label: t('dashboard.checklist.cd.label'),
      badgeText: cdOk
        ? t('dashboard.checklist.cd.ok')
        : t('dashboard.checklist.cd.missing'),
      badgeVariant: cdOk ? 'ok' : undefined,
      actions: cdActions,
    })
  );

  // 5. AI agentic workflow exists (optional bonus)
  const agenticActions: HTMLElement[] = [];
  if (!agenticOk) {
    const btn = el(
      'button',
      'secondary',
      t('dashboard.checklist.agentic.cta')
    );
    btn.type = 'button';
    btn.addEventListener('click', () =>
      execCommand(vscode, 'workflowStudio.wizardAgentic')
    );
    agenticActions.push(btn);
  }
  list.append(
    makeChecklistRow({
      done: agenticOk,
      label: t('dashboard.checklist.agentic.label'),
      badgeText: agenticOk
        ? t('dashboard.checklist.agentic.ok')
        : t('dashboard.checklist.agentic.missing'),
      badgeVariant: agenticOk ? 'ok' : undefined,
      actions: agenticActions,
    })
  );

  // 6. Branch protection (cannot verify without host call -> clickable Review / Setup)
  const protReviewBtn = el(
    'button',
    'secondary',
    t('dashboard.checklist.protection.cta')
  );
  protReviewBtn.type = 'button';
  protReviewBtn.addEventListener('click', () =>
    execCommand(vscode, 'workflowStudio.wizardProtection')
  );
  const protRulesetsBtn = el(
    'button',
    'secondary',
    t('dashboard.checklist.protection.rulesets')
  );
  protRulesetsBtn.type = 'button';
  protRulesetsBtn.addEventListener('click', () =>
    execCommand(vscode, 'workflowStudio.manageRulesets')
  );
  const protRow = makeChecklistRow({
    label: t('dashboard.checklist.protection.label'),
    badgeText: t('dashboard.checklist.protection.status'),
    hint: t('dashboard.checklist.protection.hint'),
    actions: [protReviewBtn, protRulesetsBtn],
  });
  protRow.style.borderBottom = 'none';
  protRow.style.paddingBottom = '0';
  list.append(protRow);

  card.append(list);
  return card;
}

function renderToolStatusCard(
  state: DashboardState,
  vscode: VsCodeApi
): HTMLElement {
  const card = el('div', 'card');
  const heading = el('h2', undefined, t('dashboard.tools.title'));
  card.append(heading);

  const grid = el('div', 'grid-2');
  const { toolStatus } = state;

  // gh CLI
  const ghRow = el('div');
  const ghHeader = el('div', 'row');
  ghHeader.append(
    el('strong', undefined, t('dashboard.tools.ghLabel')),
    toolStatus.ghInstalled
      ? makeBadge(t('dashboard.tools.ghInstalled'), 'ok')
      : makeBadge(t('dashboard.tools.ghMissing'), 'err')
  );
  ghRow.append(ghHeader);
  if (toolStatus.ghVersion) {
    const ver = el('div', 'muted', toolStatus.ghVersion);
    ver.style.marginTop = '4px';
    ghRow.append(ver);
  } else if (!toolStatus.ghInstalled) {
    const hint = el('div', 'muted', t('dashboard.tools.ghHint'));
    hint.style.marginTop = '4px';
    ghRow.append(hint);
  }
  grid.append(ghRow);

  // gh auth
  const authRow = el('div');
  const authHeader = el('div', 'row');
  authHeader.append(
    el('strong', undefined, t('dashboard.tools.authLabel')),
    toolStatus.authenticated
      ? makeBadge(t('dashboard.tools.authOk'), 'ok')
      : makeBadge(t('dashboard.tools.authMissing'), 'warn')
  );
  authRow.append(authHeader);
  if (toolStatus.authenticated && toolStatus.authSummary) {
    const firstLine = toolStatus.authSummary.split(/\r?\n/)[0] ?? '';
    const summary = el('div', 'muted', firstLine);
    summary.style.marginTop = '4px';
    authRow.append(summary);
  } else if (toolStatus.ghInstalled && !toolStatus.authenticated) {
    const hint = el('div', 'muted', t('dashboard.tools.authHint'));
    hint.style.marginTop = '4px';
    authRow.append(hint, makeCopySnippet(GH_AUTH_LOGIN_CMD, vscode));
  }
  grid.append(authRow);

  // gh-aw extension
  const awRow = el('div');
  const awHeader = el('div', 'row');
  awHeader.append(
    el('strong', undefined, t('dashboard.tools.awLabel')),
    toolStatus.ghAwInstalled
      ? makeBadge(t('dashboard.tools.awInstalled'), 'ok')
      : makeBadge(t('dashboard.tools.awMissing'), 'warn')
  );
  awRow.append(awHeader);
  if (toolStatus.ghAwInstalled && toolStatus.ghAwVersion) {
    const ver = el('div', 'muted', toolStatus.ghAwVersion);
    ver.style.marginTop = '4px';
    awRow.append(ver);
  } else if (!toolStatus.ghAwInstalled) {
    const hint = el('div', 'muted', t('dashboard.tools.awHint'));
    hint.style.marginTop = '4px';
    awRow.append(hint, makeCopySnippet(GH_AW_INSTALL_CMD, vscode));
  }
  grid.append(awRow);

  // Repository slug
  const repoRow = el('div');
  const repoHeader = el('div', 'row');
  repoHeader.append(
    el('strong', undefined, t('dashboard.tools.repoLabel')),
    toolStatus.repoSlug
      ? makeBadge(toolStatus.repoSlug, 'ok')
      : makeBadge(
          state.workspacePresent
            ? t('dashboard.tools.repoNotDetected')
            : t('dashboard.tools.repoNoWorkspace')
        )
  );
  repoRow.append(repoHeader);
  if (!toolStatus.repoSlug) {
    const hint = el(
      'div',
      'muted',
      state.workspacePresent
        ? t('dashboard.tools.repoHintWorkspace')
        : t('dashboard.tools.repoHintNoWorkspace')
    );
    hint.style.marginTop = '4px';
    repoRow.append(hint);
  }
  grid.append(repoRow);

  card.append(grid);
  return card;
}

function renderWorkflowSummarySection(
  state: DashboardState,
  vscode: VsCodeApi
): HTMLElement {
  const section = el('div', 'card');
  const heading = el('h2', undefined, t('dashboard.summary.title'));
  section.append(heading);

  const { workflowStats } = state;

  if (workflowStats.total === 0) {
    const box = el('div', 'info-box');
    box.style.marginBottom = '0';
    const emptyTitle = el('strong', undefined, t('dashboard.summary.emptyTitle'));
    emptyTitle.style.display = 'block';
    emptyTitle.style.marginBottom = '4px';
    const emptyBody = el('p', 'muted', t('dashboard.summary.emptyBody'));
    emptyBody.style.margin = '0 0 10px 0';

    const btnRow = el('div', 'row');
    const wizBtn = el('button', undefined, t('dashboard.summary.emptyCtaWizard'));
    wizBtn.type = 'button';
    wizBtn.addEventListener('click', () =>
      execCommand(vscode, 'workflowStudio.wizardCI')
    );
    const newBtn = el('button', 'secondary', t('dashboard.summary.emptyCtaNew'));
    newBtn.type = 'button';
    newBtn.addEventListener('click', () =>
      execCommand(vscode, 'workflowStudio.newWorkflow')
    );
    btnRow.append(wizBtn, newBtn);

    box.append(emptyTitle, emptyBody, btnRow);
    section.append(box);
    return section;
  }

  const grid = el('div', 'grid-2');

  grid.append(
    makeStatCard(t('dashboard.summary.total'), String(workflowStats.total)),
    makeStatCard(
      t('dashboard.summary.actions'),
      String(workflowStats.actions)
    ),
    makeStatCard(
      t('dashboard.summary.agentic'),
      String(workflowStats.agentic)
    ),
    makeStatCard(
      t('dashboard.summary.lockStatus'),
      `${workflowStats.compiled} / ${workflowStats.agentic}`,
      t('dashboard.summary.lockSub', {
        compiled: workflowStats.compiled,
        uncompiled: workflowStats.uncompiled,
      })
    )
  );

  section.append(grid);
  return section;
}

function renderQuickActionsCard(vscode: VsCodeApi): HTMLElement {
  const card = el('div', 'card');
  card.append(el('h2', undefined, t('dashboard.actions.title')));

  const row = el('div', 'row');
  for (const action of QUICK_ACTIONS) {
    const btn = el(
      'button',
      action.secondary ? 'secondary' : undefined,
      t(action.labelKey)
    );
    btn.type = 'button';
    btn.addEventListener('click', () => {
      execCommand(vscode, action.command);
    });
    row.append(btn);
  }

  card.append(row);
  return card;
}

function renderRecentRunsCard(
  state: DashboardState,
  vscode: VsCodeApi
): HTMLElement {
  const card = el('div', 'card');

  const headerRow = el('div', 'row space-between');
  headerRow.style.marginBottom = '10px';
  const heading = el('h2', undefined, t('dashboard.runs.title'));
  heading.style.marginBottom = '0';
  headerRow.append(heading);

  if (state.runs.length > 0) {
    const statsRow = el('div', 'row');
    statsRow.append(
      makeBadge(
        t('dashboard.runs.statTotal', { count: state.runStats.total })
      ),
      makeBadge(
        t('dashboard.runs.statSuccess', { count: state.runStats.success }),
        'ok'
      ),
      makeBadge(
        t('dashboard.runs.statFailure', { count: state.runStats.failure }),
        state.runStats.failure > 0 ? 'err' : undefined
      ),
      makeBadge(
        t('dashboard.runs.statActive', { count: state.runStats.active }),
        state.runStats.active > 0 ? 'warn' : undefined
      )
    );
    headerRow.append(statsRow);
  }

  card.append(headerRow);

  if (state.runs.length === 0) {
    const message = state.runsMessage ?? t('dashboard.runs.emptyFallback');
    const banner = el(
      'div',
      state.toolStatus.ghInstalled && state.toolStatus.authenticated
        ? 'banner info'
        : 'banner',
      message
    );
    card.append(banner);

    const hint = el('p', 'muted', t('dashboard.runs.emptyHint'));
    hint.style.margin = '0 0 10px 0';
    card.append(hint);

    const ctaRow = el('div', 'row');
    if (state.workflowStats.total === 0) {
      const setupBtn = el('button', 'secondary', t('dashboard.runs.ctaSetupCi'));
      setupBtn.type = 'button';
      setupBtn.addEventListener('click', () =>
        execCommand(vscode, 'workflowStudio.wizardCI')
      );
      ctaRow.append(setupBtn);
    } else if (state.toolStatus.ghInstalled && state.toolStatus.authenticated) {
      const runBtn = el('button', 'secondary', t('dashboard.runs.ctaRun'));
      runBtn.type = 'button';
      runBtn.addEventListener('click', () =>
        execCommand(vscode, 'workflowStudio.runWorkflow')
      );
      ctaRow.append(runBtn);
    }
    if (ctaRow.childElementCount > 0) {
      card.append(ctaRow);
    }

    return card;
  }

  const table = el('table');
  const thead = el('thead');
  const headRow = el('tr');
  for (const col of [
    t('dashboard.runs.colWorkflow'),
    t('dashboard.runs.colBranch'),
    t('dashboard.runs.colStatus'),
    t('dashboard.runs.colCreated'),
  ]) {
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
  let currentState: DashboardStateWithWorkflows | undefined =
    vscode.getState<DashboardStateWithWorkflows>();
  if (currentState) {
    loading = false;
  }

  const render = (): void => {
    root.replaceChildren();

    const header = el('div', 'row space-between');
    header.style.marginBottom = '14px';

    const titleGroup = el('div');
    const title = el('h1', undefined, t('dashboard.title'));
    title.style.marginBottom = '2px';
    const subtitleText = currentState?.refreshedAt
      ? t('dashboard.subtitleUpdated', {
          time: formatTimestamp(currentState.refreshedAt),
        })
      : t('dashboard.subtitleOverview');
    const subtitle = el('div', 'muted', subtitleText);
    subtitle.style.fontSize = '0.88em';
    titleGroup.append(title, subtitle);

    const refreshBtn = el(
      'button',
      undefined,
      loading ? t('dashboard.refreshing') : t('common.refresh')
    );
    refreshBtn.type = 'button';
    refreshBtn.disabled = loading;
    refreshBtn.addEventListener('click', () => {
      loading = true;
      render();
      vscode.postMessage({ type: 'refresh' });
    });

    header.append(titleGroup, refreshBtn);
    root.append(header);

    root.append(renderGetStartedCard(vscode));

    if (!currentState) {
      const loadingCard = el('div', 'card');
      loadingCard.append(el('div', 'muted', t('dashboard.loading')));
      root.append(loadingCard);
      return;
    }

    root.append(
      renderSetupChecklistCard(currentState, vscode),
      renderToolStatusCard(currentState, vscode),
      renderWorkflowSummarySection(currentState, vscode),
      renderQuickActionsCard(vscode),
      renderRecentRunsCard(currentState, vscode)
    );
  };

  window.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data as { type?: string; payload?: unknown } | undefined;
    if (!msg || msg.type !== 'dashboard:state' || !msg.payload) {
      return;
    }
    currentState = msg.payload as DashboardStateWithWorkflows;
    loading = false;
    vscode.setState(currentState);
    render();
  });

  render();
  vscode.postMessage({ type: 'ready' });
}
