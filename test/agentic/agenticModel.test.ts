import { describe, expect, it } from 'vitest';
import {
  AGENTIC_TEMPLATES,
  parseAgentic,
  parseAwStatusOutput,
  serializeAgentic,
} from '../../src/modules/agentic/agenticModel';

describe('agenticModel', () => {
  describe('parseAgentic & serializeAgentic', () => {
    it('round-trips frontmatter, safe-outputs, engine, unknown keys, and Markdown body', () => {
      const input = [
        '---',
        'name: Security Reviewer',
        'description: Audits PRs for security risks',
        'on:',
        '  pull_request:',
        '    types:',
        '      - opened',
        'permissions:',
        '  contents: read',
        '  pull_requests: read',
        'engine: claude',
        'tools:',
        '  github:',
        '    toolsets:',
        '      - pull_requests',
        'safe-outputs:',
        '  add-comment:',
        '    max: 1',
        'timeout-minutes: 15',
        'network:',
        '  allowed:',
        '    - api.github.com',
        'custom-metadata:',
        '  owner: security-team',
        '---',
        '',
        '# Review Guidelines',
        '',
        'Check for SQL injection and secret leaks.',
      ].join('\n');

      const parsed = parseAgentic(input);
      expect(parsed.name).toBe('Security Reviewer');
      expect(parsed.description).toBe('Audits PRs for security risks');
      expect(parsed.engine).toBe('claude');
      expect(parsed.on).toEqual({ pull_request: { types: ['opened'] } });
      expect(parsed.permissions).toEqual({ contents: 'read', pull_requests: 'read' });
      expect(parsed.tools).toEqual({ github: { toolsets: ['pull_requests'] } });
      expect(parsed.safeOutputs).toEqual({ 'add-comment': { max: 1 } });
      expect(parsed.extraFrontmatter).toEqual({
        'timeout-minutes': 15,
        network: { allowed: ['api.github.com'] },
        'custom-metadata': { owner: 'security-team' },
      });
      expect(parsed.body).toBe('# Review Guidelines\n\nCheck for SQL injection and secret leaks.');

      const serialized = serializeAgentic(parsed);
      expect(serialized).toContain('safe-outputs:');
      expect(serialized).toContain('engine: claude');
      expect(serialized).toContain('timeout-minutes: 15');
      expect(serialized).toContain('custom-metadata:');

      const reparsed = parseAgentic(serialized);
      expect(reparsed).toEqual(parsed);
    });

    it('handles CRLF line endings cleanly and normalizes on round-trip', () => {
      const crlfInput =
        '---\r\nname: CRLF Test\r\nengine: copilot\r\nsafe-outputs:\r\n  add-labels:\r\n    allowed:\r\n      - bug\r\nx-flag: true\r\n---\r\n\r\n# Heading\r\n\r\nBody line 1\r\nBody line 2\r\n';

      const parsed = parseAgentic(crlfInput);
      expect(parsed.name).toBe('CRLF Test');
      expect(parsed.engine).toBe('copilot');
      expect(parsed.safeOutputs).toEqual({ 'add-labels': { allowed: ['bug'] } });
      expect(parsed.extraFrontmatter).toEqual({ 'x-flag': true });
      expect(parsed.body).toBe('# Heading\n\nBody line 1\nBody line 2\n');

      const serialized = serializeAgentic(parsed);
      expect(serialized).not.toContain('\r');
      expect(parseAgentic(serialized)).toEqual(parsed);
    });

    it('handles missing frontmatter gracefully', () => {
      const rawMarkdown = '# Plain Prompt\r\n\r\nNo YAML frontmatter here.';
      const parsed = parseAgentic(rawMarkdown);
      expect(parsed.name).toBeUndefined();
      expect(parsed.engine).toBeUndefined();
      expect(parsed.extraFrontmatter).toBeUndefined();
      expect(parsed.body).toBe('# Plain Prompt\n\nNo YAML frontmatter here.');

      const serialized = serializeAgentic(parsed);
      expect(serialized).toBe('---\n---\n\n# Plain Prompt\n\nNo YAML frontmatter here.');
      expect(parseAgentic(serialized)).toEqual(parsed);
    });

    it('preserves non-object overrides (e.g. string engine or array on) via extraFrontmatter', () => {
      const input = [
        '---',
        'name: Custom Shapes',
        'on:',
        '  - push',
        '  - pull_request',
        'engine:',
        '  id: gemini',
        '  model: gemini-2.5-pro',
        '---',
        '',
        'Prompt body',
      ].join('\n');

      const parsed = parseAgentic(input);
      expect(parsed.extraFrontmatter).toEqual({
        on: ['push', 'pull_request'],
        engine: { id: 'gemini', model: 'gemini-2.5-pro' },
      });

      const reparsed = parseAgentic(serializeAgentic(parsed));
      expect(reparsed).toEqual(parsed);
    });
  });

  describe('parseAwStatusOutput', () => {
    it('parses JSON array output from gh aw status --json', () => {
      const jsonOutput = JSON.stringify([
        {
          name: 'issue-triage',
          file: '.github/workflows/issue-triage.md',
          compiled: true,
          up_to_date: true,
          enabled: true,
          engine: 'copilot',
          lock_file: '.github/workflows/issue-triage.lock.yml',
        },
        {
          slug: 'pr-review',
          compiled: true,
          stale: true,
          enabled: false,
          engine: 'claude',
        },
        {
          workflow: 'daily-digest.md',
          status: 'missing lock',
          engine: 'gemini',
        },
      ]);

      const map = parseAwStatusOutput(jsonOutput);
      expect(map['issue-triage']).toMatchObject({
        compiled: true,
        upToDate: true,
        enabled: true,
        engine: 'copilot',
        lockFile: '.github/workflows/issue-triage.lock.yml',
      });
      expect(map['pr-review']).toMatchObject({
        compiled: true,
        upToDate: false,
        enabled: false,
        engine: 'claude',
      });
      expect(map['daily-digest']).toMatchObject({
        compiled: false,
        engine: 'gemini',
      });
    });

    it('parses JSON object with workflows property or keyed map', () => {
      const wrapped = JSON.stringify({
        workflows: [{ slug: 'triage', compiled: true, upToDate: false, engine: 'codex' }],
      });
      expect(parseAwStatusOutput(wrapped)['triage']).toMatchObject({
        compiled: true,
        upToDate: false,
        engine: 'codex',
      });

      const keyed = JSON.stringify({
        'docs-sync.md': { compiled: false, enabled: true, engine: 'copilot' },
      });
      expect(parseAwStatusOutput(keyed)['docs-sync']).toMatchObject({
        compiled: false,
        enabled: true,
        engine: 'copilot',
      });
    });

    it('parses plain-text table output from gh aw status', () => {
      const textTable = [
        'WORKFLOW          ENGINE   COMPILED   UP-TO-DATE   ENABLED',
        'issue-triage      copilot  yes        yes          true',
        'pr-review         claude   yes        no           false',
        'daily-digest.md   gemini   no         no           true',
      ].join('\n');

      const map = parseAwStatusOutput(textTable);
      expect(map['issue-triage']).toMatchObject({
        compiled: true,
        upToDate: true,
        enabled: true,
        engine: 'copilot',
      });
      expect(map['pr-review']).toMatchObject({
        compiled: true,
        upToDate: false,
        enabled: false,
        engine: 'claude',
      });
      expect(map['daily-digest']).toMatchObject({
        compiled: false,
        upToDate: false,
        enabled: true,
        engine: 'gemini',
      });
    });

    it('parses plain-text symbol status lines from gh aw status', () => {
      const lines = [
        '✓ issue-triage (copilot) - compiled, up-to-date, enabled',
        '✗ pr-review (claude) - not compiled, disabled',
        '! security-scan.md (gemini) - outdated (needs recompile)',
      ].join('\n');

      const map = parseAwStatusOutput(lines);
      expect(map['issue-triage']).toMatchObject({
        compiled: true,
        upToDate: true,
        enabled: true,
        engine: 'copilot',
      });
      expect(map['pr-review']).toMatchObject({
        compiled: false,
        enabled: false,
        engine: 'claude',
      });
      expect(map['security-scan']).toMatchObject({
        compiled: true,
        upToDate: false,
        engine: 'gemini',
      });
    });

    it('returns an empty map for empty output', () => {
      expect(parseAwStatusOutput('')).toEqual({});
      expect(parseAwStatusOutput('   \n  ')).toEqual({});
    });
  });

  describe('AGENTIC_TEMPLATES', () => {
    it('provides at least 2 starter templates that serialize and re-parse cleanly', () => {
      expect(AGENTIC_TEMPLATES.length).toBeGreaterThanOrEqual(2);

      for (const tpl of AGENTIC_TEMPLATES) {
        expect(tpl.id).toBeTruthy();
        expect(tpl.fileName.endsWith('.md')).toBe(true);
        expect(tpl.model.name).toBeTruthy();
        expect(tpl.model.engine).toBeTruthy();
        expect(tpl.model.body.trim().length).toBeGreaterThan(0);

        const serialized = serializeAgentic(tpl.model);
        const reparsed = parseAgentic(serialized);
        expect(reparsed).toEqual(tpl.model);
      }
    });
  });
});
