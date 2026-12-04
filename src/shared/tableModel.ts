import { formatPathSegment } from './parser';
import { formatPrimitivePreview, getJsonType, type JsonValueType } from './graphModel';

export { formatPathSegment };

export interface TableCell {
  key: string;
  path: string;
  value: unknown;
  type: JsonValueType;
  /** Pure-English human-readable subtype badge (e.g. "string array", "object array", "json string") */
  typeLabel?: string;
  preview: string;
  expandable: boolean;
  drillSegment?: string | number;
  /** Non-empty primitive arrays rendered directly as inline tag chips */
  inlineChips?: string[];
  extraChipCount?: number;
}

export interface TableRow {
  rowKey: string;
  indexLabel: string;
  path: string;
  lineNumber?: number;
  cells: Record<string, TableCell>;
}

export interface TableModel {
  kind: 'records' | 'object' | 'primitives' | 'scalar';
  columns: string[];
  rows: TableRow[];
  totalRows: number;
}

export interface PagedTableOptions {
  jsonlLines?: number[];
  searchQuery?: string;
  sortCol?: string | null;
  sortDir?: 'asc' | 'desc' | null;
  page?: number;
  pageSize?: number;
}

export interface PagedTableResult {
  kind: 'records' | 'object' | 'primitives' | 'scalar';
  columns: string[];
  rows: TableRow[];
  totalFilteredRows: number;
}

export interface TableCandidate {
  segments: (string | number)[];
  path: string;
  rowCount: number;
  columnCount: number;
  score: number;
  siblingScalars: { key: string; preview: string }[];
}

export function resolvePathSegments(
  root: unknown,
  segments: (string | number)[],
): { value: unknown; path: string } {
  let current: unknown = root;
  let path = '$';
  for (const seg of segments) {
    path = formatPathSegment(path, seg);
    if (current !== null && typeof current === 'object') {
      current = (current as Record<string | number, unknown>)[seg];
    } else {
      current = undefined;
      break;
    }
  }
  return { value: current, path };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isExpandable(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  if (isPlainObject(v)) return Object.keys(v).length > 0;
  return false;
}

const MAX_INLINE_CHIPS = 3;
const SUMMARY_KEYS = ['field', 'name', 'title', 'type', 'id', 'key', 'label'];
const MAX_JSON_STRING_PROBE_LEN = 50_000;

function isEmbeddedJsonString(str: string): boolean {
  if (str.length < 2 || str.length > MAX_JSON_STRING_PROBE_LEN) return false;
  const trimmed = str.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      return parsed !== null && typeof parsed === 'object';
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Computes a clean pure-English type label for UI badges:
 * - string / number / boolean / null / json string
 * - string array / number array / boolean array / object array / nested array / array
 * - object / object map / array map
 */
export function describeValueType(value: unknown): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string') {
    return isEmbeddedJsonString(value as string) ? 'json string' : 'string';
  }
  if (t === 'number' || t === 'boolean') return t;

  if (Array.isArray(value)) {
    if (value.length === 0) return 'array';
    const sampleLen = Math.min(value.length, 30);
    let firstKind: JsonValueType | null = null;
    for (let i = 0; i < sampleLen; i++) {
      const k = getJsonType(value[i]);
      if (firstKind === null) {
        firstKind = k;
      } else if (k !== firstKind) {
        return 'array';
      }
    }
    switch (firstKind) {
      case 'string':
        return 'string array';
      case 'number':
        return 'number array';
      case 'boolean':
        return 'boolean array';
      case 'object':
        return 'object array';
      case 'array':
        return 'nested array';
      default:
        return 'array';
    }
  }

  if (isPlainObject(value)) {
    const vals = Object.values(value);
    if (vals.length >= 2) {
      const sampleLen = Math.min(vals.length, 30);
      let allObjects = true;
      let allArrays = true;
      for (let i = 0; i < sampleLen; i++) {
        if (!isPlainObject(vals[i])) allObjects = false;
        if (!Array.isArray(vals[i])) allArrays = false;
        if (!allObjects && !allArrays) break;
      }
      if (allObjects) return 'object map';
      if (allArrays) return 'array map';
    }
    return 'object';
  }

  return 'object';
}

