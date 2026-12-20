import type { VsCodeApi } from '../main';

export function mountSettingsView(root: HTMLElement, _vscode: VsCodeApi): void {
  root.textContent = 'Repository Settings';
}
