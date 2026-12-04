import { describe, expect, it } from 'vitest';
import { exportTableToCsv } from '../src/shared/csv';
import { buildGraphModel } from '../src/shared/graphModel';
import {
  buildPagedTableModel,
  buildTableModel,
  computeVisibleColumns,
  describeValueType,
  findSmartTableTarget,
  moveColumnToFront,
  reorderColumn,
  resolvePathSegments,
} from '../src/shared/tableModel';

describe('buildGraphModel', () => {
  it('builds non-overlapping nodes and edges for nested JSON', () => {
    const data = {
      service: 'api',
      meta: { version: 2, active: true },
      tags: ['a', 'b'],
    };
    const res = buildGraphModel(data);
    expect(res.nodes.length).toBe(3); // Root, meta, tags
    expect(res.edges.length).toBe(2);

    const root = res.nodes.find((n) => n.id === '$')!;
    const meta = res.nodes.find((n) => n.id === '$.meta')!;
    expect(meta.x).toBeGreaterThan(root.x + root.width);
  });

  it('respects collapsedPaths and searchQuery matching', () => {
    const data = { user: { email: 'alice@example.com' } };
    const collapsed = buildGraphModel(data, { collapsedPaths: new Set(['$']) });
    expect(collapsed.nodes.length).toBe(1);

    const searched = buildGraphModel(data, { searchQuery: 'alice' });
    expect(searched.matchNodeIds).toContain('$.user');
  });
});

