import type { VsCodeApi } from '../main';

export function mountDashboardView(root: HTMLElement, _vscode: VsCodeApi): void {
  root.textContent = 'Dashboard';
}
