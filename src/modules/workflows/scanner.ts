import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { parse } from 'yaml';
import type { WorkflowFile } from '../../core/types';

const SECRET_REF_REGEX = /secrets\.([A-Za-z_][A-Za-z0-9_]*)/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractTriggers(rawOn: unknown): string[] {
  if (typeof rawOn === 'string') {
    const trimmed = rawOn.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(rawOn)) {
    const seen = new Set<string>();
    for (const item of rawOn) {
      const s = String(item).trim();
      if (s) {
        seen.add(s);
      }
    }
    return Array.from(seen);
  }
  if (isRecord(rawOn)) {
    return Object.keys(rawOn);
  }
  return [];
}

function extractSecretRefs(text: string): string[] {
  const seen = new Set<string>();
  const regex = new RegExp(SECRET_REF_REGEX.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) {
      seen.add(match[1]);
    }
  }
  return Array.from(seen);
}

function extractJobsFromDoc(doc: Record<string, unknown>): string[] {
  if (!isRecord(doc.jobs)) {
    return [];
  }
  const seen = new Set<string>();
  for (const [jobId, rawJob] of Object.entries(doc.jobs)) {
    if (jobId) {
      seen.add(jobId);
    }
    if (isRecord(rawJob) && typeof rawJob.name === 'string') {
      const displayName = rawJob.name.trim();
      if (displayName) {
        seen.add(displayName);
      }
    }
  }
  return Array.from(seen);
}

function parseFrontmatter(markdown: string): Record<string, unknown> | undefined {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n') && normalized !== '---') {
    return undefined;
  }
  const endIdx = normalized.indexOf('\n---', 3);
  if (endIdx === -1) {
    return undefined;
  }
  const fmBody = normalized.slice(4, endIdx);
  try {
    const parsed = parse(fmBody);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

export async function scanWorkflows(repoRoot: string): Promise<WorkflowFile[]> {
  const workflowsDir = path.join(repoRoot, '.github', 'workflows');
  let entries;
  try {
    entries = await fs.readdir(workflowsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: WorkflowFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }

    const fileName = entry.name;
    const lower = fileName.toLowerCase();

    // Ignore compiled lock files as standalone workflow entries
    if (lower.endsWith('.lock.yml') || lower.endsWith('.lock.yaml')) {
      continue;
    }

    const fullPath = path.join(workflowsDir, fileName);
    const relativePath = `.github/workflows/${fileName}`;

    if (lower.endsWith('.yml') || lower.endsWith('.yaml')) {
      let text = '';
      try {
        text = await fs.readFile(fullPath, 'utf8');
      } catch {
        continue;
      }

      let parsed: Record<string, unknown> | undefined;
      try {
        const raw = parse(text);
        if (isRecord(raw)) {
          parsed = raw;
        }
      } catch {
        parsed = undefined;
      }

      const fallbackName = fileName.replace(/\.(ya?ml)$/i, '');
      const name =
        parsed && typeof parsed.name === 'string' && parsed.name.trim().length > 0
          ? parsed.name.trim()
          : fallbackName;

      results.push({
        path: fullPath,
        fileName,
        relativePath,
        kind: 'actions',
        name,
        triggers: parsed ? extractTriggers(parsed.on) : [],
        jobs: parsed ? extractJobsFromDoc(parsed) : [],
        secretRefs: extractSecretRefs(text),
      });
    } else if (lower.endsWith('.md')) {
      let text = '';
      try {
        text = await fs.readFile(fullPath, 'utf8');
      } catch {
        continue;
      }

      const fm = parseFrontmatter(text);
      const baseName = fileName.slice(0, -3);
      const name =
        fm && typeof fm.name === 'string' && fm.name.trim().length > 0
          ? fm.name.trim()
          : baseName;

      const lockPath = path.join(workflowsDir, `${baseName}.lock.yml`);
      const compiled = await fileExists(lockPath);

      results.push({
        path: fullPath,
        fileName,
        relativePath,
        kind: 'agentic',
        name,
        triggers: fm ? extractTriggers(fm.on) : [],
        secretRefs: extractSecretRefs(text),
        lockStatus: {
          compiled,
          lockFile: compiled ? lockPath : undefined,
        },
      });
    }
  }

  results.sort((a, b) => a.fileName.localeCompare(b.fileName));
  return results;
}

export async function extractJobNames(repoRoot: string): Promise<string[]> {
  const workflows = await scanWorkflows(repoRoot);
  const jobSet = new Set<string>();
  for (const wf of workflows) {
    if (wf.kind !== 'actions' || !wf.jobs) {
      continue;
    }
    for (const job of wf.jobs) {
      if (job.trim().length > 0) {
        jobSet.add(job);
      }
    }
  }
  return Array.from(jobSet).sort((a, b) => a.localeCompare(b));
}