describe('buildTableModel', () => {
  it('tabulates JSONL / array of objects with union of keys', () => {
    const records = [
      { id: 1, name: 'A', meta: { role: 'admin' } },
      { id: 2, name: 'B', extra: true },
    ];
    const table = buildTableModel(records, '$', [1, 2]);
    expect(table.kind).toBe('records');
    expect(table.columns).toEqual(['id', 'name', 'meta', 'extra']);
    expect(table.rows[0].indexLabel).toBe('L1');
    expect(table.rows[0].cells.meta.expandable).toBe(true);
    expect(table.rows[0].cells.extra.preview).toBe('—');
  });

  it('resolves nested drill-down path segments', () => {
    const data = [{ user: { name: 'Bob' } }];
    const resolved = resolvePathSegments(data, [0, 'user']);
    expect(resolved.path).toBe('$[0].user');
    expect(resolved.value).toEqual({ name: 'Bob' });
  });

  it('auto-focuses paginated API response data array and extracts sibling scalars', () => {
    const paginated = {
      data: [
        { _version: 'v1', id: '1', name: 'Rule A' },
        { _version: 'v2', id: '2', name: 'Rule B' },
      ],
      page: 1,
      per_page: 10,
      total: 121,
    };
    const target = findSmartTableTarget(paginated);
    expect(target).not.toBeNull();
    expect(target?.path).toBe('$.data');
    expect(target?.segments).toEqual(['data']);
    expect(target?.rowCount).toBe(2);
    expect(target?.siblingScalars.map((s) => s.key)).toEqual(['page', 'per_page', 'total']);
  });

  it('auto-focuses wrapped single-line JSONL / 1-element array ($[0].data)', () => {
    const wrapped = [
      {
        data: [
          { _version: 'v1', id: '1', name: 'Rule A' },
          { _version: 'v2', id: '2', name: 'Rule B' },
        ],
        page: 1,
        total: 121,
      },
    ];
    const target = findSmartTableTarget(wrapped);
    expect(target).not.toBeNull();
    expect(target?.path).toBe('$[0].data');
    expect(target?.segments).toEqual([0, 'data']);
  });

  it('keeps root when root is already a multi-row object array or plain config', () => {
    expect(
      findSmartTableTarget([
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
      ]),
    ).toBeNull();
    expect(
      findSmartTableTarget({ host: 'localhost', port: 8080, tags: ['a', 'b'] }),
    ).toBeNull();
  });

  it('handles 10,000-row lazy paged table quickly with filter and sort', () => {
    const big = Array.from({ length: 10_000 }, (_, i) => ({
      id: i,
      level: i % 50 === 0 ? 'error' : 'info',
      msg: `event-${i}`,
    }));

    const start = Date.now();
    const res = buildPagedTableModel(big, '$', {
      searchQuery: 'error',
      sortCol: 'id',
      sortDir: 'desc',
      page: 0,
      pageSize: 50,
    });
    const elapsed = Date.now() - start;

    expect(res.totalFilteredRows).toBe(200);
    expect(res.rows).toHaveLength(50);
    expect(res.rows[0].cells.id.value).toBe(9950);
    expect(elapsed).toBeLessThan(250);
  });

  it('reorders, pins to front, and hides table columns cleanly', () => {
    const cols = ['_version', 'created_at', 'name', 'id'];
    const pinned = moveColumnToFront(cols, 'name');
    expect(pinned).toEqual(['name', '_version', 'created_at', 'id']);

    const reordered = reorderColumn(pinned, 'id', '_version');
    expect(reordered).toEqual(['name', 'id', '_version', 'created_at']);

    const visible = computeVisibleColumns(
      [...cols, 'extra'],
      reordered,
      new Set(['_version']),
    );
    expect(visible).toEqual(['name', 'id', 'created_at', 'extra']);
  });

  it('exports table to RFC 4180 CSV respecting column order, hidden columns, and escaping', () => {
    const rows = [
      { id: 1, name: 'Hello, "World"', note: 'line1\nline2', tags: ['a', 'b'], _version: 'v1' },
      { id: 2, name: 'Plain', note: null, tags: [], _version: 'v2' },
    ];
    const csv = exportTableToCsv(rows, '$', {
      columnOrder: ['name', 'id', 'note', 'tags', '_version'],
      hiddenColumns: new Set(['_version']),
      sortCol: 'id',
      sortDir: 'desc',
    });
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('name,id,note,tags');
    expect(lines[1]).toBe('Plain,2,,[]');
    expect(csv).toContain('"Hello, ""World""",1,"line1\nline2","a, b"');
  });

  it('renders primitive arrays as inline chips and summarizes nested object arrays', () => {
    const rows = [
      {
        os_types: ['macos'],
        tags: ['policy:all', 'ownerSpaceId:default', 'tier:1', 'extra'],
        entries: [{ field: 'file.hash.sha256', operator: 'included' }],
      },
    ];
    const res = buildPagedTableModel(rows, '$', { searchQuery: 'macos' });
    expect(res.totalFilteredRows).toBe(1);
    expect(res.rows[0].cells.os_types.inlineChips).toEqual(['macos']);
    expect(res.rows[0].cells.tags.inlineChips).toEqual([
      'policy:all',
      'ownerSpaceId:default',
      'tier:1',
    ]);
    expect(res.rows[0].cells.tags.extraChipCount).toBe(1);
    expect(res.rows[0].cells.entries.preview).toBe('[1] file.hash.sha256');
    // In records mode, typeLabel is skipped lazily to keep large tables & CSV fast
    expect(res.rows[0].cells.os_types.typeLabel).toBeUndefined();

    // In object drill-down view, pure-English type labels are populated
    const objView = buildTableModel(rows[0], '$[0]');
    expect(objView.columns).toEqual(['Key', 'Value']);
    const osRow = objView.rows.find((r) => r.cells.Key.value === 'os_types')!;
    const entriesRow = objView.rows.find((r) => r.cells.Key.value === 'entries')!;
    expect(osRow.cells.Value.typeLabel).toBe('string array');
    expect(entriesRow.cells.Value.typeLabel).toBe('object array');
  });

  it('never produces [object Object] in CSV for mixed arrays longer than 20 items', () => {
    const mixed = [...Array.from({ length: 22 }, (_, i) => `item-${i}`), { nested: true }];
    const csv = exportTableToCsv([{ id: 1, mixed }], '$');
    expect(csv).not.toContain('[object Object]');
    expect(csv).toContain('{""nested"":true}]"');
  });

  it('exports 10,000-row table to CSV quickly without type-probing overhead', () => {
    const big = Array.from({ length: 10_000 }, (_, i) => ({
      id: i,
      payload: `{"k":${i}}`,
      tags: ['a', 'b'],
    }));
    const start = Date.now();
    const csv = exportTableToCsv(big, '$');
    const elapsed = Date.now() - start;
    expect(csv.split('\r\n')).toHaveLength(10_001);
    expect(elapsed).toBeLessThan(600);
  });

  it('produces pure-English type labels for all JSON container shapes', () => {
    expect(describeValueType('hello')).toBe('string');
    expect(describeValueType('{"a":1}')).toBe('json string');
    expect(describeValueType(42)).toBe('number');
    expect(describeValueType(true)).toBe('boolean');
    expect(describeValueType(null)).toBe('null');
    expect(describeValueType([])).toBe('array');
    expect(describeValueType(['a', 1])).toBe('array');
    expect(describeValueType(['linux', 'macos'])).toBe('string array');
    expect(describeValueType([1, 2])).toBe('number array');
    expect(describeValueType([true, false])).toBe('boolean array');
    expect(describeValueType([{ a: 1 }, { a: 2 }])).toBe('object array');
    expect(describeValueType([[1], [2]])).toBe('nested array');
    expect(describeValueType({ id: 1, name: 'x' })).toBe('object');
    expect(describeValueType({ us: { ip: '1.1.1.1' }, eu: { ip: '2.2.2.2' } })).toBe('object map');
    expect(describeValueType({ allow: ['a'], deny: ['b'] })).toBe('array map');
  });
});
