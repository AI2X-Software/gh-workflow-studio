import type { VsCodeApi } from '../main';

export function mountWizardView(root: HTMLElement, _vscode: VsCodeApi): void {
  root.textContent = 'Guided Setup Wizard';
}
