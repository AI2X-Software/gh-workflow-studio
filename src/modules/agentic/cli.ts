import * as vscode from 'vscode';
import { run } from '../../core/exec';
import { ghAwAvailable } from '../../core/gh';
import type { LockStatus } from '../../core/types';
import { parseAwStatusOutput } from './agenticModel';

export const GH_AW_INSTALL_COMMAND = 'gh extension install github/gh-aw';

export interface AgenticCliResult {
  ok: boolean;
  code: number;
  command: string;
  stdout: string;
  stderr: string;
  output: string;
  missingTool?: boolean;
}

export interface AgenticStatusResult {
  ok: boolean;
  statuses: Record<string, LockStatus>;
  rawOutput: string;
  missingTool?: boolean;
  command: string;
}

function formatCommand(args: string[]): string {
  return `gh ${args.join(' ')}`;
}

function combineOutput(stdout: string, stderr: string): string {
  return [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
}

function missingToolResult(args: string[]): AgenticCliResult {
  const message = `GitHub Agentic Workflows CLI (gh-aw) is not installed.\nInstall it with:\n  ${GH_AW_INSTALL_COMMAND}`;
  return {
    ok: false,
    code: 1,
    command: formatCommand(args),
    stdout: '',
    stderr: message,
    output: message,
    missingTool: true,
  };
}

/**
 * Checks whether `gh aw` is available. If missing, displays an actionable warning
 * with install guidance and a button to copy the install command.
 */
export async function ensureGhAwOrHint(): Promise<boolean> {
  const aw = await ghAwAvailable();
  if (aw.ok) {
    return true;
  }

  const choice = await vscode.window.showWarningMessage(
    `GitHub Agentic Workflows CLI (gh-aw) is not installed. Run "${GH_AW_INSTALL_COMMAND}" to install it.`,
    'Copy Install Command',
    'Open Documentation'
  );

  if (choice === 'Copy Install Command') {
    await vscode.env.clipboard.writeText(GH_AW_INSTALL_COMMAND);
    void vscode.window.showInformationMessage(`Copied to clipboard: ${GH_AW_INSTALL_COMMAND}`);
  } else if (choice === 'Open Documentation') {
    void vscode.env.openExternal(vscode.Uri.parse('https://github.com/github/gh-aw'));
  }

  return false;
}

/**
 * Compiles one or all agentic workflows with `gh aw compile [workflowName] --strict`.
 */
export async function compileAgentic(
  cwd: string,
  workflowName?: string
): Promise<AgenticCliResult> {
  const cleanName = workflowName?.trim();
  const args = ['aw', 'compile', ...(cleanName ? [cleanName] : []), '--strict'];

  const aw = await ghAwAvailable();
  if (!aw.ok) {
    return missingToolResult(args);
  }

  const res = await run('gh', args, cwd);
  const output = combineOutput(res.stdout, res.stderr) || (res.code === 0 ? 'Compiled successfully.' : 'Compilation failed.');
  return {
    ok: res.code === 0,
    code: res.code,
    command: formatCommand(args),
    stdout: res.stdout,
    stderr: res.stderr,
    output,
  };
}

/**
 * Retrieves status of agentic workflows using `gh aw status --json` with fallback to `gh aw status`.
 */
export async function getAgenticStatus(cwd: string): Promise<AgenticStatusResult> {
  const aw = await ghAwAvailable();
  if (!aw.ok) {
    return {
      ok: false,
      statuses: {},
      rawOutput: `GitHub Agentic Workflows CLI (gh-aw) is not installed. Run: ${GH_AW_INSTALL_COMMAND}`,
      missingTool: true,
      command: 'gh aw status --json',
    };
  }

  const jsonArgs = ['aw', 'status', '--json'];
  const jsonRes = await run('gh', jsonArgs, cwd);
  const jsonText = jsonRes.stdout.trim();

  if (jsonRes.code === 0 && jsonText) {
    try {
      JSON.parse(jsonText);
      const statuses = parseAwStatusOutput(jsonText);
      return {
        ok: true,
        statuses,
        rawOutput: jsonText,
        command: formatCommand(jsonArgs),
      };
    } catch {
      // Output was not valid JSON; fall back to plain text command
    }
  }

  const textArgs = ['aw', 'status'];
  const textRes = await run('gh', textArgs, cwd);
  const rawOutput = combineOutput(textRes.stdout, textRes.stderr);
  const statuses = textRes.code === 0 ? parseAwStatusOutput(textRes.stdout) : {};

  return {
    ok: textRes.code === 0,
    statuses,
    rawOutput: rawOutput || (textRes.code === 0 ? 'No agentic workflows found.' : 'Failed to retrieve gh aw status.'),
    command: formatCommand(textArgs),
  };
}

/**
 * Fetches logs for one or all agentic workflows via `gh aw logs [workflowName]`.
 */
export async function getAgenticLogs(
  cwd: string,
  workflowName?: string
): Promise<AgenticCliResult> {
  const cleanName = workflowName?.trim();
  const args = ['aw', 'logs', ...(cleanName ? [cleanName] : [])];

  const aw = await ghAwAvailable();
  if (!aw.ok) {
    return missingToolResult(args);
  }

  const res = await run('gh', args, cwd);
  const output = combineOutput(res.stdout, res.stderr) || (res.code === 0 ? 'No logs available.' : 'Failed to fetch logs.');
  return {
    ok: res.code === 0,
    code: res.code,
    command: formatCommand(args),
    stdout: res.stdout,
    stderr: res.stderr,
    output,
  };
}

/**
 * Audits a specific workflow run using `gh aw audit <runId>`.
 */
export async function auditAgenticRun(cwd: string, runId: string): Promise<AgenticCliResult> {
  const cleanId = runId.trim();
  const args = ['aw', 'audit', cleanId];

  if (!cleanId) {
    return {
      ok: false,
      code: 1,
      command: 'gh aw audit <runId>',
      stdout: '',
      stderr: 'Run ID is required.',
      output: 'Run ID is required.',
    };
  }

  const aw = await ghAwAvailable();
  if (!aw.ok) {
    return missingToolResult(args);
  }

  const res = await run('gh', args, cwd);
  const output = combineOutput(res.stdout, res.stderr) || (res.code === 0 ? 'Audit completed.' : 'Audit failed.');
  return {
    ok: res.code === 0,
    code: res.code,
    command: formatCommand(args),
    stdout: res.stdout,
    stderr: res.stderr,
    output,
  };
}
