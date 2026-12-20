import { execFile } from 'node:child_process';
import type { ExecResult } from './types';

export interface RunOptions {
  cwd?: string;
  stdin?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

/**
 * Executes a binary directly without a shell. Arguments must always be passed as an array.
 */
export function run(
  cmd: string,
  args: string[] = [],
  cwdOrOpts?: string | RunOptions
): Promise<ExecResult> {
  const opts: RunOptions =
    typeof cwdOrOpts === 'string' ? { cwd: cwdOrOpts } : cwdOrOpts ?? {};

  return new Promise((resolve) => {
    const child = execFile(
      cmd,
      args,
      {
        cwd: opts.cwd,
        timeout: opts.timeoutMs ?? 60_000,
        maxBuffer: 10 * 1024 * 1024,
        windowsHide: true,
        shell: false,
        env: opts.env ? { ...process.env, ...opts.env } : process.env,
      },
      (error, stdout, stderr) => {
        if (error) {
          const code =
            typeof (error as NodeJS.ErrnoException).code === 'number'
              ? ((error as NodeJS.ErrnoException).code as unknown as number)
              : 1;
          const stderrText = stderr ? String(stderr) : error.message;
          resolve({
            stdout: stdout ? String(stdout) : '',
            stderr: stderrText,
            code,
          });
          return;
        }
        resolve({
          stdout: stdout ? String(stdout) : '',
          stderr: stderr ? String(stderr) : '',
          code: 0,
        });
      }
    );

    if (opts.stdin !== undefined && child.stdin) {
      child.stdin.write(opts.stdin);
      child.stdin.end();
    }
  });
}
