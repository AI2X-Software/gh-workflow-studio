import * as vscode from 'vscode';
import {
  register as registerWorkflows,
  refresh as refreshWorkflows,
} from './modules/workflows';
import { register as registerAgentic } from './modules/agentic';
import {
  register as registerRuns,
  refresh as refreshRuns,
} from './modules/runs';
import {
  register as registerSettings,
  refresh as refreshSettings,
} from './modules/settings';
import { register as registerDashboard } from './modules/dashboard';
import { register as registerWizards } from './modules/wizards';

export function activate(context: vscode.ExtensionContext): void {
  registerWorkflows(context);
  registerAgentic(context);
  registerRuns(context);
  registerSettings(context);
  registerDashboard(context);
  registerWizards(context);

  context.subscriptions.push(
    vscode.commands.registerCommand('workflowStudio.refresh', () => {
      refreshWorkflows();
      refreshRuns();
      refreshSettings();
    })
  );
}

export function deactivate(): void {
  // Nothing to clean up globally; modules dispose via context.subscriptions
}
