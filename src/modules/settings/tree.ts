import * as vscode from 'vscode';
import type { SettingsTab } from './protocol';

export type { SettingsTab };

interface SettingsNavEntry {
  tab: SettingsTab;
  label: string;
  icon: string;
  tooltip: string;
}

const NAV_ENTRIES: SettingsNavEntry[] = [
  {
    tab: 'secrets',
    label: 'Secrets',
    icon: 'key',
    tooltip: 'Manage repository and environment secrets',
  },
  {
    tab: 'variables',
    label: 'Variables',
    icon: 'symbol-variable',
    tooltip: 'Manage repository and environment variables',
  },
  {
    tab: 'environments',
    label: 'Environments',
    icon: 'server-environment',
    tooltip: 'Manage deployment environments and wait timers',
  },
  {
    tab: 'rulesets',
    label: 'Rulesets',
    icon: 'shield',
    tooltip: 'Manage branch and tag rulesets',
  },
  {
    tab: 'lint',
    label: 'Secret Lint Warnings',
    icon: 'warning',
    tooltip: 'Inspect missing ${{ secrets.* }} references in workflows',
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
