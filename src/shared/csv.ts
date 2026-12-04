import {
  buildPagedTableModel,
  computeVisibleColumns,
  formatPathSegment,
  isPrimitiveArray,
  type PagedTableOptions,
} from './tableModel';

function escapeCsvField(raw: string): string {
  if (raw.includes('"') || raw.includes(',') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function serializeCsvCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (isPrimitiveArray(value)) {
    return value.map((v) => (v === null ? '' : String(v))).join(', ');
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export interface CsvExportOptions {
  jsonlLines?: number[];
  searchQuery?: string;
  sortCol?: string | null;
  sortDir?: 'asc' | 'desc' | null;
  columnOrder?: string[];
  hiddenColumns?: ReadonlySet<string>;
}

/**
 * Converts the currently viewed table (respecting active filter, sort, column order,
 * and hidden columns across all rows) into an RFC 4180 CSV string.
 */
export function exportTableToCsv(
  value: unknown,
  basePath = '$',
  options: CsvExportOptions = {},
): string {
  const {
    jsonlLines,
    searchQuery,
    sortCol,
    sortDir,
    columnOrder = [],
    hiddenColumns = new Set<string>(),
  } = options;

  // Fetch all filtered & sorted rows in one pass
  const pagedOpts: PagedTableOptions = {
    jsonlLines,
    searchQuery,
    sortCol,
    sortDir,
    page: 0,
    pageSize: Number.MAX_SAFE_INTEGER,
  };
  const model = buildPagedTableModel(value, basePath, pagedOpts);
  const visibleColumns = computeVisibleColumns(model.columns, columnOrder, hiddenColumns);

  if (visibleColumns.length === 0) {
    return '';
  }

  const lines: string[] = [];
  lines.push(visibleColumns.map(escapeCsvField).join(','));

  for (const row of model.rows) {
    const fields = visibleColumns.map((col) => {
      const cell = row.cells[col];
      return escapeCsvField(serializeCsvCellValue(cell?.value));
    });
    lines.push(fields.join(','));
  }

  return lines.join('\r\n');
}

// Re-export helper reference to satisfy tree-shaking clarity if needed
export { formatPathSegment };
