import * as yaml from 'yaml';
import type { LockStatus } from '../../core/types';

export interface AgenticModel {
  name?: string;
  description?: string;
  on?: Record<string, unknown>;
  permissions?: Record<string, unknown>;
  engine?: 'copilot' | 'claude' | 'codex' | 'gemini' | string;
  tools?: Record<string, unknown>;
  safeOutputs?: Record<string, unknown>;
  extraFrontmatter?: Record<string, unknown>;
  body: string;
}

export interface AgenticTemplate {
  id: string;
  label: string;
  fileName: string;
  summary: string;
  model: AgenticModel;
}

const KNOWN_FRONTMATTER_KEYS = new Set([
  'name',
  'description',
  'on',
  'permissions',
  'engine',
  'tools',
  'safe-outputs',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeNewlines(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Splits a Markdown document into optional YAML frontmatter text and body text.
 */
function splitFrontmatter(normalizedText: string): { yamlText?: string; body: string } {
  const lines = normalizedText.split('\n');
  if (lines.length === 0 || lines[0].trim() !== '---') {
    return { body: normalizedText };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    return { body: normalizedText };
  }

  const yamlText = lines.slice(1, endIdx).join('\n');
  const restLines = lines.slice(endIdx + 1);

  // Strip a single blank separator line between closing `---` and Markdown body.
  if (restLines.length > 0 && restLines[0] === '') {
    restLines.shift();
  }

  return {
    yamlText,
    body: restLines.join('\n'),
  };
}

/**
 * Parses a GitHub Agentic Workflow (`.github/workflows/*.md`) document into an `AgenticModel`.
 * Unknown frontmatter keys are preserved in `extraFrontmatter` for lossless round-trips.
 */
export function parseAgentic(text: string): AgenticModel {
  const normalized = normalizeNewlines(text);
  const { yamlText, body } = splitFrontmatter(normalized);

  if (yamlText === undefined) {
    return { body };
  }

  let parsed: unknown;
  try {
    parsed = yamlText.trim() ? yaml.parse(yamlText) : {};
  } catch {
    return { body: normalized };
  }

  if (!isPlainRecord(parsed)) {
    return { body };
  }

  const model: AgenticModel = { body };
  const extra: Record<string, unknown> = {};

  if (typeof parsed.name === 'string') {
    model.name = parsed.name;
  } else if (parsed.name !== undefined) {
    extra.name = parsed.name;
  }

  if (typeof parsed.description === 'string') {
    model.description = parsed.description;
  } else if (parsed.description !== undefined) {
    extra.description = parsed.description;
  }

  if (isPlainRecord(parsed.on)) {
    model.on = parsed.on;
  } else if (parsed.on !== undefined) {
    extra.on = parsed.on;
  }

  if (isPlainRecord(parsed.permissions)) {
    model.permissions = parsed.permissions;
  } else if (parsed.permissions !== undefined) {
    extra.permissions = parsed.permissions;
  }

  if (typeof parsed.engine === 'string') {
    model.engine = parsed.engine;
  } else if (parsed.engine !== undefined) {
    extra.engine = parsed.engine;
  }

  if (isPlainRecord(parsed.tools)) {
    model.tools = parsed.tools;
  } else if (parsed.tools !== undefined) {
    extra.tools = parsed.tools;
  }

  if (isPlainRecord(parsed['safe-outputs'])) {
    model.safeOutputs = parsed['safe-outputs'];
  } else if (parsed['safe-outputs'] !== undefined) {
    extra['safe-outputs'] = parsed['safe-outputs'];
  }

  for (const [key, value] of Object.entries(parsed)) {
    if (!KNOWN_FRONTMATTER_KEYS.has(key) && value !== undefined) {
      extra[key] = value;
    }
  }

  if (Object.keys(extra).length > 0) {
    model.extraFrontmatter = extra;
  }

  return model;
}

/**
 * Serializes an `AgenticModel` back into a clean Markdown document with YAML frontmatter.
 */
export function serializeAgentic(model: AgenticModel): string {
  const frontmatter: Record<string, unknown> = {};

  if (model.name !== undefined && model.name !== '') {
    frontmatter.name = model.name;
  }
  if (model.description !== undefined && model.description !== '') {
    frontmatter.description = model.description;
  }
  if (model.on !== undefined) {
    frontmatter.on = model.on;
  }
  if (model.permissions !== undefined) {
    frontmatter.permissions = model.permissions;
  }
  if (model.engine !== undefined && model.engine !== '') {
    frontmatter.engine = model.engine;
  }
  if (model.tools !== undefined) {
    frontmatter.tools = model.tools;
  }
  if (model.safeOutputs !== undefined) {
    frontmatter['safe-outputs'] = model.safeOutputs;
  }

  if (model.extraFrontmatter) {
    for (const [key, value] of Object.entries(model.extraFrontmatter)) {
      if (value !== undefined && !(key in frontmatter)) {
        frontmatter[key] = value;
      }
    }
  }

  const hasKeys = Object.keys(frontmatter).length > 0;
  const yamlBlock = hasKeys ? yaml.stringify(frontmatter, { lineWidth: 0 }) : '';
  const body = normalizeNewlines(model.body ?? '');

  if (body.length === 0) {
    return `---\n${yamlBlock}---\n`;
  }

  return `---\n${yamlBlock}---\n\n${body}`;
}

function normalizeWorkflowSlug(rawKey: string): string {
  const trimmed = rawKey.trim().replace(/\\/g, '/');
  const base = trimmed.split('/').pop() ?? trimmed;
  return base.replace(/\.lock\.ya?ml$/i, '').replace(/\.md$/i, '');
}

function toBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (['true', 'yes', 'y', '1', 'ok', 'compiled', 'enabled', 'up-to-date', 'current'].includes(lower)) {
      return true;
    }
    if (['false', 'no', 'n', '0', 'disabled', 'uncompiled', 'missing', 'outdated', 'stale'].includes(lower)) {
      return false;
    }
  }
  return undefined;
}

function mapJsonItemToStatus(item: Record<string, unknown>, fallbackKey?: string): { key: string; status: LockStatus } | undefined {
  const rawSlug =
    (typeof item.slug === 'string' && item.slug) ||
    (typeof item.workflow === 'string' && item.workflow) ||
    (typeof item.file === 'string' && item.file) ||
    (typeof item.path === 'string' && item.path) ||
    (typeof item.name === 'string' && item.name) ||
    fallbackKey;

  if (!rawSlug) {
    return undefined;
  }

  const key = normalizeWorkflowSlug(rawSlug);
  const lockFile =
    (typeof item.lockFile === 'string' && item.lockFile) ||
    (typeof item.lock_file === 'string' && item.lock_file) ||
    (typeof item.lockPath === 'string' && item.lockPath) ||
    (typeof item.lock_path === 'string' && item.lock_path) ||
    undefined;

  const statusText =
    typeof item.status === 'string'
      ? item.status.toLowerCase()
      : typeof item.state === 'string'
        ? item.state.toLowerCase()
        : '';

  const compiledExplicit =
    toBoolean(item.compiled) ??
    toBoolean(item.isCompiled) ??
    toBoolean(item.is_compiled) ??
    toBoolean(item.hasLock) ??
    toBoolean(item.has_lock);

  let compiled = compiledExplicit;
  if (compiled === undefined) {
    if (statusText.includes('uncompiled') || statusText.includes('not compiled') || statusText.includes('missing')) {
      compiled = false;
    } else if (
      statusText.includes('compiled') ||
      statusText.includes('up-to-date') ||
      statusText.includes('up to date') ||
      statusText.includes('outdated') ||
      statusText.includes('stale') ||
      statusText === 'ok'
    ) {
      compiled = true;
    } else if (lockFile) {
      compiled = true;
    } else {
      compiled = false;
    }
  }

  let upToDate =
    toBoolean(item.upToDate) ??
    toBoolean(item.up_to_date) ??
    toBoolean(item.inSync) ??
    toBoolean(item.in_sync);

  if (upToDate === undefined) {
    const stale = toBoolean(item.stale) ?? toBoolean(item.outdated) ?? toBoolean(item.needsRecompile);
    if (stale !== undefined) {
      upToDate = !stale;
    } else if (statusText.includes('outdated') || statusText.includes('stale') || statusText.includes('out of date')) {
      upToDate = false;
    } else if (statusText.includes('up-to-date') || statusText.includes('up to date') || statusText.includes('in sync')) {
      upToDate = true;
    }
  }

  let enabled = toBoolean(item.enabled) ?? toBoolean(item.isEnabled) ?? toBoolean(item.is_enabled);
  if (enabled === undefined) {
    const disabled = toBoolean(item.disabled);
    if (disabled !== undefined) {
      enabled = !disabled;
    } else if (statusText.includes('disabled')) {
      enabled = false;
    }
  }

  const engine =
    (typeof item.engine === 'string' && item.engine) ||
    (typeof item.aiEngine === 'string' && item.aiEngine) ||
    (typeof item.ai_engine === 'string' && item.ai_engine) ||
    undefined;

  const status: LockStatus = {
    compiled,
    ...(upToDate !== undefined ? { upToDate } : {}),
    ...(enabled !== undefined ? { enabled } : {}),
    ...(engine ? { engine } : {}),
    ...(lockFile ? { lockFile } : {}),
    raw: JSON.stringify(item),
  };

  return { key, status };
}

function parseTableHeader(line: string): string[] | undefined {
  const lower = line.toLowerCase();
  if (!/\b(workflow|name|file)\b/.test(lower)) {
    return undefined;
  }
  if (!/\b(compiled|status|state|engine|enabled|lock|up[- ]?to[- ]?date)\b/.test(lower)) {
    return undefined;
  }
  if (line.includes('|')) {
    return line
      .split('|')
      .map((c) => c.trim().toLowerCase())
      .filter((c, idx, arr) => !(c === '' && (idx === 0 || idx === arr.length - 1)));
  }
  return line
    .trim()
    .split(/\s{2,}|\t+/)
    .map((c) => c.trim().toLowerCase());
}

/**
 * Parses `gh aw status --json` or plain-text `gh aw status` output into a map keyed by workflow slug.
 */
export function parseAwStatusOutput(stdout: string): Record<string, LockStatus> {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return {};
  }

  // Try JSON first
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const result: Record<string, LockStatus> = {};

      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (isPlainRecord(entry)) {
            const mapped = mapJsonItemToStatus(entry);
            if (mapped) {
              result[mapped.key] = mapped.status;
            }
          }
        }
        return result;
      }

      if (isPlainRecord(parsed)) {
        if (Array.isArray(parsed.workflows)) {
          for (const entry of parsed.workflows) {
            if (isPlainRecord(entry)) {
              const mapped = mapJsonItemToStatus(entry);
              if (mapped) {
                result[mapped.key] = mapped.status;
              }
            }
          }
          return result;
        }

        for (const [key, value] of Object.entries(parsed)) {
          if (isPlainRecord(value)) {
            const mapped = mapJsonItemToStatus(value, key);
            if (mapped) {
              result[mapped.key] = mapped.status;
            }
          }
        }
        return result;
      }
    } catch {
      // Fall through to plain-text parsing
    }
  }

  const result: Record<string, LockStatus> = {};
  const lines = normalizeNewlines(trimmed).split('\n');
  let headers: string[] | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    // Skip table borders / dividers
    if (/^[|\s\-+=:─═]+$/.test(line)) {
      continue;
    }
    // Skip informational summary lines
    if (/^(no agentic workflows|total:|showing )/i.test(line)) {
      continue;
    }

    const maybeHeader = parseTableHeader(line);
    if (maybeHeader) {
      headers = maybeHeader;
      continue;
    }

    let cells: string[] | undefined;
    if (line.includes('|')) {
      cells = line
        .split('|')
        .map((c) => c.trim())
        .filter((c, idx, arr) => !(c === '' && (idx === 0 || idx === arr.length - 1)));
    } else if (headers && headers.length > 1) {
      cells = line.split(/\s{2,}|\t+/).map((c) => c.trim());
    }

    let rawName = '';
    if (cells && cells.length > 0) {
      const wfIdx = headers
        ? headers.findIndex((h) => h === 'workflow' || h === 'name' || h === 'file')
        : 0;
      rawName = cells[wfIdx >= 0 && wfIdx < cells.length ? wfIdx : 0] ?? '';
    } else {
      const cleaned = line.replace(/^[✓✔✗✘×!⚠•\-*]+\s*/, '');
      const match = cleaned.match(/^([^\s:()]+)/);
      rawName = match ? match[1] : '';
    }

    rawName = rawName.replace(/^[✓✔✗✘×!⚠•\-*]+\s*/, '').replace(/:$/, '').trim();
    if (!rawName) {
      continue;
    }

    const key = normalizeWorkflowSlug(rawName);
    if (!key) {
      continue;
    }

    const lower = line.toLowerCase();
    let compiled: boolean | undefined;
    let upToDate: boolean | undefined;
    let enabled: boolean | undefined;
    let engine: string | undefined;
    let lockFile: string | undefined;

    if (headers && cells && cells.length >= 2) {
      for (let i = 0; i < Math.min(headers.length, cells.length); i++) {
        const h = headers[i];
        const v = cells[i].trim();
        const vl = v.toLowerCase();

        if (h.includes('compiled') || h === 'lock') {
          const b = toBoolean(vl);
          if (b !== undefined) {
            compiled = b;
          } else if (vl.includes('missing') || vl.includes('not')) {
            compiled = false;
          } else if (vl.includes('yes') || vl.includes('ok') || vl.includes('✓')) {
            compiled = true;
          }
        } else if (h.includes('up') || h.includes('sync') || h.includes('fresh')) {
          const b = toBoolean(vl);
          if (b !== undefined) {
            upToDate = b;
          } else if (vl.includes('outdated') || vl.includes('stale')) {
            upToDate = false;
          } else if (vl.includes('up-to-date') || vl.includes('up to date')) {
            upToDate = true;
          }
        } else if (h.includes('enabled') || h.includes('active')) {
          const b = toBoolean(vl);
          if (b !== undefined) {
            enabled = b;
          }
        } else if (h.includes('engine')) {
          if (v && v !== '-' && v !== 'n/a') {
            engine = v;
          }
        } else if (h.includes('status') || h.includes('state')) {
          if (vl.includes('not compiled') || vl.includes('uncompiled') || vl.includes('missing lock')) {
            compiled = false;
          } else if (vl.includes('outdated') || vl.includes('stale') || vl.includes('needs recompile')) {
            compiled = compiled ?? true;
            upToDate = false;
          } else if (vl.includes('up-to-date') || vl.includes('up to date')) {
            compiled = compiled ?? true;
            upToDate = true;
          } else if (vl.includes('compiled')) {
            compiled = true;
          }
          if (vl.includes('disabled')) {
            enabled = false;
          } else if (vl.includes('enabled')) {
            enabled = true;
          }
        }
      }
    }

    if (compiled === undefined) {
      if (/\b(not compiled|uncompiled|missing lock|no lock|not-compiled)\b/.test(lower)) {
        compiled = false;
      } else if (/\b(compiled|up-to-date|up to date|outdated|stale|needs recompile)\b/.test(lower)) {
        compiled = true;
      } else if (/^[✗✘×]/.test(line)) {
        compiled = false;
      } else if (/^[✓✔]/.test(line)) {
        compiled = true;
      } else {
        compiled = false;
      }
    }

    if (upToDate === undefined) {
      if (/\b(outdated|stale|dirty|needs recompile|out of date|not up-to-date|not up to date)\b/.test(lower)) {
        upToDate = false;
      } else if (/\b(up-to-date|up to date|in sync|in-sync)\b/.test(lower)) {
        upToDate = true;
      }
    }

    if (enabled === undefined) {
      if (/\bdisabled\b/.test(lower)) {
        enabled = false;
      } else if (/\benabled\b/.test(lower)) {
        enabled = true;
      }
    }

    if (!engine) {
      const engineMatch = lower.match(/\b(copilot|claude|codex|gemini)\b/);
      if (engineMatch) {
        engine = engineMatch[1];
      }
    }

    const lockMatch = line.match(/([^\s()]+\.lock\.ya?ml)/i);
    if (lockMatch) {
      lockFile = lockMatch[1];
    }

    result[key] = {
      compiled,
      ...(upToDate !== undefined ? { upToDate } : {}),
      ...(enabled !== undefined ? { enabled } : {}),
      ...(engine ? { engine } : {}),
      ...(lockFile ? { lockFile } : {}),
      raw: line,
    };
  }

  return result;
}

