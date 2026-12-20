import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { repoSlug } from '../../core/gh';
import type { WebviewMessage } from '../../core/types';
import { createWebviewPanel, getWorkspaceRoot } from '../../core/webviewHost';
import { AGENTIC_TEMPLATES } from '../agentic/agenticModel';
import { createRuleset } from '../settings/ghSettings';
import { detectProjectType } from './detect';
import {
  buildProtectionRuleset,
  generateAgentic,
  generateCD,
  generateCI,
  PROTECTION_PRESETS,
} from './generators';
import type {
  AgenticWizardOptions,
  CDOptions,
  CIOptions,
  DetectedProject,
  GeneratedResult,
  ProtectionWizardOptions,
  SecretWizardOptions,
  WizardFlow,
  WizardHostMessage,
  WizardInitPayload,
  WizardWebviewMessage,
} from './types';

const ALLOWED_COMMANDS = new Set<string>([
  'workflowStudio.refresh',
  'workflowStudio.openDashboard',
  'workflowStudio.openWizard',
  'workflowStudio.wizardCI',
  'workflowStudio.wizardCD',
  'workflowStudio.wizardAgentic',
  'workflowStudio.wizardProtection',
  'workflowStudio.wizardSecrets',
  'workflowStudio.newWorkflow',
  'workflowStudio.newAgenticWorkflow',
  'workflowStudio.openEditor',
  'workflowStudio.openAgenticEditor',
  'workflowStudio.runWorkflow',
  'workflowStudio.viewLogs',
  'workflowStudio.rerunWorkflow',
  'workflowStudio.cancelRun',
  'workflowStudio.compileAgentic',
  'workflowStudio.agenticStatus',
  'workflowStudio.agenticLogs',
  'workflowStudio.manageSecrets',
  'workflowStudio.manageRulesets',
  'workflowStudio.openSettings',
]);

const FLOW_TITLES: Record<WizardFlow, string> = {
  ci: 'Setup Wizard: Continuous Integration (CI)',
  cd: 'Setup Wizard: Continuous Deployment (CD)',
  agentic: 'Setup Wizard: Agentic Workflow',
  protection: 'Setup Wizard: Branch Protection',
  secrets: 'Setup Wizard: Secrets & Environments',
};

let activePanel: vscode.WebviewPanel | undefined;
let activeFlow: WizardFlow = 'ci';

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function postWizardMessage(panel: vscode.WebviewPanel, msg: WizardHostMessage): void {
  void panel.webview.postMessage(msg);
}

function buildInitPayload(flow: WizardFlow): WizardInitPayload {
  const cwd = getWorkspaceRoot();
  const detected: DetectedProject | undefined = cwd ? detectProjectType(cwd) : undefined;

  return {
    flow,
    lang: vscode.env.language || 'en',
    detected,
    defaults: {
      language: detected?.language ?? 'node',
      versions: detected?.suggestedVersions ?? ['20'],
      branch: 'main',
      pushBranches: ['main'],
      prBranches: ['main'],
      agenticTemplates: AGENTIC_TEMPLATES.map((tpl) => ({
        id: tpl.id,
        label: tpl.label,
        summary: tpl.summary,
        fileName: tpl.fileName,
        engine: tpl.model.engine ?? 'copilot',
      })),
      protectionPresets: PROTECTION_PRESETS,
    },
  };
}

function generateForFlow(
  flow: WizardFlow,
  options:
    | CIOptions
    | CDOptions
    | AgenticWizardOptions
    | ProtectionWizardOptions
    | SecretWizardOptions
): GeneratedResult {
  switch (flow) {
    case 'ci':
      return generateCI(options as CIOptions);
    case 'cd':
      return generateCD(options as CDOptions);
    case 'agentic':
      return generateAgentic(options as AgenticWizardOptions);
    case 'protection': {
      const ruleset = buildProtectionRuleset(options as ProtectionWizardOptions);
      return {
        fileName: 'ruleset.json',
        yaml: JSON.stringify(ruleset, null, 2),
        requiredSecrets: [],
        explanation: [
          `Ruleset "${ruleset.name}" targets ${ruleset.branches.join(', ')}.`,
          `Required approvals: ${ruleset.requiredReviewCount}, force-push blocked: ${ruleset.blockForcePush ? 'yes' : 'no'}, linear history: ${ruleset.requireLinearHistory ? 'yes' : 'no'}.`,
        ],
      };
    }
    case 'secrets': {
      const secretOpts = options as SecretWizardOptions;
      const cleanName = (secretOpts.name || 'MY_SECRET').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      return {
        fileName: 'secret-usage.yml',
        yaml: `env:\n  ${cleanName}: \${{ secrets.${cleanName} }}\n`,
        requiredSecrets: [
          {
            name: cleanName,
            hint: `Add "${cleanName}" in Repository Settings -> Secrets and variables -> Actions (scope: ${secretOpts.scope || 'repo'}).`,
            docsUrl: 'https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions',
          },
        ],
        explanation: [
          `Reference the secret in workflow YAML as \${{ secrets.${cleanName} }}.`,
          'Secret values are encrypted by GitHub and never stored in workflow files.',
        ],
      };
    }
  }
}

