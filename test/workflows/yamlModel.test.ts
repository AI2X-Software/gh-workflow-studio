import { describe, expect, it } from 'vitest';
import {
  WORKFLOW_TEMPLATES,
  fromYaml,
  toYaml,
  type WorkflowModel,
} from '../../src/modules/workflows/yamlModel';

describe('yamlModel', () => {
  it('round-trips unknown top-level, trigger, job, and step keys without data loss', () => {
    const inputYaml = `
name: Complex Pipeline
run-name: "Deploy by @\${{ github.actor }}"
permissions:
  contents: read
  deployments: write
concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true
on:
  push:
    branches:
      - main
      - release/*
    paths:
      - src/**
    tags:
      - v*
  pull_request:
    branches:
      - main
  schedule:
    - cron: "0 3 * * 1"
  workflow_dispatch:
    inputs:
      environment:
        description: Target environment
        required: true
        type: choice
        default: staging
        options:
          - staging
          - production
  release:
    types:
      - published
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
  build:
    name: Build & Package
    needs: lint
    runs-on: ubuntu-latest
    timeout-minutes: 15
    strategy:
      matrix:
        node: [18, 20]
    environment:
      name: staging
    steps:
      - name: Checkout
        id: checkout-step
        if: always()
        uses: actions/checkout@v4
        continue-on-error: true
        with:
          fetch-depth: 0
      - name: Run build
        shell: bash
        working-directory: ./packages/app
        env:
          NODE_ENV: production
        run: npm run build
`;

    const model = fromYaml(inputYaml);

    expect(model.name).toBe('Complex Pipeline');
    expect(model.extra?.['run-name']).toBe('Deploy by @${{ github.actor }}');
    expect(model.extra?.permissions).toEqual({ contents: 'read', deployments: 'write' });
    expect(model.extra?.concurrency).toEqual({
      group: '${{ github.workflow }}-${{ github.ref }}',
      'cancel-in-progress': true,
    });

    expect(model.triggers.push.enabled).toBe(true);
    expect(model.triggers.push.branches).toEqual(['main', 'release/*']);
    expect(model.triggers.push.paths).toEqual(['src/**']);
    expect(model.triggers.push.extra).toEqual({ tags: ['v*'] });
    expect(model.triggers.pull_request.enabled).toBe(true);
    expect(model.triggers.pull_request.branches).toEqual(['main']);
    expect(model.triggers.schedule).toEqual(['0 3 * * 1']);
    expect(model.triggers.workflow_dispatch.enabled).toBe(true);
    expect(model.triggers.workflow_dispatch.inputs).toHaveLength(1);
    expect(model.triggers.workflow_dispatch.inputs[0]).toMatchObject({
      name: 'environment',
      description: 'Target environment',
      required: true,
      type: 'choice',
      default: 'staging',
      options: ['staging', 'production'],
    });
    expect(model.triggers.extra).toEqual({ release: { types: ['published'] } });

    expect(model.jobs).toHaveLength(2);
    const buildJob = model.jobs[1];
    expect(buildJob.id).toBe('build');
    expect(buildJob.name).toBe('Build & Package');
    expect(buildJob.needs).toEqual(['lint']);
    expect(buildJob.extra).toEqual({
      'timeout-minutes': 15,
      strategy: { matrix: { node: [18, 20] } },
      environment: { name: 'staging' },
    });

    expect(buildJob.steps[0].extra).toEqual({
      id: 'checkout-step',
      if: 'always()',
      'continue-on-error': true,
    });
    expect(buildJob.steps[0].with).toEqual({ 'fetch-depth': 0 });
    expect(buildJob.steps[1].extra).toEqual({
      shell: 'bash',
      'working-directory': './packages/app',
    });
    expect(buildJob.steps[1].env).toEqual({ NODE_ENV: 'production' });

    const serialized = toYaml(model);
    const reparsed = fromYaml(serialized);

    expect(reparsed).toEqual(model);
  });

  it('parses shorthand string and array triggers cleanly', () => {
    const single = fromYaml('name: Quick\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n');
    expect(single.triggers.push.enabled).toBe(true);
    expect(single.triggers.pull_request.enabled).toBe(false);

    const multi = fromYaml('name: Multi\non: [push, pull_request, workflow_dispatch]\njobs: {}\n');
    expect(multi.triggers.push.enabled).toBe(true);
    expect(multi.triggers.pull_request.enabled).toBe(true);
    expect(multi.triggers.workflow_dispatch.enabled).toBe(true);
  });

  it('serializes and parses all 4 built-in templates cleanly', () => {
    expect(WORKFLOW_TEMPLATES.map((t) => t.label)).toEqual([
      'Node CI',
      'Python CI',
      'Docker build',
      'Deploy to Pages',
    ]);

    for (const tpl of WORKFLOW_TEMPLATES) {
      const yamlText = toYaml(tpl.model);
      expect(yamlText.length).toBeGreaterThan(0);

      const reparsed: WorkflowModel = fromYaml(yamlText);
      expect(reparsed.name).toBe(tpl.model.name);
      expect(reparsed.jobs.length).toBe(tpl.model.jobs.length);
      expect(reparsed).toEqual(tpl.model);
    }
  });
});
