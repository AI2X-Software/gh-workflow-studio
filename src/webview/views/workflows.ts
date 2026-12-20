import type { VsCodeApi } from '../main';
import {
  createEmptyModel,
  toYaml,
  type WorkflowDispatchInput,
  type WorkflowJob,
  type WorkflowModel,
  type WorkflowStep,
} from '../../modules/workflows/yamlModel';

interface TemplateSummary {
  id: string;
  label: string;
  description: string;
  fileName: string;
}

interface ViewState {
  model: WorkflowModel;
  filePath: string;
  fileName: string;
  isNew: boolean;
  templates: TemplateSummary[];
  yamlPreview: string;
  statusMessage?: { kind: 'info' | 'error'; text: string };
  saving: boolean;
}

type HostToWebviewMessage =
  | {
      type: 'init';
      payload: {
        model: WorkflowModel;
        filePath: string;
        fileName: string;
        templates: TemplateSummary[];
        isNew: boolean;
        yamlPreview: string;
      };
    }
  | { type: 'preview'; payload: { yamlPreview: string } }
  | { type: 'saved'; payload: { filePath: string; fileName: string; yamlPreview: string } }
  | { type: 'error'; payload: { message: string } };

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options?: {
    className?: string;
    text?: string;
    attrs?: Record<string, string>;
  }
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options?.className) {
    node.className = options.className;
  }
  if (options?.text !== undefined) {
    node.textContent = options.text;
  }
  if (options?.attrs) {
    for (const [k, v] of Object.entries(options.attrs)) {
      node.setAttribute(k, v);
    }
  }
  return node;
}

