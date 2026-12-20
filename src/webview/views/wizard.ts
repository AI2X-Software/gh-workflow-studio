import type {
  AgenticEngine,
  AgenticWizardOptions,
  CDOptions,
  CDTarget,
  CDTrigger,
  CIOptions,
  DetectedProject,
  GeneratedResult,
  ProjectLanguage,
  ProtectionPresetId,
  ProtectionWizardOptions,
  RequiredSecretSpec,
  SecretWizardOptions,
  WizardFlow,
  WizardHostMessage,
  WizardOptions,
  WizardWebviewMessage,
} from '../../modules/wizards/types';
import { setLang, t } from '../i18n';
import type { VsCodeApi } from '../main';

interface WizardState {
  flow: WizardFlow;
  stepIndex: number;
  detected?: DetectedProject;
  detecting: boolean;
  generating: boolean;
  saving: boolean;
  generated?: GeneratedResult;
  saved?: { path: string; fileName?: string; message?: string };
  error?: string;
  ci: CIOptions;
  cd: CDOptions;
  agentic: AgenticWizardOptions;
  protection: ProtectionWizardOptions;
  secrets: SecretWizardOptions;
}

const FLOW_ORDER: WizardFlow[] = ['ci', 'cd', 'agentic', 'protection', 'secrets'];

const FLOW_STEP_COUNTS: Record<WizardFlow, number> = {
  ci: 5,
  cd: 5,
  agentic: 4,
  protection: 3,
  secrets: 2,
};

const PROJECT_LANGUAGES: ProjectLanguage[] = [
  'node',
  'python',
  'go',
  'java-maven',
  'java-gradle',
  'dotnet',
  'rust',
  'docker-only',
];

const CD_TARGETS: CDTarget[] = [
  'github-pages',
  'docker-ghcr',
  'docker-hub',
  'aws-s3',
  'azure-webapp',
  'vercel',
  'netlify',
  'ssh',
];

const CD_TRIGGERS: CDTrigger[] = ['after-ci', 'tag', 'manual'];

const AGENTIC_GOALS = ['issue-triage', 'pr-review', 'daily-digest'] as const;

const AGENTIC_ENGINES: AgenticEngine[] = ['copilot', 'claude', 'codex', 'gemini'];

const PROTECTION_PRESETS: ProtectionPresetId[] = ['solo', 'team', 'strict'];

const COMMON_SECRET_NAMES = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'NPM_TOKEN',
  'VERCEL_TOKEN',
  'NETLIFY_AUTH_TOKEN',
];

function defaultVersionsForLanguage(lang: ProjectLanguage): string[] {
  switch (lang) {
    case 'node':
      return ['20'];
    case 'python':
      return ['3.12'];
    case 'go':
      return ['1.22'];
    case 'java-maven':
    case 'java-gradle':
      return ['21'];
    case 'dotnet':
      return ['8.0.x'];
    case 'rust':
      return ['stable'];
    case 'docker-only':
      return [];
  }
}

function createInitialState(): WizardState {
  return {
    flow: 'ci',
    stepIndex: 0,
    detecting: false,
    generating: false,
    saving: false,
    ci: {
      fileName: 'ci.yml',
      workflowName: 'CI',
      language: 'node',
      versions: ['20'],
      pushBranches: ['main'],
      prBranches: ['main'],
      manual: true,
      steps: {
        install: true,
        lint: true,
        test: true,
        build: true,
        coverage: false,
      },
      caching: true,
    },
    cd: {
      fileName: 'deploy.yml',
      workflowName: 'Deploy',
      target: 'github-pages',
      trigger: 'after-ci',
      ciWorkflowName: 'CI',
      tagPattern: 'v*',
      useStaging: true,
      useProduction: true,
      requireProductionApproval: true,
      imageName: '',
      awsRegion: 'us-east-1',
      azureAppName: '',
      nodeVersion: '20',
      buildDir: 'dist',
    },
    agentic: {
      presetId: 'issue-triage',
      fileName: '',
      engine: 'copilot',
      readOnly: true,
      allowLabels: true,
      allowComments: true,
      allowPullRequests: false,
    },
    protection: {
      preset: 'team',
      branch: 'main',
      rulesetName: 'Protect main',
      requiredStatusChecks: [],
    },
    secrets: {
      name: '',
      scope: 'repository',
    },
  };
}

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

function splitCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function applyDefaults(state: WizardState, flow: WizardFlow, defaults: Record<string, unknown>): void {
  const mergeTarget = (target: Record<string, unknown>, source: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(source)) {
      if (v === undefined) {
        continue;
      }
      if (k === 'steps' && isRecord(v) && isRecord(target.steps)) {
        Object.assign(target.steps, v);
      } else {
        target[k] = v;
      }
    }
  };

  if (isRecord(defaults.ci)) {
    mergeTarget(state.ci as unknown as Record<string, unknown>, defaults.ci);
  }
  if (isRecord(defaults.cd)) {
    mergeTarget(state.cd as unknown as Record<string, unknown>, defaults.cd);
  }
  if (isRecord(defaults.agentic)) {
    mergeTarget(state.agentic as unknown as Record<string, unknown>, defaults.agentic);
  }
  if (isRecord(defaults.protection)) {
    mergeTarget(state.protection as unknown as Record<string, unknown>, defaults.protection);
  }
  if (isRecord(defaults.secrets)) {
    mergeTarget(state.secrets as unknown as Record<string, unknown>, defaults.secrets);
  }

  // Also support flat defaults scoped to the initialized flow
  const hasNestedFlowKey = FLOW_ORDER.some((f) => isRecord(defaults[f]));
  if (!hasNestedFlowKey) {
    mergeTarget(state[flow] as unknown as Record<string, unknown>, defaults);
  }
}

