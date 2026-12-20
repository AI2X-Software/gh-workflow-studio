import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { parseAgentic } from '../../src/modules/agentic/agenticModel';
import { detectProjectType } from '../../src/modules/wizards/detect';
import {
  buildProtectionRuleset,
  generateAgentic,
  generateCD,
  generateCI,
  PROTECTION_PRESETS,
} from '../../src/modules/wizards/generators';
import type {
  AgenticEngine,
  CDTarget,
  CIOptions,
  ProjectLanguage,
} from '../../src/modules/wizards/types';

const tempDirs: string[] = [];

function makeTempDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-ws-wizard-'));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('detectProjectType', () => {
  it.each<{
    name: string;
    files: Record<string, string>;
    expectedLanguage: ProjectLanguage;
    expectedEvidence: string;
  }>([
    {
      name: 'Node.js via package.json',
      files: { 'package.json': '{"name":"demo","engines":{"node":">=20"}}' },
      expectedLanguage: 'node',
      expectedEvidence: 'package.json',
    },
    {
      name: 'Python via pyproject.toml',
      files: { 'pyproject.toml': '[project]\nname="demo"\n' },
      expectedLanguage: 'python',
      expectedEvidence: 'pyproject.toml',
    },
    {
      name: 'Python via requirements.txt',
      files: { 'requirements.txt': 'pytest==8.0.0\n' },
      expectedLanguage: 'python',
      expectedEvidence: 'requirements.txt',
    },
    {
      name: 'Python via setup.py',
      files: { 'setup.py': 'from setuptools import setup\nsetup(name="demo")\n' },
      expectedLanguage: 'python',
      expectedEvidence: 'setup.py',
    },
    {
      name: 'Go via go.mod',
      files: { 'go.mod': 'module example.com/demo\n\ngo 1.22\n' },
      expectedLanguage: 'go',
      expectedEvidence: 'go.mod',
    },
    {
      name: 'Java Maven via pom.xml',
      files: { 'pom.xml': '<project><modelVersion>4.0.0</modelVersion></project>' },
      expectedLanguage: 'java-maven',
      expectedEvidence: 'pom.xml',
    },
    {
      name: 'Java Gradle via build.gradle',
      files: { 'build.gradle': 'plugins { id "java" }' },
      expectedLanguage: 'java-gradle',
      expectedEvidence: 'build.gradle',
    },
    {
      name: 'Java Gradle Kotlin DSL via build.gradle.kts',
      files: { 'build.gradle.kts': 'plugins { java }' },
      expectedLanguage: 'java-gradle',
      expectedEvidence: 'build.gradle.kts',
    },
    {
      name: '.NET via .csproj',
      files: { 'DemoApp.csproj': '<Project Sdk="Microsoft.NET.Sdk"></Project>' },
      expectedLanguage: 'dotnet',
      expectedEvidence: 'DemoApp.csproj',
    },
    {
      name: '.NET via .sln in root or nested .csproj',
      files: { 'src/Demo.csproj': '<Project Sdk="Microsoft.NET.Sdk"></Project>' },
      expectedLanguage: 'dotnet',
      expectedEvidence: 'src/Demo.csproj',
    },
    {
      name: 'Rust via Cargo.toml',
      files: { 'Cargo.toml': '[package]\nname = "demo"\nversion = "0.1.0"\n' },
      expectedLanguage: 'rust',
      expectedEvidence: 'Cargo.toml',
    },
    {
      name: 'Docker-only via Dockerfile',
      files: { Dockerfile: 'FROM node:20-alpine\n' },
      expectedLanguage: 'docker-only',
      expectedEvidence: 'Dockerfile',
    },
  ])('detects $name', ({ files, expectedLanguage, expectedEvidence }) => {
    const dir = makeTempDir(files);
    const detected = detectProjectType(dir);

    expect(detected.language).toBe(expectedLanguage);
    expect(detected.evidence.some((item) => item.includes(expectedEvidence))).toBe(true);
    expect(['high', 'medium']).toContain(detected.confidence);
  });

  it('prefers language manifest over Dockerfile when both exist', () => {
    const dir = makeTempDir({
      'package.json': '{"name":"app"}',
      Dockerfile: 'FROM node:20\n',
    });
    const detected = detectProjectType(dir);
    expect(detected.language).toBe('node');
    expect(detected.confidence).toBe('high');
  });

  it('falls back with low confidence for empty directories', () => {
    const dir = makeTempDir({});
    const detected = detectProjectType(dir);
    expect(detected.confidence).toBe('low');
    expect(detected.evidence.length).toBeGreaterThan(0);
  });
});

