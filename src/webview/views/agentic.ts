import type { VsCodeApi } from '../main';

export function mountAgenticView(root: HTMLElement, _vscode: VsCodeApi): void {
  root.textContent = 'Agentic Workflows Editor';
}
