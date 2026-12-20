import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { extractJobNames, scanWorkflows } from '../../src/modules/workflows/scanner';

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-studio-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('scanner', () => {
  it('returns empty array when .github/workflows does not exist', async () => {
    const repoRoot = makeTempRepo();
    const workflows = await scanWorkflows(repoRoot);
    const jobs = await extractJobNames(repoRoot);
    expect(workflows).toEqual([]);
    expect(jobs).toEqual([]);
  });

  it('scans Actions YAML and Agentic Markdown workflows while ignoring .lock.yml', async () => {
    const repoRoot = makeTempRepo();
    const wfDir = path.join(repoRoot, '.github', 'workflows');
    fs.mkdirSync(wfDir, { recursive: true });

    fs.writeFileSync(
      path.join(wfDir, 'ci.yml'),
      `name: Continuous Integration
on:
  push:
    branches: [main]
  pull_request:
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - run: npm run lint
  test:
    name: Run Unit Tests
    runs-on: ubuntu-latest
    env:
      API_KEY: \${{ secrets.API_KEY }}
      TOKEN: \${{ secrets.GITHUB_TOKEN }}
      DUP_KEY: \${{ secrets.API_KEY }}
    steps:
      - run: npm test
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(wfDir, 'release.yaml'),
      `on: workflow_dispatch
jobs:
  publish:
    name: Publish Package
    runs-on: ubuntu-latest
    steps:
      - run: npm publish
        env:
          NPM_TOKEN: \${{ secrets.NPM_TOKEN }}
`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(wfDir, 'triage.md'),
      `---
name: Issue Triage Agent
on:
  issues:
    types: [opened]
  workflow_dispatch:
---
Triage issues using \${{ secrets.ANTHROPIC_API_KEY }}.
`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(wfDir, 'triage.lock.yml'),
      `name: Compiled Triage Lock\non: issues\njobs:\n  agent:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo compiled\n`,
      'utf8'
    );

    fs.writeFileSync(
      path.join(wfDir, 'weekly-review.md'),
      `---
on:
  schedule:
    - cron: "0 9 * * 1"
---
Review open PRs.
`,
      'utf8'
    );

    const workflows = await scanWorkflows(repoRoot);
    expect(workflows.map((w) => w.fileName)).toEqual([
      'ci.yml',
      'release.yaml',
      'triage.md',
      'weekly-review.md',
    ]);

    const ci = workflows.find((w) => w.fileName === 'ci.yml')!;
    expect(ci.kind).toBe('actions');
    expect(ci.name).toBe('Continuous Integration');
    expect(ci.relativePath).toBe('.github/workflows/ci.yml');
    expect(ci.triggers).toEqual(['push', 'pull_request']);
    expect(ci.jobs).toEqual(['lint', 'test', 'Run Unit Tests']);
    expect(ci.secretRefs).toEqual(['API_KEY', 'GITHUB_TOKEN']);

    const release = workflows.find((w) => w.fileName === 'release.yaml')!;
    expect(release.kind).toBe('actions');
    expect(release.name).toBe('release');
    expect(release.triggers).toEqual(['workflow_dispatch']);
    expect(release.jobs).toEqual(['publish', 'Publish Package']);
    expect(release.secretRefs).toEqual(['NPM_TOKEN']);

    const triage = workflows.find((w) => w.fileName === 'triage.md')!;
    expect(triage.kind).toBe('agentic');
    expect(triage.name).toBe('Issue Triage Agent');
    expect(triage.triggers).toEqual(['issues', 'workflow_dispatch']);
    expect(triage.secretRefs).toEqual(['ANTHROPIC_API_KEY']);
    expect(triage.lockStatus).toEqual({
      compiled: true,
      lockFile: path.join(wfDir, 'triage.lock.yml'),
    });

    const weekly = workflows.find((w) => w.fileName === 'weekly-review.md')!;
    expect(weekly.kind).toBe('agentic');
    expect(weekly.name).toBe('weekly-review');
    expect(weekly.triggers).toEqual(['schedule']);
    expect(weekly.lockStatus).toEqual({
      compiled: false,
      lockFile: undefined,
    });

    const jobNames = await extractJobNames(repoRoot);
    expect(jobNames).toEqual([
      'lint',
      'publish',
      'Publish Package',
      'Run Unit Tests',
      'test',
    ]);
  });
});