export const AGENTIC_TEMPLATES: AgenticTemplate[] = [
  {
    id: 'issue-triage',
    label: 'Issue Triage Agent',
    fileName: 'issue-triage.md',
    summary: 'Automatically categorizes new issues, applies labels, and posts a helpful triage comment.',
    model: {
      name: 'Issue Triage Agent',
      description: 'Automatically triages newly opened issues, applies labels, and posts a summary comment.',
      on: {
        issues: {
          types: ['opened', 'reopened'],
        },
      },
      permissions: {
        contents: 'read',
        issues: 'read',
      },
      engine: 'copilot',
      tools: {
        github: {
          toolsets: ['issues', 'labels'],
        },
      },
      safeOutputs: {
        'add-labels': {
          allowed: ['bug', 'enhancement', 'documentation', 'question', 'triage'],
        },
        'add-comment': {
          max: 1,
        },
      },
      body: `# Issue Triage Instructions

Inspect the newly opened or reopened issue, check existing labels and repository context, and perform the following steps:

1. Determine whether the issue is a bug report, feature request, documentation gap, or question.
2. Apply the most appropriate label(s) from the allowed list.
3. Post a concise, welcoming comment summarizing your triage assessment and noting any missing reproduction details if applicable.`,
    },
  },
  {
    id: 'pr-review',
    label: 'PR Review Agent',
    fileName: 'pr-review.md',
    summary: 'Reviews pull request diffs for correctness, security risks, and test coverage.',
    model: {
      name: 'PR Review Agent',
      description: 'Reviews pull request changes for correctness, security concerns, and maintainability.',
      on: {
        pull_request: {
          types: ['opened', 'synchronize', 'reopened'],
        },
      },
      permissions: {
        contents: 'read',
        pull_requests: 'read',
      },
      engine: 'claude',
      tools: {
        github: {
          toolsets: ['pull_requests', 'repos'],
        },
      },
      safeOutputs: {
        'create-pull-request-review-comment': {
          max: 5,
        },
        'add-comment': {
          max: 1,
        },
      },
      body: `# Pull Request Review Instructions

Review the pull request diff carefully against the repository conventions:

1. Identify potential bugs, edge cases, race conditions, or security vulnerabilities.
2. Check whether new behavior has adequate automated test coverage.
3. Leave focused inline review comments where concrete improvements are needed, and post a brief summary comment with overall findings.`,
    },
  },
  {
    id: 'daily-digest',
    label: 'Daily Repo Digest Agent',
    fileName: 'daily-digest.md',
    summary: 'Creates a scheduled weekday summary issue of recent commits, PRs, and open issues.',
    model: {
      name: 'Daily Repo Digest',
      description: 'Generates a weekday repository activity digest covering recent issues and pull requests.',
      on: {
        schedule: [{ cron: '0 9 * * 1-5' }],
        workflow_dispatch: {},
      },
      permissions: {
        contents: 'read',
        issues: 'read',
        pull_requests: 'read',
      },
      engine: 'gemini',
      tools: {
        github: {
          toolsets: ['issues', 'pull_requests', 'repos'],
        },
      },
      safeOutputs: {
        'create-issue': {
          title_prefix: '[Digest] ',
          max: 1,
        },
      },
      body: `# Daily Repository Digest

Summarize repository activity from the past 24 hours:

1. List newly opened or closed issues and highlight any high-priority blockers.
2. Summarize merged and active pull requests awaiting review.
3. Create a clean, well-structured digest issue with actionable next steps for maintainers.`,
    },
  },
];