export function isPrimitiveArray(v: unknown): v is (string | number | boolean | null)[] {
  if (!Array.isArray(v) || v.length === 0) return false;
  for (let i = 0; i < v.length; i++) {
    const item = v[i];
    if (item !== null && typeof item === 'object') return false;
  }
  return true;
}

function formatObjectArraySummary(arr: unknown[]): string | null {
  if (arr.length === 0 || !isPlainObject(arr[0])) return null;
  const first = arr[0];
  for (const k of SUMMARY_KEYS) {
    const val = first[k];
    if (typeof val === 'string' && val.trim().length > 0) {
      const clipped = val.length > 26 ? `${val.slice(0, 26)}…` : val;
      return clipped;
    }
  }
  return null;
}

function buildCellDisplay(
  key: string,
  path: string,
  cellVal: unknown,
  drillSegment?: string | number,
  includeTypeLabel = false,
): TableCell {
  const type = getJsonType(cellVal);
  const typeLabel = includeTypeLabel ? describeValueType(cellVal) : undefined;

  if (isPrimitiveArray(cellVal)) {
    const chips = cellVal.slice(0, MAX_INLINE_CHIPS).map((item) =>
      item === null ? 'null' : String(item),
    );
    const extraChipCount = Math.max(0, cellVal.length - MAX_INLINE_CHIPS);
    const joined = cellVal
      .slice(0, 12)
      .map((item) => (item === null ? 'null' : String(item)))
      .join(', ');
    return {
      key,
      path,
      value: cellVal,
      type,
      typeLabel,
      preview: joined.length > 100 ? `${joined.slice(0, 100)}…` : joined,
      expandable: true,
      drillSegment,
      inlineChips: chips,
      extraChipCount,
    };
  }

  let preview = formatPrimitivePreview(cellVal, 80);
  if (Array.isArray(cellVal) && cellVal.length > 0) {
    const summary = formatObjectArraySummary(cellVal);
    if (summary) {
      preview = `[${cellVal.length}] ${summary}`;
    }
  }

  return {
    key,
    path,
    value: cellVal,
    type,
    typeLabel,
    preview,
    expandable: isExpandable(cellVal),
    drillSegment,
  };
}

function collectSiblingScalars(
  parent: unknown,
  excludeKey: string | number | undefined,
): { key: string; preview: string }[] {
  if (!isPlainObject(parent)) return [];
  const scalars: { key: string; preview: string }[] = [];
  for (const [k, v] of Object.entries(parent)) {
    if (k === excludeKey) continue;
    if (v === null || typeof v !== 'object') {
      scalars.push({ key: k, preview: formatPrimitivePreview(v, 32) });
    }
    if (scalars.length >= 6) break;
  }
  return scalars;
}

function measureObjectArray(arr: unknown[]): { rowCount: number; columnCount: number } | null {
  if (arr.length === 0) return null;
  const colSet = new Set<string>();
  let objectRows = 0;
  const sampleLimit = Math.min(arr.length, 50);
  for (let i = 0; i < sampleLimit; i++) {
    const item = arr[i];
    if (isPlainObject(item)) {
      objectRows++;
      for (const k of Object.keys(item)) {
        colSet.add(k);
      }
    }
  }
  if (objectRows === 0 || colSet.size === 0) return null;
  // Require majority of sampled items to be objects
  if (objectRows / sampleLimit < 0.5) return null;
  return { rowCount: arr.length, columnCount: colSet.size };
}

/**
 * Scans a JSON structure (up to maxDepth) to find arrays of objects that represent
 * real tabular datasets (e.g. `$.data`, `$[0].data`, `$.hits.hits`).
 */
