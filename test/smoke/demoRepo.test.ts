import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { fromYaml, toYaml } from '../../src/modules/workflows/yamlModel';
import { parseAgentic, serializeAgentic } from '../../src/modules/agentic/agenticModel';
import { scanWorkflows, extractJobNames } from '../../src/modules/workflows/scanner';
import { extractDispatchInputs } from '../../src/modules/runs/logic';
import { lintMissingSecrets } from '../../src/modules/settings/logic';

const DEMO_REPO = path.resolve(__dirname, '..', '..', 'samples', 'demo-repo');
const WORKFLOWS_DIR = path.join(DEMO_REPO, '.github', 'workflows');

describe('demo-repo smoke tests', () => {
  it('round-trips ci.yml through fromYaml/toYaml without losing keys', () => {
    const originalText = fs.readFileSync(path.join(WORKFLOWS_DIR, 'ci.yml'), 'utf8');
    const originalObj = parseYaml(originalText) as Record<string, unknown>;

    const model = fromYaml(originalText);
    const serialized = toYaml(model);
    const roundTripped = parseYaml(serialized) as Record<string, unknown>;

    // Top-level keys preserved
    expect(Object.keys(roundTripped).sort()).toEqual(Object.keys(originalObj).sort());
    expect(roundTripped.name).toBe('CI');
    expect(roundTripped.permissions).toEqual(originalObj.permissions);
    expect(roundTripped.concurrency).toEqual(originalObj.concurrency);

    // Job keys preserved (including unknown timeout-minutes and if)
    const origJobs = originalObj.jobs as Record<string, Record<string, unknown>>;
    const rtJobs = roundTripped.jobs as Record<string, Record<string, unknown>>;
    expect(Object.keys(rtJobs).sort()).toEqual(Object.keys(origJobs).sort());
    expect(rtJobs.test['timeout-minutes']).toBe(15);
    expect(rtJobs.deploy.if).toBe("github.event_name == 'workflow_dispatch'");

    // Step keys preserved (including id)
    const rtDeploySteps = rtJobs.deploy.steps as Array<Record<string, unknown>>;
    expect(rtDeploySteps[0].id).toBe('deploy-step');
  });

  it('round-trips triage.md through parseAgentic/serializeAgentic without losing keys', () => {
    const originalText = fs.readFileSync(path.join(WORKFLOWS_DIR, 'triage.md'), 'utf8');
    const model = parseAgentic(originalText);
    const serialized = serializeAgentic(model);
    const reparsed = parseAgentic(serialized);

    expect(reparsed.name).toBe('Issue Triage Agent');
    expect(reparsed.description).toBe(model.description);
    expect(reparsed.engine).toBe('copilot');
    expect(reparsed.on).toEqual(model.on);
    expect(reparsed.permissions).toEqual(model.permissions);
    expect(reparsed.tools).toEqual(model.tools);
    expect(reparsed.safeOutputs).toEqual(model.safeOutputs);
    expect(reparsed.extraFrontmatter).toEqual({ 'timeout-minutes': 10 });
    expect(reparsed.body.trim()).toBe(model.body.trim());
    expect(serialized).toContain('safe-outputs:');
    expect(serialized).toContain('timeout-minutes: 10');
  });

  it('scans demo-repo workflows, job names, dispatch inputs, and secret lint warnings', async () => {
    const workflows = await scanWorkflows(DEMO_REPO);
    expect(workflows).toHaveLength(2);

    const ci = workflows.find((w) => w.fileName === 'ci.yml');
    const triage = workflows.find((w) => w.fileName === 'triage.md');
    expect(ci?.kind).toBe('actions');
    expect(ci?.secretRefs).toContain('DEPLOY_TOKEN');
    expect(triage?.kind).toBe('agentic');
    expect(triage?.lockStatus?.compiled).toBe(false);

    const jobNames = await extractJobNames(DEMO_REPO);
    expect(jobNames).toContain('test');
    expect(jobNames).toContain('deploy');

    const ciText = fs.readFileSync(path.join(WORKFLOWS_DIR, 'ci.yml'), 'utf8');
    const dispatch = extractDispatchInputs(ciText);
    expect(dispatch.hasDispatch).toBe(true);
    expect(dispatch.inputs.map((i) => i.name)).toEqual(['environment', 'dry_run']);

    const warnings = lintMissingSecrets(
      workflows.map((w) => ({ workflow: w.fileName, refs: w.secretRefs ?? [] })),
      []
    );
    expect(warnings).toEqual([{ workflow: 'ci.yml', secret: 'DEPLOY_TOKEN' }]);
  });
});
