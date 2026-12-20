import type { VsCodeApi } from '../main';

export function mountRunsView(root: HTMLElement, _vscode: VsCodeApi): void {
  root.textContent = 'Runs';
}