function splitCsv(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function joinCsv(items: string[]): string {
  return items.join(', ');
}

function createTextField(
  labelText: string,
  value: string,
  placeholder: string,
  onInput: (val: string) => void
): HTMLElement {
  const field = el('div', { className: 'field' });
  const label = el('label', { text: labelText });
  const input = el('input', { attrs: { type: 'text', placeholder } });
  input.value = value;
  input.addEventListener('input', () => onInput(input.value));
  field.append(label, input);
  return field;
}

export function mountWorkflowsView(root: HTMLElement, vscode: VsCodeApi): void {
  const state: ViewState = {
    model: createEmptyModel('CI'),
    filePath: '',
    fileName: 'ci.yml',
    isNew: true,
    templates: [],
    yamlPreview: '',
    saving: false,
  };

  let previewPre: HTMLPreElement | null = null;
  let lineCountBadge: HTMLElement | null = null;
  let bannerContainer: HTMLElement | null = null;
  let headerBadge: HTMLElement | null = null;
  let headerTitle: HTMLElement | null = null;

  const updatePreview = () => {
    const yamlText = toYaml(state.model);
    state.yamlPreview = yamlText;
    if (previewPre) {
      previewPre.textContent = yamlText || '# Empty workflow';
    }
    if (lineCountBadge) {
      const lines = yamlText ? yamlText.trimEnd().split('\n').length : 0;
      lineCountBadge.textContent = `${lines} lines`;
    }
    vscode.postMessage({ type: 'preview', payload: { model: state.model } });
  };

  const renderBanner = () => {
    if (!bannerContainer) {
      return;
    }
    bannerContainer.innerHTML = '';
    if (!state.statusMessage) {
      return;
    }
    const banner = el('div', {
      className: `banner ${state.statusMessage.kind === 'error' ? 'error' : 'info'}`,
      text: state.statusMessage.text,
    });
    bannerContainer.appendChild(banner);
  };

  const renderKeyValueSection = (
    title: string,
    record: Record<string, string | number | boolean> | undefined,
    onChange: (next: Record<string, string | number | boolean> | undefined) => void
  ): HTMLElement => {
    const wrapper = el('div', { className: 'field' });
    const rows = (record ? Object.entries(record) : []).map(([k, v]) => ({
      key: k,
      value: String(v),
    }));

    const rebuildRecord = (): Record<string, string | number | boolean> | undefined => {
      const rebuilt: Record<string, string | number | boolean> = {};
      for (const r of rows) {
        const trimmedKey = r.key.trim();
        if (trimmedKey) {
          rebuilt[trimmedKey] = r.value;
        }
      }
      return Object.keys(rebuilt).length > 0 ? rebuilt : undefined;
    };

    const header = el('div', { className: 'row space-between' });
    header.style.marginBottom = '6px';
    const lbl = el('label', { text: title });
    lbl.style.marginBottom = '0';
    const addBtn = el('button', {
      className: 'secondary',
      text: `+ Add ${title}`,
      attrs: { type: 'button' },
    });
    addBtn.addEventListener('click', () => {
      let idx = rows.length + 1;
      let keyName = `KEY_${idx}`;
      const existing = new Set(rows.map((r) => r.key.trim()));
      while (existing.has(keyName)) {
        idx++;
        keyName = `KEY_${idx}`;
      }
      rows.push({ key: keyName, value: '' });
      onChange(rebuildRecord());
      render();
    });
    header.append(lbl, addBtn);
    wrapper.appendChild(header);

    rows.forEach((rowState, rowIndex) => {
      const row = el('div', { className: 'row' });
      row.style.marginBottom = '6px';

      const keyInput = el('input', { attrs: { type: 'text', placeholder: 'key' } });
      keyInput.style.flex = '1';
      keyInput.value = rowState.key;

      const valInput = el('input', { attrs: { type: 'text', placeholder: 'value' } });
      valInput.style.flex = '1.4';
      valInput.value = rowState.value;

      keyInput.addEventListener('input', () => {
        rowState.key = keyInput.value;
        onChange(rebuildRecord());
        updatePreview();
      });

      valInput.addEventListener('input', () => {
        rowState.value = valInput.value;
        onChange(rebuildRecord());
        updatePreview();
      });

      const removeBtn = el('button', {
        className: 'danger',
        text: 'Remove',
        attrs: { type: 'button' },
      });
      removeBtn.addEventListener('click', () => {
        rows.splice(rowIndex, 1);
        onChange(rebuildRecord());
        render();
      });

      row.append(keyInput, valInput, removeBtn);
      wrapper.appendChild(row);
    });

    return wrapper;
  };

  const renderStepCard = (job: WorkflowJob, step: WorkflowStep, stepIdx: number): HTMLElement => {
    const card = el('div', { className: 'card' });

    const header = el('div', { className: 'row space-between' });
    header.style.marginBottom = '8px';
    const title = el('span', { className: 'badge', text: `Step ${stepIdx + 1}` });
    const controls = el('div', { className: 'row' });

    const upBtn = el('button', {
      className: 'secondary',
      text: 'Move Up',
      attrs: { type: 'button' },
    });
    upBtn.disabled = stepIdx === 0;
    upBtn.addEventListener('click', () => {
      if (stepIdx > 0) {
        const tmp = job.steps[stepIdx - 1];
        job.steps[stepIdx - 1] = job.steps[stepIdx];
        job.steps[stepIdx] = tmp;
        render();
      }
    });

    const downBtn = el('button', {
      className: 'secondary',
      text: 'Move Down',
      attrs: { type: 'button' },
    });
    downBtn.disabled = stepIdx === job.steps.length - 1;
    downBtn.addEventListener('click', () => {
      if (stepIdx < job.steps.length - 1) {
        const tmp = job.steps[stepIdx + 1];
        job.steps[stepIdx + 1] = job.steps[stepIdx];
        job.steps[stepIdx] = tmp;
        render();
      }
    });

    const removeBtn = el('button', {
      className: 'danger',
      text: 'Remove',
      attrs: { type: 'button' },
    });
    removeBtn.addEventListener('click', () => {
      job.steps.splice(stepIdx, 1);
      render();
    });

    controls.append(upBtn, downBtn, removeBtn);
    header.append(title, controls);
    card.appendChild(header);

    const grid = el('div', { className: 'grid-2' });
    grid.appendChild(
      createTextField('Step Name', step.name ?? '', 'e.g. Checkout repository', (val) => {
        step.name = val || undefined;
        updatePreview();
      })
    );

    const modeField = el('div', { className: 'field' });
    const modeLabel = el('label', { text: 'Step Type' });
    const modeSelect = el('select');
    const usesOpt = el('option', { text: 'Action (uses)', attrs: { value: 'uses' } });
    const runOpt = el('option', { text: 'Shell Command (run)', attrs: { value: 'run' } });
    modeSelect.append(usesOpt, runOpt);
    const isUses = step.uses !== undefined && step.run === undefined;
    modeSelect.value = isUses ? 'uses' : 'run';
    modeSelect.addEventListener('change', () => {
      if (modeSelect.value === 'uses') {
        step.uses = step.uses ?? 'actions/checkout@v4';
        delete step.run;
      } else {
        step.run = step.run ?? 'echo "Hello"';
        delete step.uses;
      }
      render();
    });
    modeField.append(modeLabel, modeSelect);
    grid.appendChild(modeField);
    card.appendChild(grid);

    if (modeSelect.value === 'uses') {
      card.appendChild(
        createTextField('Action (uses)', step.uses ?? '', 'actions/checkout@v4', (val) => {
          step.uses = val;
          updatePreview();
        })
      );
    } else {
      const runField = el('div', { className: 'field' });
      const runLabel = el('label', { text: 'Shell Script (run)' });
      const runArea = el('textarea', {
        attrs: { rows: '3', placeholder: 'npm ci && npm test' },
      });
      runArea.value = step.run ?? '';
      runArea.addEventListener('input', () => {
        step.run = runArea.value;
        updatePreview();
      });
      runField.append(runLabel, runArea);
      card.appendChild(runField);
    }

    card.appendChild(
      renderKeyValueSection('with', step.with, (next) => {
        step.with = next;
      })
    );
    card.appendChild(
      renderKeyValueSection('env', step.env, (next) => {
        step.env = next;
      })
    );

    return card;
  };

  const renderJobCard = (job: WorkflowJob, jobIdx: number): HTMLElement => {
    const card = el('div', { className: 'card' });

    const header = el('div', { className: 'row space-between' });
    header.style.marginBottom = '10px';
    const jobBadge = el('span', { className: 'badge ok', text: `Job: ${job.id || `job_${jobIdx + 1}`}` });
    const removeJobBtn = el('button', {
      className: 'danger',
      text: 'Remove Job',
      attrs: { type: 'button' },
    });
    removeJobBtn.addEventListener('click', () => {
      state.model.jobs.splice(jobIdx, 1);
      render();
    });
    header.append(jobBadge, removeJobBtn);
    card.appendChild(header);

    const grid = el('div', { className: 'grid-2' });
    grid.appendChild(
      createTextField('Job ID', job.id, 'build', (val) => {
        job.id = val;
        jobBadge.textContent = `Job: ${val || `job_${jobIdx + 1}`}`;
        updatePreview();
      })
    );
    grid.appendChild(
      createTextField('Job Display Name', job.name ?? '', 'Build and Test', (val) => {
        job.name = val || undefined;
        updatePreview();
      })
    );
    grid.appendChild(
      createTextField('Runs On', job.runsOn, 'ubuntu-latest', (val) => {
        job.runsOn = val || 'ubuntu-latest';
        updatePreview();
      })
    );
    grid.appendChild(
      createTextField('Needs (comma-separated job IDs)', joinCsv(job.needs), 'lint, test', (val) => {
        job.needs = splitCsv(val);
        updatePreview();
      })
    );
    card.appendChild(grid);

    const stepsHeader = el('div', { className: 'row space-between' });
    stepsHeader.style.margin = '10px 0 8px 0';
    const stepsTitle = el('h3', { text: 'Steps' });
    stepsTitle.style.margin = '0';
    const addStepBtn = el('button', {
      className: 'secondary',
      text: '+ Add Step',
      attrs: { type: 'button' },
    });
    addStepBtn.addEventListener('click', () => {
      job.steps.push({
        name: 'Run script',
        run: 'echo "Running step"',
      });
      render();
    });
    stepsHeader.append(stepsTitle, addStepBtn);
    card.appendChild(stepsHeader);

    if (job.steps.length === 0) {
      card.appendChild(el('p', { className: 'muted', text: 'No steps yet. Add a step to this job.' }));
    } else {
      job.steps.forEach((step, idx) => {
        card.appendChild(renderStepCard(job, step, idx));
      });
    }

    return card;
  };

  const renderTriggersCard = (): HTMLElement => {
    const card = el('div', { className: 'card' });
    card.appendChild(el('h2', { text: 'Triggers (on)' }));

    // Push trigger
    const pushWrap = el('div', { className: 'field' });
    const pushRow = el('div', { className: 'row' });
    const pushCheck = el('input', { attrs: { type: 'checkbox', id: 'trig-push' } });
    pushCheck.checked = state.model.triggers.push.enabled;
    pushCheck.addEventListener('change', () => {
      state.model.triggers.push.enabled = pushCheck.checked;
      render();
    });
    const pushLabel = el('label', { text: 'push', attrs: { for: 'trig-push' } });
    pushLabel.style.marginBottom = '0';
    pushRow.append(pushCheck, pushLabel);
    pushWrap.appendChild(pushRow);

    if (state.model.triggers.push.enabled) {
      const pushGrid = el('div', { className: 'grid-2' });
      pushGrid.style.marginTop = '8px';
      pushGrid.appendChild(
        createTextField(
          'Push Branches (comma-separated)',
          joinCsv(state.model.triggers.push.branches),
          'main, release/*',
          (val) => {
            state.model.triggers.push.branches = splitCsv(val);
            updatePreview();
          }
        )
      );
      pushGrid.appendChild(
        createTextField(
          'Push Paths (comma-separated)',
          joinCsv(state.model.triggers.push.paths),
          'src/**, package.json',
          (val) => {
            state.model.triggers.push.paths = splitCsv(val);
            updatePreview();
          }
        )
      );
      pushWrap.appendChild(pushGrid);
    }
    card.appendChild(pushWrap);

    // Pull request trigger
    const prWrap = el('div', { className: 'field' });
    const prRow = el('div', { className: 'row' });
    const prCheck = el('input', { attrs: { type: 'checkbox', id: 'trig-pr' } });
    prCheck.checked = state.model.triggers.pull_request.enabled;
    prCheck.addEventListener('change', () => {
      state.model.triggers.pull_request.enabled = prCheck.checked;
      render();
    });
    const prLabel = el('label', { text: 'pull_request', attrs: { for: 'trig-pr' } });
    prLabel.style.marginBottom = '0';
    prRow.append(prCheck, prLabel);
    prWrap.appendChild(prRow);

    if (state.model.triggers.pull_request.enabled) {
      const prSub = el('div');
      prSub.style.marginTop = '8px';
      prSub.appendChild(
        createTextField(
          'Pull Request Target Branches (comma-separated)',
          joinCsv(state.model.triggers.pull_request.branches),
          'main',
          (val) => {
            state.model.triggers.pull_request.branches = splitCsv(val);
            updatePreview();
          }
        )
      );
      prWrap.appendChild(prSub);
    }
    card.appendChild(prWrap);

    // Schedule crons
    const schedWrap = el('div', { className: 'field' });
    const schedHeader = el('div', { className: 'row space-between' });
    schedHeader.style.marginBottom = '6px';
    const schedLbl = el('label', { text: 'schedule (cron)' });
    schedLbl.style.marginBottom = '0';
    const addCronBtn = el('button', {
      className: 'secondary',
      text: '+ Add Cron',
      attrs: { type: 'button' },
    });
    addCronBtn.addEventListener('click', () => {
      state.model.triggers.schedule.push('0 0 * * *');
      render();
    });
    schedHeader.append(schedLbl, addCronBtn);
    schedWrap.appendChild(schedHeader);

    state.model.triggers.schedule.forEach((cronExpr, idx) => {
      const row = el('div', { className: 'row' });
      row.style.marginBottom = '6px';
      const cronInput = el('input', { attrs: { type: 'text', placeholder: '0 0 * * *' } });
      cronInput.style.flex = '1';
      cronInput.value = cronExpr;
      cronInput.addEventListener('input', () => {
        state.model.triggers.schedule[idx] = cronInput.value;
        updatePreview();
      });
      const delBtn = el('button', {
        className: 'danger',
        text: 'Remove',
        attrs: { type: 'button' },
      });
      delBtn.addEventListener('click', () => {
        state.model.triggers.schedule.splice(idx, 1);
        render();
      });
      row.append(cronInput, delBtn);
      schedWrap.appendChild(row);
    });
    card.appendChild(schedWrap);

    // workflow_dispatch trigger
    const wdWrap = el('div', { className: 'field' });
    const wdHeader = el('div', { className: 'row space-between' });
    const wdLeft = el('div', { className: 'row' });
    const wdCheck = el('input', { attrs: { type: 'checkbox', id: 'trig-wd' } });
    wdCheck.checked = state.model.triggers.workflow_dispatch.enabled;
    wdCheck.addEventListener('change', () => {
      state.model.triggers.workflow_dispatch.enabled = wdCheck.checked;
      render();
    });
    const wdLabel = el('label', { text: 'workflow_dispatch (manual)', attrs: { for: 'trig-wd' } });
    wdLabel.style.marginBottom = '0';
    wdLeft.append(wdCheck, wdLabel);
    wdHeader.appendChild(wdLeft);

    if (state.model.triggers.workflow_dispatch.enabled) {
      const addInputBtn = el('button', {
        className: 'secondary',
        text: '+ Add Input',
        attrs: { type: 'button' },
      });
      addInputBtn.addEventListener('click', () => {
        const nextIdx = state.model.triggers.workflow_dispatch.inputs.length + 1;
        state.model.triggers.workflow_dispatch.inputs.push({
          name: `input_${nextIdx}`,
          description: '',
          required: false,
          type: 'string',
          default: '',
        });
        render();
      });
      wdHeader.appendChild(addInputBtn);
    }
    wdWrap.appendChild(wdHeader);

    if (state.model.triggers.workflow_dispatch.enabled) {
      state.model.triggers.workflow_dispatch.inputs.forEach(
        (inputDef: WorkflowDispatchInput, idx: number) => {
          const inputCard = el('div', { className: 'card' });
          inputCard.style.marginTop = '8px';

          const top = el('div', { className: 'row space-between' });
          top.style.marginBottom = '6px';
          top.appendChild(el('span', { className: 'badge', text: `Input ${idx + 1}` }));
          const delInputBtn = el('button', {
            className: 'danger',
            text: 'Remove',
            attrs: { type: 'button' },
          });
          delInputBtn.addEventListener('click', () => {
            state.model.triggers.workflow_dispatch.inputs.splice(idx, 1);
            render();
          });
          top.appendChild(delInputBtn);
          inputCard.appendChild(top);

          const g = el('div', { className: 'grid-2' });
          g.appendChild(
            createTextField('Input Name', inputDef.name, 'environment', (val) => {
              inputDef.name = val;
              updatePreview();
            })
          );
          g.appendChild(
            createTextField('Description', inputDef.description ?? '', 'Target environment', (val) => {
              inputDef.description = val || undefined;
              updatePreview();
            })
          );

          const typeField = el('div', { className: 'field' });
          typeField.appendChild(el('label', { text: 'Type' }));
          const typeSelect = el('select');
          for (const t of ['string', 'boolean', 'choice', 'environment', 'number']) {
            typeSelect.appendChild(el('option', { text: t, attrs: { value: t } }));
          }
          typeSelect.value = inputDef.type ?? 'string';
          typeSelect.addEventListener('change', () => {
            inputDef.type = typeSelect.value;
            updatePreview();
          });
          typeField.appendChild(typeSelect);
          g.appendChild(typeField);

          g.appendChild(
            createTextField(
              'Default Value',
              inputDef.default !== undefined ? String(inputDef.default) : '',
              'staging',
              (val) => {
                inputDef.default = val || undefined;
                updatePreview();
              }
            )
          );
          inputCard.appendChild(g);

          const reqRow = el('div', { className: 'row' });
          const reqCheck = el('input', {
            attrs: { type: 'checkbox', id: `wd-req-${idx}` },
          });
          reqCheck.checked = Boolean(inputDef.required);
          reqCheck.addEventListener('change', () => {
            inputDef.required = reqCheck.checked;
            updatePreview();
          });
          const reqLabel = el('label', { text: 'Required', attrs: { for: `wd-req-${idx}` } });
          reqLabel.style.marginBottom = '0';
          reqRow.append(reqCheck, reqLabel);
          inputCard.appendChild(reqRow);

          wdWrap.appendChild(inputCard);
        }
      );
    }

    card.appendChild(wdWrap);
    return card;
  };

  const render = () => {
    root.innerHTML = '';

    // Header / toolbar card
    const topCard = el('div', { className: 'card' });
    const topRow = el('div', { className: 'row space-between' });

    const titleGroup = el('div', { className: 'row' });
    headerTitle = el('h1', { text: 'GitHub Actions Workflow Editor' });
    headerTitle.style.margin = '0';
    headerBadge = el('span', {
      className: `badge ${state.isNew ? 'warn' : 'ok'}`,
      text: state.isNew ? 'New Workflow' : state.fileName,
    });
    titleGroup.append(headerTitle, headerBadge);

    const actionsGroup = el('div', { className: 'row' });

    if (state.templates.length > 0) {
      const templateSelect = el('select');
      templateSelect.style.width = 'auto';
      templateSelect.appendChild(
        el('option', { text: 'Choose template...', attrs: { value: '' } })
      );
      for (const tpl of state.templates) {
        templateSelect.appendChild(
          el('option', { text: tpl.label, attrs: { value: tpl.id } })
        );
      }

      const applyBtn = el('button', {
        className: 'secondary',
        text: 'Apply Template',
        attrs: { type: 'button' },
      });
      applyBtn.addEventListener('click', () => {
        if (templateSelect.value) {
          vscode.postMessage({
            type: 'applyTemplate',
            payload: { templateId: templateSelect.value },
          });
        }
      });
      actionsGroup.append(templateSelect, applyBtn);
    }

    const openRawBtn = el('button', {
      className: 'secondary',
      text: 'Open Raw File',
      attrs: { type: 'button' },
    });
    openRawBtn.addEventListener('click', () => {
      vscode.postMessage({
        type: 'openRaw',
        payload: { filePath: state.filePath, model: state.model },
      });
    });

    const saveBtn = el('button', {
      text: state.saving ? 'Saving...' : 'Save Workflow',
      attrs: { type: 'button' },
    });
    saveBtn.disabled = state.saving;
    saveBtn.addEventListener('click', () => {
      state.saving = true;
      state.statusMessage = undefined;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      vscode.postMessage({
        type: 'save',
        payload: {
          model: state.model,
          fileName: state.fileName,
        },
      });
    });

    actionsGroup.append(openRawBtn, saveBtn);
    topRow.append(titleGroup, actionsGroup);
    topCard.appendChild(topRow);
    root.appendChild(topCard);

    bannerContainer = el('div');
    renderBanner();
    root.appendChild(bannerContainer);

    // Main split layout
    const split = el('div', { className: 'grid-split' });
    const leftCol = el('div');
    const rightCol = el('div');
    rightCol.style.position = 'sticky';
    rightCol.style.top = '16px';

    // General card
    const generalCard = el('div', { className: 'card' });
    generalCard.appendChild(el('h2', { text: 'General' }));
    const genGrid = el('div', { className: 'grid-2' });
    genGrid.appendChild(
      createTextField('Workflow Name', state.model.name, 'CI', (val) => {
        state.model.name = val;
        updatePreview();
      })
    );
    genGrid.appendChild(
      createTextField('File Name (.github/workflows/)', state.fileName, 'ci.yml', (val) => {
        state.fileName = val;
      })
    );
    generalCard.appendChild(genGrid);
    leftCol.appendChild(generalCard);

    // Triggers card
    leftCol.appendChild(renderTriggersCard());

    // Jobs section card
    const jobsCard = el('div', { className: 'card' });
    const jobsHeader = el('div', { className: 'row space-between' });
    jobsHeader.style.marginBottom = '10px';
    const jobsHeading = el('h2', { text: 'Jobs' });
    jobsHeading.style.margin = '0';
    const addJobBtn = el('button', {
      text: '+ Add Job',
      attrs: { type: 'button' },
    });
    addJobBtn.addEventListener('click', () => {
      const idx = state.model.jobs.length + 1;
      state.model.jobs.push({
        id: `job_${idx}`,
        name: `Job ${idx}`,
        runsOn: 'ubuntu-latest',
        needs: [],
        steps: [
          { name: 'Checkout repository', uses: 'actions/checkout@v4' },
        ],
      });
      render();
    });
    jobsHeader.append(jobsHeading, addJobBtn);
    jobsCard.appendChild(jobsHeader);

    if (state.model.jobs.length === 0) {
      jobsCard.appendChild(
        el('p', { className: 'muted', text: 'No jobs configured. Click "+ Add Job" to get started.' })
      );
    } else {
      state.model.jobs.forEach((job, idx) => {
        jobsCard.appendChild(renderJobCard(job, idx));
      });
    }
    leftCol.appendChild(jobsCard);

    // Right column: Live YAML Preview
    const previewCard = el('div', { className: 'card' });
    const previewHeader = el('div', { className: 'row space-between' });
    previewHeader.style.marginBottom = '10px';
    const previewTitleGroup = el('div', { className: 'row' });
    const previewHeading = el('h2', { text: 'Live YAML Preview' });
    previewHeading.style.margin = '0';
    const yamlText = state.yamlPreview || toYaml(state.model);
    const lineCount = yamlText ? yamlText.trimEnd().split('\n').length : 0;
    lineCountBadge = el('span', { className: 'badge', text: `${lineCount} lines` });
    previewTitleGroup.append(previewHeading, lineCountBadge);

    const copyBtn = el('button', {
      className: 'secondary',
      text: 'Copy YAML',
      attrs: { type: 'button' },
    });
    copyBtn.addEventListener('click', () => {
      const currentYaml = toYaml(state.model);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(currentYaml).then(() => {
          state.statusMessage = { kind: 'info', text: 'Copied YAML to clipboard.' };
          renderBanner();
        });
      }
    });
    previewHeader.append(previewTitleGroup, copyBtn);

    previewPre = el('pre', { text: yamlText || '# Empty workflow' });
    previewCard.append(previewHeader, previewPre);
    rightCol.appendChild(previewCard);

    split.append(leftCol, rightCol);
    root.appendChild(split);
  };

  window.addEventListener('message', (event: MessageEvent<HostToWebviewMessage>) => {
    const msg = event.data;
    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    switch (msg.type) {
      case 'init': {
        state.model = msg.payload.model;
        state.filePath = msg.payload.filePath;
        state.fileName = msg.payload.fileName;
        state.templates = msg.payload.templates ?? [];
        state.isNew = msg.payload.isNew;
        state.yamlPreview = msg.payload.yamlPreview ?? toYaml(state.model);
        state.saving = false;
        state.statusMessage = undefined;
        render();
        break;
      }
      case 'preview': {
        if (msg.payload?.yamlPreview !== undefined) {
          state.yamlPreview = msg.payload.yamlPreview;
          if (previewPre) {
            previewPre.textContent = state.yamlPreview || '# Empty workflow';
          }
          if (lineCountBadge) {
            const lines = state.yamlPreview ? state.yamlPreview.trimEnd().split('\n').length : 0;
            lineCountBadge.textContent = `${lines} lines`;
          }
        }
        break;
      }
      case 'saved': {
        state.saving = false;
        state.isNew = false;
        state.filePath = msg.payload.filePath;
        state.fileName = msg.payload.fileName;
        state.yamlPreview = msg.payload.yamlPreview;
        state.statusMessage = {
          kind: 'info',
          text: `Saved to .github/workflows/${msg.payload.fileName}`,
        };
        if (headerBadge) {
          headerBadge.className = 'badge ok';
          headerBadge.textContent = state.fileName;
        }
        render();
        break;
      }
      case 'error': {
        state.saving = false;
        state.statusMessage = {
          kind: 'error',
          text: msg.payload?.message ?? 'An error occurred.',
        };
        render();
        break;
      }
    }
  });

  render();
  vscode.postMessage({ type: 'ready' });
}
