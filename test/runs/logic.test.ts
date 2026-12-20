import { describe, expect, it } from 'vitest';
import type { WorkflowRun } from '../../src/core/types';
import {
  buildWorkflowRunArgs,
  extractDispatchInputs,
  formatRunStatusLabel,
  hasActiveRuns,
  isRunActive,
  parseRunsList,
} from '../../src/modules/runs/logic';

describe('parseRunsList', () => {
  it('parses valid gh run list JSON output', () => {
    const stdout = JSON.stringify([
      {
        databaseId: 101,
        name: 'Build and Test',
        workflowName: 'CI',
        status: 'completed',
        conclusion: 'success',
        headBranch: 'main',
        createdAt: '2026-12-20T10:00:00Z',
        url: 'https://github.com/org/repo/actions/runs/101',
      },
      {
        databaseId: 102,
        name: 'Deploy',
        workflowName: 'Release',
        status: 'in_progress',
        conclusion: null,
        headBranch: 'release/v1',
        createdAt: '2026-12-20T11:00:00Z',
      },
    ]);

    const runs = parseRunsList(stdout);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toEqual({
      databaseId: 101,
      name: 'Build and Test',
      workflowName: 'CI',
      status: 'completed',
      conclusion: 'success',
      headBranch: 'main',
      createdAt: '2026-12-20T10:00:00Z',
      url: 'https://github.com/org/repo/actions/runs/101',
    });
    expect(runs[1]).toEqual({
      databaseId: 102,
      name: 'Deploy',
      workflowName: 'Release',
      status: 'in_progress',
      conclusion: '',
      headBranch: 'release/v1',
      createdAt: '2026-12-20T11:00:00Z',
    });
  });

  it('returns empty array on empty or whitespace output', () => {
    expect(parseRunsList('')).toEqual([]);
    expect(parseRunsList('   \n\t  ')).toEqual([]);
  });

  it('returns empty array on malformed JSON or non-array payloads', () => {
    expect(parseRunsList('{bad json')).toEqual([]);
    expect(parseRunsList('{"databaseId": 1}')).toEqual([]);
    expect(parseRunsList('null')).toEqual([]);
  });

  it('skips entries without a valid positive numeric databaseId', () => {
    const stdout = JSON.stringify([
      { databaseId: 'not-a-number', name: 'Bad' },
      null,
      { databaseId: 55, name: 'Valid', status: 'queued', conclusion: '', headBranch: 'dev', createdAt: '' },
    ]);
    const runs = parseRunsList(stdout);
    expect(runs).toHaveLength(1);
    expect(runs[0].databaseId).toBe(55);
  });
});

describe('isRunActive and hasActiveRuns', () => {
  const makeRun = (status: string, conclusion = ''): WorkflowRun => ({
    databaseId: 1,
    name: 'CI',
    workflowName: 'CI',
    status,
    conclusion,
    headBranch: 'main',
    createdAt: '2026-12-20T10:00:00Z',
  });

  it('detects all active GitHub Actions run statuses', () => {
    for (const status of ['in_progress', 'queued', 'waiting', 'pending', 'requested']) {
      expect(isRunActive(makeRun(status))).toBe(true);
    }
    expect(isRunActive(makeRun('IN_PROGRESS'))).toBe(true);
  });

  it('returns false for completed or unknown statuses', () => {
    expect(isRunActive(makeRun('completed', 'success'))).toBe(false);
    expect(isRunActive(makeRun('completed', 'failure'))).toBe(false);
    expect(isRunActive(makeRun(''))).toBe(false);
  });

  it('checks whether any run in a list is active', () => {
    expect(hasActiveRuns([])).toBe(false);
    expect(hasActiveRuns([makeRun('completed', 'success'), makeRun('completed', 'failure')])).toBe(
      false
    );
    expect(hasActiveRuns([makeRun('completed', 'success'), makeRun('queued')])).toBe(true);
  });
});