async function handleSaveWorkflow(
  panel: vscode.WebviewPanel,
  flow: WizardFlow,
  options:
    | CIOptions
    | CDOptions
    | AgenticWizardOptions
    | ProtectionWizardOptions
    | SecretWizardOptions
): Promise<void> {
  if (flow !== 'ci' && flow !== 'cd' && flow !== 'agentic') {
    postWizardMessage(panel, {
      type: 'error',
      payload: { message: `Flow "${flow}" cannot be saved as a workflow file.` },
    });
    return;
  }

  const cwd = getWorkspaceRoot();
  if (!cwd) {
    const msg = 'Open a workspace folder before saving a workflow.';
    postWizardMessage(panel, { type: 'error', payload: { message: msg } });
    void vscode.window.showErrorMessage(msg);
    return;
  }

  const result = generateForFlow(flow, options);
  const safeFileName = path.basename(result.fileName);
  const workflowsDir = path.join(cwd, '.github', 'workflows');
  const targetPath = path.join(workflowsDir, safeFileName);

  if (await fileExists(targetPath)) {
    const choice = await vscode.window.showWarningMessage(
      `"${safeFileName}" already exists in .github/workflows. Overwrite it?`,
      { modal: true },
      'Overwrite'
    );
    if (choice !== 'Overwrite') {
      return;
    }
  }

  await fs.mkdir(workflowsDir, { recursive: true });
  await fs.writeFile(targetPath, result.yaml, 'utf8');

  const relativePath = `.github/workflows/${safeFileName}`;
  postWizardMessage(panel, {
    type: 'saved',
    payload: {
      path: targetPath,
      fileName: safeFileName,
      message: `Saved ${relativePath}`,
    },
  });

  const actionButtons = [
    'Add missing secrets now',
    'Open in visual editor',
    'Run now',
  ];

  void vscode.window
    .showInformationMessage(`Saved ${relativePath}`, ...actionButtons)
    .then(async (selection) => {
      if (selection === 'Add missing secrets now') {
        await vscode.commands.executeCommand('workflowStudio.manageSecrets');
      } else if (selection === 'Open in visual editor') {
        const editorCmd =
          flow === 'agentic' ? 'workflowStudio.openAgenticEditor' : 'workflowStudio.openEditor';
        await vscode.commands.executeCommand(editorCmd, targetPath);
      } else if (selection === 'Run now') {
        await vscode.commands.executeCommand('workflowStudio.runWorkflow', targetPath);
      }
    });
}

async function handleApplyProtection(
  panel: vscode.WebviewPanel,
  payload: ProtectionWizardOptions
): Promise<void> {
  const cwd = getWorkspaceRoot();
  if (!cwd) {
    postWizardMessage(panel, {
      type: 'error',
      payload: { message: 'Open a workspace folder before applying branch protection.' },
    });
    return;
  }

  const slug = await repoSlug(cwd);
  if (!slug) {
    postWizardMessage(panel, {
      type: 'error',
      payload: {
        message: 'Could not determine GitHub repository slug. Ensure `gh` CLI is authenticated and a GitHub remote is configured.',
      },
    });
    return;
  }

  const rulesetItem = buildProtectionRuleset(payload);
  const created = await createRuleset(cwd, slug, rulesetItem);

  postWizardMessage(panel, {
    type: 'saved',
    payload: {
      path: `https://github.com/${slug}/settings/rules`,
      fileName: created.name,
      message: `Created branch protection ruleset "${created.name}" on ${slug}.`,
    },
  });
  void vscode.window.showInformationMessage(
    `Created branch protection ruleset "${created.name}" on ${slug}.`
  );
}

