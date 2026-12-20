export type WizardFlow = 'ci' | 'cd' | 'agentic' | 'protection' | 'secrets';

export type ProjectLanguage =
  | 'node'
  | 'python'
  | 'go'
  | 'java-maven'
  | 'java-gradle'
  | 'dotnet'
  | 'rust'
  | 'docker-only';

export type CDTarget =
  | 'github-pages'
  | 'docker-ghcr'
  | 'docker-hub'
  | 'aws-s3'
  | 'azure-webapp'
  | 'vercel'
  | 'netlify'
  | 'ssh';

export type CDTrigger = 'after-ci' | 'tag' | 'manual';

export type ProtectionPresetId = 'solo' | 'team' | 'strict';

export type AgenticEngine = 'copilot' | 'claude' | 'codex' | 'gemini';

export interface RequiredSecretSpec {
  name: string;
  hint: string;
  docsUrl: string;
  optional?: boolean;
}

export interface CIOptions {
  fileName?: string;
  workflowName?: string;
  language: ProjectLanguage;
  versions?: string[];
  pushBranches: string[];
  prBranches: string[];
  manual: boolean;
  steps: {
    install: boolean;
    lint: boolean;
    test: boolean;
    build: boolean;
    coverage: boolean;
  };
  caching: boolean;
}

export interface CDOptions {
  fileName?: string;
  workflowName?: string;
  target: CDTarget;
  trigger: CDTrigger;
  ciWorkflowName?: string;
  tagPattern?: string;
  useStaging: boolean;
  useProduction: boolean;
  requireProductionApproval: boolean;
  imageName?: string;
  awsRegion?: string;
  azureAppName?: string;
  nodeVersion?: string;
  buildDir?: string;
}

export interface AgenticWizardOptions {
  presetId: string;
  fileName?: string;
  engine: AgenticEngine;
  readOnly: boolean;
  allowLabels: boolean;
  allowComments: boolean;
  allowPullRequests: boolean;
}

export interface ProtectionWizardOptions {
  preset: ProtectionPresetId;
  branch: string;
  rulesetName?: string;
  requiredStatusChecks?: string[];
}

export interface SecretWizardOptions {
  name: string;
  scope: string;
}

export type WizardOptions =
  | CIOptions
  | CDOptions
  | AgenticWizardOptions
  | ProtectionWizardOptions
  | SecretWizardOptions;

export interface GeneratedResult {
  fileName: string;
  yaml: string;
  requiredSecrets: RequiredSecretSpec[];
  explanation: string[];
}

export interface DetectedProject {
  language: ProjectLanguage;
  confidence: 'high' | 'medium' | 'low';
  evidence: string[];
  suggestedVersions?: string[];
}

export interface WizardInitPayload {
  flow: WizardFlow;
  lang: string;
  detected?: DetectedProject;
  defaults: Record<string, unknown>;
}

/** Host -> Webview messages for view='wizard' */
export type WizardHostMessage =
  | { type: 'init'; payload: WizardInitPayload }
  | { type: 'generated'; payload: GeneratedResult }
  | { type: 'saved'; payload: { path: string; fileName?: string; message?: string } }
  | { type: 'error'; payload: { message: string } };

/** Webview -> Host messages for view='wizard' */
export type WizardWebviewMessage =
  | { type: 'ready' }
  | { type: 'detect' }
  | { type: 'generate'; payload: { flow: WizardFlow; options: WizardOptions } }
  | { type: 'save'; payload: { flow: WizardFlow; options: WizardOptions } }
  | { type: 'applyProtection'; payload: { preset: ProtectionPresetId; branch: string; rulesetName?: string; requiredStatusChecks?: string[] } }
  | { type: 'openSecrets'; payload: { name?: string } }
  | { type: 'runCommand'; payload: { id: string; args?: unknown[] } };