function makeInfoBox(description: string): HTMLElement {
  const box = el('div', 'info-box');
  const title = el('div');
  const strong = el('strong', undefined, t('wizard.info.whyTitle'));
  title.append(strong);
  const body = el('div', 'muted', description);
  body.style.marginTop = '4px';
  box.append(title, body);
  return box;
}

function makeChoiceCard(
  titleText: string,
  descText: string,
  selected: boolean,
  onClick: () => void
): HTMLButtonElement {
  const card = el('button', selected ? 'choice-card selected' : 'choice-card');
  card.type = 'button';
  card.setAttribute('aria-pressed', selected ? 'true' : 'false');

  const title = el('div', undefined, titleText);
  title.style.fontWeight = '600';
  title.style.marginBottom = '4px';

  const desc = el('div', 'muted', descText);
  desc.style.fontSize = '0.88em';

  card.append(title, desc);
  card.addEventListener('click', onClick);
  return card;
}

function makeTextField(
  labelText: string,
  value: string,
  onInput: (next: string) => void,
  opts?: { placeholder?: string; helper?: string }
): HTMLElement {
  const field = el('div', 'field');
  const label = el('label', undefined, labelText);
  const input = el('input');
  input.type = 'text';
  input.value = value;
  if (opts?.placeholder) {
    input.placeholder = opts.placeholder;
  }
  input.addEventListener('input', () => {
    onInput(input.value);
  });
  field.append(label, input);
  if (opts?.helper) {
    field.append(el('span', 'helper', opts.helper));
  }
  return field;
}

