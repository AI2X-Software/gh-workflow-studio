import * as vscode from 'vscode';
import { register as registerWorkflows } from './modules/workflows';
import { register as registerAgentic } from './modules/agentic';
import { register as registerRuns } from './modules/runs';
import { register as registerSettings } from './modules/settings';
import { register as registerDashboard } from './modules/dashboard';

export function activate(context: vscode.ExtensionContext): void {
  registerWorkflows(context);
  registerAgentic(context);
  registerRuns(context);
  registerSettings(context);
  registerDashboard(context);
}

export function deactivate(): void {
  // Nothing to clean up globally; modules dispose via context.subscriptions
}
