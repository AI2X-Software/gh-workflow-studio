import * as vscode from 'vscode';
import { authStatus, ghAvailable, repoSlug } from '../../core/gh';
import type { EnvironmentItem, RulesetItem, SecretItem, WebviewMessage } from '../../core/types';
import { createWebviewPanel, getWorkspaceRoot } from '../../core/webviewHost';
import { extractJobNames, scanWorkflows } from '../workflows/scanner';
import {
  createEnvironment,
  createRuleset,
  deleteRuleset,
  deleteSecret,
  deleteVariable,
  getRuleset,
  listEnvironments,
  listRulesets,
  listSecrets,
  listVariables,
  setSecret,
  setVariable,
  updateRuleset,
} from './ghSettings';
import { lintMissingSecrets } from './logic';
import type {
  SecretLintWarning,
  SettingsActionResult,
  SettingsStatePayload,
  SettingsTab,
} from './protocol';
import { SettingsTreeProvider } from './tree';

const VALID_TABS = new Set<SettingsTab>([
  'secrets',
  'variables',
  'environments',
  'rulesets',
  'lint',
]);

let treeProvider: SettingsTreeProvider | undefined;
let activePanel: vscode.WebviewPanel | undefined;
let extensionUriRef: vscode.Uri | undefined;
let currentTab: SettingsTab = 'secrets';
let currentSecretScope = 'repo';
let currentVariableScope = 'repo';

