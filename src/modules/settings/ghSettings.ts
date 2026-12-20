import { run } from '../../core/exec';
import { api } from '../../core/gh';
import type {
  EnvironmentItem,
  ExecResult,
  RulesetItem,
  SecretItem,
  VariableItem,
} from '../../core/types';
import {
  buildRulesetPayload,
  parseEnvironmentsResponse,
  parseRuleset,
  parseSecretsJson,
  parseVariablesJson,
} from './logic';

function formatExecError(res: ExecResult, fallback: string): string {
  const detail = (res.stderr || res.stdout).trim();
  return detail ? `${fallback}: ${detail}` : fallback;
}

function normalizeScope(scope?: string): string {
  const trimmed = scope?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'repo';
}

export async function listSecrets(cwd: string, scope = 'repo'): Promise<SecretItem[]> {
  const normalizedScope = normalizeScope(scope);
  const args = ['secret', 'list', '--json', 'name,updatedAt'];
  if (normalizedScope !== 'repo') {
    args.push('--env', normalizedScope);
  }
  const res = await run('gh', args, cwd);
  if (res.code !== 0) {
    throw new Error(formatExecError(res, `Failed to list secrets (${normalizedScope})`));
  }
  return parseSecretsJson(res.stdout, normalizedScope);
}

/**
 * Sets a GitHub Actions secret. The secret value is passed strictly via stdin and never via CLI args or logs.
 */
export async function setSecret(
  cwd: string,
  name: string,
  value: string,
  scope = 'repo'
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Secret name is required.');
  }
  if (!value) {
    throw new Error('Secret value is required.');
  }
  const normalizedScope = normalizeScope(scope);
  const args = ['secret', 'set', trimmedName];
  if (normalizedScope !== 'repo') {
    args.push('--env', normalizedScope);
  }
  const res = await run('gh', args, { cwd, stdin: value });
  if (res.code !== 0) {
    throw new Error(formatExecError(res, `Failed to set secret "${trimmedName}"`));
  }
}

export async function deleteSecret(
  cwd: string,
  name: string,
  scope = 'repo'
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Secret name is required.');
  }
  const normalizedScope = normalizeScope(scope);
  const args = ['secret', 'delete', trimmedName];
  if (normalizedScope !== 'repo') {
    args.push('--env', normalizedScope);
  }
  const res = await run('gh', args, cwd);
  if (res.code !== 0) {
    throw new Error(formatExecError(res, `Failed to delete secret "${trimmedName}"`));
  }
}

export async function listVariables(cwd: string, scope = 'repo'): Promise<VariableItem[]> {
  const normalizedScope = normalizeScope(scope);
  const args = ['variable', 'list', '--json', 'name,value,updatedAt'];
  if (normalizedScope !== 'repo') {
    args.push('--env', normalizedScope);
  }
  const res = await run('gh', args, cwd);
  if (res.code !== 0) {
    throw new Error(formatExecError(res, `Failed to list variables (${normalizedScope})`));
  }
  return parseVariablesJson(res.stdout, normalizedScope);
}

export async function setVariable(
  cwd: string,
  name: string,
  value: string,
  scope = 'repo'
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Variable name is required.');
  }
  const normalizedScope = normalizeScope(scope);
  const args = ['variable', 'set', trimmedName, '--body', value];
  if (normalizedScope !== 'repo') {
    args.push('--env', normalizedScope);
  }
  const res = await run('gh', args, cwd);
  if (res.code !== 0) {
    throw new Error(formatExecError(res, `Failed to set variable "${trimmedName}"`));
  }
}

export async function deleteVariable(
  cwd: string,
  name: string,
  scope = 'repo'
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Variable name is required.');
  }
  const normalizedScope = normalizeScope(scope);
  const args = ['variable', 'delete', trimmedName];
  if (normalizedScope !== 'repo') {
    args.push('--env', normalizedScope);
  }
  const res = await run('gh', args, cwd);
  if (res.code !== 0) {
    throw new Error(formatExecError(res, `Failed to delete variable "${trimmedName}"`));
  }
}

export async function listEnvironments(cwd: string, slug: string): Promise<EnvironmentItem[]> {
  const res = await api<unknown>(`repos/${slug}/environments`, 'GET', undefined, cwd);
  if (!res.ok) {
    throw new Error(formatExecError(res.raw, 'Failed to list environments'));
  }
  return parseEnvironmentsResponse(res.data);
}

export async function createEnvironment(
  cwd: string,
  slug: string,
  name: string,
  waitTimer?: number
): Promise<EnvironmentItem> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Environment name is required.');
  }
  const body: Record<string, unknown> = {};
  if (typeof waitTimer === 'number' && Number.isFinite(waitTimer) && waitTimer >= 0) {
    body.wait_timer = Math.floor(waitTimer);
  }
  const res = await api<Record<string, unknown>>(
    `repos/${slug}/environments/${encodeURIComponent(trimmedName)}`,
    'PUT',
    body,
    cwd
  );
  if (!res.ok) {
    throw new Error(formatExecError(res.raw, `Failed to create environment "${trimmedName}"`));
  }
  if (res.data && typeof res.data === 'object') {
    const parsed = parseEnvironmentsResponse({ environments: [res.data] });
    if (parsed.length > 0) {
      return parsed[0];
    }
  }
  return { name: trimmedName, waitTimer };
}

export async function listRulesets(cwd: string, slug: string): Promise<RulesetItem[]> {
  const res = await api<unknown>(`repos/${slug}/rulesets`, 'GET', undefined, cwd);
  if (!res.ok) {
    throw new Error(formatExecError(res.raw, 'Failed to list rulesets'));
  }
  if (!Array.isArray(res.data)) {
    return [];
  }
  return res.data
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => parseRuleset(item));
}

export async function getRuleset(cwd: string, slug: string, id: number): Promise<RulesetItem> {
  const res = await api<Record<string, unknown>>(`repos/${slug}/rulesets/${id}`, 'GET', undefined, cwd);
  if (!res.ok || !res.data || typeof res.data !== 'object') {
    throw new Error(formatExecError(res.raw, `Failed to get ruleset #${id}`));
  }
  return parseRuleset(res.data);
}

export async function createRuleset(
  cwd: string,
  slug: string,
  item: RulesetItem
): Promise<RulesetItem> {
  const payload = buildRulesetPayload(item);
  const res = await api<Record<string, unknown>>(`repos/${slug}/rulesets`, 'POST', payload, cwd);
  if (!res.ok) {
    throw new Error(formatExecError(res.raw, `Failed to create ruleset "${item.name}"`));
  }
  if (res.data && typeof res.data === 'object') {
    return parseRuleset(res.data);
  }
  return item;
}

export async function updateRuleset(
  cwd: string,
  slug: string,
  item: RulesetItem
): Promise<RulesetItem> {
  if (item.id === undefined) {
    throw new Error('Ruleset id is required for update.');
  }
  const payload = buildRulesetPayload(item);
  const res = await api<Record<string, unknown>>(
    `repos/${slug}/rulesets/${item.id}`,
    'PUT',
    payload,
    cwd
  );
  if (!res.ok) {
    throw new Error(formatExecError(res.raw, `Failed to update ruleset "${item.name}"`));
  }
  if (res.data && typeof res.data === 'object') {
    return parseRuleset(res.data);
  }
  return item;
}

export async function deleteRuleset(cwd: string, slug: string, id: number): Promise<void> {
  const res = await api(`repos/${slug}/rulesets/${id}`, 'DELETE', undefined, cwd);
  if (!res.ok) {
    throw new Error(formatExecError(res.raw, `Failed to delete ruleset #${id}`));
  }
}
