import * as vscode from 'vscode';
import type { SettingsTab } from './protocol';

export type { SettingsTab };

interface SettingsNavEntry {
  tab: SettingsTab;
  label: string;
  description: string;
  icon: string;
  tooltip: string;
}

const NAV_ENTRIES: SettingsNavEntry[] = [
  {
    tab: 'secrets',
    label: 'Secrets',
    description: 'Encrypted tokens & keys',
    icon: 'key',
    tooltip:
      'Store encrypted passwords, API keys, and tokens for workflows. Values are hidden forever after saving.',
  },
  {
    tab: 'variables',
    label: 'Variables',
    description: 'Plaintext config',
    icon: 'symbol-variable',
    tooltip:
      'Store non-secret configuration values (like environment names or URLs) visible in plaintext.',
  },
  {
    tab: 'environments',
    label: 'Environments',
    description: 'Deploy stages & timers',
    icon: 'server-environment',
    tooltip:
      'Configure deployment stages such as staging or production with wait timers and approval rules.',
  },
  {
    tab: 'rulesets',
    label: 'Rulesets',
    description: 'Branch safety rules',
    icon: 'shield',
    tooltip:
      'Protect important branches like main from accidental force pushes, deletions, or untested merges.',
  },
  {
    tab: 'lint',
    label: 'Missing Secrets',
    description: 'Check workflows',
    icon: 'warning',
    tooltip:
      'Scan your workflow files to find secret references that have not been added yet.',
  },
];

export class SettingsTreeItem extends vscode.TreeItem {
  constructor(
    public readonly entry: SettingsNavEntry,
    lintWarningCount?: number
  ) {
    super(entry.label, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon(entry.icon);
    this.tooltip = entry.tooltip;
    this.contextValue = `settings-${entry.tab}`;
    this.description = entry.description;
    if (entry.tab === 'lint' && typeof lintWarningCount === 'number' && lintWarningCount > 0) {
      this.description = `${lintWarningCount} missing`;
    }
    this.command = {
      command: 'workflowStudio.openSettings',
      title: entry.label,
      arguments: [entry.tab],
    };
  }
}

export class SettingsTreeProvider implements vscode.TreeDataProvider<SettingsTreeItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<SettingsTreeItem | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private lintWarningCount: number | undefined;

  refresh(lintWarningCount?: number): void {
    if (lintWarningCount !== undefined) {
      this.lintWarningCount = lintWarningCount;
    }
    this._onDidChangeTreeData.fire(undefined);
  }

  getTreeItem(element: SettingsTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(): SettingsTreeItem[] {
    return NAV_ENTRIES.map((entry) => new SettingsTreeItem(entry, this.lintWarningCount));
  }
}