export function listTableCandidates(root: unknown, maxDepth = 4): TableCandidate[] {
  const candidates: TableCandidate[] = [];

  function visit(
    node: unknown,
    segments: (string | number)[],
    path: string,
    parent: unknown,
    depth: number,
  ): void {
    if (depth > maxDepth || node === null || typeof node !== 'object') {
      return;
    }

    if (Array.isArray(node)) {
      const measured = measureObjectArray(node);
      if (measured) {
        const lastKey = segments[segments.length - 1];
        // Prefer multi-row tables; slightly penalize depth so shallower tables win ties
        const multiRowBonus = measured.rowCount >= 2 ? 2 : 0.6;
        const score =
          (measured.rowCount * Math.max(1, measured.columnCount) * multiRowBonus) /
          (1 + depth * 0.25);

        candidates.push({
          segments,
          path,
          rowCount: measured.rowCount,
          columnCount: measured.columnCount,
          score,
          siblingScalars: collectSiblingScalars(parent, lastKey),
        });
      }

      // If this is a 1-element wrapper array (e.g. single-line JSONL API response `[{ data: [...], page: 1 }]`),
      // inspect its element to see if the real table is nested inside.
      if (node.length === 1 && isPlainObject(node[0])) {
        visit(node[0], [...segments, 0], formatPathSegment(path, 0), node, depth + 1);
      }
      return;
    }

    // Plain object: inspect child containers
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (v !== null && typeof v === 'object') {
        visit(v, [...segments, k], formatPathSegment(path, k), node, depth + 1);
      }
    }
  }

  visit(root, [], '$', null, 0);

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

/**
 * Picks the best default table path for a JSON/JSONL document.
 * - Keeps root `$` if root is already a multi-row object array.
 * - Auto-focuses nested data arrays (e.g. `$.data`, `$[0].data`, `$.hits.hits`) when
 *   root is a wrapper object or a single-item wrapper array.
 */
export function findSmartTableTarget(root: unknown): TableCandidate | null {
  // If root is already a multi-row array of objects (e.g. normal JSONL or list API), stay at root
  if (Array.isArray(root) && root.length >= 2 && measureObjectArray(root)) {
    return null;
  }

  const candidates = listTableCandidates(root);
  const nested = candidates.filter((c) => c.segments.length > 0);
  if (nested.length === 0) {
    return null;
  }

  const best = nested[0];
  // Auto-focus if it has >= 2 rows, OR 1 row with >= 2 columns
  if (best.rowCount >= 2 || best.columnCount >= 2) {
    return best;
  }
  return null;
}

export function buildTableModel(
  value: unknown,
  basePath = '$',
  jsonlLines?: number[],
): TableModel {
  // Case 1: Array
  if (Array.isArray(value)) {
    const objectCount = value.filter((item) => isPlainObject(item)).length;
    const isRecordTable = value.length > 0 && objectCount > 0;

    if (isRecordTable) {
      const colSet = new Set<string>();
      for (const item of value) {
        if (isPlainObject(item)) {
          for (const k of Object.keys(item)) {
            colSet.add(k);
          }
        } else {
          colSet.add('(value)');
        }
      }
      const columns = Array.from(colSet);
      const rows: TableRow[] = value.map((item, idx) => {
        const rowPath = formatPathSegment(basePath, idx);
        const cells: Record<string, TableCell> = {};
        if (isPlainObject(item)) {
          for (const col of columns) {
            if (Object.prototype.hasOwnProperty.call(item, col)) {
              const cellVal = item[col];
              cells[col] = buildCellDisplay(
                col,
                formatPathSegment(rowPath, col),
                cellVal,
                col,
              );
            } else {
              cells[col] = {
                key: col,
                path: rowPath,
                value: undefined,
                type: 'null',
                preview: '—',
                expandable: false,
              };
            }
          }
        } else {
          cells['(value)'] = {
            key: '(value)',
            path: rowPath,
            value: item,
            type: getJsonType(item),
            preview: formatPrimitivePreview(item, 80),
            expandable: isExpandable(item),
          };
        }
        return {
          rowKey: rowPath,
          indexLabel: jsonlLines && basePath === '$' ? `L${jsonlLines[idx] ?? idx + 1}` : String(idx),
          path: rowPath,
          lineNumber: jsonlLines && basePath === '$' ? jsonlLines[idx] : undefined,
          cells,
        };
      });

      return {
        kind: 'records',
        columns,
        rows,
        totalRows: rows.length,
      };
    }

    // Array of primitives / nested arrays
    const rows: TableRow[] = value.map((item, idx) => {
      const rowPath = formatPathSegment(basePath, idx);
      return {
        rowKey: rowPath,
        indexLabel: jsonlLines && basePath === '$' ? `L${jsonlLines[idx] ?? idx + 1}` : String(idx),
        path: rowPath,
        lineNumber: jsonlLines && basePath === '$' ? jsonlLines[idx] : undefined,
        cells: {
          Value: buildCellDisplay('Value', rowPath, item, idx, true),
        },
      };
    });

    return {
      kind: 'primitives',
      columns: ['Value'],
      rows,
      totalRows: rows.length,
    };
  }

  // Case 2: Plain Object
  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    const rows: TableRow[] = entries.map(([k, v], idx) => {
      const propPath = formatPathSegment(basePath, k);
      return {
        rowKey: propPath,
        indexLabel: String(idx + 1),
        path: propPath,
        cells: {
          Key: {
            key: 'Key',
            path: propPath,
            value: k,
            type: 'string',
            preview: k,
            expandable: false,
          },
          Value: buildCellDisplay('Value', propPath, v, k, true),
        },
      };
    });

    return {
      kind: 'object',
      columns: ['Key', 'Value'],
      rows,
      totalRows: rows.length,
    };
  }

  // Case 3: Scalar primitive
  return {
    kind: 'scalar',
    columns: ['Value'],
    rows: [
      {
        rowKey: basePath,
        indexLabel: '1',
        path: basePath,
        cells: {
          Value: buildCellDisplay('Value', basePath, value, undefined, true),
        },
      },
    ],
    totalRows: 1,
  };
}

