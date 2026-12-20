import { run } from './exec';
import type { ExecResult, ToolStatus } from './types';

export async function ghAvailable(): Promise<{ ok: boolean; version?: string }> {
  const res = await run('gh', ['--version']);
  if (res.code !== 0) {
    return { ok: false };
  }
  const firstLine = res.stdout.trim().split(/\r?\n/)[0] ?? '';
  return { ok: true, version: firstLine };
}

export async function ghAwAvailable(): Promise<{ ok: boolean; version?: string }> {
  const extList = await run('gh', ['extension', 'list']);
  if (extList.code === 0) {
    const line = extList.stdout
      .split(/\r?\n/)
      .find((l) => l.toLowerCase().includes('gh-aw'));
    if (line) {
      const verRes = await run('gh', ['aw', '--version']);
      const version =
        verRes.code === 0 ? verRes.stdout.trim().split(/\r?\n/)[0] : line.trim();
      return { ok: true, version };
    }
  }
  // Fallback direct invocation in case extension list format differs
  const verRes = await run('gh', ['aw', '--version']);
  if (verRes.code === 0) {
    return { ok: true, version: verRes.stdout.trim().split(/\r?\n/)[0] };
  }
  return { ok: false };
}

export async function authStatus(): Promise<{ ok: boolean; summary: string }> {
  const res = await run('gh', ['auth', 'status']);
  const combined = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
  return {
    ok: res.code === 0,
    summary: combined || (res.code === 0 ? 'Authenticated' : 'Not authenticated'),
  };
}

export async function repoSlug(cwd?: string): Promise<string | undefined> {
  const res = await run('gh', ['repo', 'view', '--json', 'nameWithOwner'], cwd);
  if (res.code !== 0) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(res.stdout) as { nameWithOwner?: string };
    return parsed.nameWithOwner;
  } catch {
    return undefined;
  }
}

export async function api<T = unknown>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  cwd?: string
): Promise<{ ok: boolean; data?: T; raw: ExecResult }> {
  const args = ['api', endpoint, '-X', method];
  let stdin: string | undefined;
  if (body !== undefined) {
    args.push('--input', '-');
    stdin = JSON.stringify(body);
  }
  const raw = await run('gh', args, { cwd, stdin });
  if (raw.code !== 0) {
    return { ok: false, raw };
  }
  const trimmed = raw.stdout.trim();
  if (!trimmed) {
    return { ok: true, raw };
  }
  try {
    return { ok: true, data: JSON.parse(trimmed) as T, raw };
  } catch {
    return { ok: true, data: trimmed as unknown as T, raw };
  }
}

export async function getToolStatus(cwd?: string): Promise<ToolStatus> {
  const gh = await ghAvailable();
  if (!gh.ok) {
    return {
      ghInstalled: false,
      ghAwInstalled: false,
      authenticated: false,
    };
  }
  const [aw, auth, slug] = await Promise.all([
    ghAwAvailable(),
    authStatus(),
    repoSlug(cwd),
  ]);
  return {
    ghInstalled: true,
    ghVersion: gh.version,
    ghAwInstalled: aw.ok,
    ghAwVersion: aw.version,
    authenticated: auth.ok,
    authSummary: auth.summary,
    repoSlug: slug,
  };
}