async function handleWizardMessage(rawMsg: WebviewMessage, panel: vscode.WebviewPanel): Promise<void> {
  const msg = rawMsg as WizardWebviewMessage;
  try {
    switch (msg.type) {
      case 'ready':
      case 'detect': {
        postWizardMessage(panel, {
          type: 'init',
          payload: buildInitPayload(activeFlow),
        });
        return;
      }

      case 'generate': {
        const result = generateForFlow(msg.payload.flow, msg.payload.options);
        postWizardMessage(panel, {
          type: 'generated',
          payload: result,
        });
        return;
      }

      case 'save': {
        await handleSaveWorkflow(panel, msg.payload.flow, msg.payload.options);
        return;
      }

      case 'applyProtection': {
        await handleApplyProtection(panel, msg.payload);
        return;
      }

      case 'openSecrets': {
        await vscode.commands.executeCommand('workflowStudio.manageSecrets', msg.payload?.name);
        return;
      }

      case 'runCommand': {
        const cmdId = msg.payload?.id;
        if (typeof cmdId !== 'string' || !ALLOWED_COMMANDS.has(cmdId)) {
          postWizardMessage(panel, {
            type: 'error',
            payload: { message: `Command "${String(cmdId)}" is not allowed.` },
          });
          return;
        }
        const args = Array.isArray(msg.payload.args) ? msg.payload.args : [];
        await vscode.commands.executeCommand(cmdId, ...args);
        return;
      }
    }
  } catch (err) {
    postWizardMessage(panel, {
      type: 'error',
      payload: { message: errorMessage(err) },
    });
  }
}

function openWizardPanel(context: vscode.ExtensionContext, flow: WizardFlow): void {
  activeFlow = flow;
  const title = FLOW_TITLES[flow];

  if (activePanel) {
    activePanel.title = title;
    activePanel.reveal(vscode.ViewColumn.One);
    postWizardMessage(activePanel, {
      type: 'init',
      payload: buildInitPayload(activeFlow),
    });
    return;
  }

  activePanel = createWebviewPanel({
    extensionUri: context.extensionUri,
    viewType: 'workflowStudio.wizard',
    title,
    view: 'wizard',
    lang: vscode.env.language,
    onMessage: handleWizardMessage,
  });

  activePanel.onDidDispose(() => {
    activePanel = undefined;
  });
}

async function handleOpenWizardQuickPick(context: vscode.ExtensionContext): Promise<void> {
  interface FlowPickItem extends vscode.QuickPickItem {
    flow: WizardFlow;
  }

  const items: FlowPickItem[] = [
    {
      label: '$(beaker) Continuous Integration (CI)',
      description: 'Auto-detect language, configure matrix, caching, lint, test & build',
      flow: 'ci',
    },
    {
      label: '$(rocket) Continuous Deployment (CD)',
      description: 'Deploy to GitHub Pages, GHCR, Docker Hub, AWS S3, Azure, Vercel, Netlify, or SSH',
      flow: 'cd',
    },
    {
      label: '$(sparkle) Agentic Workflow',
      description: 'Create an AI-powered issue triage, PR review, or digest workflow (.md)',
      flow: 'agentic',
    },
    {
      label: '$(shield) Branch Protection',
      description: 'Apply Solo, Team, or Strict GitHub branch protection rulesets',
      flow: 'protection',
    },
    {
      label: '$(key) Secrets & Environments',
      description: 'Guided setup for repository and environment secrets',
      flow: 'secrets',
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: 'GitHub Workflow Studio Wizard',
    placeHolder: 'Choose what you want to set up',
  });

  if (!picked) {
    return;
  }

  openWizardPanel(context, picked.flow);
}

export function register(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('workflowStudio.openWizard', () =>
      handleOpenWizardQuickPick(context)
    ),
    vscode.commands.registerCommand('workflowStudio.wizardCI', () =>
      openWizardPanel(context, 'ci')
    ),
    vscode.commands.registerCommand('workflowStudio.wizardCD', () =>
      openWizardPanel(context, 'cd')
    ),
    vscode.commands.registerCommand('workflowStudio.wizardAgentic', () =>
      openWizardPanel(context, 'agentic')
    ),
    vscode.commands.registerCommand('workflowStudio.wizardProtection', () =>
      openWizardPanel(context, 'protection')
    ),
    vscode.commands.registerCommand('workflowStudio.wizardSecrets', () =>
      openWizardPanel(context, 'secrets')
    )
  );
}
