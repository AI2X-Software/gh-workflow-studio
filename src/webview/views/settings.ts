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
import type { VsCodeApi } from '../main';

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

function emptyRulesetDraft(): RulesetDraft {
  return {
    name: '',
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

  function makeScopeOptions(selectedScope: string): HTMLSelectElement {
    const select = el('select');
    const repoOpt = el('option', { text: 'Repository (repo)' });
    repoOpt.value = 'repo';
    if (selectedScope === 'repo') {
      repoOpt.selected = true;
    }
    select.appendChild(repoOpt);

    for (const env of state.environments) {
      const opt = el('option', { text: `Environment: ${env.name}` });
      opt.value = env.name;
      if (selectedScope === env.name) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
    return select;
  }

  function renderDeleteAction(
    key: string,
    onConfirm: () => void
  ): HTMLElement {
    if (confirmDeleteKey === key) {
      const wrap = el('div', { className: 'row' });
      const confirmBtn = el('button', { className: 'danger', text: 'Confirm' });
      confirmBtn.type = 'button';
      confirmBtn.disabled = busy;
      confirmBtn.addEventListener('click', () => {
        confirmDeleteKey = null;
        onConfirm();
      });

      const cancelBtn = el('button', { className: 'secondary', text: 'Cancel' });
      cancelBtn.type = 'button';
      cancelBtn.disabled = busy;
      cancelBtn.addEventListener('click', () => {
        confirmDeleteKey = null;
        render();
      });

      wrap.append(confirmBtn, cancelBtn);
      return wrap;
    }

    const delBtn = el('button', { className: 'danger', text: 'Delete' });
    delBtn.type = 'button';
    delBtn.disabled = busy;
    delBtn.addEventListener('click', () => {
      confirmDeleteKey = key;
      render();
    });
    return delBtn;
  }

  function renderSecretsTab(container: HTMLElement): void {
    if (state.sectionErrors?.secrets) {
      container.appendChild(el('div', { className: 'banner error', text: state.sectionErrors.secrets }));
    }

    const scopeCard = el('div', { className: 'card' });
    const scopeRow = el('div', { className: 'row space-between' });
    const scopeLeft = el('div', { className: 'field' });
    scopeLeft.style.minWidth = '240px';
    scopeLeft.style.marginBottom = '0';
    scopeLeft.appendChild(el('label', { text: 'Secret Scope' }));
    const scopeSelect = makeScopeOptions(state.secretScope);
    scopeSelect.disabled = busy;
    scopeSelect.addEventListener('change', () => {
      confirmDeleteKey = null;
      feedback = null;
      busy = true;
      state.secretScope = scopeSelect.value;
      render();
      post('changeSecretScope', { scope: scopeSelect.value });
    });
    scopeLeft.appendChild(scopeSelect);
    scopeRow.appendChild(scopeLeft);
    scopeRow.appendChild(
      el('span', {
        className: 'muted',
        text: `${state.secrets.length} secret(s) in ${state.secretScope}`,
      })
    );
    scopeCard.appendChild(scopeRow);
    container.appendChild(scopeCard);

    // Add / Update Secret form
    const formCard = el('div', { className: 'card' });
    formCard.appendChild(el('h2', { text: 'Add or Update Secret' }));
    formCard.appendChild(
      el('p', {
        className: 'muted',
        text: 'Secret values are transmitted via stdin to GitHub CLI and never stored or displayed.',
      })
    );

    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    const nameField = el('div', { className: 'field' });
    const nameLabel = el('label', { text: 'Secret Name' });
    nameLabel.htmlFor = 'secret-name-input';
    const nameInput = el('input');
    nameInput.id = 'secret-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = 'e.g. DEPLOY_TOKEN';
    nameInput.value = secretNameDraft;
    nameInput.addEventListener('input', () => {
      secretNameDraft = nameInput.value;
    });
    nameField.append(nameLabel, nameInput);

    const valField = el('div', { className: 'field' });
    const valLabel = el('label', { text: 'Secret Value' });
    valLabel.htmlFor = 'secret-value-input';
    const valInput = el('input');
    valInput.id = 'secret-value-input';
    valInput.type = 'password';
    valInput.required = true;
    valInput.autocomplete = 'new-password';
    valInput.placeholder = 'Enter secret value';
    valField.append(valLabel, valInput);

    grid.append(nameField, valField);
    form.appendChild(grid);

    const submitBtn = el('button', { text: 'Save Secret' });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const value = valInput.value;
      // Clear password field immediately on submit
      valInput.value = '';
      if (!name || !value) {
        feedback = { ok: false, message: 'Both secret name and secret value are required.' };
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
      queueMicrotask(() => valInput.focus());
    }

    // Secrets table
    const listCard = el('div', { className: 'card' });
    listCard.appendChild(el('h2', { text: 'Configured Secrets' }));

    if (state.secrets.length === 0) {
      listCard.appendChild(el('p', { className: 'muted', text: 'No secrets found in this scope.' }));
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of ['Name', 'Scope', 'Updated', 'Actions']) {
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

        tr.appendChild(el('td', { className: 'muted', text: formatDate(item.updatedAt) }));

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
    if (state.sectionErrors?.variables) {
      container.appendChild(el('div', { className: 'banner error', text: state.sectionErrors.variables }));
    }

    const scopeCard = el('div', { className: 'card' });
    const scopeRow = el('div', { className: 'row space-between' });
    const scopeLeft = el('div', { className: 'field' });
    scopeLeft.style.minWidth = '240px';
    scopeLeft.style.marginBottom = '0';
    scopeLeft.appendChild(el('label', { text: 'Variable Scope' }));
    const scopeSelect = makeScopeOptions(state.variableScope);
    scopeSelect.disabled = busy;
    scopeSelect.addEventListener('change', () => {
      confirmDeleteKey = null;
      feedback = null;
      busy = true;
      state.variableScope = scopeSelect.value;
      render();
      post('changeVariableScope', { scope: scopeSelect.value });
    });
    scopeLeft.appendChild(scopeSelect);
    scopeRow.appendChild(scopeLeft);
    scopeRow.appendChild(
      el('span', {
        className: 'muted',
        text: `${state.variables.length} variable(s) in ${state.variableScope}`,
      })
    );
    scopeCard.appendChild(scopeRow);
    container.appendChild(scopeCard);

    // Add / Update Variable form
    const formCard = el('div', { className: 'card' });
    formCard.appendChild(el('h2', { text: 'Add or Update Variable' }));
    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    const nameField = el('div', { className: 'field' });
    const nameLabel = el('label', { text: 'Variable Name' });
    nameLabel.htmlFor = 'var-name-input';
    const nameInput = el('input');
    nameInput.id = 'var-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = 'e.g. NODE_ENV';
    nameInput.value = variableNameDraft;
    nameInput.addEventListener('input', () => {
      variableNameDraft = nameInput.value;
    });
    nameField.append(nameLabel, nameInput);

    const valField = el('div', { className: 'field' });
    const valLabel = el('label', { text: 'Value' });
    valLabel.htmlFor = 'var-value-input';
    const valInput = el('input');
    valInput.id = 'var-value-input';
    valInput.type = 'text';
    valInput.placeholder = 'Enter variable value';
    valInput.value = variableValueDraft;
    valInput.addEventListener('input', () => {
      variableValueDraft = valInput.value;
    });
    valField.append(valLabel, valInput);

    grid.append(nameField, valField);
    form.appendChild(grid);

    const submitBtn = el('button', { text: 'Save Variable' });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const value = valInput.value;
      if (!name) {
        feedback = { ok: false, message: 'Variable name is required.' };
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
    listCard.appendChild(el('h2', { text: 'Configured Variables' }));

    if (state.variables.length === 0) {
      listCard.appendChild(el('p', { className: 'muted', text: 'No variables found in this scope.' }));
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of ['Name', 'Value', 'Scope', 'Updated', 'Actions']) {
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

        tr.appendChild(el('td', { className: 'muted', text: formatDate(item.updatedAt) }));

        const actionTd = el('td');
        const actionRow = el('div', { className: 'row' });
        const editBtn = el('button', { className: 'secondary', text: 'Edit' });
        editBtn.type = 'button';
        editBtn.disabled = busy;
        editBtn.addEventListener('click', () => {
          variableNameDraft = item.name;
          variableValueDraft = item.value;
          render();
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
    if (state.sectionErrors?.environments) {
      container.appendChild(el('div', { className: 'banner error', text: state.sectionErrors.environments }));
    }

    const formCard = el('div', { className: 'card' });
    formCard.appendChild(el('h2', { text: 'Create or Update Environment' }));
    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    const nameField = el('div', { className: 'field' });
    const nameLabel = el('label', { text: 'Environment Name' });
    nameLabel.htmlFor = 'env-name-input';
    const nameInput = el('input');
    nameInput.id = 'env-name-input';
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = 'e.g. production';
    nameInput.value = envNameDraft;
    nameInput.addEventListener('input', () => {
      envNameDraft = nameInput.value;
    });
    nameField.append(nameLabel, nameInput);

    const waitField = el('div', { className: 'field' });
    const waitLabel = el('label', { text: 'Wait Timer (minutes, optional)' });
    waitLabel.htmlFor = 'env-wait-input';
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
    waitField.append(waitLabel, waitInput);

    grid.append(nameField, waitField);
    form.appendChild(grid);

    const submitBtn = el('button', { text: 'Create Environment' });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        feedback = { ok: false, message: 'Environment name is required.' };
        render();
        return;
      }
      const rawWait = waitInput.value.trim();
      const waitTimer = rawWait ? Number(rawWait) : undefined;
      if (waitTimer !== undefined && (!Number.isFinite(waitTimer) || waitTimer < 0)) {
        feedback = { ok: false, message: 'Wait timer must be a non-negative number of minutes.' };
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
    listCard.appendChild(el('h2', { text: 'Environments' }));

    if (state.environments.length === 0) {
      listCard.appendChild(el('p', { className: 'muted', text: 'No environments configured.' }));
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of ['Name', 'Wait Timer', 'Reviewers', 'Protected Branches', 'Quick Actions']) {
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
          el('td', { text: env.waitTimer !== undefined ? `${env.waitTimer} min` : '—' })
        );
        tr.appendChild(
          el('td', { text: env.reviewersCount !== undefined ? String(env.reviewersCount) : '0' })
        );
        tr.appendChild(
          el('td', { text: env.protectedBranches ? 'Yes' : 'No' })
        );

        const actionsTd = el('td');
        const btnRow = el('div', { className: 'row' });
        const secretsBtn = el('button', { className: 'secondary', text: 'Secrets' });
        secretsBtn.type = 'button';
        secretsBtn.disabled = busy;
        secretsBtn.addEventListener('click', () => {
          state.activeTab = 'secrets';
          state.secretScope = env.name;
          busy = true;
          render();
          post('changeSecretScope', { scope: env.name });
        });

        const varsBtn = el('button', { className: 'secondary', text: 'Variables' });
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
    if (state.sectionErrors?.rulesets) {
      container.appendChild(el('div', { className: 'banner error', text: state.sectionErrors.rulesets }));
    }

    // Existing rulesets list
    const listCard = el('div', { className: 'card' });
    const listHeader = el('div', { className: 'row space-between' });
    listHeader.style.marginBottom = '10px';
    listHeader.appendChild(el('h2', { text: 'Repository Rulesets' }));
    const newBtn = el('button', { className: 'secondary', text: 'New Ruleset' });
    newBtn.type = 'button';
    newBtn.disabled = busy;
    newBtn.addEventListener('click', () => {
      rulesetDraft = emptyRulesetDraft();
      render();
    });
    listHeader.appendChild(newBtn);
    listCard.appendChild(listHeader);

    if (state.rulesets.length === 0) {
      listCard.appendChild(el('p', { className: 'muted', text: 'No rulesets configured.' }));
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of ['Name', 'Target', 'Enforcement', 'Branches', 'Actions']) {
        headRow.appendChild(el('th', { text: h }));
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      for (const rs of state.rulesets) {
        const tr = el('tr');
        tr.appendChild(el('td', { text: rs.name }));

        const targetTd = el('td');
        targetTd.appendChild(el('span', { className: 'badge', text: rs.target }));
        tr.appendChild(targetTd);

        const enfTd = el('td');
        const enfClass =
          rs.enforcement === 'active'
            ? 'badge ok'
            : rs.enforcement === 'evaluate'
              ? 'badge warn'
              : 'badge';
        enfTd.appendChild(el('span', { className: enfClass, text: rs.enforcement }));
        tr.appendChild(enfTd);

        tr.appendChild(
          el('td', {
            className: 'muted',
            text: rs.branches.length > 0 ? rs.branches.join(', ') : '—',
          })
        );

        const actionTd = el('td');
        const actionRow = el('div', { className: 'row' });
        const editBtn = el('button', { className: 'secondary', text: 'Edit' });
        editBtn.type = 'button';
        editBtn.disabled = busy;
        editBtn.addEventListener('click', () => {
          if (rs.id !== undefined) {
            busy = true;
            render();
            post('getRuleset', { id: rs.id });
          } else {
            rulesetDraft = rulesetToDraft(rs);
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
            ? `Edit Ruleset: ${rulesetDraft.name || `#${rulesetDraft.id}`}`
            : 'Create Ruleset',
      })
    );
    if (rulesetDraft.id !== undefined) {
      const cancelEditBtn = el('button', { className: 'secondary', text: 'Cancel Edit' });
      cancelEditBtn.type = 'button';
      cancelEditBtn.addEventListener('click', () => {
        rulesetDraft = emptyRulesetDraft();
        render();
      });
      formHeader.appendChild(cancelEditBtn);
    }
    formCard.appendChild(formHeader);

    const form = el('form');
    const grid = el('div', { className: 'grid-2' });

    // Name
    const nameField = el('div', { className: 'field' });
    nameField.appendChild(el('label', { text: 'Ruleset Name' }));
    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.required = true;
    nameInput.placeholder = 'e.g. Protect main';
    nameInput.value = rulesetDraft.name;
    nameInput.addEventListener('input', () => {
      rulesetDraft.name = nameInput.value;
    });
    nameField.appendChild(nameInput);

    // Target
    const targetField = el('div', { className: 'field' });
    targetField.appendChild(el('label', { text: 'Target' }));
    const targetSelect = el('select');
    for (const val of ['branch', 'tag'] as const) {
      const opt = el('option', { text: val });
      opt.value = val;
      if (rulesetDraft.target === val) {
        opt.selected = true;
      }
      targetSelect.appendChild(opt);
    }
    targetSelect.addEventListener('change', () => {
      rulesetDraft.target = targetSelect.value === 'tag' ? 'tag' : 'branch';
    });
    targetField.appendChild(targetSelect);

    // Enforcement
    const enfField = el('div', { className: 'field' });
    enfField.appendChild(el('label', { text: 'Enforcement' }));
    const enfSelect = el('select');
    for (const val of ['active', 'disabled', 'evaluate'] as const) {
      const opt = el('option', { text: val });
      opt.value = val;
      if (rulesetDraft.enforcement === val) {
        opt.selected = true;
      }
      enfSelect.appendChild(opt);
    }
    enfSelect.addEventListener('change', () => {
      const v = enfSelect.value;
      rulesetDraft.enforcement = v === 'disabled' || v === 'evaluate' ? v : 'active';
    });
    enfField.appendChild(enfSelect);

    // Branches
    const branchesField = el('div', { className: 'field' });
    branchesField.appendChild(el('label', { text: 'Target Branch Patterns (comma-separated)' }));
    const branchesInput = el('input');
    branchesInput.type = 'text';
    branchesInput.placeholder = 'e.g. refs/heads/main, ~DEFAULT_BRANCH';
    branchesInput.value = rulesetDraft.branchesText;
    branchesInput.addEventListener('input', () => {
      rulesetDraft.branchesText = branchesInput.value;
    });
    branchesField.appendChild(branchesInput);

    // Required PR review count
    const reviewsField = el('div', { className: 'field' });
    reviewsField.appendChild(el('label', { text: 'Required PR Approving Reviews' }));
    const reviewsInput = el('input');
    reviewsInput.type = 'number';
    reviewsInput.min = '0';
    reviewsInput.max = '10';
    reviewsInput.value = String(rulesetDraft.requiredReviewCount);
    reviewsInput.addEventListener('input', () => {
      const n = Number(reviewsInput.value);
      rulesetDraft.requiredReviewCount = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    });
    reviewsField.appendChild(reviewsInput);

    grid.append(nameField, targetField, enfField, branchesField, reviewsField);
    form.appendChild(grid);

    // Checkboxes: Block force push, Require linear history
    const protectionsField = el('div', { className: 'field' });
    protectionsField.appendChild(el('label', { text: 'Branch Protections' }));
    const protectionsRow = el('div', { className: 'row' });

    const fpLabel = el('label', { className: 'row' });
    fpLabel.style.fontWeight = '400';
    fpLabel.style.marginBottom = '0';
    const fpCheck = el('input');
    fpCheck.type = 'checkbox';
    fpCheck.checked = rulesetDraft.blockForcePush;
    fpCheck.addEventListener('change', () => {
      rulesetDraft.blockForcePush = fpCheck.checked;
    });
    fpLabel.append(fpCheck, el('span', { text: 'Block force pushes' }));

    const lhLabel = el('label', { className: 'row' });
    lhLabel.style.fontWeight = '400';
    lhLabel.style.marginBottom = '0';
    const lhCheck = el('input');
    lhCheck.type = 'checkbox';
    lhCheck.checked = rulesetDraft.requireLinearHistory;
    lhCheck.addEventListener('change', () => {
      rulesetDraft.requireLinearHistory = lhCheck.checked;
    });
    lhLabel.append(lhCheck, el('span', { text: 'Require linear history' }));

    protectionsRow.append(fpLabel, lhLabel);
    protectionsField.appendChild(protectionsRow);
    form.appendChild(protectionsField);

    // Required Status Checks picker (discovered job names + selected custom checks + manual entry)
    const checksField = el('div', { className: 'field' });
    checksField.appendChild(el('label', { text: 'Required Status Checks' }));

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
            rulesetDraft.selectedChecks = rulesetDraft.selectedChecks.filter((c) => c !== chkName);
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
          text: 'No workflow job names discovered yet. Add status check contexts manually below.',
        })
      );
    }

    const manualRow = el('div', { className: 'row' });
    const manualInput = el('input');
    manualInput.type = 'text';
    manualInput.style.flex = '1';
    manualInput.placeholder = 'Add status check context manually (e.g. ci / test)';
    manualInput.value = rulesetDraft.manualCheckInput;
    manualInput.addEventListener('input', () => {
      rulesetDraft.manualCheckInput = manualInput.value;
    });
    const addCheckBtn = el('button', { className: 'secondary', text: 'Add Check' });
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
    checksField.appendChild(manualRow);
    form.appendChild(checksField);

    const submitBtn = el('button', {
      text: rulesetDraft.id !== undefined ? 'Update Ruleset' : 'Create Ruleset',
    });
    submitBtn.type = 'submit';
    submitBtn.disabled = busy;
    form.appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = rulesetDraft.name.trim();
      if (!name) {
        feedback = { ok: false, message: 'Ruleset name is required.' };
        render();
        return;
      }

      // Include any pending manual check typed into the input
      const pendingManual = rulesetDraft.manualCheckInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const checks = Array.from(new Set([...rulesetDraft.selectedChecks, ...pendingManual]));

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
    const card = el('div', { className: 'card' });
    card.appendChild(el('h2', { text: 'Missing Secret References' }));
    card.appendChild(
      el('p', {
        className: 'muted',
        text: 'Scans .github/workflows for ${{ secrets.NAME }} references that are not configured in the repository or its environments (GITHUB_TOKEN is ignored).',
      })
    );

    if (state.lintWarnings.length === 0) {
      card.appendChild(
        el('div', {
          className: 'banner info',
          text: 'No missing secret references detected across scanned workflows.',
        })
      );
    } else {
      const table = el('table');
      const thead = el('thead');
      const headRow = el('tr');
      for (const h of ['Workflow', 'Missing Secret', 'Action']) {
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
        const addBtn = el('button', { text: 'Add Secret' });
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
    titleGroup.appendChild(el('h1', { text: 'Repository Settings' }));
    if (state.repoSlug) {
      titleGroup.appendChild(el('span', { className: 'badge', text: state.repoSlug }));
    }
    if (loading || busy) {
      titleGroup.appendChild(el('span', { className: 'muted', text: loading ? 'Loading...' : 'Working...' }));
    }
    header.appendChild(titleGroup);

    const refreshBtn = el('button', { className: 'secondary', text: 'Refresh' });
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
      { id: 'secrets', label: 'Secrets' },
      { id: 'variables', label: 'Variables' },
      { id: 'environments', label: 'Environments' },
      { id: 'rulesets', label: 'Rulesets' },
      { id: 'lint', label: 'Lint', count: state.lintWarnings.length },
    ];

    for (const def of tabDefs) {
      const btn = el('button', {
        className: state.activeTab === def.id ? 'tab active' : 'tab',
        text: def.label,
      });
      btn.type = 'button';
      if (def.count !== undefined && def.count > 0) {
        const badge = el('span', { className: 'badge warn', text: String(def.count) });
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
        state.sectionErrors = { ...state.sectionErrors, variables: payload.error };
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
        state.sectionErrors = { ...state.sectionErrors, environments: payload.error };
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
        state.sectionErrors = { ...state.sectionErrors, rulesets: payload.error };
        rulesetDraft = emptyRulesetDraft();
        render();
        break;
      }
      case 'rulesetLoaded': {
        busy = false;
        const payload = msg.payload as { ruleset: RulesetItem };
        rulesetDraft = rulesetToDraft(payload.ruleset);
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
