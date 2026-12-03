import { describe, expect, it } from 'vitest';
import { getJqCandidatePaths, resetJqCaches, runJqQuery } from '../src/extension/jqService';

describe('runJqQuery', () => {
  const sampleJson = JSON.stringify({
    items: [
      { name: 'alpha', score: 10 },
      { name: 'beta', score: 25 },
    ],
  });

  const sampleJsonl = '{"level":"info","id":1}\n{"level":"error","id":2}\n{"level":"error","id":3}';

  it('executes jq via native CLI on JSON', async () => {
    const res = await runJqQuery({
      input: sampleJson,
      query: '.items | map(select(.score > 15) | .name)',
      format: 'json',
      engine: 'cli',
    });
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('cli');
    expect(JSON.parse(res.output)).toEqual(['beta']);
  });

  it('executes jq via bundled WASM fallback on JSON and JSONL', async () => {
    const res = await runJqQuery({
      input: sampleJson,
      query: '.items | length',
      format: 'json',
      engine: 'wasm',
    });
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('wasm');
    expect(JSON.parse(res.output)).toBe(2);

    const jsonlRes = await runJqQuery({
      input: sampleJsonl,
      query: 'map(select(.level == "error") | .id)',
      format: 'jsonl',
      slurp: true,
      engine: 'wasm',
    });
    expect(jsonlRes.ok).toBe(true);
    expect(jsonlRes.engine).toBe('wasm');
    expect(JSON.parse(jsonlRes.output)).toEqual([2, 3]);
  });

  it('auto-falls back to WASM when CLI binary is missing', async () => {
    resetJqCaches();
    const res = await runJqQuery({
      input: sampleJson,
      query: '.items[0].name',
      format: 'json',
      engine: 'auto',
      jqPath: 'nonexistent-jq-binary-xyz',
    });
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('wasm');
    expect(JSON.parse(res.output)).toBe('alpha');
  });

  it('includes Homebrew and official macOS install paths when jqPath is default', () => {
    const macPaths = getJqCandidatePaths('jq', 'darwin');
    expect(macPaths).toContain('/opt/homebrew/bin/jq');
    expect(macPaths).toContain('/usr/local/bin/jq');
    expect(macPaths).toContain('/usr/bin/jq');
    expect(getJqCandidatePaths('/custom/jq', 'darwin')).toEqual(['/custom/jq']);
  });
});
