import type { VsCodeApi } from '../main';

export function mountWorkflowsView(root: HTMLElement, _vscode: VsCodeApi): void {
  root.textContent = 'Workflows Editor';
}