function normalizeTab(tab?: unknown): SettingsTab {
  if (typeof tab === 'string' && VALID_TABS.has(tab as SettingsTab)) {
    return tab as SettingsTab;
  }
  return 'secrets';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function computeLintWarnings(
  cwd: string,
  repoSecrets: SecretItem[],
  environments: EnvironmentItem[]
): Promise<SecretLintWarning[]> {
  const workflows = await scanWorkflows(cwd);
  const refsByWorkflow = workflows.map((wf) => ({
    workflow: wf.relativePath || wf.fileName || wf.name,
    refs: wf.secretRefs ?? [],
  }));

  const definedNames = new Set<string>(repoSecrets.map((s) => s.name));
  if (environments.length > 0) {
    const envSecretResults = await Promise.allSettled(
      environments.map((env) => listSecrets(cwd, env.name))
    );
    for (const res of envSecretResults) {
      if (res.status === 'fulfilled') {
        for (const s of res.value) {
          definedNames.add(s.name);
        }
      }
    }
  }

  return lintMissingSecrets(refsByWorkflow, Array.from(definedNames));
}

async function loadState(
  activeTab: SettingsTab,
  secretScope: string,
  variableScope: string
): Promise<SettingsStatePayload> {
  const cwd = getWorkspaceRoot();
  if (!cwd) {
    return {
      activeTab,
      secretScope,
      variableScope,
      secrets: [],
      variables: [],
      environments: [],
      rulesets: [],
      jobNames: [],
      lintWarnings: [],
      error: 'No workspace folder is open. Open a GitHub repository folder to manage settings.',
    };
  }

  const [jobNamesResult, workflowsResult, ghCheck] = await Promise.all([
    extractJobNames(cwd).catch(() => [] as string[]),
    scanWorkflows(cwd).catch(() => []),
    ghAvailable(),
  ]);

  const refsByWorkflow = workflowsResult.map((wf) => ({
    workflow: wf.relativePath || wf.fileName || wf.name,
    refs: wf.secretRefs ?? [],
  }));

  if (!ghCheck.ok) {
    const lintWarnings = lintMissingSecrets(refsByWorkflow, []);
    treeProvider?.refresh(lintWarnings.length);
    return {
      activeTab,
      secretScope,
      variableScope,
      secrets: [],
      variables: [],
      environments: [],
      rulesets: [],
      jobNames: jobNamesResult,
      lintWarnings,
      error: 'GitHub CLI (gh) is not installed or not available on PATH.',
    };
  }

  const auth = await authStatus();
  if (!auth.ok) {
    const lintWarnings = lintMissingSecrets(refsByWorkflow, []);
    treeProvider?.refresh(lintWarnings.length);
    return {
      activeTab,
      secretScope,
      variableScope,
      secrets: [],
      variables: [],
      environments: [],
      rulesets: [],
      jobNames: jobNamesResult,
      lintWarnings,
      error: 'GitHub CLI is not authenticated. Run "gh auth login" first.',
    };
  }

  const slug = await repoSlug(cwd);
  if (!slug) {
    const lintWarnings = lintMissingSecrets(refsByWorkflow, []);
    treeProvider?.refresh(lintWarnings.length);
    return {
      activeTab,
      secretScope,
      variableScope,
      secrets: [],
      variables: [],
      environments: [],
      rulesets: [],
      jobNames: jobNamesResult,
      lintWarnings,
      error: 'Could not determine GitHub repository slug for this workspace.',
    };
  }

  const [secretsRes, repoSecretsRes, variablesRes, environmentsRes, rulesetsRes] =
    await Promise.allSettled([
      listSecrets(cwd, secretScope),
      secretScope === 'repo' ? Promise.resolve<SecretItem[] | undefined>(undefined) : listSecrets(cwd, 'repo'),
      listVariables(cwd, variableScope),
      listEnvironments(cwd, slug),
      listRulesets(cwd, slug),
    ]);

  const sectionErrors: Partial<Record<SettingsTab, string>> = {};

  const secrets = secretsRes.status === 'fulfilled' ? secretsRes.value : [];
  if (secretsRes.status === 'rejected') {
    sectionErrors.secrets = errorMessage(secretsRes.reason);
  }

  const variables = variablesRes.status === 'fulfilled' ? variablesRes.value : [];
  if (variablesRes.status === 'rejected') {
    sectionErrors.variables = errorMessage(variablesRes.reason);
  }

  const environments = environmentsRes.status === 'fulfilled' ? environmentsRes.value : [];
  if (environmentsRes.status === 'rejected') {
    sectionErrors.environments = errorMessage(environmentsRes.reason);
  }

  const rulesets = rulesetsRes.status === 'fulfilled' ? rulesetsRes.value : [];
  if (rulesetsRes.status === 'rejected') {
    sectionErrors.rulesets = errorMessage(rulesetsRes.reason);
  }

  const repoSecrets =
    secretScope === 'repo'
      ? secrets
      : repoSecretsRes.status === 'fulfilled' && repoSecretsRes.value
        ? repoSecretsRes.value
        : [];

  const lintWarnings = await computeLintWarnings(cwd, repoSecrets, environments);
  treeProvider?.refresh(lintWarnings.length);

  return {
    activeTab,
    repoSlug: slug,
    secretScope,
    variableScope,
    secrets,
    variables,
    environments,
    rulesets,
    jobNames: jobNamesResult,
    lintWarnings,
    sectionErrors: Object.keys(sectionErrors).length > 0 ? sectionErrors : undefined,
  };
}

function postActionResult(panel: vscode.WebviewPanel, result: SettingsActionResult): void {
  void panel.webview.postMessage({ type: 'actionResult', payload: result });
}

async function sendStateToPanel(panel: vscode.WebviewPanel): Promise<void> {
  const state = await loadState(currentTab, currentSecretScope, currentVariableScope);
  void panel.webview.postMessage({ type: 'state', payload: state });
}

async function handleWebviewMessage(
  msg: WebviewMessage,
  panel: vscode.WebviewPanel
): Promise<void> {
  const cwd = getWorkspaceRoot();

  switch (msg.type) {
    case 'ready': {
      await sendStateToPanel(panel);
      return;
    }

    case 'refresh': {
      const payload = (msg.payload ?? {}) as {
        secretScope?: string;
        variableScope?: string;
        activeTab?: SettingsTab;
      };
      if (payload.secretScope) {
        currentSecretScope = payload.secretScope;
      }
      if (payload.variableScope) {
        currentVariableScope = payload.variableScope;
      }
      if (payload.activeTab) {
        currentTab = normalizeTab(payload.activeTab);
      }
      await sendStateToPanel(panel);
      return;
    }

    case 'changeSecretScope': {
      const { scope } = (msg.payload ?? {}) as { scope?: string };
      currentSecretScope = scope || 'repo';
      if (!cwd) {
        void panel.webview.postMessage({
          type: 'secretsLoaded',
          payload: { scope: currentSecretScope, secrets: [], error: 'No workspace folder is open.' },
        });
        return;
      }
      try {
        const secrets = await listSecrets(cwd, currentSecretScope);
        void panel.webview.postMessage({
          type: 'secretsLoaded',
          payload: { scope: currentSecretScope, secrets },
        });
      } catch (err) {
        void panel.webview.postMessage({
          type: 'secretsLoaded',
          payload: { scope: currentSecretScope, secrets: [], error: errorMessage(err) },
        });
      }
      return;
    }

    case 'setSecret': {
      // Security: never log or echo msg.payload.value
      const { name, value, scope } = (msg.payload ?? {}) as {
        name?: string;
        value?: string;
        scope?: string;
      };
      if (!cwd) {
        postActionResult(panel, { ok: false, message: 'No workspace folder is open.', tab: 'secrets' });
        return;
      }
      const targetScope = scope || currentSecretScope || 'repo';
      const trimmedName = (name ?? '').trim();
      try {
        await setSecret(cwd, trimmedName, value ?? '', targetScope);
        currentSecretScope = targetScope;
        const [secrets, repoSecrets, environments] = await Promise.all([
          listSecrets(cwd, targetScope),
          targetScope === 'repo' ? Promise.resolve<SecretItem[] | undefined>(undefined) : listSecrets(cwd, 'repo').catch(() => []),
          repoSlug(cwd).then((s) => (s ? listEnvironments(cwd, s).catch(() => []) : [])),
        ]);
        const lintWarnings = await computeLintWarnings(
          cwd,
          targetScope === 'repo' ? secrets : (repoSecrets ?? []),
          environments
        );
        treeProvider?.refresh(lintWarnings.length);
        void panel.webview.postMessage({
          type: 'secretsLoaded',
          payload: { scope: targetScope, secrets, lintWarnings },
        });
        postActionResult(panel, {
          ok: true,
          message: `Secret "${trimmedName}" saved (${targetScope}).`,
          tab: 'secrets',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'secrets',
        });
      }
      return;
    }

    case 'deleteSecret': {
      const { name, scope } = (msg.payload ?? {}) as { name?: string; scope?: string };
      if (!cwd) {
        postActionResult(panel, { ok: false, message: 'No workspace folder is open.', tab: 'secrets' });
        return;
      }
      const targetScope = scope || currentSecretScope || 'repo';
      const trimmedName = (name ?? '').trim();
      try {
        await deleteSecret(cwd, trimmedName, targetScope);
        currentSecretScope = targetScope;
        const [secrets, repoSecrets, environments] = await Promise.all([
          listSecrets(cwd, targetScope),
          targetScope === 'repo' ? Promise.resolve<SecretItem[] | undefined>(undefined) : listSecrets(cwd, 'repo').catch(() => []),
          repoSlug(cwd).then((s) => (s ? listEnvironments(cwd, s).catch(() => []) : [])),
        ]);
        const lintWarnings = await computeLintWarnings(
          cwd,
          targetScope === 'repo' ? secrets : (repoSecrets ?? []),
          environments
        );
        treeProvider?.refresh(lintWarnings.length);
        void panel.webview.postMessage({
          type: 'secretsLoaded',
          payload: { scope: targetScope, secrets, lintWarnings },
        });
        postActionResult(panel, {
          ok: true,
          message: `Secret "${trimmedName}" deleted (${targetScope}).`,
          tab: 'secrets',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'secrets',
        });
      }
      return;
    }

    case 'changeVariableScope': {
      const { scope } = (msg.payload ?? {}) as { scope?: string };
      currentVariableScope = scope || 'repo';
      if (!cwd) {
        void panel.webview.postMessage({
          type: 'variablesLoaded',
          payload: { scope: currentVariableScope, variables: [], error: 'No workspace folder is open.' },
        });
        return;
      }
      try {
        const variables = await listVariables(cwd, currentVariableScope);
        void panel.webview.postMessage({
          type: 'variablesLoaded',
          payload: { scope: currentVariableScope, variables },
        });
      } catch (err) {
        void panel.webview.postMessage({
          type: 'variablesLoaded',
          payload: { scope: currentVariableScope, variables: [], error: errorMessage(err) },
        });
      }
      return;
    }

    case 'setVariable': {
      const { name, value, scope } = (msg.payload ?? {}) as {
        name?: string;
        value?: string;
        scope?: string;
      };
      if (!cwd) {
        postActionResult(panel, { ok: false, message: 'No workspace folder is open.', tab: 'variables' });
        return;
      }
      const targetScope = scope || currentVariableScope || 'repo';
      const trimmedName = (name ?? '').trim();
      try {
        await setVariable(cwd, trimmedName, value ?? '', targetScope);
        currentVariableScope = targetScope;
        const variables = await listVariables(cwd, targetScope);
        void panel.webview.postMessage({
          type: 'variablesLoaded',
          payload: { scope: targetScope, variables },
        });
        postActionResult(panel, {
          ok: true,
          message: `Variable "${trimmedName}" saved (${targetScope}).`,
          tab: 'variables',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'variables',
        });
      }
      return;
    }

    case 'deleteVariable': {
      const { name, scope } = (msg.payload ?? {}) as { name?: string; scope?: string };
      if (!cwd) {
        postActionResult(panel, { ok: false, message: 'No workspace folder is open.', tab: 'variables' });
        return;
      }
      const targetScope = scope || currentVariableScope || 'repo';
      const trimmedName = (name ?? '').trim();
      try {
        await deleteVariable(cwd, trimmedName, targetScope);
        currentVariableScope = targetScope;
        const variables = await listVariables(cwd, targetScope);
        void panel.webview.postMessage({
          type: 'variablesLoaded',
          payload: { scope: targetScope, variables },
        });
        postActionResult(panel, {
          ok: true,
          message: `Variable "${trimmedName}" deleted (${targetScope}).`,
          tab: 'variables',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'variables',
        });
      }
      return;
    }

    case 'createEnvironment': {
      const { name, waitTimer } = (msg.payload ?? {}) as { name?: string; waitTimer?: number };
      if (!cwd) {
        postActionResult(panel, { ok: false, message: 'No workspace folder is open.', tab: 'environments' });
        return;
      }
      const slug = await repoSlug(cwd);
      if (!slug) {
        postActionResult(panel, {
          ok: false,
          message: 'Could not determine GitHub repository slug.',
          tab: 'environments',
        });
        return;
      }
      const trimmedName = (name ?? '').trim();
      try {
        await createEnvironment(cwd, slug, trimmedName, waitTimer);
        const environments = await listEnvironments(cwd, slug);
        void panel.webview.postMessage({
          type: 'environmentsLoaded',
          payload: { environments },
        });
        postActionResult(panel, {
          ok: true,
          message: `Environment "${trimmedName}" created.`,
          tab: 'environments',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'environments',
        });
      }
      return;
    }

    case 'getRuleset': {
      const { id } = (msg.payload ?? {}) as { id?: number };
      if (!cwd || typeof id !== 'number') {
        return;
      }
      const slug = await repoSlug(cwd);
      if (!slug) {
        postActionResult(panel, {
          ok: false,
          message: 'Could not determine GitHub repository slug.',
          tab: 'rulesets',
        });
        return;
      }
      try {
        const ruleset = await getRuleset(cwd, slug, id);
        void panel.webview.postMessage({
          type: 'rulesetLoaded',
          payload: { ruleset },
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'rulesets',
        });
      }
      return;
    }

    case 'saveRuleset': {
      const { ruleset } = (msg.payload ?? {}) as { ruleset?: RulesetItem };
      if (!cwd || !ruleset) {
        postActionResult(panel, { ok: false, message: 'No workspace folder is open.', tab: 'rulesets' });
        return;
      }
      const slug = await repoSlug(cwd);
      if (!slug) {
        postActionResult(panel, {
          ok: false,
          message: 'Could not determine GitHub repository slug.',
          tab: 'rulesets',
        });
        return;
      }
      try {
        if (ruleset.id !== undefined) {
          await updateRuleset(cwd, slug, ruleset);
        } else {
          await createRuleset(cwd, slug, ruleset);
        }
        const rulesets = await listRulesets(cwd, slug);
        void panel.webview.postMessage({
          type: 'rulesetsLoaded',
          payload: { rulesets },
        });
        postActionResult(panel, {
          ok: true,
          message: `Ruleset "${ruleset.name}" ${ruleset.id !== undefined ? 'updated' : 'created'}.`,
          tab: 'rulesets',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'rulesets',
        });
      }
      return;
    }

    case 'deleteRuleset': {
      const { id } = (msg.payload ?? {}) as { id?: number };
      if (!cwd || typeof id !== 'number') {
        return;
      }
      const slug = await repoSlug(cwd);
      if (!slug) {
        postActionResult(panel, {
          ok: false,
          message: 'Could not determine GitHub repository slug.',
          tab: 'rulesets',
        });
        return;
      }
      try {
        await deleteRuleset(cwd, slug, id);
        const rulesets = await listRulesets(cwd, slug);
        void panel.webview.postMessage({
          type: 'rulesetsLoaded',
          payload: { rulesets },
        });
        postActionResult(panel, {
          ok: true,
          message: `Ruleset #${id} deleted.`,
          tab: 'rulesets',
        });
      } catch (err) {
        postActionResult(panel, {
          ok: false,
          message: errorMessage(err),
          tab: 'rulesets',
        });
      }
      return;
    }
  }
}

function openSettingsPanel(tab: SettingsTab): void {
  currentTab = normalizeTab(tab);

  if (activePanel) {
    activePanel.reveal(vscode.ViewColumn.One);
    void activePanel.webview.postMessage({ type: 'setTab', payload: { tab: currentTab } });
    return;
  }

  if (!extensionUriRef) {
    return;
  }

  activePanel = createWebviewPanel({
    extensionUri: extensionUriRef,
    viewType: 'workflowStudio.settingsPanel',
    title: 'GitHub Repository Settings',
    view: 'settings',
    onMessage: handleWebviewMessage,
  });

  activePanel.onDidDispose(() => {
    activePanel = undefined;
  });
}

export function refresh(): void {
  treeProvider?.refresh();
  if (activePanel) {
    void sendStateToPanel(activePanel);
  }
}

export function register(context: vscode.ExtensionContext): void {
  extensionUriRef = context.extensionUri;
  treeProvider = new SettingsTreeProvider();

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('workflowStudio.settings', treeProvider),
    vscode.commands.registerCommand('workflowStudio.manageSecrets', () => {
      openSettingsPanel('secrets');
    }),
    vscode.commands.registerCommand('workflowStudio.manageRulesets', () => {
      openSettingsPanel('rulesets');
    }),
    vscode.commands.registerCommand('workflowStudio.openSettings', (tab?: unknown) => {
      openSettingsPanel(normalizeTab(tab));
    })
  );
}
