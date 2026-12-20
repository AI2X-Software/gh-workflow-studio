import type { VsCodeApi } from '../main';

type DispatchInputType = 'string' | 'boolean' | 'choice' | 'number' | 'environment';

interface DispatchInput {
  name: string;
  type: DispatchInputType;
  description?: string;
  required: boolean;
  default?: string | boolean | number;
  options?: string[];
}

interface RunDispatchInitPayload {
  fileName: string;
  relativePath: string;
  workflowName: string;
  defaultRef: string;
  hasDispatch: boolean;
  inputs: DispatchInput[];
}

interface RunResultPayload {
  ok: boolean;
  command: string;
  stdout: string;
  stderr: string;
  code: number;
}

interface WebviewIncomingMessage {
  type: string;
  payload?: unknown;
}

export function mountRunsView(root: HTMLElement, vscode: VsCodeApi): void {
  root.replaceChildren();

  let currentInit: RunDispatchInitPayload | undefined;
  let isRunning = false;

  const container = document.createElement('div');
  const statusArea = document.createElement('div');
  const formCard = document.createElement('div');
  formCard.className = 'card';
  const resultArea = document.createElement('div');

  container.append(statusArea, formCard, resultArea);
  root.appendChild(container);

  const renderLoading = (): void => {
    formCard.replaceChildren();
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Loading workflow dispatch configuration...';
    formCard.appendChild(p);
  };

  const renderResult = (res: RunResultPayload): void => {
    resultArea.replaceChildren();

    const banner = document.createElement('div');
    banner.className = res.ok ? 'banner info' : 'banner error';

    const title = document.createElement('strong');
    title.textContent = res.ok
      ? 'Workflow dispatch triggered successfully.'
      : `Workflow dispatch failed (exit code ${res.code}).`;
    banner.appendChild(title);

    const cmdLine = document.createElement('div');
    cmdLine.className = 'muted';
    cmdLine.style.marginTop = '4px';
    cmdLine.textContent = `Command: ${res.command}`;
    banner.appendChild(cmdLine);

    resultArea.appendChild(banner);

    const outputText = [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join('\n');
    if (outputText) {
      const card = document.createElement('div');
      card.className = 'card';

      const heading = document.createElement('h3');
      heading.textContent = 'Command Output';
      card.appendChild(heading);

      const pre = document.createElement('pre');
      pre.textContent = outputText;
      card.appendChild(pre);

      resultArea.appendChild(card);
    }
  };

  const renderValidationError = (message: string): void => {
    resultArea.replaceChildren();
    const banner = document.createElement('div');
    banner.className = 'banner error';
    banner.textContent = message;
    resultArea.appendChild(banner);
  };

  const renderForm = (data: RunDispatchInitPayload): void => {
    currentInit = data;
    statusArea.replaceChildren();
    formCard.replaceChildren();

    if (!data.hasDispatch) {
      const warnBanner = document.createElement('div');
      warnBanner.className = 'banner';
      warnBanner.textContent =
        'This workflow does not declare a workflow_dispatch trigger. Dispatching may fail unless workflow_dispatch is enabled on the target branch.';
      statusArea.appendChild(warnBanner);
    }

    const headerRow = document.createElement('div');
    headerRow.className = 'row space-between';
    headerRow.style.marginBottom = '12px';

    const titleBlock = document.createElement('div');
    const title = document.createElement('h1');
    title.textContent = data.workflowName || data.fileName;
    title.style.marginBottom = '2px';

    const subtitle = document.createElement('div');
    subtitle.className = 'muted';
    subtitle.textContent = data.relativePath || data.fileName;

    titleBlock.append(title, subtitle);

    const fileBadge = document.createElement('span');
    fileBadge.className = data.hasDispatch ? 'badge ok' : 'badge warn';
    fileBadge.textContent = data.hasDispatch ? 'workflow_dispatch' : 'no dispatch trigger';

    headerRow.append(titleBlock, fileBadge);
    formCard.appendChild(headerRow);

    const form = document.createElement('form');

    // File name (read-only display field)
    const fileField = document.createElement('div');
    fileField.className = 'field';
    const fileLabel = document.createElement('label');
    fileLabel.htmlFor = 'dispatch-filename';
    fileLabel.textContent = 'Workflow File';
    const fileInput = document.createElement('input');
    fileInput.id = 'dispatch-filename';
    fileInput.type = 'text';
    fileInput.value = data.fileName;
    fileInput.readOnly = true;
    fileInput.disabled = true;
    fileField.append(fileLabel, fileInput);
    form.appendChild(fileField);

    // Branch / ref input
    const refField = document.createElement('div');
    refField.className = 'field';
    const refLabel = document.createElement('label');
    refLabel.htmlFor = 'dispatch-ref';
    refLabel.textContent = 'Branch or Tag (--ref) *';
    const refInput = document.createElement('input');
    refInput.id = 'dispatch-ref';
    refInput.type = 'text';
    refInput.value = data.defaultRef || 'main';
    refInput.placeholder = 'main';
    refInput.required = true;
    refField.append(refLabel, refInput);
    form.appendChild(refField);

    // Dynamic workflow_dispatch.inputs
    const inputControls = new Map<
      string,
      { def: DispatchInput; el: HTMLInputElement | HTMLSelectElement }
    >();

    if (data.inputs.length > 0) {
      const inputsHeading = document.createElement('h2');
      inputsHeading.textContent = 'Workflow Inputs';
      inputsHeading.style.marginTop = '16px';
      form.appendChild(inputsHeading);

      for (const inputDef of data.inputs) {
        const field = document.createElement('div');
        field.className = 'field';
        const controlId = `dispatch-input-${inputDef.name}`;

        if (inputDef.type === 'boolean') {
          const checkRow = document.createElement('div');
          checkRow.className = 'row';

          const checkbox = document.createElement('input');
          checkbox.id = controlId;
          checkbox.type = 'checkbox';
          checkbox.checked =
            inputDef.default === true || String(inputDef.default).toLowerCase() === 'true';

          const label = document.createElement('label');
          label.htmlFor = controlId;
          label.style.marginBottom = '0';
          label.textContent = inputDef.required ? `${inputDef.name} *` : inputDef.name;

          checkRow.append(checkbox, label);
          field.appendChild(checkRow);
          inputControls.set(inputDef.name, { def: inputDef, el: checkbox });
        } else if (inputDef.type === 'choice') {
          const label = document.createElement('label');
          label.htmlFor = controlId;
          label.textContent = inputDef.required ? `${inputDef.name} *` : inputDef.name;

          const select = document.createElement('select');
          select.id = controlId;

          const options = inputDef.options ?? [];
          if (!inputDef.required && inputDef.default === undefined) {
            const emptyOpt = document.createElement('option');
            emptyOpt.value = '';
            emptyOpt.textContent = '-- Select an option --';
            select.appendChild(emptyOpt);
          }

          for (const optValue of options) {
            const opt = document.createElement('option');
            opt.value = optValue;
            opt.textContent = optValue;
            if (inputDef.default !== undefined && String(inputDef.default) === optValue) {
              opt.selected = true;
            }
            select.appendChild(opt);
          }

          field.append(label, select);
          inputControls.set(inputDef.name, { def: inputDef, el: select });
        } else {
          const label = document.createElement('label');
          label.htmlFor = controlId;
          label.textContent = inputDef.required ? `${inputDef.name} *` : inputDef.name;

          const textInput = document.createElement('input');
          textInput.id = controlId;
          textInput.type = inputDef.type === 'number' ? 'number' : 'text';
          if (inputDef.type === 'number') {
            textInput.step = 'any';
          }
          if (inputDef.default !== undefined) {
            textInput.value = String(inputDef.default);
          }
          if (inputDef.type === 'environment' && !textInput.placeholder) {
            textInput.placeholder = 'Environment name';
          }

          field.append(label, textInput);
          inputControls.set(inputDef.name, { def: inputDef, el: textInput });
        }

        if (inputDef.description) {
          const desc = document.createElement('div');
          desc.className = 'muted';
          desc.style.fontSize = '0.86em';
          desc.style.marginTop = '2px';
          desc.textContent = inputDef.description;
          field.appendChild(desc);
        }

        form.appendChild(field);
      }
    } else {
      const noInputsNote = document.createElement('p');
      noInputsNote.className = 'muted';
      noInputsNote.textContent = 'This workflow defines no dispatch inputs.';
      form.appendChild(noInputsNote);
    }

    const actions = document.createElement('div');
    actions.className = 'row';
    actions.style.marginTop = '14px';

    const runButton = document.createElement('button');
    runButton.type = 'submit';
    runButton.textContent = 'Run Workflow';

    const resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.className = 'secondary';
    resetButton.textContent = 'Reset Defaults';
    resetButton.addEventListener('click', () => {
      if (currentInit) {
        resultArea.replaceChildren();
        renderForm(currentInit);
      }
    });

    actions.append(runButton, resetButton);
    form.appendChild(actions);

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (isRunning) {
        return;
      }

      const ref = refInput.value.trim();
      if (!ref) {
        renderValidationError('Please enter a branch or tag ref.');
        refInput.focus();
        return;
      }

      const collectedInputs: Record<string, string> = {};
      for (const [name, control] of inputControls.entries()) {
        if (control.el instanceof HTMLInputElement && control.el.type === 'checkbox') {
          collectedInputs[name] = control.el.checked ? 'true' : 'false';
          continue;
        }

        const value = control.el.value;
        if (control.def.required && !value.trim()) {
          renderValidationError(`Input "${name}" is required.`);
          control.el.focus();
          return;
        }
        if (value !== '') {
          collectedInputs[name] = value;
        }
      }

      isRunning = true;
      runButton.disabled = true;
      runButton.textContent = 'Running...';
      resultArea.replaceChildren();

      vscode.postMessage({
        type: 'runWorkflow',
        payload: {
          fileName: data.fileName,
          ref,
          inputs: collectedInputs,
        },
      });
    });

    formCard.appendChild(form);
  };

  window.addEventListener('message', (event: MessageEvent<WebviewIncomingMessage>) => {
    const msg = event.data;
    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    if (msg.type === 'init' && msg.payload) {
      const payload = msg.payload as RunDispatchInitPayload;
      vscode.setState(payload);
      renderForm(payload);
      return;
    }

    if (msg.type === 'runResult' && msg.payload) {
      isRunning = false;
      const submitBtn = formCard.querySelector('button[type="submit"]') as
        | HTMLButtonElement
        | null;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Run Workflow';
      }
      renderResult(msg.payload as RunResultPayload);
    }
  });

  const saved = vscode.getState<RunDispatchInitPayload>();
  if (saved) {
    renderForm(saved);
  } else {
    renderLoading();
  }

  vscode.postMessage({ type: 'ready' });
}
