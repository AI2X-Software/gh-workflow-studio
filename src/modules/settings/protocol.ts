import type {
  EnvironmentItem,
  RulesetItem,
  SecretItem,
  VariableItem,
} from '../../core/types';

export type SettingsTab = 'secrets' | 'variables' | 'environments' | 'rulesets' | 'lint';

export interface SecretLintWarning {
  workflow: string;
  secret: string;
}

export interface SettingsStatePayload {
  activeTab: SettingsTab;
  repoSlug?: string;
  secretScope: string;
  variableScope: string;
  secrets: SecretItem[];
  variables: VariableItem[];
  environments: EnvironmentItem[];
  rulesets: RulesetItem[];
  jobNames: string[];
  lintWarnings: SecretLintWarning[];
  error?: string;
  sectionErrors?: Partial<Record<SettingsTab, string>>;
}

export interface SettingsActionResult {
  ok: boolean;
  message: string;
  tab?: SettingsTab;
}