const MAX_COLUMN_SCAN_ROWS = 500;

function normalizeSortableValue(v: unknown): unknown {
  if (isPrimitiveArray(v)) {
    return v.map((x) => (x === null ? '' : String(x))).join(', ');
  }
  return v;
}

function compareRawValues(va: unknown, vb: unknown, dir: number): number {
  const a = normalizeSortableValue(va);
  const b = normalizeSortableValue(vb);
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') {
    return (a - b) * dir;
  }
  return String(a).localeCompare(String(b)) * dir;
}

function rawItemMatchesQuery(item: unknown, columns: string[], indexLabel: string, q: string): boolean {
  if (indexLabel.toLowerCase().includes(q)) return true;
  if (isPlainObject(item)) {
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      if (col.toLowerCase().includes(q)) return true;
      const val = item[col];
      if (val === undefined) continue;
      if (isPrimitiveArray(val)) {
        if (val.some((x) => String(x).toLowerCase().includes(q))) return true;
      } else if (formatPrimitivePreview(val, 80).toLowerCase().includes(q)) {
        return true;
      }
    }
    return false;
  }
  return formatPrimitivePreview(item, 80).toLowerCase().includes(q);
}

/**
 * High-performance paged table builder: filters & sorts on raw items first and only
 * constructs TableRow / TableCell objects for the currently visible page.
 */
