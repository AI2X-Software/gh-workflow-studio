import type {
  EnvironmentItem,
  RulesetItem,
  SecretItem,
  VariableItem,
} from '../../core/types';
import type {
  SecretLintWarning,
  SettingsActionResult,
  SettingsStatePayload,
  SettingsTab,
} from '../../modules/settings/protocol';
import { t } from '../i18n';
import type { VsCodeApi } from '../main';

type RulesetPresetId = 'solo' | 'team' | 'strict';

interface RulesetDraft {
  id?: number;
  name: string;
  target: 'branch' | 'tag';
  enforcement: 'active' | 'disabled' | 'evaluate';
  branchesText: string;
  requiredReviewCount: number;
  selectedChecks: string[];
  manualCheckInput: string;
  blockForcePush: boolean;
  requireLinearHistory: boolean;
  raw?: Record<string, unknown>;
}

interface RulesetPreset {
  id: RulesetPresetId;
  defaultName: string;
  requiredReviewCount: number;
  blockForcePush: boolean;
  requireLinearHistory: boolean;
}

const RULESET_PRESETS: RulesetPreset[] = [
  {
    id: 'solo',
    defaultName: 'Protect main',
    requiredReviewCount: 0,
    blockForcePush: true,
    requireLinearHistory: false,
  },
  {
    id: 'team',
    defaultName: 'Protect main (Team)',
    requiredReviewCount: 1,
    blockForcePush: true,
    requireLinearHistory: false,
  },
  {
    id: 'strict',
    defaultName: 'Protect main (Strict)',
    requiredReviewCount: 2,
    blockForcePush: true,
    requireLinearHistory: true,
  },
];

const PRESET_DEFAULT_NAMES = new Set(RULESET_PRESETS.map((p) => p.defaultName));

function emptyRulesetDraft(): RulesetDraft {
  return {
    name: 'Protect main',
    target: 'branch',
    enforcement: 'active',
    branchesText: 'refs/heads/main',
    requiredReviewCount: 0,
    selectedChecks: [],
    manualCheckInput: '',
    blockForcePush: true,
    requireLinearHistory: false,
  };
}

function rulesetToDraft(item: RulesetItem): RulesetDraft {
  return {
    id: item.id,
    name: item.name,
    target: item.target,
    enforcement: item.enforcement,
    branchesText: item.branches.join(', '),
    requiredReviewCount: item.requiredReviewCount,
    selectedChecks: [...item.requiredStatusChecks],
    manualCheckInput: '',
    blockForcePush: item.blockForcePush,
    requireLinearHistory: item.requireLinearHistory,
    raw: item.raw,
  };
}

function detectMatchingPreset(draft: RulesetDraft): RulesetPresetId | null {
  for (const preset of RULESET_PRESETS) {
    if (
      draft.target === 'branch' &&
      draft.enforcement === 'active' &&
      draft.requiredReviewCount === preset.requiredReviewCount &&
      draft.blockForcePush === preset.blockForcePush &&
      draft.requireLinearHistory === preset.requireLinearHistory
    ) {
      return preset.id;
    }
  }
  return null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: { className?: string; text?: string }
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts?.className) {
    node.className = opts.className;
  }
  if (opts?.text !== undefined) {
    node.textContent = opts.text;
  }
  return node;
}

function makeInfoBox(title: string, body: string): HTMLElement {
  const box = el('div', { className: 'info-box' });
  const heading = el('strong', { text: title });
  heading.style.display = 'block';
  heading.style.marginBottom = '4px';
  const p = el('div', { className: 'muted', text: body });
  box.append(heading, p);
  return box;
}

function makeFieldLabel(
  labelText: string,
  tooltipText: string,
  htmlFor?: string
): HTMLLabelElement {
  const label = el('label');
  if (htmlFor) {
    label.htmlFor = htmlFor;
  }
  label.append(document.createTextNode(labelText));
  const tip = el('span', { className: 'tip-icon', text: 'ⓘ' });
  tip.title = tooltipText;
  tip.setAttribute('aria-label', tooltipText);
  label.appendChild(tip);
  return label;
}

function makeHelper(text: string): HTMLElement {
  return el('span', { className: 'helper', text });
}

function focusElement(id: string): void {
  queueMicrotask(() => {
    const target = document.getElementById(id) as HTMLElement | null;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus();
    }
  });
}

function formatDate(iso: string): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
}

