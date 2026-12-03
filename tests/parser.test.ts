import { describe, expect, it } from 'vitest';
import { formatJsonText } from '../src/shared/formatter';
import { detectFormat, parseDocument } from '../src/shared/parser';

describe('detectFormat', () => {
  it('detects jsonl by file extension', () => {
    expect(detectFormat('{"a":1}', 'logs.jsonl')).toBe('jsonl');
    expect(detectFormat('{"a":1}', 'events.ndjson')).toBe('jsonl');
  });

  it('detects jsonl by content when multiple JSON lines exist', () => {
    const content = '{"id":1}\n{"id":2}\n{"id":3}';
    expect(detectFormat(content, 'data.txt')).toBe('jsonl');
  });

  it('detects standard JSON objects and arrays', () => {
    expect(detectFormat('{\n  "a": [1, 2, 3]\n}', 'config.json')).toBe('json');
    expect(detectFormat('[1, 2, 3]')).toBe('json');
  });
});

describe('parseDocument', () => {
  it('parses JSON and records accurate 1-based source locations', () => {
    const src = '{\n  "user": {\n    "name": "Alice",\n    "age": 30\n  }\n}';
    const res = parseDocument(src, 'json');
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.locations['$.user']?.startLine).toBe(2);
    expect(res.locations['$.user.name']?.startLine).toBe(3);
    expect(res.locations['$.user.age']?.startLine).toBe(4);
  });

  it('parses JSONL with resilient line-level error recovery', () => {
    const src = '{"id": 1, "ok": true}\nnot valid json\n{"id": 3, "ok": false}\n';
    const res = parseDocument(src, 'jsonl');
    expect(res.valid).toBe(false);
    expect(res.recordCount).toBe(2);
    expect(res.jsonlLines).toEqual([1, 3]);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].line).toBe(2);
    expect(res.locations['$[0].id']?.startLine).toBe(1);
    expect(res.locations['$[1].id']?.startLine).toBe(3);
  });
});

describe('formatJsonText', () => {
  it('formats, minifies, sorts keys, and converts JSON <-> JSONL', () => {
    const raw = '{"b":1,"a":{"d":4,"c":3}}';
    expect(formatJsonText(raw, 'json', 'pretty', 2)).toContain('\n  "b": 1');
    expect(formatJsonText('{\n "a": 1 \n}', 'json', 'minify')).toBe('{"a":1}');

    const sorted = JSON.parse(formatJsonText(raw, 'json', 'sortKeys', 2));
    expect(Object.keys(sorted)).toEqual(['a', 'b']);
    expect(Object.keys(sorted.a)).toEqual(['c', 'd']);

    const jsonl = formatJsonText('[{"id":1},{"id":2}]', 'json', 'toJsonl');
    expect(jsonl).toBe('{"id":1}\n{"id":2}');

    const backToJson = formatJsonText(jsonl, 'jsonl', 'toJsonArray', 2);
    expect(JSON.parse(backToJson)).toEqual([{ id: 1 }, { id: 2 }]);
  });
});