function makeCheckboxField(
  labelText: string,
  checked: boolean,
  onChange: (next: boolean) => void,
  helperText?: string
): HTMLElement {
  const field = el('div', 'field');
  const row = el('label', 'row');
  row.style.cursor = 'pointer';
  row.style.marginBottom = '2px';

  const checkbox = el('input');
  checkbox.type = 'checkbox';
  checkbox.checked = checked;
  checkbox.addEventListener('change', () => {
    onChange(checkbox.checked);
  });

  const text = el('span', undefined, labelText);
  row.append(checkbox, text);
  field.append(row);

  if (helperText) {
    const helper = el('span', 'helper', helperText);
    helper.style.marginLeft = '22px';
    field.append(helper);
  }
  return field;
}

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export function mountWizardView(root: HTMLElement, vscode: VsCodeApi): void {
  const state = createInitialState();

  function post(msg: WizardWebviewMessage): void {
    vscode.postMessage(msg);
  }

  function currentFlowOptions(): WizardOptions {
    switch (state.flow) {
      case 'ci':
        return state.ci;
      case 'cd':
        return state.cd;
      case 'agentic':
        return state.agentic;
      case 'protection':
        return state.protection;
      case 'secrets':
        return state.secrets;
    }
  }

  function requestGenerate(flow: WizardFlow = state.flow): void {
    if (flow !== 'ci' && flow !== 'cd' && flow !== 'agentic') {
      return;
    }
    state.generating = true;
    state.error = undefined;
    post({
      type: 'generate',
      payload: {
        flow,
        options: flow === 'ci' ? state.ci : flow === 'cd' ? state.cd : state.agentic,
      },
    });
  }

  function goToStep(nextIndex: number): void {
    const total = FLOW_STEP_COUNTS[state.flow];
    const clamped = Math.max(0, Math.min(total - 1, nextIndex));
    state.stepIndex = clamped;
    state.error = undefined;

    if (
      (state.flow === 'ci' && clamped === 4) ||
      (state.flow === 'cd' && (clamped === 3 || clamped === 4)) ||
      (state.flow === 'agentic' && clamped === 3)
    ) {
      requestGenerate(state.flow);
    }

    render();
  }

  function switchFlow(nextFlow: WizardFlow): void {
    state.flow = nextFlow;
    state.stepIndex = 0;
    state.error = undefined;
    state.saved = undefined;
    state.generated = undefined;
    state.generating = false;
    state.saving = false;
    render();
  }

  function renderSecretsChecklist(
    secrets: RequiredSecretSpec[],
    container: HTMLElement
  ): void {
    if (secrets.length === 0) {
      container.append(el('p', 'muted', t('wizard.review.noSecrets')));
      return;
    }

    const list = el('div');
    for (const secret of secrets) {
      const item = el('div', 'card');
      item.style.marginBottom = '8px';
      item.style.padding = '10px 12px';

      const top = el('div', 'row space-between');
      const left = el('div', 'row');
      const code = el('code', undefined, secret.name);
      code.style.fontWeight = '600';
      const badge = el(
        'span',
        secret.optional ? 'badge' : 'badge warn',
        secret.optional ? t('wizard.review.secretOptional') : t('wizard.review.secretRequired')
      );
      left.append(code, badge);

      const actions = el('div', 'row');
      if (secret.docsUrl && isSafeHttpUrl(secret.docsUrl)) {
        const link = el('a', undefined, t('wizard.review.docsLink'));
        link.href = secret.docsUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.style.fontSize = '0.9em';
        actions.append(link);
      }

      const openBtn = el('button', 'secondary', t('wizard.review.openSecretBtn'));
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        post({ type: 'openSecrets', payload: { name: secret.name } });
      });
      actions.append(openBtn);

      top.append(left, actions);
      item.append(top);

      if (secret.hint) {
        const hint = el('div', 'muted', secret.hint);
        hint.style.fontSize = '0.9em';
        hint.style.marginTop = '6px';
        item.append(hint);
      }

      list.append(item);
    }
    container.append(list);
  }

  function renderGeneratedReview(
    parent: HTMLElement,
    options: {
      allowFileNameEdit: boolean;
      currentFileName: string;
      onFileNameChange: (val: string) => void;
      currentWorkflowName?: string;
      onWorkflowNameChange?: (val: string) => void;
    }
  ): void {
    if (options.allowFileNameEdit) {
      const metaGrid = el('div', 'grid-2');
      metaGrid.append(
        makeTextField(t('wizard.review.fileNameLabel'), options.currentFileName, options.onFileNameChange)
      );
      if (options.onWorkflowNameChange && options.currentWorkflowName !== undefined) {
        metaGrid.append(
          makeTextField(
            t('wizard.review.workflowNameLabel'),
            options.currentWorkflowName,
            options.onWorkflowNameChange
          )
        );
      }
      parent.append(metaGrid);
    }

    const regenRow = el('div', 'row space-between');
    regenRow.style.marginBottom = '10px';
    const previewTitle = el('h3', undefined, t('wizard.review.yamlTitle'));
    previewTitle.style.margin = '0';
    const regenBtn = el('button', 'secondary', t('wizard.nav.regenerate'));
    regenBtn.type = 'button';
    regenBtn.disabled = state.generating;
    regenBtn.addEventListener('click', () => {
      requestGenerate(state.flow);
      render();
    });
    regenRow.append(previewTitle, regenBtn);
    parent.append(regenRow);

    if (state.generating) {
      parent.append(el('p', 'muted', t('wizard.nav.generating')));
      return;
    }

    if (!state.generated) {
      return;
    }

    const fileBadgeRow = el('div', 'row');
    fileBadgeRow.style.marginBottom = '8px';
    fileBadgeRow.append(el('span', 'badge ok', state.generated.fileName));
    parent.append(fileBadgeRow);

    const split = el('div', 'grid-split');

    const leftCol = el('div');
    const pre = el('pre', undefined, state.generated.yaml);
    pre.style.maxHeight = '360px';
    leftCol.append(pre);

    const rightCol = el('div');
    const expCard = el('div', 'card');
    expCard.append(el('h3', undefined, t('wizard.review.explanationTitle')));
    const ul = el('ul');
    ul.style.margin = '6px 0 0 0';
    ul.style.paddingLeft = '18px';
    for (const bullet of state.generated.explanation) {
      ul.append(el('li', undefined, bullet));
    }
    expCard.append(ul);
    rightCol.append(expCard);

    const secretsCard = el('div', 'card');
    secretsCard.append(el('h3', undefined, t('wizard.review.secretsTitle')));
    renderSecretsChecklist(state.generated.requiredSecrets, secretsCard);
    rightCol.append(secretsCard);

    split.append(leftCol, rightCol);
    parent.append(split);
  }

  function renderDetectedSummary(parent: HTMLElement): void {
    const box = el('div', 'card');
    box.style.marginTop = '10px';
    const row = el('div', 'row space-between');

    const left = el('div');
    if (state.detected) {
      const confBadge = state.detected.confidence === 'high' ? 'badge ok' : 'badge warn';
      const badge = el(
        'span',
        confBadge,
        t('wizard.ci.detectedBadge', {
          lang: state.detected.language,
          confidence: state.detected.confidence,
        })
      );
      left.append(badge);
      if (state.detected.evidence.length > 0) {
        const ev = el(
          'div',
          'helper',
          t('wizard.ci.detectedEvidence', { evidence: state.detected.evidence.join(', ') })
        );
        ev.style.marginTop = '6px';
        left.append(ev);
      }
    } else {
      left.append(el('span', 'muted', t('wizard.ci.noDetection')));
    }

    const detectBtn = el(
      'button',
      'secondary',
      state.detecting ? t('wizard.ci.detecting') : t('wizard.ci.detectBtn')
    );
    detectBtn.type = 'button';
    detectBtn.disabled = state.detecting;
    detectBtn.addEventListener('click', () => {
      state.detecting = true;
      post({ type: 'detect' });
      render();
    });

    row.append(left, detectBtn);
    box.append(row);
    parent.append(box);
  }

  function renderCiStep(body: HTMLElement): void {
    switch (state.stepIndex) {
      case 0: {
        body.append(el('h2', undefined, t('wizard.ci.step1.title')));
        body.append(makeInfoBox(t('wizard.ci.step1.info')));

        const summary = el('div', 'card');
        summary.append(el('h3', undefined, t('wizard.ci.step1.summaryTitle')));
        const ul = el('ul');
        ul.style.margin = '6px 0 0 0';
        ul.style.paddingLeft = '18px';
        ul.append(
          el('li', undefined, t('wizard.ci.step1.bullet1')),
          el('li', undefined, t('wizard.ci.step1.bullet2')),
          el('li', undefined, t('wizard.ci.step1.bullet3')),
          el('li', undefined, t('wizard.ci.step1.bullet4'))
        );
        summary.append(ul);
        body.append(summary);

        renderDetectedSummary(body);
        break;
      }
      case 1: {
        body.append(el('h2', undefined, t('wizard.ci.step2.title')));
        body.append(makeInfoBox(t('wizard.ci.step2.info')));
        renderDetectedSummary(body);

        const grid = el('div', 'choice-grid');
        grid.style.marginTop = '12px';
        for (const lang of PROJECT_LANGUAGES) {
          grid.append(
            makeChoiceCard(
              t(`wizard.ci.lang.${lang}.title`),
              t(`wizard.ci.lang.${lang}.desc`),
              state.ci.language === lang,
              () => {
                state.ci.language = lang;
                state.ci.versions = defaultVersionsForLanguage(lang);
                render();
              }
            )
          );
        }
        body.append(grid);

        if (state.ci.language !== 'docker-only') {
          body.append(
            makeTextField(
              t('wizard.ci.versionsLabel'),
              (state.ci.versions ?? []).join(', '),
              (val) => {
                state.ci.versions = splitCsv(val);
              },
              { helper: t('wizard.ci.versionsHelper') }
            )
          );
        }
        break;
      }
      case 2: {
        body.append(el('h2', undefined, t('wizard.ci.step3.title')));
        body.append(makeInfoBox(t('wizard.ci.step3.info')));

        const grid = el('div', 'grid-2');
        grid.append(
          makeTextField(
            t('wizard.ci.pushBranchesLabel'),
            state.ci.pushBranches.join(', '),
            (val) => {
              state.ci.pushBranches = splitCsv(val);
            },
            { placeholder: 'main', helper: t('wizard.ci.pushBranchesHelper') }
          ),
          makeTextField(
            t('wizard.ci.prBranchesLabel'),
            state.ci.prBranches.join(', '),
            (val) => {
              state.ci.prBranches = splitCsv(val);
            },
            { placeholder: 'main', helper: t('wizard.ci.prBranchesHelper') }
          )
        );
        body.append(grid);

        body.append(
          makeCheckboxField(
            t('wizard.ci.manualLabel'),
            state.ci.manual,
            (checked) => {
              state.ci.manual = checked;
            },
            t('wizard.ci.manualHelper')
          )
        );
        break;
      }
      case 3: {
        body.append(el('h2', undefined, t('wizard.ci.step4.title')));
        body.append(makeInfoBox(t('wizard.ci.step4.info')));

        const card = el('div', 'card');
        card.append(
          makeCheckboxField(
            t('wizard.ci.opt.install'),
            state.ci.steps.install,
            (v) => {
              state.ci.steps.install = v;
            },
            t('wizard.ci.opt.installDesc')
          ),
          makeCheckboxField(
            t('wizard.ci.opt.lint'),
            state.ci.steps.lint,
            (v) => {
              state.ci.steps.lint = v;
            },
            t('wizard.ci.opt.lintDesc')
          ),
          makeCheckboxField(
            t('wizard.ci.opt.test'),
            state.ci.steps.test,
            (v) => {
              state.ci.steps.test = v;
            },
            t('wizard.ci.opt.testDesc')
          ),
          makeCheckboxField(
            t('wizard.ci.opt.build'),
            state.ci.steps.build,
            (v) => {
              state.ci.steps.build = v;
            },
            t('wizard.ci.opt.buildDesc')
          ),
          makeCheckboxField(
            t('wizard.ci.opt.coverage'),
            state.ci.steps.coverage,
            (v) => {
              state.ci.steps.coverage = v;
            },
            t('wizard.ci.opt.coverageDesc')
          ),
          makeCheckboxField(
            t('wizard.ci.opt.caching'),
            state.ci.caching,
            (v) => {
              state.ci.caching = v;
            },
            t('wizard.ci.opt.cachingDesc')
          )
        );
        body.append(card);
        break;
      }
      case 4: {
        body.append(el('h2', undefined, t('wizard.ci.step5.title')));
        body.append(makeInfoBox(t('wizard.ci.step5.info')));
        renderGeneratedReview(body, {
          allowFileNameEdit: true,
          currentFileName: state.ci.fileName ?? 'ci.yml',
          onFileNameChange: (val) => {
            state.ci.fileName = val.trim() || undefined;
          },
          currentWorkflowName: state.ci.workflowName ?? 'CI',
          onWorkflowNameChange: (val) => {
            state.ci.workflowName = val.trim() || undefined;
          },
        });
        break;
      }
    }
  }

  function renderCdStep(body: HTMLElement): void {
    switch (state.stepIndex) {
      case 0: {
        body.append(el('h2', undefined, t('wizard.cd.step1.title')));
        body.append(makeInfoBox(t('wizard.cd.step1.info')));

        const grid = el('div', 'choice-grid');
        for (const target of CD_TARGETS) {
          grid.append(
            makeChoiceCard(
              t(`wizard.cd.target.${target}.title`),
              t(`wizard.cd.target.${target}.desc`),
              state.cd.target === target,
              () => {
                state.cd.target = target;
                render();
              }
            )
          );
        }
        body.append(grid);

        const extras = el('div', 'grid-2');
        if (state.cd.target === 'docker-ghcr' || state.cd.target === 'docker-hub') {
          extras.append(
            makeTextField(
              t('wizard.cd.imageNameLabel'),
              state.cd.imageName ?? '',
              (v) => {
                state.cd.imageName = v.trim() || undefined;
              },
              { helper: t('wizard.cd.imageNameHelper') }
            )
          );
        } else if (state.cd.target === 'aws-s3') {
          extras.append(
            makeTextField(t('wizard.cd.awsRegionLabel'), state.cd.awsRegion ?? 'us-east-1', (v) => {
              state.cd.awsRegion = v.trim() || undefined;
            }),
            makeTextField(t('wizard.cd.buildDirLabel'), state.cd.buildDir ?? 'dist', (v) => {
              state.cd.buildDir = v.trim() || undefined;
            })
          );
        } else if (state.cd.target === 'azure-webapp') {
          extras.append(
            makeTextField(t('wizard.cd.azureAppNameLabel'), state.cd.azureAppName ?? '', (v) => {
              state.cd.azureAppName = v.trim() || undefined;
            })
          );
        } else if (
          state.cd.target === 'github-pages' ||
          state.cd.target === 'vercel' ||
          state.cd.target === 'netlify'
        ) {
          extras.append(
            makeTextField(t('wizard.cd.buildDirLabel'), state.cd.buildDir ?? 'dist', (v) => {
              state.cd.buildDir = v.trim() || undefined;
            }),
            makeTextField(t('wizard.cd.nodeVersionLabel'), state.cd.nodeVersion ?? '20', (v) => {
              state.cd.nodeVersion = v.trim() || undefined;
            })
          );
        }
        if (extras.childElementCount > 0) {
          body.append(extras);
        }
        break;
      }
      case 1: {
        body.append(el('h2', undefined, t('wizard.cd.step2.title')));
        body.append(makeInfoBox(t('wizard.cd.step2.info')));

        const grid = el('div', 'choice-grid');
        for (const trig of CD_TRIGGERS) {
          grid.append(
            makeChoiceCard(
              t(`wizard.cd.trigger.${trig}.title`),
              t(`wizard.cd.trigger.${trig}.desc`),
              state.cd.trigger === trig,
              () => {
                state.cd.trigger = trig;
                render();
              }
            )
          );
        }
        body.append(grid);

        const extraGrid = el('div', 'grid-2');
        if (state.cd.trigger === 'after-ci') {
          extraGrid.append(
            makeTextField(
              t('wizard.cd.ciWorkflowNameLabel'),
              state.cd.ciWorkflowName ?? 'CI',
              (v) => {
                state.cd.ciWorkflowName = v.trim() || undefined;
              }
            )
          );
        } else if (state.cd.trigger === 'tag') {
          extraGrid.append(
            makeTextField(
              t('wizard.cd.tagPatternLabel'),
              state.cd.tagPattern ?? 'v*',
              (v) => {
                state.cd.tagPattern = v.trim() || undefined;
              },
              { helper: t('wizard.cd.tagPatternHelper') }
            )
          );
        }
        if (state.cd.target === 'docker-ghcr' || state.cd.target === 'docker-hub') {
          extraGrid.append(
            makeTextField(
              t('wizard.cd.imageNameLabel'),
              state.cd.imageName ?? '',
              (v) => {
                state.cd.imageName = v.trim() || undefined;
              },
              { helper: t('wizard.cd.imageNameHelper') }
            )
          );
        }
        if (extraGrid.childElementCount > 0) {
          body.append(extraGrid);
        }
        break;
      }
      case 2: {
        body.append(el('h2', undefined, t('wizard.cd.step3.title')));
        body.append(makeInfoBox(t('wizard.cd.step3.info')));

        const card = el('div', 'card');
        card.append(
          makeCheckboxField(
            t('wizard.cd.useStaging'),
            state.cd.useStaging,
            (v) => {
              state.cd.useStaging = v;
            },
            t('wizard.cd.useStagingDesc')
          ),
          makeCheckboxField(
            t('wizard.cd.useProduction'),
            state.cd.useProduction,
            (v) => {
              state.cd.useProduction = v;
              render();
            },
            t('wizard.cd.useProductionDesc')
          )
        );
        if (state.cd.useProduction) {
          card.append(
            makeCheckboxField(
              t('wizard.cd.requireApproval'),
              state.cd.requireProductionApproval,
              (v) => {
                state.cd.requireProductionApproval = v;
              },
              t('wizard.cd.requireApprovalNote')
            )
          );
        }
        body.append(card);
        break;
      }
      case 3: {
        body.append(el('h2', undefined, t('wizard.cd.step4.title')));
        body.append(makeInfoBox(t('wizard.cd.step4.info')));
        body.append(el('p', 'muted', t('wizard.cd.secretsIntro')));

        if (state.generating) {
          body.append(el('p', 'muted', t('wizard.nav.generating')));
        } else if (state.generated) {
          renderSecretsChecklist(state.generated.requiredSecrets, body);
        }
        break;
      }
      case 4: {
        body.append(el('h2', undefined, t('wizard.cd.step5.title')));
        body.append(makeInfoBox(t('wizard.cd.step5.info')));
        renderGeneratedReview(body, {
          allowFileNameEdit: true,
          currentFileName: state.cd.fileName ?? 'deploy.yml',
          onFileNameChange: (val) => {
            state.cd.fileName = val.trim() || undefined;
          },
          currentWorkflowName: state.cd.workflowName ?? 'Deploy',
          onWorkflowNameChange: (val) => {
            state.cd.workflowName = val.trim() || undefined;
          },
        });
        break;
      }
    }
  }

  function renderAgenticStep(body: HTMLElement): void {
    switch (state.stepIndex) {
      case 0: {
        body.append(el('h2', undefined, t('wizard.agentic.step1.title')));
        body.append(makeInfoBox(t('wizard.agentic.step1.info')));

        const grid = el('div', 'choice-grid');
        for (const goal of AGENTIC_GOALS) {
          grid.append(
            makeChoiceCard(
              t(`wizard.agentic.goal.${goal}.title`),
              t(`wizard.agentic.goal.${goal}.desc`),
              state.agentic.presetId === goal,
              () => {
                state.agentic.presetId = goal;
                render();
              }
            )
          );
        }
        body.append(grid);
        break;
      }
      case 1: {
        body.append(el('h2', undefined, t('wizard.agentic.step2.title')));
        body.append(makeInfoBox(t('wizard.agentic.step2.info')));

        const grid = el('div', 'choice-grid');
        for (const engine of AGENTIC_ENGINES) {
          grid.append(
            makeChoiceCard(
              t(`wizard.agentic.engine.${engine}.title`),
              t(`wizard.agentic.engine.${engine}.desc`),
              state.agentic.engine === engine,
              () => {
                state.agentic.engine = engine;
                render();
              }
            )
          );
        }
        body.append(grid);
        break;
      }
      case 2: {
        body.append(el('h2', undefined, t('wizard.agentic.step3.title')));
        body.append(makeInfoBox(t('wizard.agentic.step3.info')));

        const card = el('div', 'card');
        card.append(
          makeCheckboxField(
            t('wizard.agentic.perm.readOnly'),
            state.agentic.readOnly,
            (v) => {
              state.agentic.readOnly = v;
            },
            t('wizard.agentic.perm.readOnlyDesc')
          ),
          makeCheckboxField(
            t('wizard.agentic.perm.allowLabels'),
            state.agentic.allowLabels,
            (v) => {
              state.agentic.allowLabels = v;
            },
            t('wizard.agentic.perm.allowLabelsDesc')
          ),
          makeCheckboxField(
            t('wizard.agentic.perm.allowComments'),
            state.agentic.allowComments,
            (v) => {
              state.agentic.allowComments = v;
            },
            t('wizard.agentic.perm.allowCommentsDesc')
          ),
          makeCheckboxField(
            t('wizard.agentic.perm.allowPRs'),
            state.agentic.allowPullRequests,
            (v) => {
              state.agentic.allowPullRequests = v;
            },
            t('wizard.agentic.perm.allowPRsDesc')
          )
        );
        body.append(card);
        break;
      }
      case 3: {
        body.append(el('h2', undefined, t('wizard.agentic.step4.title')));
        body.append(makeInfoBox(t('wizard.agentic.step4.info')));
        renderGeneratedReview(body, {
          allowFileNameEdit: true,
          currentFileName: state.agentic.fileName ?? `${state.agentic.presetId}.md`,
          onFileNameChange: (val) => {
            state.agentic.fileName = val.trim() || undefined;
          },
        });
        break;
      }
    }
  }

  function renderProtectionStep(body: HTMLElement): void {
    switch (state.stepIndex) {
      case 0: {
        body.append(el('h2', undefined, t('wizard.protection.step1.title')));
        body.append(makeInfoBox(t('wizard.protection.step1.info')));

        const grid = el('div', 'choice-grid');
        for (const preset of PROTECTION_PRESETS) {
          grid.append(
            makeChoiceCard(
              t(`wizard.protection.preset.${preset}.title`),
              t(`wizard.protection.preset.${preset}.desc`),
              state.protection.preset === preset,
              () => {
                state.protection.preset = preset;
                render();
              }
            )
          );
        }
        body.append(grid);

        const tableCard = el('div', 'card');
        tableCard.append(el('h3', undefined, t('wizard.protection.compareTitle')));
        const table = el('table');
        const thead = el('thead');
        const headRow = el('tr');
        headRow.append(
          el('th', undefined, t('wizard.protection.col.rule')),
          el('th', undefined, t('wizard.protection.col.solo')),
          el('th', undefined, t('wizard.protection.col.team')),
          el('th', undefined, t('wizard.protection.col.strict'))
        );
        thead.append(headRow);
        table.append(thead);

        const rows: Array<[string, string, string, string]> = [
          [
            t('wizard.protection.row.pr'),
            t('wizard.protection.val.no'),
            t('wizard.protection.val.yes'),
            t('wizard.protection.val.yes'),
          ],
          [t('wizard.protection.row.approvals'), '0', '1', '2'],
          [
            t('wizard.protection.row.forcePush'),
            t('wizard.protection.val.yes'),
            t('wizard.protection.val.yes'),
            t('wizard.protection.val.yes'),
          ],
          [
            t('wizard.protection.row.linear'),
            t('wizard.protection.val.no'),
            t('wizard.protection.val.no'),
            t('wizard.protection.val.yes'),
          ],
          [
            t('wizard.protection.row.checks'),
            t('wizard.protection.val.recommended'),
            t('wizard.protection.val.yes'),
            t('wizard.protection.val.yes'),
          ],
        ];

        const tbody = el('tbody');
        for (const r of rows) {
          const tr = el('tr');
          for (const cell of r) {
            tr.append(el('td', undefined, cell));
          }
          tbody.append(tr);
        }
        table.append(tbody);
        tableCard.append(table);
        body.append(tableCard);
        break;
      }
      case 1: {
        body.append(el('h2', undefined, t('wizard.protection.step2.title')));
        body.append(makeInfoBox(t('wizard.protection.step2.info')));

        const grid = el('div', 'grid-2');
        grid.append(
          makeTextField(
            t('wizard.protection.branchLabel'),
            state.protection.branch,
            (val) => {
              state.protection.branch = val.trim() || 'main';
            },
            { placeholder: 'main', helper: t('wizard.protection.branchHelper') }
          ),
          makeTextField(
            t('wizard.protection.rulesetNameLabel'),
            state.protection.rulesetName ?? '',
            (val) => {
              state.protection.rulesetName = val.trim() || undefined;
            },
            {
              placeholder: `Protect ${state.protection.branch || 'main'}`,
              helper: t('wizard.protection.rulesetNameHelper'),
            }
          )
        );
        body.append(grid);

        body.append(
          makeTextField(
            t('wizard.protection.checksLabel'),
            (state.protection.requiredStatusChecks ?? []).join(', '),
            (val) => {
              state.protection.requiredStatusChecks = splitCsv(val);
            },
            { placeholder: 'test, build', helper: t('wizard.protection.checksHelper') }
          )
        );
        break;
      }
      case 2: {
        body.append(el('h2', undefined, t('wizard.protection.step3.title')));
        body.append(makeInfoBox(t('wizard.protection.step3.info')));

        const card = el('div', 'card');
        card.append(el('h3', undefined, t('wizard.protection.summaryTitle')));
        const table = el('table');
        const tbody = el('tbody');

        const summaryRows: Array<[string, string]> = [
          [t('wizard.protection.step1.title'), t(`wizard.protection.preset.${state.protection.preset}.title`)],
          [t('wizard.protection.branchLabel'), state.protection.branch || 'main'],
          [
            t('wizard.protection.rulesetNameLabel'),
            state.protection.rulesetName || `Protect ${state.protection.branch || 'main'}`,
          ],
          [
            t('wizard.protection.checksLabel'),
            state.protection.requiredStatusChecks?.length
              ? state.protection.requiredStatusChecks.join(', ')
              : '-',
          ],
        ];
        for (const [k, v] of summaryRows) {
          const tr = el('tr');
          const tdKey = el('td', 'muted', k);
          tdKey.style.width = '42%';
          const tdVal = el('td', undefined, v);
          tdVal.style.fontWeight = '600';
          tr.append(tdKey, tdVal);
          tbody.append(tr);
        }
        table.append(tbody);
        card.append(table);
        body.append(card);
        break;
      }
    }
  }

  function renderSecretsStep(body: HTMLElement): void {
    switch (state.stepIndex) {
      case 0: {
        body.append(el('h2', undefined, t('wizard.secrets.step1.title')));
        body.append(makeInfoBox(t('wizard.secrets.step1.info')));

        const grid = el('div', 'grid-2');

        const secretCard = el('div', 'card');
        secretCard.append(el('h3', undefined, t('wizard.secrets.cardSecretTitle')));
        const ulSecret = el('ul');
        ulSecret.style.paddingLeft = '18px';
        ulSecret.append(
          el('li', undefined, t('wizard.secrets.cardSecret1')),
          el('li', undefined, t('wizard.secrets.cardSecret2')),
          el('li', undefined, t('wizard.secrets.cardSecret3'))
        );
        secretCard.append(ulSecret);

        const varCard = el('div', 'card');
        varCard.append(el('h3', undefined, t('wizard.secrets.cardVarTitle')));
        const ulVar = el('ul');
        ulVar.style.paddingLeft = '18px';
        ulVar.append(
          el('li', undefined, t('wizard.secrets.cardVar1')),
          el('li', undefined, t('wizard.secrets.cardVar2')),
          el('li', undefined, t('wizard.secrets.cardVar3'))
        );
        varCard.append(ulVar);

        grid.append(secretCard, varCard);
        body.append(grid);
        break;
      }
      case 1: {
        body.append(el('h2', undefined, t('wizard.secrets.step2.title')));
        body.append(makeInfoBox(t('wizard.secrets.step2.info')));

        const card = el('div', 'card');
        card.append(
          makeTextField(
            t('wizard.secrets.nameLabel'),
            state.secrets.name,
            (val) => {
              state.secrets.name = val;
            },
            { placeholder: 'OPENAI_API_KEY', helper: t('wizard.secrets.nameHelper') }
          )
        );

        const quickLabel = el('div', 'muted', t('wizard.secrets.quickPick'));
        quickLabel.style.fontSize = '0.88em';
        quickLabel.style.marginBottom = '6px';
        card.append(quickLabel);

        const chipRow = el('div', 'row');
        for (const name of COMMON_SECRET_NAMES) {
          const btn = el('button', 'secondary', name);
          btn.type = 'button';
          btn.addEventListener('click', () => {
            state.secrets.name = name;
            render();
          });
          chipRow.append(btn);
        }
        card.append(chipRow);
        body.append(card);
        break;
      }
    }
  }

  function renderSavedBanner(container: HTMLElement): void {
    if (!state.saved) {
      return;
    }
    const banner = el('div', 'banner info');
    const title = el('div');
    title.append(el('strong', undefined, t('wizard.saved.title')));
    banner.append(title);

    const detailText =
      state.saved.message ||
      (state.saved.path ? t('wizard.saved.path', { path: state.saved.path }) : t('wizard.saved.applied'));
    const detail = el('div', undefined, detailText);
    detail.style.marginTop = '4px';
    banner.append(detail);

    const actions = el('div', 'row');
    actions.style.marginTop = '10px';

    const firstSecretName = state.generated?.requiredSecrets?.[0]?.name;
    const addSecretsBtn = el('button', 'secondary', t('wizard.saved.addSecrets'));
    addSecretsBtn.type = 'button';
    addSecretsBtn.addEventListener('click', () => {
      post({ type: 'openSecrets', payload: firstSecretName ? { name: firstSecretName } : {} });
    });
    actions.append(addSecretsBtn);

    if (state.flow === 'ci' || state.flow === 'cd' || state.flow === 'agentic') {
      const editorBtn = el('button', 'secondary', t('wizard.saved.openEditor'));
      editorBtn.type = 'button';
      editorBtn.addEventListener('click', () => {
        const commandId =
          state.flow === 'agentic' ? 'workflowStudio.openAgenticEditor' : 'workflowStudio.openEditor';
        post({
          type: 'runCommand',
          payload: {
            id: commandId,
            args: state.saved?.path ? [state.saved.path] : undefined,
          },
        });
      });
      actions.append(editorBtn);
    }

    const dashBtn = el('button', 'secondary', t('wizard.saved.openDashboard'));
    dashBtn.type = 'button';
    dashBtn.addEventListener('click', () => {
      post({ type: 'runCommand', payload: { id: 'workflowStudio.openDashboard' } });
    });
    actions.append(dashBtn);

    banner.append(actions);
    container.append(banner);
  }

  function render(): void {
    root.innerHTML = '';

    // Top Header
    const header = el('div', 'row space-between');
    header.style.marginBottom = '10px';
    const titleWrap = el('div');
    const h1 = el('h1', undefined, t('wizard.title'));
    h1.style.marginBottom = '2px';
    const sub = el('div', 'muted', t('wizard.subtitle'));
    titleWrap.append(h1, sub);

    const dashHeaderBtn = el('button', 'secondary', t('wizard.openDashboard'));
    dashHeaderBtn.type = 'button';
    dashHeaderBtn.addEventListener('click', () => {
      post({ type: 'runCommand', payload: { id: 'workflowStudio.openDashboard' } });
    });
    header.append(titleWrap, dashHeaderBtn);
    root.append(header);

    // Subtle Flow Switcher Tabs
    const tabs = el('div', 'tabs');
    for (const flow of FLOW_ORDER) {
      const tab = el('button', state.flow === flow ? 'tab active' : 'tab', t(`wizard.flow.${flow}`));
      tab.type = 'button';
      tab.addEventListener('click', () => {
        if (state.flow !== flow) {
          switchFlow(flow);
        }
      });
      tabs.append(tab);
    }
    root.append(tabs);

    // Error Banner
    if (state.error) {
      const errBanner = el('div', 'banner error');
      errBanner.textContent = `${t('wizard.error.prefix')} ${state.error}`;
      root.append(errBanner);
    }

    // Saved Banner
    renderSavedBanner(root);

    // Progress Bar & Step Label
    const totalSteps = FLOW_STEP_COUNTS[state.flow];
    const progressRow = el('div', 'row space-between');
    const stepLabel = el(
      'strong',
      undefined,
      t('wizard.stepLabel', { current: state.stepIndex + 1, total: totalSteps })
    );
    const pct = Math.round(((state.stepIndex + 1) / totalSteps) * 100);
    const pctLabel = el('span', 'muted', `${pct}%`);
    progressRow.append(stepLabel, pctLabel);
    root.append(progressRow);

    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${pct}%`;
    track.append(fill);
    root.append(track);

    // Step Body
    const stepContainer = el('div', 'card');
    switch (state.flow) {
      case 'ci':
        renderCiStep(stepContainer);
        break;
      case 'cd':
        renderCdStep(stepContainer);
        break;
      case 'agentic':
        renderAgenticStep(stepContainer);
        break;
      case 'protection':
        renderProtectionStep(stepContainer);
        break;
      case 'secrets':
        renderSecretsStep(stepContainer);
        break;
    }
    root.append(stepContainer);

    // Footer Navigation
    const nav = el('div', 'row space-between');
    nav.style.marginTop = '12px';

    const backBtn = el('button', 'secondary', t('wizard.nav.back'));
    backBtn.type = 'button';
    backBtn.disabled = state.stepIndex === 0 || state.saving;
    backBtn.addEventListener('click', () => {
      goToStep(state.stepIndex - 1);
    });

    const isLastStep = state.stepIndex === totalSteps - 1;
    let primaryBtn: HTMLButtonElement;

    if (!isLastStep) {
      primaryBtn = el('button', undefined, t('wizard.nav.next'));
      primaryBtn.type = 'button';
      primaryBtn.addEventListener('click', () => {
        goToStep(state.stepIndex + 1);
      });
    } else if (state.flow === 'protection') {
      primaryBtn = el(
        'button',
        undefined,
        state.saving ? t('wizard.protection.applying') : t('wizard.review.applyProtection')
      );
      primaryBtn.type = 'button';
      primaryBtn.disabled = state.saving;
      primaryBtn.addEventListener('click', () => {
        state.saving = true;
        state.error = undefined;
        post({
          type: 'applyProtection',
          payload: {
            preset: state.protection.preset,
            branch: state.protection.branch || 'main',
            rulesetName: state.protection.rulesetName,
            requiredStatusChecks: state.protection.requiredStatusChecks,
          },
        });
        render();
      });
    } else if (state.flow === 'secrets') {
      primaryBtn = el('button', undefined, t('wizard.secrets.openPanelBtn'));
      primaryBtn.type = 'button';
      primaryBtn.addEventListener('click', () => {
        const trimmed = state.secrets.name.trim();
        post({
          type: 'openSecrets',
          payload: { name: trimmed || undefined },
        });
      });
    } else {
      primaryBtn = el(
        'button',
        undefined,
        state.saving ? t('wizard.nav.saving') : t('wizard.review.saveWorkflow')
      );
      primaryBtn.type = 'button';
      primaryBtn.disabled = state.saving || state.generating;
      primaryBtn.addEventListener('click', () => {
        state.saving = true;
        state.error = undefined;
        post({
          type: 'save',
          payload: {
            flow: state.flow,
            options: currentFlowOptions(),
          },
        });
        render();
      });
    }

    nav.append(backBtn, primaryBtn);
    root.append(nav);
  }

  window.addEventListener('message', (event: MessageEvent<WizardHostMessage>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') {
      return;
    }

    switch (msg.type) {
      case 'init': {
        const payload = msg.payload;
        if (payload.lang) {
          setLang(payload.lang);
        }
        const wasDetecting = state.detecting;
        state.detecting = false;
        state.generating = false;
        state.saving = false;
        state.error = undefined;

        if (!wasDetecting) {
          state.flow = payload.flow ?? 'ci';
          state.stepIndex = 0;
          state.generated = undefined;
          state.saved = undefined;
        }

        if (payload.detected) {
          state.detected = payload.detected;
          state.ci.language = payload.detected.language;
          state.ci.versions =
            payload.detected.suggestedVersions && payload.detected.suggestedVersions.length > 0
              ? [...payload.detected.suggestedVersions]
              : defaultVersionsForLanguage(payload.detected.language);
        }

        if (!wasDetecting && payload.defaults) {
          applyDefaults(state, state.flow, payload.defaults);
        }
        render();
        break;
      }
      case 'generated': {
        state.generating = false;
        state.generated = msg.payload;
        state.error = undefined;
        render();
        break;
      }
      case 'saved': {
        state.saving = false;
        state.saved = msg.payload;
        state.error = undefined;
        render();
        break;
      }
      case 'error': {
        state.detecting = false;
        state.generating = false;
        state.saving = false;
        state.error = msg.payload.message;
        render();
        break;
      }
    }
  });

  render();
  post({ type: 'ready' });
}