export function mountSettingsView(root: HTMLElement, vscode: VsCodeApi): void {
  let state: SettingsStatePayload = {
    activeTab: 'secrets',
    secretScope: 'repo',
    variableScope: 'repo',
    secrets: [],
    variables: [],
    environments: [],
    rulesets: [],
    jobNames: [],
    lintWarnings: [],
  };

  let loading = true;
  let busy = false;
  let feedback: { ok: boolean; message: string } | null = null;
  let confirmDeleteKey: string | null = null;
  let focusSecretValueOnRender = false;
  let rulesetCustomizeOpen = false;
  let selectedPreset: RulesetPresetId | null = 'solo';

  // Drafts (never store secret values in state)
  let secretNameDraft = '';
  let variableNameDraft = '';
  let variableValueDraft = '';
  let envNameDraft = '';
  let envWaitTimerDraft = '';
  let rulesetDraft: RulesetDraft = emptyRulesetDraft();

  function post(type: string, payload?: unknown): void {
    vscode.postMessage({ type, payload });
  }

  function makeScopeOptions(selectedScope: string, id: string): HTMLSelectElement {
    const select = el('select');
    select.id = id;
    const repoOpt = el('option', { text: t('settings.scope.repo') });
    repoOpt.value = 'repo';
    if (selectedScope === 'repo') {
      repoOpt.selected = true;
    }
    select.appendChild(repoOpt);

    for (const env of state.environments) {
      const opt = el('option', {
        text: t('settings.scope.env', { name: env.name }),
      });
      opt.value = env.name;
      if (selectedScope === env.name) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
    return select;
  }

  function renderDeleteAction(key: string, onConfirm: () => void): HTMLElement {
    if (confirmDeleteKey === key) {
      const wrap = el('div', { className: 'row' });
      const confirmBtn = el('button', {
        className: 'danger',
        text: t('settings.confirm'),
      });
      confirmBtn.type = 'button';
      confirmBtn.disabled = busy;
      confirmBtn.addEventListener('click', () => {
        confirmDeleteKey = null;
        onConfirm();
      });

      const cancelBtn = el('button', {
        className: 'secondary',
        text: t('common.cancel'),
      });
      cancelBtn.type = 'button';
      cancelBtn.disabled = busy;
      cancelBtn.addEventListener('click', () => {
        confirmDeleteKey = null;
        render();
      });

      wrap.append(confirmBtn, cancelBtn);
      return wrap;
    }

    const delBtn = el('button', {
      className: 'danger',
      text: t('common.delete'),
    });
    delBtn.type = 'button';
    delBtn.disabled = busy;
    delBtn.addEventListener('click', () => {
      confirmDeleteKey = key;
      render();
    });
    return delBtn;
  }

  function renderEmptyState(
    title: string,
    body: string,
    ctaLabel: string,
    onCta: () => void
  ): HTMLElement {
    const wrap = el('div', { className: 'info-box' });
    wrap.style.marginBottom = '0';
    const strong = el('strong', { text: title });
    strong.style.display = 'block';
    strong.style.marginBottom = '4px';
    const desc = el('p', { className: 'muted', text: body });
    desc.style.margin = '0 0 10px 0';
    const ctaBtn = el('button', { className: 'secondary', text: ctaLabel });
    ctaBtn.type = 'button';
    ctaBtn.disabled = busy;
    ctaBtn.addEventListener('click', onCta);
    wrap.append(strong, desc, ctaBtn);
    return wrap;
  }

  function applyPreset(preset: RulesetPreset): void {
    selectedPreset = preset.id;
    const currentName = rulesetDraft.name.trim();
    if (!currentName || PRESET_DEFAULT_NAMES.has(currentName)) {
      rulesetDraft.name = preset.defaultName;
    }
    rulesetDraft.target = 'branch';
    rulesetDraft.enforcement = 'active';
    if (!rulesetDraft.branchesText.trim()) {
      rulesetDraft.branchesText = 'refs/heads/main';
    }
    rulesetDraft.requiredReviewCount = preset.requiredReviewCount;
    rulesetDraft.blockForcePush = preset.blockForcePush;
    rulesetDraft.requireLinearHistory = preset.requireLinearHistory;
  }

  function renderSecretsTab(container: HTMLElement): void {
    container.appendChild(
      makeInfoBox(t('settings.secrets.introTitle'), t('settings.secrets.introBody'))
    );

    if (state.sectionErrors?.secrets) {
      container.appendChild(
        el('div', { className: 'banner error', text: state.sectionErrors.secrets })
      );
    }

    const scopeCard = el('div', { className: 'card' });
    const scopeRow = el('div', { className: 'row space-between' });
    const scopeLeft = el('div', { className: 'field' });
    scopeLeft.style.minWidth = '260px';
    scopeLeft.style.marginBottom = '0';
    scopeLeft.appendChild(
      makeFieldLabel(
        t('settings.secrets.scopeLabel'),
        t('settings.secrets.scopeTip'),
        'secret-scope-select'
      )
    );
    const scopeSelect = makeScopeOptions(state.secretScope, 'secret-scope-select');
    scopeSelect.disabled = busy;
    scopeSelect.addEventListener('change', () => {
      confirmDeleteKey = null;
      feedback = null;
      busy = true;
      state.secretScope = scopeSelect.value;
      render();
      post('changeSecretScope', { scope: scopeSelect.value });
    });
    scopeLeft.append(scopeSelect, makeHelper(t('settings.secrets.scopeHelper')));
    scopeRow.appendChild(scopeLeft);
    scopeRow.appendChild(
      el('span', {
        className: 'muted',
        text: t('settings.secrets.count', {
          count: state.secrets.length,
          scope: state.secretScope,
        }),
      })
    );
    scopeCard.appendChild(scopeRow);
    container.appendChild(scopeCard);

    // Add / Update Secret form
    const formCard = el('div', { className: 'card' });
    formCard.appendChild(el('h2', { text: t('settings.secrets.formTitle') }));
    formCard.appendChild(
      el('p', {
        className: 'muted',
        text: t('settings.secrets.securityNote'),
      })
    );

    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    const nameField = el('div', { className: 'field' });
    const nameLabel = makeFieldLabel(
      t('settings.secrets.nameLabel'),
      t('settings.secrets.nameTip'),
      'secret-name-input'
    );
    const nameInput = el('input');
    nameInput.id = 'secret-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = t('settings.secrets.namePlaceholder');
    nameInput.value = secretNameDraft;
    nameInput.addEventListener('input', () => {
      secretNameDraft = nameInput.value;
    });
    nameField.append(
      nameLabel,
      nameInput,
      makeHelper(t('settings.secrets.nameHelper'))
    );

    const valField = el('div', { className: 'field' });
    const valLabel = makeFieldLabel(
      t('settings.secrets.valueLabel'),
      t('settings.secrets.valueTip'),
      'secret-value-input'
    );
    const valInput = el('input');
    valInput.id = 'secret-value-input';
    valInput.type = 'password';
    valInput.required = true;
    valInput.autocomplete = 'new-password';
    valInput.placeholder = t('settings.secrets.valuePlaceholder');
    valField.append(
      valLabel,
      valInput,
      makeHelper(t('settings.secrets.valueHelper'))
    );

    grid.append(nameField, valField);
    form.appendChild(grid);

    const submitBtn = el('button', { text: t('settings.secrets.saveBtn') });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const value = valInput.value;
      // Security: clear password field immediately on submit and never store value
      valInput.value = '';
      if (!name || !value) {
        feedback = { ok: false, message: t('settings.secrets.requiredError') };
        render();
        return;
      }
      secretNameDraft = '';
      feedback = null;
      busy = true;
      render();
      post('setSecret', { name, value, scope: state.secretScope });
    });

    formCard.appendChild(form);
    container.appendChild(formCard);

    if (focusSecretValueOnRender) {
      focusSecretValueOnRender = false;
      focusElement('secret-value-input');
    }

    // Secrets table
    const listCard = el('div', { className: 'card' });
    listCard.appendChild(el('h2', { text: t('settings.secrets.listTitle') }));

    if (state.secrets.length === 0) {
      listCard.appendChild(
        renderEmptyState(
          t('settings.secrets.emptyTitle'),
          t('settings.secrets.emptyBody'),
          t('settings.secrets.emptyCta'),
          () => focusElement('secret-name-input')
        )
      );
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of [
        t('settings.secrets.colName'),
        t('settings.secrets.colScope'),
        t('settings.secrets.colUpdated'),
        t('settings.secrets.colActions'),
      ]) {
        headRow.appendChild(el('th', { text: h }));
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      for (const item of state.secrets) {
        const tr = el('tr');
        const nameTd = el('td');
        nameTd.appendChild(el('code', { text: item.name }));
        tr.appendChild(nameTd);

        const scopeTd = el('td');
        scopeTd.appendChild(el('span', { className: 'badge', text: item.scope }));
        tr.appendChild(scopeTd);

        tr.appendChild(
          el('td', { className: 'muted', text: formatDate(item.updatedAt) })
        );

        const actionTd = el('td');
        actionTd.appendChild(
          renderDeleteAction(`secret:${item.scope}:${item.name}`, () => {
            feedback = null;
            busy = true;
            render();
            post('deleteSecret', { name: item.name, scope: item.scope });
          })
        );
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      listCard.appendChild(table);
    }

    container.appendChild(listCard);
  }

  function renderVariablesTab(container: HTMLElement): void {
    container.appendChild(
      makeInfoBox(
        t('settings.variables.introTitle'),
        t('settings.variables.introBody')
      )
    );

    if (state.sectionErrors?.variables) {
      container.appendChild(
        el('div', {
          className: 'banner error',
          text: state.sectionErrors.variables,
        })
      );
    }

    const scopeCard = el('div', { className: 'card' });
    const scopeRow = el('div', { className: 'row space-between' });
    const scopeLeft = el('div', { className: 'field' });
    scopeLeft.style.minWidth = '260px';
    scopeLeft.style.marginBottom = '0';
    scopeLeft.appendChild(
      makeFieldLabel(
        t('settings.variables.scopeLabel'),
        t('settings.variables.scopeTip'),
        'var-scope-select'
      )
    );
    const scopeSelect = makeScopeOptions(state.variableScope, 'var-scope-select');
    scopeSelect.disabled = busy;
    scopeSelect.addEventListener('change', () => {
      confirmDeleteKey = null;
      feedback = null;
      busy = true;
      state.variableScope = scopeSelect.value;
      render();
      post('changeVariableScope', { scope: scopeSelect.value });
    });
    scopeLeft.append(scopeSelect, makeHelper(t('settings.variables.scopeHelper')));
    scopeRow.appendChild(scopeLeft);
    scopeRow.appendChild(
      el('span', {
        className: 'muted',
        text: t('settings.variables.count', {
          count: state.variables.length,
          scope: state.variableScope,
        }),
      })
    );
    scopeCard.appendChild(scopeRow);
    container.appendChild(scopeCard);

    // Add / Update Variable form
    const formCard = el('div', { className: 'card' });
    formCard.appendChild(el('h2', { text: t('settings.variables.formTitle') }));
    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    const nameField = el('div', { className: 'field' });
    const nameLabel = makeFieldLabel(
      t('settings.variables.nameLabel'),
      t('settings.variables.nameTip'),
      'var-name-input'
    );
    const nameInput = el('input');
    nameInput.id = 'var-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = t('settings.variables.namePlaceholder');
    nameInput.value = variableNameDraft;
    nameInput.addEventListener('input', () => {
      variableNameDraft = nameInput.value;
    });
    nameField.append(
      nameLabel,
      nameInput,
      makeHelper(t('settings.variables.nameHelper'))
    );

    const valField = el('div', { className: 'field' });
    const valLabel = makeFieldLabel(
      t('settings.variables.valueLabel'),
      t('settings.variables.valueTip'),
      'var-value-input'
    );
    const valInput = el('input');
    valInput.id = 'var-value-input';
    valInput.type = 'text';
    valInput.placeholder = t('settings.variables.valuePlaceholder');
    valInput.value = variableValueDraft;
    valInput.addEventListener('input', () => {
      variableValueDraft = valInput.value;
    });
    valField.append(
      valLabel,
      valInput,
      makeHelper(t('settings.variables.valueHelper'))
    );

    grid.append(nameField, valField);
    form.appendChild(grid);

    const submitBtn = el('button', { text: t('settings.variables.saveBtn') });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const value = valInput.value;
      if (!name) {
        feedback = { ok: false, message: t('settings.variables.requiredError') };
        render();
        return;
      }
      variableNameDraft = '';
      variableValueDraft = '';
      feedback = null;
      busy = true;
      render();
      post('setVariable', { name, value, scope: state.variableScope });
    });

    formCard.appendChild(form);
    container.appendChild(formCard);

    // Variables table
    const listCard = el('div', { className: 'card' });
    listCard.appendChild(el('h2', { text: t('settings.variables.listTitle') }));

    if (state.variables.length === 0) {
      listCard.appendChild(
        renderEmptyState(
          t('settings.variables.emptyTitle'),
          t('settings.variables.emptyBody'),
          t('settings.variables.emptyCta'),
          () => focusElement('var-name-input')
        )
      );
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of [
        t('settings.variables.colName'),
        t('settings.variables.colValue'),
        t('settings.variables.colScope'),
        t('settings.variables.colUpdated'),
        t('settings.variables.colActions'),
      ]) {
        headRow.appendChild(el('th', { text: h }));
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      for (const item of state.variables) {
        const tr = el('tr');
        const nameTd = el('td');
        nameTd.appendChild(el('code', { text: item.name }));
        tr.appendChild(nameTd);

        tr.appendChild(el('td', { text: item.value }));

        const scopeTd = el('td');
        scopeTd.appendChild(el('span', { className: 'badge', text: item.scope }));
        tr.appendChild(scopeTd);

        tr.appendChild(
          el('td', { className: 'muted', text: formatDate(item.updatedAt) })
        );

        const actionTd = el('td');
        const actionRow = el('div', { className: 'row' });
        const editBtn = el('button', {
          className: 'secondary',
          text: t('common.edit'),
        });
        editBtn.type = 'button';
        editBtn.disabled = busy;
        editBtn.addEventListener('click', () => {
          variableNameDraft = item.name;
          variableValueDraft = item.value;
          render();
          focusElement('var-value-input');
        });

        actionRow.append(
          editBtn,
          renderDeleteAction(`variable:${item.scope}:${item.name}`, () => {
            feedback = null;
            busy = true;
            render();
            post('deleteVariable', { name: item.name, scope: item.scope });
          })
        );
        actionTd.appendChild(actionRow);
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      listCard.appendChild(table);
    }

    container.appendChild(listCard);
  }

  function renderEnvironmentsTab(container: HTMLElement): void {
    container.appendChild(
      makeInfoBox(
        t('settings.environments.introTitle'),
        t('settings.environments.introBody')
      )
    );

    if (state.sectionErrors?.environments) {
      container.appendChild(
        el('div', {
          className: 'banner error',
          text: state.sectionErrors.environments,
        })
      );
    }

    const formCard = el('div', { className: 'card' });
    formCard.appendChild(
      el('h2', { text: t('settings.environments.formTitle') })
    );
    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    const nameField = el('div', { className: 'field' });
    const nameLabel = makeFieldLabel(
      t('settings.environments.nameLabel'),
      t('settings.environments.nameTip'),
      'env-name-input'
    );
    const nameInput = el('input');
    nameInput.id = 'env-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = t('settings.environments.namePlaceholder');
    nameInput.value = envNameDraft;
    nameInput.addEventListener('input', () => {
      envNameDraft = nameInput.value;
    });
    nameField.append(
      nameLabel,
      nameInput,
      makeHelper(t('settings.environments.nameHelper'))
    );

    const waitField = el('div', { className: 'field' });
    const waitLabel = makeFieldLabel(
      t('settings.environments.waitLabel'),
      t('settings.environments.waitTip'),
      'env-wait-input'
    );
    const waitInput = el('input');
    waitInput.id = 'env-wait-input';
    waitInput.type = 'number';
    waitInput.min = '0';
    waitInput.max = '43200';
    waitInput.placeholder = '0';
    waitInput.value = envWaitTimerDraft;
    waitInput.addEventListener('input', () => {
      envWaitTimerDraft = waitInput.value;
    });
    waitField.append(
      waitLabel,
      waitInput,
      makeHelper(t('settings.environments.waitHelper'))
    );

    grid.append(nameField, waitField);
    form.appendChild(grid);

    const submitBtn = el('button', {
      text: t('settings.environments.createBtn'),
    });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        feedback = {
          ok: false,
          message: t('settings.environments.requiredError'),
        };
        render();
        return;
      }
      const rawWait = waitInput.value.trim();
      const waitTimer = rawWait ? Number(rawWait) : undefined;
      if (
        waitTimer !== undefined &&
        (!Number.isFinite(waitTimer) || waitTimer < 0)
      ) {
        feedback = { ok: false, message: t('settings.environments.waitError') };
        render();
        return;
      }
      envNameDraft = '';
      envWaitTimerDraft = '';
      feedback = null;
      busy = true;
      render();
      post('createEnvironment', { name, waitTimer });
    });

    formCard.appendChild(form);
    container.appendChild(formCard);

    // Environments table
    const listCard = el('div', { className: 'card' });
    listCard.appendChild(
      el('h2', { text: t('settings.environments.listTitle') })
    );

    if (state.environments.length === 0) {
      listCard.appendChild(
        renderEmptyState(
          t('settings.environments.emptyTitle'),
          t('settings.environments.emptyBody'),
          t('settings.environments.emptyCta'),
          () => focusElement('env-name-input')
        )
      );
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of [
        t('settings.environments.colName'),
        t('settings.environments.colWait'),
        t('settings.environments.colReviewers'),
        t('settings.environments.colProtected'),
        t('settings.environments.colActions'),
      ]) {
        headRow.appendChild(el('th', { text: h }));
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      for (const env of state.environments) {
        const tr = el('tr');
        const nameTd = el('td');
        nameTd.appendChild(el('strong', { text: env.name }));
        tr.appendChild(nameTd);

        tr.appendChild(
          el('td', {
            text:
              env.waitTimer !== undefined
                ? t('settings.environments.waitMinutes', { min: env.waitTimer })
                : '—',
          })
        );
        tr.appendChild(
          el('td', {
            text:
              env.reviewersCount !== undefined
                ? String(env.reviewersCount)
                : '0',
          })
        );
        tr.appendChild(
          el('td', {
            text: env.protectedBranches
              ? t('settings.environments.yes')
              : t('settings.environments.no'),
          })
        );

        const actionsTd = el('td');
        const btnRow = el('div', { className: 'row' });
        const secretsBtn = el('button', {
          className: 'secondary',
          text: t('settings.environments.secretsBtn'),
        });
        secretsBtn.type = 'button';
        secretsBtn.disabled = busy;
        secretsBtn.addEventListener('click', () => {
          state.activeTab = 'secrets';
          state.secretScope = env.name;
          busy = true;
          render();
          post('changeSecretScope', { scope: env.name });
        });

        const varsBtn = el('button', {
          className: 'secondary',
          text: t('settings.environments.variablesBtn'),
        });
        varsBtn.type = 'button';
        varsBtn.disabled = busy;
        varsBtn.addEventListener('click', () => {
          state.activeTab = 'variables';
          state.variableScope = env.name;
          busy = true;
          render();
          post('changeVariableScope', { scope: env.name });
        });

        btnRow.append(secretsBtn, varsBtn);
        actionsTd.appendChild(btnRow);
        tr.appendChild(actionsTd);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      listCard.appendChild(table);
    }

    container.appendChild(listCard);
  }

  function renderRulesetsTab(container: HTMLElement): void {
    container.appendChild(
      makeInfoBox(
        t('settings.rulesets.introTitle'),
        t('settings.rulesets.introBody')
      )
    );

    if (state.sectionErrors?.rulesets) {
      container.appendChild(
        el('div', {
          className: 'banner error',
          text: state.sectionErrors.rulesets,
        })
      );
    }

    // Existing rulesets list
    const listCard = el('div', { className: 'card' });
    const listHeader = el('div', { className: 'row space-between' });
    listHeader.style.marginBottom = '10px';
    listHeader.appendChild(el('h2', { text: t('settings.rulesets.listTitle') }));
    const newBtn = el('button', {
      className: 'secondary',
      text: t('settings.rulesets.newBtn'),
    });
    newBtn.type = 'button';
    newBtn.disabled = busy;
    newBtn.addEventListener('click', () => {
      rulesetDraft = emptyRulesetDraft();
      selectedPreset = 'solo';
      rulesetCustomizeOpen = false;
      render();
      focusElement('ruleset-name-input');
    });
    listHeader.appendChild(newBtn);
    listCard.appendChild(listHeader);

    if (state.rulesets.length === 0) {
      listCard.appendChild(
        renderEmptyState(
          t('settings.rulesets.emptyTitle'),
          t('settings.rulesets.emptyBody'),
          t('settings.rulesets.emptyCta'),
          () => {
            rulesetDraft = emptyRulesetDraft();
            applyPreset(RULESET_PRESETS[0]);
            rulesetCustomizeOpen = false;
            render();
            focusElement('ruleset-name-input');
          }
        )
      );
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of [
        t('settings.rulesets.colName'),
        t('settings.rulesets.colTarget'),
        t('settings.rulesets.colMode'),
        t('settings.rulesets.colBranches'),
        t('settings.rulesets.colActions'),
      ]) {
        headRow.appendChild(el('th', { text: h }));
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      for (const rs of state.rulesets) {
        const tr = el('tr');
        tr.appendChild(el('td', { text: rs.name }));

        const targetTd = el('td');
        targetTd.appendChild(
          el('span', {
            className: 'badge',
            text: t(`settings.rulesets.target.${rs.target}`),
          })
        );
        tr.appendChild(targetTd);

        const enfTd = el('td');
        const enfClass =
          rs.enforcement === 'active'
            ? 'badge ok'
            : rs.enforcement === 'evaluate'
              ? 'badge warn'
              : 'badge';
        enfTd.appendChild(
          el('span', {
            className: enfClass,
            text: t(`settings.rulesets.mode.${rs.enforcement}`),
          })
        );
        tr.appendChild(enfTd);

        tr.appendChild(
          el('td', {
            className: 'muted',
            text: rs.branches.length > 0 ? rs.branches.join(', ') : '—',
          })
        );

        const actionTd = el('td');
        const actionRow = el('div', { className: 'row' });
        const editBtn = el('button', {
          className: 'secondary',
          text: t('common.edit'),
        });
        editBtn.type = 'button';
        editBtn.disabled = busy;
        editBtn.addEventListener('click', () => {
          if (rs.id !== undefined) {
            busy = true;
            render();
            post('getRuleset', { id: rs.id });
          } else {
            rulesetDraft = rulesetToDraft(rs);
            selectedPreset = detectMatchingPreset(rulesetDraft);
            rulesetCustomizeOpen = true;
            render();
          }
        });
        actionRow.appendChild(editBtn);

        if (rs.id !== undefined) {
          const rsId = rs.id;
          actionRow.appendChild(
            renderDeleteAction(`ruleset:${rsId}`, () => {
              feedback = null;
              busy = true;
              render();
              post('deleteRuleset', { id: rsId });
            })
          );
        }
        actionTd.appendChild(actionRow);
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      listCard.appendChild(table);
    }

    container.appendChild(listCard);

    // Create / Edit Ruleset Form
    const formCard = el('div', { className: 'card' });
    const formHeader = el('div', { className: 'row space-between' });
    formHeader.style.marginBottom = '10px';
    formHeader.appendChild(
      el('h2', {
        text:
          rulesetDraft.id !== undefined
            ? t('settings.rulesets.editTitle', {
                name: rulesetDraft.name || `#${rulesetDraft.id}`,
              })
            : t('settings.rulesets.createTitle'),
      })
    );
    if (rulesetDraft.id !== undefined) {
      const cancelEditBtn = el('button', {
        className: 'secondary',
        text: t('settings.rulesets.cancelEdit'),
      });
      cancelEditBtn.type = 'button';
      cancelEditBtn.addEventListener('click', () => {
        rulesetDraft = emptyRulesetDraft();
        selectedPreset = 'solo';
        rulesetCustomizeOpen = false;
        render();
      });
      formHeader.appendChild(cancelEditBtn);
    }
    formCard.appendChild(formHeader);

    // Friendly Presets: Solo, Team, Strict
    const presetsLabel = el('label', {
      text: t('settings.rulesets.presetsHeading'),
    });
    presetsLabel.style.marginBottom = '8px';
    formCard.appendChild(presetsLabel);

    const presetGrid = el('div', { className: 'choice-grid' });
    for (const preset of RULESET_PRESETS) {
      const cardBtn = el('button', {
        className:
          selectedPreset === preset.id ? 'choice-card selected' : 'choice-card',
      });
      cardBtn.type = 'button';
      cardBtn.disabled = busy;
      const title = el('strong', {
        text: t(`settings.rulesets.preset.${preset.id}.title`),
      });
      title.style.display = 'block';
      title.style.marginBottom = '4px';
      const desc = el('span', {
        className: 'muted',
        text: t(`settings.rulesets.preset.${preset.id}.desc`),
      });
      desc.style.fontSize = '0.88em';
      cardBtn.append(title, desc);
      cardBtn.addEventListener('click', () => {
        applyPreset(preset);
        render();
      });
      presetGrid.appendChild(cardBtn);
    }
    formCard.appendChild(presetGrid);

    const form = el('form');

    // Ruleset Name (always visible)
    const nameField = el('div', { className: 'field' });
    nameField.appendChild(
      makeFieldLabel(
        t('settings.rulesets.nameLabel'),
        t('settings.rulesets.nameTip'),
        'ruleset-name-input'
      )
    );
    const nameInput = el('input');
    nameInput.id = 'ruleset-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = t('settings.rulesets.namePlaceholder');
    nameInput.value = rulesetDraft.name;
    nameInput.addEventListener('input', () => {
      rulesetDraft.name = nameInput.value;
    });
    nameField.append(
      nameInput,
      makeHelper(t('settings.rulesets.nameHelper'))
    );
    form.appendChild(nameField);

    // Concise plain-language summary + Customize toggle
    const summaryRow = el('div', { className: 'row space-between' });
    summaryRow.style.marginBottom = '12px';

    const summaryText = t('settings.rulesets.summaryText', {
      branches: rulesetDraft.branchesText.trim() || 'refs/heads/main',
      reviews: rulesetDraft.requiredReviewCount,
      forcePush: rulesetDraft.blockForcePush
        ? t('settings.rulesets.summaryForceBlocked')
        : t('settings.rulesets.summaryForceAllowed'),
      linear: rulesetDraft.requireLinearHistory
        ? t('settings.rulesets.summaryLinearOn')
        : t('settings.rulesets.summaryLinearOff'),
      checks: rulesetDraft.selectedChecks.length,
    });
    const summaryEl = el('span', { className: 'muted', text: summaryText });
    summaryEl.style.fontSize = '0.9em';

    const customizeBtn = el('button', {
      className: 'secondary',
      text: rulesetCustomizeOpen
        ? t('settings.rulesets.customizeHide')
        : t('settings.rulesets.customizeShow'),
    });
    customizeBtn.type = 'button';
    customizeBtn.setAttribute('aria-expanded', String(rulesetCustomizeOpen));
    customizeBtn.addEventListener('click', () => {
      rulesetCustomizeOpen = !rulesetCustomizeOpen;
      render();
    });

    summaryRow.append(summaryEl, customizeBtn);
    form.appendChild(summaryRow);

    if (rulesetCustomizeOpen) {
      const advancedWrap = el('div');
      advancedWrap.style.borderTop =
        '1px solid var(--vscode-panel-border, var(--vscode-widget-border))';
      advancedWrap.style.paddingTop = '12px';

      const grid = el('div', { className: 'grid-2' });

      // Target
      const targetField = el('div', { className: 'field' });
      targetField.appendChild(
        makeFieldLabel(
          t('settings.rulesets.targetLabel'),
          t('settings.rulesets.targetTip'),
          'ruleset-target-select'
        )
      );
      const targetSelect = el('select');
      targetSelect.id = 'ruleset-target-select';
      for (const val of ['branch', 'tag'] as const) {
        const opt = el('option', {
          text: t(`settings.rulesets.target.${val}`),
        });
        opt.value = val;
        if (rulesetDraft.target === val) {
          opt.selected = true;
        }
        targetSelect.appendChild(opt);
      }
      targetSelect.addEventListener('change', () => {
        rulesetDraft.target = targetSelect.value === 'tag' ? 'tag' : 'branch';
        selectedPreset = detectMatchingPreset(rulesetDraft);
      });
      targetField.append(
        targetSelect,
        makeHelper(t('settings.rulesets.targetHelper'))
      );

      // Enforcement
      const enfField = el('div', { className: 'field' });
      enfField.appendChild(
        makeFieldLabel(
          t('settings.rulesets.modeLabel'),
          t('settings.rulesets.modeTip'),
          'ruleset-mode-select'
        )
      );
      const enfSelect = el('select');
      enfSelect.id = 'ruleset-mode-select';
      for (const val of ['active', 'disabled', 'evaluate'] as const) {
        const opt = el('option', {
          text: t(`settings.rulesets.mode.${val}`),
        });
        opt.value = val;
        if (rulesetDraft.enforcement === val) {
          opt.selected = true;
        }
        enfSelect.appendChild(opt);
      }
      enfSelect.addEventListener('change', () => {
        const v = enfSelect.value;
        rulesetDraft.enforcement =
          v === 'disabled' || v === 'evaluate' ? v : 'active';
        selectedPreset = detectMatchingPreset(rulesetDraft);
      });
      enfField.append(
        enfSelect,
        makeHelper(t('settings.rulesets.modeHelper'))
      );

      // Branches
      const branchesField = el('div', { className: 'field' });
      branchesField.appendChild(
        makeFieldLabel(
          t('settings.rulesets.branchesLabel'),
          t('settings.rulesets.branchesTip'),
          'ruleset-branches-input'
        )
      );
      const branchesInput = el('input');
      branchesInput.id = 'ruleset-branches-input';
      branchesInput.type = 'text';
      branchesInput.placeholder = t('settings.rulesets.branchesPlaceholder');
      branchesInput.value = rulesetDraft.branchesText;
      branchesInput.addEventListener('input', () => {
        rulesetDraft.branchesText = branchesInput.value;
      });
      branchesField.append(
        branchesInput,
        makeHelper(t('settings.rulesets.branchesHelper'))
      );

      // Required PR review count
      const reviewsField = el('div', { className: 'field' });
      reviewsField.appendChild(
        makeFieldLabel(
          t('settings.rulesets.reviewsLabel'),
          t('settings.rulesets.reviewsTip'),
          'ruleset-reviews-input'
        )
      );
      const reviewsInput = el('input');
      reviewsInput.id = 'ruleset-reviews-input';
      reviewsInput.type = 'number';
      reviewsInput.min = '0';
      reviewsInput.max = '10';
      reviewsInput.value = String(rulesetDraft.requiredReviewCount);
      reviewsInput.addEventListener('input', () => {
        const n = Number(reviewsInput.value);
        rulesetDraft.requiredReviewCount =
          Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
        selectedPreset = detectMatchingPreset(rulesetDraft);
      });
      reviewsField.append(
        reviewsInput,
        makeHelper(t('settings.rulesets.reviewsHelper'))
      );

      grid.append(targetField, enfField, branchesField, reviewsField);
      advancedWrap.appendChild(grid);

      // Checkboxes: Block force push, Keep history linear
      const protectionsField = el('div', { className: 'field' });
      protectionsField.appendChild(
        makeFieldLabel(
          t('settings.rulesets.safetyLabel'),
          t('settings.rulesets.safetyTip')
        )
      );
      const protectionsRow = el('div', { className: 'row' });

      const fpLabel = el('label', { className: 'row' });
      fpLabel.style.fontWeight = '400';
      fpLabel.style.marginBottom = '0';
      const fpCheck = el('input');
      fpCheck.type = 'checkbox';
      fpCheck.checked = rulesetDraft.blockForcePush;
      fpCheck.addEventListener('change', () => {
        rulesetDraft.blockForcePush = fpCheck.checked;
        selectedPreset = detectMatchingPreset(rulesetDraft);
      });
      const fpTip = el('span', { className: 'tip-icon', text: 'ⓘ' });
      fpTip.title = t('settings.rulesets.blockForcePushTip');
      fpLabel.append(
        fpCheck,
        el('span', { text: t('settings.rulesets.blockForcePush') }),
        fpTip
      );

      const lhLabel = el('label', { className: 'row' });
      lhLabel.style.fontWeight = '400';
      lhLabel.style.marginBottom = '0';
      const lhCheck = el('input');
      lhCheck.type = 'checkbox';
      lhCheck.checked = rulesetDraft.requireLinearHistory;
      lhCheck.addEventListener('change', () => {
        rulesetDraft.requireLinearHistory = lhCheck.checked;
        selectedPreset = detectMatchingPreset(rulesetDraft);
      });
      const lhTip = el('span', { className: 'tip-icon', text: 'ⓘ' });
      lhTip.title = t('settings.rulesets.linearHistoryTip');
      lhLabel.append(
        lhCheck,
        el('span', { text: t('settings.rulesets.linearHistory') }),
        lhTip
      );

      protectionsRow.append(fpLabel, lhLabel);
      protectionsField.append(
        protectionsRow,
        makeHelper(t('settings.rulesets.safetyHelper'))
      );
      advancedWrap.appendChild(protectionsField);

      // Checks that must pass before merge
      const checksField = el('div', { className: 'field' });
      checksField.appendChild(
        makeFieldLabel(
          t('settings.rulesets.checksLabel'),
          t('settings.rulesets.checksTip'),
          'ruleset-manual-check-input'
        )
      );

      const allKnownChecks = Array.from(
        new Set([...state.jobNames, ...rulesetDraft.selectedChecks])
      );

      if (allKnownChecks.length > 0) {
        const checksGrid = el('div', { className: 'row' });
        checksGrid.style.marginBottom = '8px';
        for (const chkName of allKnownChecks) {
          const chkLabel = el('label', { className: 'row' });
          chkLabel.style.fontWeight = '400';
          chkLabel.style.marginBottom = '0';
          const cb = el('input');
          cb.type = 'checkbox';
          cb.checked = rulesetDraft.selectedChecks.includes(chkName);
          cb.addEventListener('change', () => {
            if (cb.checked) {
              if (!rulesetDraft.selectedChecks.includes(chkName)) {
                rulesetDraft.selectedChecks.push(chkName);
              }
            } else {
              rulesetDraft.selectedChecks = rulesetDraft.selectedChecks.filter(
                (c) => c !== chkName
              );
            }
          });
          chkLabel.append(cb, el('span', { text: chkName }));
          checksGrid.appendChild(chkLabel);
        }
        checksField.appendChild(checksGrid);
      } else {
        checksField.appendChild(
          el('p', {
            className: 'muted',
            text: t('settings.rulesets.noDiscoveredChecks'),
          })
        );
      }

      const manualRow = el('div', { className: 'row' });
      const manualInput = el('input');
      manualInput.id = 'ruleset-manual-check-input';
      manualInput.type = 'text';
      manualInput.style.flex = '1';
      manualInput.placeholder = t('settings.rulesets.manualCheckPlaceholder');
      manualInput.value = rulesetDraft.manualCheckInput;
      manualInput.addEventListener('input', () => {
        rulesetDraft.manualCheckInput = manualInput.value;
      });
      const addCheckBtn = el('button', {
        className: 'secondary',
        text: t('settings.rulesets.addCheckBtn'),
      });
      addCheckBtn.type = 'button';
      addCheckBtn.addEventListener('click', () => {
        const parts = manualInput.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        for (const p of parts) {
          if (!rulesetDraft.selectedChecks.includes(p)) {
            rulesetDraft.selectedChecks.push(p);
          }
        }
        rulesetDraft.manualCheckInput = '';
        render();
      });
      manualRow.append(manualInput, addCheckBtn);
      checksField.append(
        manualRow,
        makeHelper(t('settings.rulesets.checksHelper'))
      );
      advancedWrap.appendChild(checksField);

      form.appendChild(advancedWrap);
    }

    const submitBtn = el('button', {
      text:
        rulesetDraft.id !== undefined
          ? t('settings.rulesets.updateBtn')
          : t('settings.rulesets.createBtn'),
    });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = rulesetDraft.name.trim();
      if (!name) {
        feedback = { ok: false, message: t('settings.rulesets.requiredError') };
        render();
        return;
      }

      const pendingManual = rulesetDraft.manualCheckInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const checks = Array.from(
        new Set([...rulesetDraft.selectedChecks, ...pendingManual])
      );

      const branches = rulesetDraft.branchesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const item: RulesetItem = {
        id: rulesetDraft.id,
        name,
        target: rulesetDraft.target,
        enforcement: rulesetDraft.enforcement,
        branches,
        requiredReviewCount: rulesetDraft.requiredReviewCount,
        requiredStatusChecks: checks,
        blockForcePush: rulesetDraft.blockForcePush,
        requireLinearHistory: rulesetDraft.requireLinearHistory,
        raw: rulesetDraft.raw,
      };

      feedback = null;
      busy = true;
      render();
      post('saveRuleset', { ruleset: item });
    });

    formCard.appendChild(form);
    container.appendChild(formCard);
  }

  function renderLintTab(container: HTMLElement): void {
    container.appendChild(
      makeInfoBox(t('settings.lint.introTitle'), t('settings.lint.introBody'))
    );

    const card = el('div', { className: 'card' });
    card.appendChild(el('h2', { text: t('settings.lint.cardTitle') }));

    if (state.lintWarnings.length === 0) {
      card.appendChild(
        el('div', {
          className: 'banner info',
          text: t('settings.lint.emptyBanner'),
        })
      );
      const goBtn = el('button', {
        className: 'secondary',
        text: t('settings.lint.emptyCta'),
      });
      goBtn.type = 'button';
      goBtn.addEventListener('click', () => {
        state.activeTab = 'secrets';
        render();
      });
      card.appendChild(goBtn);
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of [
        t('settings.lint.colWorkflow'),
        t('settings.lint.colSecret'),
        t('settings.lint.colAction'),
      ]) {
        headRow.appendChild(el('th', { text: h }));
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      for (const warning of state.lintWarnings) {
        const tr = el('tr');
        tr.appendChild(el('td', { text: warning.workflow }));

        const secretTd = el('td');
        secretTd.appendChild(el('code', { text: warning.secret }));
        tr.appendChild(secretTd);

        const actionTd = el('td');
        const addBtn = el('button', { text: t('settings.lint.fixBtn') });
        addBtn.type = 'button';
        addBtn.disabled = busy;
        addBtn.addEventListener('click', () => {
          secretNameDraft = warning.secret;
          state.activeTab = 'secrets';
          focusSecretValueOnRender = true;
          render();
        });
        actionTd.appendChild(addBtn);
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      card.appendChild(table);
    }

    container.appendChild(card);
  }

  function render(): void {
    root.innerHTML = '';

    // Header
    const header = el('div', { className: 'row space-between' });
    header.style.marginBottom = '12px';
    const titleGroup = el('div', { className: 'row' });
    titleGroup.appendChild(el('h1', { text: t('settings.title') }));
    if (state.repoSlug) {
      titleGroup.appendChild(el('span', { className: 'badge', text: state.repoSlug }));
    }
    if (loading || busy) {
      titleGroup.appendChild(
        el('span', {
          className: 'muted',
          text: loading ? t('common.loading') : t('settings.working'),
        })
      );
    }
    header.appendChild(titleGroup);

    const refreshBtn = el('button', {
      className: 'secondary',
      text: t('common.refresh'),
    });
    refreshBtn.type = 'button';
    refreshBtn.disabled = loading || busy;
    refreshBtn.addEventListener('click', () => {
      loading = true;
      feedback = null;
      confirmDeleteKey = null;
      render();
      post('refresh', {
        secretScope: state.secretScope,
        variableScope: state.variableScope,
        activeTab: state.activeTab,
      });
    });
    header.appendChild(refreshBtn);
    root.appendChild(header);

    // Top-level error or action feedback
    if (state.error) {
      root.appendChild(el('div', { className: 'banner error', text: state.error }));
    }
    if (feedback) {
      root.appendChild(
        el('div', {
          className: feedback.ok ? 'banner info' : 'banner error',
          text: feedback.message,
        })
      );
    }

    // Tabs
    const tabsBar = el('div', { className: 'tabs' });
    const tabDefs: Array<{ id: SettingsTab; label: string; count?: number }> = [
      { id: 'secrets', label: t('settings.tab.secrets') },
      { id: 'variables', label: t('settings.tab.variables') },
      { id: 'environments', label: t('settings.tab.environments') },
      { id: 'rulesets', label: t('settings.tab.rulesets') },
      {
        id: 'lint',
        label: t('settings.tab.lint'),
        count: state.lintWarnings.length,
      },
    ];

    for (const def of tabDefs) {
      const btn = el('button', {
        className: state.activeTab === def.id ? 'tab active' : 'tab',
        text: def.label,
      });
      btn.type = 'button';
      if (def.count !== undefined && def.count > 0) {
        const badge = el('span', {
          className: 'badge warn',
          text: String(def.count),
        });
        badge.style.marginLeft = '6px';
        btn.appendChild(badge);
      }
      btn.addEventListener('click', () => {
        state.activeTab = def.id;
        confirmDeleteKey = null;
        render();
      });
      tabsBar.appendChild(btn);
    }
    root.appendChild(tabsBar);

    const body = el('div');
    switch (state.activeTab) {
      case 'secrets':
        renderSecretsTab(body);
        break;
      case 'variables':
        renderVariablesTab(body);
        break;
      case 'environments':
        renderEnvironmentsTab(body);
        break;
      case 'rulesets':
        renderRulesetsTab(body);
        break;
      case 'lint':
        renderLintTab(body);
        break;
    }
    root.appendChild(body);
  }

  window.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data as { type?: string; payload?: unknown } | undefined;
    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    switch (msg.type) {
      case 'state': {
        loading = false;
        busy = false;
        state = msg.payload as SettingsStatePayload;
        render();
        break;
      }
      case 'setTab': {
        const payload = msg.payload as { tab?: SettingsTab } | undefined;
        if (payload?.tab) {
          state.activeTab = payload.tab;
          render();
        }
        break;
      }
      case 'secretsLoaded': {
        busy = false;
        const payload = msg.payload as {
          scope: string;
          secrets: SecretItem[];
          lintWarnings?: SecretLintWarning[];
          error?: string;
        };
        state.secretScope = payload.scope;
        state.secrets = payload.secrets;
        if (payload.lintWarnings) {
          state.lintWarnings = payload.lintWarnings;
        }
        state.sectionErrors = { ...state.sectionErrors, secrets: payload.error };
        render();
        break;
      }
      case 'variablesLoaded': {
        busy = false;
        const payload = msg.payload as {
          scope: string;
          variables: VariableItem[];
          error?: string;
        };
        state.variableScope = payload.scope;
        state.variables = payload.variables;
        state.sectionErrors = {
          ...state.sectionErrors,
          variables: payload.error,
        };
        render();
        break;
      }
      case 'environmentsLoaded': {
        busy = false;
        const payload = msg.payload as {
          environments: EnvironmentItem[];
          error?: string;
        };
        state.environments = payload.environments;
        state.sectionErrors = {
          ...state.sectionErrors,
          environments: payload.error,
        };
        render();
        break;
      }
      case 'rulesetsLoaded': {
        busy = false;
        const payload = msg.payload as {
          rulesets: RulesetItem[];
          error?: string;
        };
        state.rulesets = payload.rulesets;
        state.sectionErrors = {
          ...state.sectionErrors,
          rulesets: payload.error,
        };
        rulesetDraft = emptyRulesetDraft();
        selectedPreset = 'solo';
        rulesetCustomizeOpen = false;
        render();
        break;
      }
      case 'rulesetLoaded': {
        busy = false;
        const payload = msg.payload as { ruleset: RulesetItem };
        rulesetDraft = rulesetToDraft(payload.ruleset);
        selectedPreset = detectMatchingPreset(rulesetDraft);
        rulesetCustomizeOpen = true;
        render();
        break;
      }
      case 'actionResult': {
        busy = false;
        const result = msg.payload as SettingsActionResult;
        feedback = { ok: result.ok, message: result.message };
        render();
        break;
      }
    }
  });

  render();
  post('ready');
}
