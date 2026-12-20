import { setLang } from './i18n';
import { mountWorkflowsView } from './views/workflows';
import { mountAgenticView } from './views/agentic';
import { mountRunsView } from './views/runs';
import { mountSettingsView } from './views/settings';
import { mountDashboardView } from './views/dashboard';
import { mountWizardView } from './views/wizard';

export interface VsCodeApi {
  postMessage(message: { type: string; payload?: unknown }): void;
  getState<T = unknown>(): T | undefined;
  setState<T = unknown>(state: T): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const root = document.getElementById('app');

if (root) {
  setLang(root.dataset.lang);
  const view = root.dataset.view ?? 'dashboard';
  switch (view) {
    case 'workflows':
      mountWorkflowsView(root, vscode);
      break;
    case 'agentic':
      mountAgenticView(root, vscode);
      break;
    case 'runs':
      mountRunsView(root, vscode);
      break;
    case 'settings':
      mountSettingsView(root, vscode);
      break;
    case 'wizard':
      mountWizardView(root, vscode);
      break;
    case 'dashboard':
    default:
      mountDashboardView(root, vscode);
      break;
  }
}
