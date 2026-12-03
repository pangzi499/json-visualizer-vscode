import type { DocFormat, FormatMode } from './types';

export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort((a, b) =>
      a.localeCompare(b),
    );
    for (const k of keys) {
      sorted[k] = sortKeysDeep((value as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return value;
}

export function formatJsonText(
  text: string,
  format: DocFormat,
  mode: FormatMode,
  indentSize = 2,
): string {
  if (format === 'json') {
    const parsed = JSON.parse(text);
    switch (mode) {
      case 'pretty':
        return JSON.stringify(parsed, null, indentSize);
      case 'minify':
        return JSON.stringify(parsed);
      case 'sortKeys':
        return JSON.stringify(sortKeysDeep(parsed), null, indentSize);
      case 'toJsonl': {
        if (Array.isArray(parsed)) {
          return parsed.map((item) => JSON.stringify(item)).join('\n');
        }
        return JSON.stringify(parsed);
      }
      case 'toJsonArray': {
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        return JSON.stringify(arr, null, indentSize);
      }
    }
  }

  // JSONL mode
  const lines = text.split(/\r?\n/);
  const parsedRecords: unknown[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    try {
      parsedRecords.push(JSON.parse(trimmed));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Invalid JSON on line ${i + 1}: ${msg}`);
    }
  }

  switch (mode) {
    case 'pretty':
    case 'minify':
      // Canonical JSONL is strictly one compact JSON value per line
      return parsedRecords.map((rec) => JSON.stringify(rec)).join('\n');
    case 'sortKeys':
      return parsedRecords.map((rec) => JSON.stringify(sortKeysDeep(rec))).join('\n');
    case 'toJsonArray':
      return JSON.stringify(parsedRecords, null, indentSize);
    case 'toJsonl':
      return parsedRecords.map((rec) => JSON.stringify(rec)).join('\n');
  }
}