export function buildPagedTableModel(
  value: unknown,
  basePath = '$',
  options: PagedTableOptions = {},
): PagedTableResult {
  const { jsonlLines, sortCol, sortDir, page = 0, pageSize = 50 } = options;
  const q = (options.searchQuery ?? '').trim().toLowerCase();

  if (Array.isArray(value) && value.length > 0) {
    const sampleLimit = Math.min(value.length, MAX_COLUMN_SCAN_ROWS);
    let objectCount = 0;
    const colSet = new Set<string>();
    for (let i = 0; i < sampleLimit; i++) {
      const item = value[i];
      if (isPlainObject(item)) {
        objectCount++;
        for (const k of Object.keys(item)) {
          colSet.add(k);
        }
      } else {
        colSet.add('(value)');
      }
    }

    if (objectCount > 0) {
      const columns = Array.from(colSet);
      let indices: number[] = [];

      if (q) {
        for (let i = 0; i < value.length; i++) {
          const idxLabel =
            jsonlLines && basePath === '$' ? `L${jsonlLines[i] ?? i + 1}` : String(i);
          if (rawItemMatchesQuery(value[i], columns, idxLabel, q)) {
            indices.push(i);
          }
        }
      } else {
        indices = Array.from({ length: value.length }, (_, i) => i);
      }

      if (sortCol && sortDir) {
        const dir = sortDir === 'asc' ? 1 : -1;
        indices.sort((ia, ib) => {
          const a = value[ia];
          const b = value[ib];
          const va = isPlainObject(a) ? a[sortCol] : sortCol === '(value)' ? a : undefined;
          const vb = isPlainObject(b) ? b[sortCol] : sortCol === '(value)' ? b : undefined;
          return compareRawValues(va, vb, dir);
        });
      }

      const totalFilteredRows = indices.length;
      const start = page * pageSize;
      const pageIndices = indices.slice(start, start + pageSize);

      const rows: TableRow[] = pageIndices.map((idx) => {
        const item = value[idx];
        const rowPath = formatPathSegment(basePath, idx);
        const cells: Record<string, TableCell> = {};
        if (isPlainObject(item)) {
          for (const col of columns) {
            if (Object.prototype.hasOwnProperty.call(item, col)) {
              const cellVal = item[col];
              cells[col] = buildCellDisplay(
                col,
                formatPathSegment(rowPath, col),
                cellVal,
                col,
              );
            } else {
              cells[col] = {
                key: col,
                path: rowPath,
                value: undefined,
                type: 'null',
                preview: '—',
                expandable: false,
              };
            }
          }
        } else {
          cells['(value)'] = {
            key: '(value)',
            path: rowPath,
            value: item,
            type: getJsonType(item),
            preview: formatPrimitivePreview(item, 80),
            expandable: isExpandable(item),
          };
        }
        return {
          rowKey: rowPath,
          indexLabel:
            jsonlLines && basePath === '$' ? `L${jsonlLines[idx] ?? idx + 1}` : String(idx),
          path: rowPath,
          lineNumber: jsonlLines && basePath === '$' ? jsonlLines[idx] : undefined,
          cells,
        };
      });

      return {
        kind: 'records',
        columns,
        rows,
        totalFilteredRows,
      };
    }
  }

  // Fallback for plain objects, primitive arrays, and scalars (typically small)
  const full = buildTableModel(value, basePath, jsonlLines);
  let rows = full.rows;
  if (q) {
    rows = rows.filter((row) => {
      if (row.indexLabel.toLowerCase().includes(q)) return true;
      return full.columns.some((col) => {
        const cell = row.cells[col];
        return cell ? col.toLowerCase().includes(q) || cell.preview.toLowerCase().includes(q) : false;
      });
    });
  }
  if (sortCol && sortDir) {
    const dir = sortDir === 'asc' ? 1 : -1;
    rows = [...rows].sort((a, b) =>
      compareRawValues(a.cells[sortCol]?.value, b.cells[sortCol]?.value, dir),
    );
  }
  const start = page * pageSize;
  return {
    kind: full.kind,
    columns: full.columns,
    rows: rows.slice(start, start + pageSize),
    totalFilteredRows: rows.length,
  };
}

/**
 * Merges user-defined column order with discovered columns and excludes hidden columns.
 */
export function computeOrderedColumns(
  allColumns: string[],
  columnOrder: string[],
): string[] {
  if (columnOrder.length === 0) return allColumns;
  const available = new Set(allColumns);
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const col of columnOrder) {
    if (available.has(col) && !seen.has(col)) {
      ordered.push(col);
      seen.add(col);
    }
  }
  for (const col of allColumns) {
    if (!seen.has(col)) {
      ordered.push(col);
      seen.add(col);
    }
  }
  return ordered;
}

export function computeVisibleColumns(
  allColumns: string[],
  columnOrder: string[],
  hiddenColumns: ReadonlySet<string>,
): string[] {
  const ordered = computeOrderedColumns(allColumns, columnOrder);
  if (hiddenColumns.size === 0) return ordered;
  return ordered.filter((col) => !hiddenColumns.has(col));
}

export function reorderColumn(
  columns: string[],
  fromCol: string,
  toCol: string,
): string[] {
  if (fromCol === toCol) return columns;
  const fromIdx = columns.indexOf(fromCol);
  const toIdx = columns.indexOf(toCol);
  if (fromIdx === -1 || toIdx === -1) return columns;
  const next = [...columns];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveColumnToFront(columns: string[], col: string): string[] {
  const idx = columns.indexOf(col);
  if (idx <= 0) return columns;
  const next = [...columns];
  const [moved] = next.splice(idx, 1);
  next.unshift(moved);
  return next;
}