describe('generateCI', () => {
  const languages: ProjectLanguage[] = [
    'node',
    'python',
    'go',
    'java-maven',
    'java-gradle',
    'dotnet',
    'rust',
    'docker-only',
  ];

  function defaultCIOptions(language: ProjectLanguage): CIOptions {
    return {
      language,
      pushBranches: ['main'],
      prBranches: ['main'],
      manual: true,
      steps: {
        install: true,
        lint: true,
        test: true,
        build: true,
        coverage: false,
      },
      caching: true,
    };
  }

  it.each(languages)('generates valid parseable CI YAML for %s', (language) => {
    const result = generateCI(defaultCIOptions(language));

    expect(result.fileName).toBe('ci.yml');
    expect(result.requiredSecrets).toEqual([]);
    expect(result.explanation.length).toBeGreaterThan(0);
    expect(result.yaml).not.toMatch(/ghp_|sk-|AKIA|password:\s*["'][^$]/i);

    const parsed = parse(result.yaml) as {
      name: string;
      on: Record<string, unknown>;
      jobs: Record<string, { 'runs-on': string; steps: Array<Record<string, unknown>> }>;
    };

    expect(parsed.name).toBe('CI');
    expect(parsed.on.push).toBeDefined();
    expect(parsed.on.pull_request).toBeDefined();
    expect(parsed.on.workflow_dispatch).toBeDefined();
    expect(parsed.jobs.build_and_test).toBeDefined();
    expect(parsed.jobs.build_and_test['runs-on']).toBe('ubuntu-latest');
    expect(parsed.jobs.build_and_test.steps.length).toBeGreaterThanOrEqual(2);
    expect(parsed.jobs.build_and_test.steps[0].uses).toBe('actions/checkout@v4');
  });

  it('supports version matrix when multiple versions are supplied', () => {
    const result = generateCI({
      ...defaultCIOptions('node'),
      versions: ['18', '20', '22'],
      steps: {
        install: true,
        lint: false,
        test: true,
        build: false,
        coverage: true,
      },
    });

    const parsed = parse(result.yaml) as {
      jobs: {
        build_and_test: {
          strategy?: { matrix?: { 'node-version'?: string[] } };
          steps: Array<{ name?: string; with?: Record<string, unknown> }>;
        };
      };
    };

    expect(parsed.jobs.build_and_test.strategy?.matrix?.['node-version']).toEqual([
      '18',
      '20',
      '22',
    ]);
    const setupNode = parsed.jobs.build_and_test.steps.find(
      (s) => s.name === 'Set up Node.js'
    );
    expect(setupNode?.with?.['node-version']).toBe('${{ matrix.node-version }}');
    expect(setupNode?.with?.cache).toBe('npm');
    expect(
      parsed.jobs.build_and_test.steps.some((s) => s.name?.includes('coverage'))
    ).toBe(true);
  });

  it('omits cache configuration when caching is false', () => {
    const result = generateCI({
      ...defaultCIOptions('python'),
      caching: false,
    });
    const parsed = parse(result.yaml) as {
      jobs: {
        build_and_test: {
          steps: Array<{ uses?: string; with?: Record<string, unknown> }>;
        };
      };
    };
    const setupPython = parsed.jobs.build_and_test.steps.find((s) =>
      s.uses?.startsWith('actions/setup-python')
    );
    expect(setupPython?.with?.cache).toBeUndefined();
  });
});

describe('generateCD', () => {
  const targetExpectedSecrets: Record<CDTarget, string[]> = {
    'github-pages': [],
    'docker-ghcr': [],
    'docker-hub': ['DOCKERHUB_USERNAME', 'DOCKERHUB_TOKEN'],
    'aws-s3': ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_S3_BUCKET'],
    'azure-webapp': ['AZURE_WEBAPP_PUBLISH_PROFILE'],
    vercel: ['VERCEL_TOKEN', 'VERCEL_ORG_ID', 'VERCEL_PROJECT_ID'],
    netlify: ['NETLIFY_AUTH_TOKEN', 'NETLIFY_SITE_ID'],
    ssh: ['SSH_HOST', 'SSH_USER', 'SSH_KEY', 'SSH_TARGET_DIR'],
  };

  it.each(Object.keys(targetExpectedSecrets) as CDTarget[])(
    'generates valid CD YAML and secret specs for target %s',
    (target) => {
      const result = generateCD({
        target,
        trigger: 'after-ci',
        ciWorkflowName: 'CI',
        useStaging: true,
        useProduction: true,
        requireProductionApproval: true,
      });

      expect(result.fileName).toBe('deploy.yml');
      const parsed = parse(result.yaml) as {
        on: { workflow_run?: { workflows: string[]; types: string[] } };
        jobs: Record<string, { needs?: string[]; environment?: unknown; if?: string }>;
      };

      expect(parsed.on.workflow_run?.workflows).toEqual(['CI']);
      expect(parsed.jobs.deploy_staging).toBeDefined();
      expect(parsed.jobs.deploy_production).toBeDefined();
      expect(parsed.jobs.deploy_production.needs).toEqual(['deploy_staging']);
      expect(parsed.jobs.deploy_staging.if).toContain("conclusion == 'success'");

      const nonOptionalSecrets = result.requiredSecrets
        .filter((s) => !s.optional)
        .map((s) => s.name);
      expect(nonOptionalSecrets).toEqual(targetExpectedSecrets[target]);

      for (const secret of result.requiredSecrets) {
        expect(secret.hint.trim().length).toBeGreaterThan(10);
        expect(secret.docsUrl).toMatch(/^https:\/\//);
      }

      expect(
        result.explanation.some((line) => line.toLowerCase().includes('required reviewers'))
      ).toBe(true);
    }
  );

  it('supports tag and manual triggers', () => {
    const tagResult = generateCD({
      target: 'vercel',
      trigger: 'tag',
      tagPattern: 'v*.*.*',
      useStaging: false,
      useProduction: true,
      requireProductionApproval: false,
    });
    const tagParsed = parse(tagResult.yaml) as {
      on: { push?: { tags?: string[] } };
      jobs: Record<string, unknown>;
    };
    expect(tagParsed.on.push?.tags).toEqual(['v*.*.*']);
    expect(tagParsed.jobs.deploy_production).toBeDefined();

    const manualResult = generateCD({
      target: 'netlify',
      trigger: 'manual',
      useStaging: false,
      useProduction: false,
      requireProductionApproval: false,
    });
    const manualParsed = parse(manualResult.yaml) as {
      on: { workflow_dispatch?: Record<string, unknown> };
      jobs: Record<string, unknown>;
    };
    expect(manualParsed.on.workflow_dispatch).toBeDefined();
    expect(manualParsed.jobs.deploy).toBeDefined();
  });
});

describe('generateAgentic', () => {
  it.each<{ engine: AgenticEngine; expectedSecret: string }>([
    { engine: 'copilot', expectedSecret: 'COPILOT_GITHUB_TOKEN' },
    { engine: 'claude', expectedSecret: 'ANTHROPIC_API_KEY' },
    { engine: 'codex', expectedSecret: 'OPENAI_API_KEY' },
    { engine: 'gemini', expectedSecret: 'GEMINI_API_KEY' },
  ])('generates valid frontmatter markdown for $engine', ({ engine, expectedSecret }) => {
    const result = generateAgentic({
      presetId: 'issue-triage',
      engine,
      readOnly: false,
      allowLabels: true,
      allowComments: true,
      allowPullRequests: true,
    });

    expect(result.fileName).toBe('issue-triage.md');
    expect(result.requiredSecrets.map((s) => s.name)).toContain(expectedSecret);
    expect(result.requiredSecrets[0].optional).toBe(true);

    const parsed = parseAgentic(result.yaml);
    expect(parsed.engine).toBe(engine);
    expect(parsed.permissions).toEqual({
      contents: 'read',
      issues: 'read',
      pull_requests: 'read',
    });
    expect(parsed.safeOutputs?.['add-labels']).toBeDefined();
    expect(parsed.safeOutputs?.['add-comment']).toBeDefined();
    expect(parsed.safeOutputs?.['create-pull-request']).toBeDefined();
    expect(parsed.body).toContain('Issue Triage Instructions');
  });

  it('omits write safe-outputs when readOnly is true', () => {
    const result = generateAgentic({
      presetId: 'pr-review',
      fileName: 'custom-review',
      engine: 'claude',
      readOnly: true,
      allowLabels: true,
      allowComments: true,
      allowPullRequests: true,
    });

    expect(result.fileName).toBe('custom-review.md');
    const parsed = parseAgentic(result.yaml);
    expect(parsed.safeOutputs).toBeUndefined();
    expect(parsed.engine).toBe('claude');
  });
});

describe('buildProtectionRuleset', () => {
  it('builds solo, team, and strict rulesets accurately', () => {
    const solo = buildProtectionRuleset({ preset: 'solo', branch: 'main' });
    expect(solo).toEqual({
      ...PROTECTION_PRESETS.solo,
      name: 'Protect main (solo)',
      branches: ['refs/heads/main'],
    });

    const team = buildProtectionRuleset({
      preset: 'team',
      branch: 'main',
      requiredStatusChecks: ['build', 'test'],
    });
    expect(team.requiredReviewCount).toBe(1);
    expect(team.requiredStatusChecks).toEqual(['build', 'test']);
    expect(team.blockForcePush).toBe(true);
    expect(team.requireLinearHistory).toBe(false);

    const strict = buildProtectionRuleset({
      preset: 'strict',
      branch: '~DEFAULT_BRANCH',
      rulesetName: 'Default Branch Guard',
    });
    expect(strict.name).toBe('Default Branch Guard');
    expect(strict.branches).toEqual(['~DEFAULT_BRANCH']);
    expect(strict.requiredReviewCount).toBe(2);
    expect(strict.requireLinearHistory).toBe(true);
    expect(strict.blockForcePush).toBe(true);
  });
});
