import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { detectFormat } from '../shared/parser';
import type { DocFormat, JqEngineSetting, JqEngineUsed } from '../shared/types';

export interface JqRunOptions {
  input: string;
  query: string;
  format: DocFormat;
  slurp?: boolean;
  engine?: JqEngineSetting;
  jqPath?: string;
  timeoutMs?: number;
}

export interface JqRunResult {
  ok: boolean;
  output: string;
  format: DocFormat;
  engine: JqEngineUsed;
  durationMs: number;
  error?: string;
}

interface JqWebApi {
  raw(jsonString: string, filter: string, flags?: string[]): Promise<string> | string;
}

let cachedWasmJq: Promise<JqWebApi> | null = null;
let resolvedCliCache: Map<string, string | null> = new Map();

export function resetJqCaches(): void {
  resolvedCliCache = new Map();
}

export function getJqCandidatePaths(
  configuredPath: string,
  platform: NodeJS.Platform = process.platform,
): string[] {
  const trimmed = configuredPath.trim() || 'jq';
  // If user configured an explicit non-default path, respect it strictly
  if (trimmed !== 'jq') {
    return [trimmed];
  }

  const home = os.homedir();
  const candidates: string[] = ['jq'];

  if (platform === 'darwin') {
    candidates.push(
      '/opt/homebrew/bin/jq', // Homebrew (Apple Silicon)
      '/usr/local/bin/jq', // Homebrew (Intel) & official installer
      '/opt/local/bin/jq', // MacPorts
      '/usr/bin/jq', // macOS system jq (Sequoia+)
      path.join(home, '.local', 'bin', 'jq'),
    );
  } else if (platform === 'linux') {
    candidates.push(
      '/usr/bin/jq',
      '/usr/local/bin/jq',
      '/snap/bin/jq',
      path.join(home, '.local', 'bin', 'jq'),
    );
  } else if (platform === 'win32') {
    candidates.push(
      'jq.exe',
      path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'jq.exe'),
      path.join(home, 'scoop', 'shims', 'jq.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\jq.exe',
    );
  }

  return Array.from(new Set(candidates.filter(Boolean)));
}

async function probeJqBinary(binPath: string): Promise<boolean> {
  // Fast existence check for absolute paths to avoid spawning missing binaries
  if (path.isAbsolute(binPath) && !fs.existsSync(binPath)) {
    return false;
  }
  return new Promise<boolean>((resolve) => {
    try {
      const proc = spawn(binPath, ['--version'], { stdio: 'ignore' });
      proc.on('error', () => resolve(false));
      proc.on('close', (code) => resolve(code === 0));
    } catch {
      resolve(false);
    }
  });
}

async function resolveCliBinary(configuredPath: string): Promise<string | null> {
  const key = configuredPath.trim() || 'jq';
  if (resolvedCliCache.has(key)) {
    return resolvedCliCache.get(key)!;
  }

  const candidates = getJqCandidatePaths(key);
  for (const candidate of candidates) {
    if (await probeJqBinary(candidate)) {
      resolvedCliCache.set(key, candidate);
      return candidate;
    }
  }

  resolvedCliCache.set(key, null);
  return null;
}

function runViaCli(
  input: string,
  query: string,
  jqPath: string,
  slurp: boolean,
  compact: boolean,
  timeoutMs: number,
): Promise<{ ok: boolean; output: string; error?: string }> {
  return new Promise((resolve) => {
    const args: string[] = [];
    if (slurp) args.push('-s');
    if (compact) args.push('-c');
    args.push('--', query);

    const proc = spawn(jqPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill('SIGKILL');
        resolve({
          ok: false,
          output: '',
          error: `jq timed out after ${timeoutMs}ms`,
        });
      }
    }, timeoutMs);

    proc.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    proc.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, output: '', error: err.message });
      }
    });

    proc.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        const out = Buffer.concat(stdoutChunks).toString('utf8').trim();
        const err = Buffer.concat(stderrChunks).toString('utf8').trim();
        if (code === 0) {
          resolve({ ok: true, output: out });
        } else {
          resolve({
            ok: false,
            output: '',
            error: err || `jq exited with code ${code}`,
          });
        }
      }
    });

    proc.stdin.on('error', () => {
      // Ignore EPIPE when jq exits early on syntax error
    });
    proc.stdin.end(input, 'utf8');
  });
}

async function loadWasmJq(): Promise<JqWebApi> {
  if (!cachedWasmJq) {
    cachedWasmJq = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('jq-web');
      const resolved = await (mod?.default ?? mod);
      if (resolved && typeof resolved.raw === 'function') {
        return resolved as JqWebApi;
      }
      if (resolved?.promised && typeof resolved.promised.raw === 'function') {
        return resolved.promised as JqWebApi;
      }
      throw new Error('Failed to initialize bundled jq-web WASM module');
    })();
  }
  return cachedWasmJq;
}

async function runViaWasm(
  input: string,
  query: string,
  slurp: boolean,
  compact: boolean,
): Promise<{ ok: boolean; output: string; error?: string }> {
  try {
    const jq = await loadWasmJq();
    const flags: string[] = [];
    if (slurp) flags.push('-s');
    if (compact) flags.push('-c');
    const out = await jq.raw(input, query, flags);
    return { ok: true, output: String(out ?? '').trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, output: '', error: msg };
  }
}

function inferOutputFormat(output: string, fallback: DocFormat): DocFormat {
  const trimmed = output.trim();
  if (!trimmed) return fallback;
  try {
    JSON.parse(trimmed);
    return 'json';
  } catch {
    return detectFormat(trimmed);
  }
}

export async function runJqQuery(options: JqRunOptions): Promise<JqRunResult> {
  const start = Date.now();
  const query = options.query.trim() || '.';
  const enginePref: JqEngineSetting = options.engine ?? 'auto';
  const jqPath = options.jqPath?.trim() || 'jq';
  const slurp = Boolean(options.slurp);
  const compact = options.format === 'jsonl' && !slurp;
  const timeoutMs = options.timeoutMs ?? 15_000;

  let resolvedBin: string | null = null;
  if (enginePref === 'cli') {
    resolvedBin = (await resolveCliBinary(jqPath)) ?? jqPath;
  } else if (enginePref === 'auto') {
    resolvedBin = await resolveCliBinary(jqPath);
  }

  if (resolvedBin) {
    const res = await runViaCli(options.input, query, resolvedBin, slurp, compact, timeoutMs);
    if (!res.ok && enginePref === 'auto' && res.error?.includes('ENOENT')) {
      resolvedCliCache.set(jqPath, null);
      const wasmRes = await runViaWasm(options.input, query, slurp, compact);
      return {
        ok: wasmRes.ok,
        output: wasmRes.output,
        format: inferOutputFormat(wasmRes.output, options.format),
        engine: 'wasm',
        durationMs: Date.now() - start,
        error: wasmRes.error,
      };
    }
    return {
      ok: res.ok,
      output: res.output,
      format: inferOutputFormat(res.output, options.format),
      engine: 'cli',
      durationMs: Date.now() - start,
      error: res.error,
    };
  }

  const wasmRes = await runViaWasm(options.input, query, slurp, compact);
  return {
    ok: wasmRes.ok,
    output: wasmRes.output,
    format: inferOutputFormat(wasmRes.output, options.format),
    engine: 'wasm',
    durationMs: Date.now() - start,
    error: wasmRes.error,
  };
}