describe('buildWorkflowRunArgs', () => {
  it('builds args without inputs when none are provided', () => {
    expect(buildWorkflowRunArgs('ci.yml', 'main', {})).toEqual([
      'workflow',
      'run',
      'ci.yml',
      '--ref',
      'main',
    ]);
  });

  it('omits --ref when ref is blank', () => {
    expect(buildWorkflowRunArgs('ci.yml', '   ', {})).toEqual([
      'workflow',
      'run',
      'ci.yml',
    ]);
  });

  it('appends -f key=value pairs and skips empty optional values while keeping false/0', () => {
    const args = buildWorkflowRunArgs('deploy.yml', 'release', {
      environment: 'staging',
      optional_tag: '',
      dry_run: 'false',
      retries: '0',
      note: 'hello world',
    });

    expect(args).toEqual([
      'workflow',
      'run',
      'deploy.yml',
      '--ref',
      'release',
      '-f',
      'environment=staging',
      '-f',
      'dry_run=false',
      '-f',
      'retries=0',
      '-f',
      'note=hello world',
    ]);
  });
});

describe('extractDispatchInputs', () => {
  it('parses choice, boolean, string, number, and environment inputs with defaults and required flags', () => {
    const yamlText = `
name: Deploy App
on:
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      env:
        description: Target deployment environment
        type: choice
        required: true
        default: staging
        options:
          - staging
          - production
      dry_run:
        description: Skip actual deployment
        type: boolean
        required: false
        default: true
      version:
        description: Release tag
        type: string
        required: true
      count:
        type: number
        default: 3
      target_env:
        type: environment
        default: prod
`;

    const spec = extractDispatchInputs(yamlText);
    expect(spec.hasDispatch).toBe(true);
    expect(spec.inputs).toEqual([
      {
        name: 'env',
        type: 'choice',
        description: 'Target deployment environment',
        required: true,
        default: 'staging',
        options: ['staging', 'production'],
      },
      {
        name: 'dry_run',
        type: 'boolean',
        description: 'Skip actual deployment',
        required: false,
        default: true,
      },
      {
        name: 'version',
        type: 'string',
        description: 'Release tag',
        required: true,
      },
      {
        name: 'count',
        type: 'number',
        required: false,
        default: 3,
      },
      {
        name: 'target_env',
        type: 'environment',
        required: false,
        default: 'prod',
      },
    ]);
  });

  it('handles workflow_dispatch without inputs as string, array, or empty mapping', () => {
    expect(extractDispatchInputs('on: workflow_dispatch\njobs: {}')).toEqual({
      hasDispatch: true,
      inputs: [],
    });

    expect(extractDispatchInputs('on: [push, workflow_dispatch]\njobs: {}')).toEqual({
      hasDispatch: true,
      inputs: [],
    });

    expect(extractDispatchInputs('on:\n  workflow_dispatch:\njobs: {}')).toEqual({
      hasDispatch: true,
      inputs: [],
    });
  });

  it('returns hasDispatch=false when workflow_dispatch is missing or YAML is invalid', () => {
    expect(extractDispatchInputs('on: push\njobs: {}')).toEqual({
      hasDispatch: false,
      inputs: [],
    });

    expect(extractDispatchInputs('on:\n  pull_request:\njobs: {}')).toEqual({
      hasDispatch: false,
      inputs: [],
    });

    expect(extractDispatchInputs('')).toEqual({
      hasDispatch: false,
      inputs: [],
    });

    expect(extractDispatchInputs('on: [unclosed')).toEqual({
      hasDispatch: false,
      inputs: [],
    });
  });
});

describe('formatRunStatusLabel', () => {
  it('formats active and completed statuses cleanly', () => {
    expect(
      formatRunStatusLabel({
        databaseId: 1,
        name: 'CI',
        workflowName: 'CI',
        status: 'in_progress',
        conclusion: '',
        headBranch: 'main',
        createdAt: '',
      })
    ).toBe('In Progress');

    expect(
      formatRunStatusLabel({
        databaseId: 2,
        name: 'CI',
        workflowName: 'CI',
        status: 'completed',
        conclusion: 'timed_out',
        headBranch: 'main',
        createdAt: '',
      })
    ).toBe('Timed Out');
  });
});
