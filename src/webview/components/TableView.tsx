import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftToLine,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  CornerDownRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { exportTableToCsv } from '../../shared/csv';
import {
  buildPagedTableModel,
  computeOrderedColumns,
  computeVisibleColumns,
  findSmartTableTarget,
  listTableCandidates,
  moveColumnToFront,
  reorderColumn,
  resolvePathSegments,
} from '../../shared/tableModel';

interface TableViewProps {
  data: unknown;
  jsonlLines?: number[];
  searchQuery: string;
  fileName?: string;
  onSelectPath: (path: string, value?: unknown) => void;
  onCopyValue?: (value: unknown) => void;
  onCopyCsv?: (csv: string) => void;
  onOpenCsvInEditor?: (csv: string) => void;
  onSaveCsv?: (csv: string, defaultFileName: string) => void;
}

type SortDir = 'asc' | 'desc' | null;

interface HeaderContextMenu {
  x: number;
  y: number;
  col: string;
}

const PAGE_SIZES = [50, 100, 200];

export const TableView: React.FC<TableViewProps> = ({
  data,
  jsonlLines,
  searchQuery,
  fileName,
  onSelectPath,
  onCopyValue,
  onCopyCsv,
  onOpenCsvInEditor,
  onSaveCsv,
}) => {
  const smartTarget = useMemo(() => findSmartTableTarget(data), [data]);
  const tableCandidates = useMemo(() => listTableCandidates(data), [data]);

  const [drillSegments, setDrillSegments] = useState<(string | number)[]>(
    () => smartTarget?.segments ?? [],
  );
  const [autoFocused, setAutoFocused] = useState<boolean>(() => Boolean(smartTarget));
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);

  // Column order & visibility
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() => new Set());
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [csvMenuOpen, setCsvMenuOpen] = useState(false);
  const [colSearch, setColSearch] = useState('');
  const [headerCtxMenu, setHeaderCtxMenu] = useState<HeaderContextMenu | null>(null);
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const colMenuRef = useRef<HTMLDivElement>(null);
  const csvMenuRef = useRef<HTMLDivElement>(null);
  const ctxMenuRef = useRef<HTMLDivElement>(null);

  // Auto-focus the best tabular node when root data changes
  useEffect(() => {
    setDrillSegments(smartTarget?.segments ?? []);
    setAutoFocused(Boolean(smartTarget));
    setSortCol(null);
    setSortDir(null);
    setPage(0);
  }, [data, smartTarget]);

  const resolved = useMemo(
    () => resolvePathSegments(data, drillSegments),
    [data, drillSegments],
  );

  // Reset column customizations when navigating to a different sub-table path
  useEffect(() => {
    setColumnOrder([]);
    setHiddenColumns(new Set());
    setHeaderCtxMenu(null);
    setColMenuOpen(false);
  }, [resolved.path]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!colMenuOpen && !csvMenuOpen && !headerCtxMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (colMenuOpen && colMenuRef.current && !colMenuRef.current.contains(target)) {
        setColMenuOpen(false);
      }
      if (csvMenuOpen && csvMenuRef.current && !csvMenuRef.current.contains(target)) {
        setCsvMenuOpen(false);
      }
      if (headerCtxMenu && ctxMenuRef.current && !ctxMenuRef.current.contains(target)) {
        setHeaderCtxMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setColMenuOpen(false);
        setCsvMenuOpen(false);
        setHeaderCtxMenu(null);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [colMenuOpen, csvMenuOpen, headerCtxMenu]);

  useEffect(() => {
    setPage(0);
  }, [searchQuery, drillSegments, pageSize]);

  const model = useMemo(
    () =>
      buildPagedTableModel(resolved.value, resolved.path, {
        jsonlLines: drillSegments.length === 0 ? jsonlLines : undefined,
        searchQuery,
        sortCol,
        sortDir,
        page,
        pageSize,
      }),
    [
      resolved.value,
      resolved.path,
      drillSegments.length,
      jsonlLines,
      searchQuery,
      sortCol,
      sortDir,
      page,
      pageSize,
    ],
  );

  const orderedColumns = useMemo(
    () => computeOrderedColumns(model.columns, columnOrder),
    [model.columns, columnOrder],
  );

  const visibleColumns = useMemo(
    () => computeVisibleColumns(model.columns, columnOrder, hiddenColumns),
    [model.columns, columnOrder, hiddenColumns],
  );

  const hiddenCount = orderedColumns.length - visibleColumns.length;
  const isCustomColumnState = hiddenCount > 0 || columnOrder.length > 0;

  const filteredPopoverColumns = useMemo(() => {
    const q = colSearch.trim().toLowerCase();
    if (!q) return orderedColumns;
    return orderedColumns.filter((c) => c.toLowerCase().includes(q));
  }, [orderedColumns, colSearch]);

  const totalPages = Math.max(1, Math.ceil(model.totalFilteredRows / pageSize));
  const pagedRows = model.rows;

  const handleSort = (col: string) => {
    if (sortCol !== col) {
      setSortCol(col);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
      setSortDir(null);
    }
  };

  const handleToggleColumn = (col: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(col)) {
        next.delete(col);
      } else {
        next.add(col);
      }
      return next;
    });
  };

  const handleHideColumn = (col: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      next.add(col);
      return next;
    });
  };

  const handleShowAllColumns = () => {
    setHiddenColumns(new Set());
  };

  const handleResetColumns = () => {
    setColumnOrder([]);
    setHiddenColumns(new Set());
  };

  const handleMoveToFront = (col: string) => {
    setColumnOrder(moveColumnToFront(orderedColumns, col));
  };

  const handleDropColumn = (targetCol: string) => {
    if (dragCol && dragCol !== targetCol) {
      setColumnOrder(reorderColumn(orderedColumns, dragCol, targetCol));
    }
    setDragCol(null);
    setDragOverCol(null);
  };

  const handleHeaderContextMenu = (e: React.MouseEvent, col: string) => {
    e.preventDefault();
    const menuWidth = 200;
    const menuHeight = 148;
    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuWidth - 8));
    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - menuHeight - 8));
    setHeaderCtxMenu({ x, y, col });
  };

  const buildCurrentCsv = () =>
    exportTableToCsv(resolved.value, resolved.path, {
      jsonlLines: drillSegments.length === 0 ? jsonlLines : undefined,
      searchQuery,
      sortCol,
      sortDir,
      columnOrder,
      hiddenColumns,
    });

  const getDefaultCsvFileName = () => {
    const base = (fileName || 'export').replace(/\.(json|jsonl|ndjson|jsonc)$/i, '');
    return `${base}.csv`;
  };

  const handleDrill = (rowIndex: number, col: string, drillSegment?: string | number) => {
    setAutoFocused(false);
    if (model.kind === 'records') {
      setDrillSegments((prev) => [...prev, rowIndex, col]);
    } else if (drillSegment !== undefined) {
      setDrillSegments((prev) => [...prev, drillSegment]);
    }
  };

  const activeCandidate = useMemo(
    () => tableCandidates.find((c) => c.path === resolved.path),
    [tableCandidates, resolved.path],
  );

  return (
    <div className="jv-table-wrap">
      <div className="jv-table-bar">
        <div className="jv-breadcrumbs">
          <button
            type="button"
            className={`jv-crumb ${drillSegments.length === 0 ? 'current' : ''}`}
            onClick={() => {
              setAutoFocused(false);
              setDrillSegments([]);
            }}
          >
            $ (Root)
          </button>
          {drillSegments.map((seg, idx) => {
            const isLast = idx === drillSegments.length - 1;
            const label = typeof seg === 'number' ? `[${seg}]` : seg;
            return (
              <React.Fragment key={`${idx}-${label}`}>
                <ChevronRight size={12} style={{ color: 'var(--jv-muted)' }} />
                <button
                  type="button"
                  className={`jv-crumb ${isLast ? 'current' : ''}`}
                  onClick={() => {
                    if (!isLast) {
                      setAutoFocused(false);
                      setDrillSegments(drillSegments.slice(0, idx + 1));
                    }
                  }}
                >
                  {label}
                </button>
              </React.Fragment>
            );
          })}
          {autoFocused && smartTarget && (
            <span
              className="jv-smart-badge"
              title="Automatically focused on the main tabular dataset. Click $ (Root) to view the outer wrapper."
            >
              <Sparkles size={11} />
              Smart
            </span>
          )}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {tableCandidates.length > 1 && (
            <select
              className="jv-select"
              value={resolved.path}
              onChange={(e) => {
                const chosen = tableCandidates.find((c) => c.path === e.target.value);
                if (chosen) {
                  setAutoFocused(false);
                  setDrillSegments(chosen.segments);
                }
              }}
              aria-label="Jump to detected table"
              title="Jump to detected table in document"
            >
              {tableCandidates.map((c) => (
                <option key={c.path} value={c.path}>
                  {c.path} ({c.rowCount}×{c.columnCount})
                </option>
              ))}
            </select>
          )}

          {orderedColumns.length > 1 && (
            <div className="jv-menu-wrap" ref={colMenuRef}>
              <button
                type="button"
                className={`jv-btn ${colMenuOpen || isCustomColumnState ? 'active' : ''}`}
                onClick={() => setColMenuOpen((v) => !v)}
                title="Reorder or hide columns (you can also drag or right-click table headers)"
              >
                <Columns3 size={13} />
                <span className="jv-label">
                  {hiddenCount > 0
                    ? `Columns (${visibleColumns.length}/${orderedColumns.length})`
                    : 'Columns'}
                </span>
              </button>

              {colMenuOpen && (
                <div className="jv-col-popover">
                  <div className="jv-col-popover-head">
                    <input
                      type="text"
                      className="jv-col-search"
                      value={colSearch}
                      onChange={(e) => setColSearch(e.target.value)}
                      placeholder="Filter columns…"
                      aria-label="Filter columns"
                    />
                    <div className="jv-col-actions">
                      <button
                        type="button"
                        className="jv-btn"
                        disabled={hiddenCount === 0}
                        onClick={handleShowAllColumns}
                      >
                        Show All
                      </button>
                      <button
                        type="button"
                        className="jv-btn"
                        disabled={!isCustomColumnState}
                        onClick={handleResetColumns}
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="jv-col-list">
                    {filteredPopoverColumns.map((col) => {
                      const isVisible = !hiddenColumns.has(col);
                      return (
                        <div
                          key={col}
                          className={`jv-col-item ${dragOverCol === col ? 'drag-over' : ''}`}
                          draggable
                          onDragStart={() => setDragCol(col)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverCol !== col) setDragOverCol(col);
                          }}
                          onDragLeave={() => {
                            if (dragOverCol === col) setDragOverCol(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleDropColumn(col);
                          }}
                          onDragEnd={() => {
                            setDragCol(null);
                            setDragOverCol(null);
                          }}
                        >
                          <GripVertical size={12} className="jv-col-grip" />
                          <label className="jv-col-check">
                            <input
                              type="checkbox"
                              checked={isVisible}
                              onChange={() => handleToggleColumn(col)}
                            />
                            <span title={col}>{col}</span>
                          </label>
                          <button
                            type="button"
                            className="jv-icon-btn"
                            onClick={() => handleMoveToFront(col)}
                            title={`Move "${col}" to first column`}
                          >
                            <ArrowLeftToLine size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="jv-menu-wrap" ref={csvMenuRef}>
            <button
              type="button"
              className={`jv-btn ${csvMenuOpen ? 'active' : ''}`}
              disabled={visibleColumns.length === 0 || model.totalFilteredRows === 0}
              onClick={() => setCsvMenuOpen((v) => !v)}
              title="Export current table (visible columns, order, filter & sort) to CSV"
            >
              <Download size={13} />
              <span className="jv-label">CSV</span>
            </button>

            {csvMenuOpen && (
              <div className="jv-menu" style={{ left: 'auto', right: 0 }} role="menu">
                <button
                  type="button"
                  className="jv-menu-item"
                  onClick={() => {
                    setCsvMenuOpen(false);
                    onSaveCsv?.(buildCurrentCsv(), getDefaultCsvFileName());
                  }}
                >
                  <Download size={13} />
                  <span>Save as .csv</span>
                </button>
                <button
                  type="button"
                  className="jv-menu-item"
                  onClick={() => {
                    setCsvMenuOpen(false);
                    onOpenCsvInEditor?.(buildCurrentCsv());
                  }}
                >
                  <ExternalLink size={13} />
                  <span>Open CSV in Tab</span>
                </button>
                <button
                  type="button"
                  className="jv-menu-item"
                  onClick={() => {
                    setCsvMenuOpen(false);
                    onCopyCsv?.(buildCurrentCsv());
                  }}
                >
                  <Copy size={13} />
                  <span>Copy CSV</span>
                </button>
              </div>
            )}
          </div>

          <span className="jv-meta-pill">
            {model.totalFilteredRows} rows · {visibleColumns.length} cols
          </span>

          <select
            className="jv-select"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            aria-label="Rows per page"
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s} / page
              </option>
            ))}
          </select>

          <button
            type="button"
            className="jv-btn"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            title="Previous page"
          >
            <ChevronLeft size={13} />
          </button>
          <span className="jv-meta-pill">
            {page + 1} / {totalPages}
          </span>
          <button
            type="button"
            className="jv-btn"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            title="Next page"
          >
            <ChevronRight size={13} />
          </button>
        </div>
      </div>

      {activeCandidate && activeCandidate.siblingScalars.length > 0 && (
        <div className="jv-context-bar">
          <span className="jv-context-label">Context:</span>
          {activeCandidate.siblingScalars.map((item) => (
            <span key={item.key} className="jv-context-item">
              <span className="jv-row-key">{item.key}</span>: {item.preview}
            </span>
          ))}
        </div>
      )}

      <div className="jv-table-scroll">
        {visibleColumns.length === 0 ? (
          <div className="jv-empty">
            <div>All columns are hidden.</div>
            <button type="button" className="jv-btn primary" onClick={handleShowAllColumns}>
              Show All Columns
            </button>
          </div>
        ) : pagedRows.length === 0 ? (
          <div className="jv-empty">No matching rows.</div>
        ) : (
          <table className="jv-table">
            <thead>
              <tr>
                <th className="idx-col">
                  {jsonlLines && drillSegments.length === 0 ? 'Line' : '#'}
                </th>
                {visibleColumns.map((col) => (
                  <th
                    key={col}
                    draggable
                    className={dragOverCol === col ? 'jv-th-drag-over' : ''}
                    onClick={() => handleSort(col)}
                    onContextMenu={(e) => handleHeaderContextMenu(e, col)}
                    onDragStart={() => setDragCol(col)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverCol !== col) setDragOverCol(col);
                    }}
                    onDragLeave={() => {
                      if (dragOverCol === col) setDragOverCol(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropColumn(col);
                    }}
                    onDragEnd={() => {
                      setDragCol(null);
                      setDragOverCol(null);
                    }}
                    title={`Click to sort · Drag to reorder · Right-click for column options`}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {col}
                      {sortCol === col && sortDir === 'asc' && <ArrowUp size={12} />}
                      {sortCol === col && sortDir === 'desc' && <ArrowDown size={12} />}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pagedRows.map((row) => {
                const matchIdx = row.path.match(/\[(\d+)\]$/);
                const numericRowIdx = matchIdx ? Number(matchIdx[1]) : 0;
                return (
                  <tr key={row.rowKey}>
                    <td
                      className="idx-col"
                      onClick={() => onSelectPath(row.path)}
                      title={`Jump to ${row.path}`}
                    >
                      {row.indexLabel}
                    </td>
                    {visibleColumns.map((col) => {
                      const cell = row.cells[col];
                      if (!cell) {
                        return <td key={col}>—</td>;
                      }
                      return (
                        <td
                          key={col}
                          onClick={() => onSelectPath(cell.path, cell.value)}
                          onDoubleClick={() => {
                            if (onCopyValue && cell.value !== undefined) {
                              onCopyValue(cell.value);
                            }
                          }}
                          title={`${cell.path}\n${cell.preview}\n(Double-click to copy)`}
                        >
                          {cell.expandable ? (
                            <button
                              type="button"
                              className="jv-expand-pill"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectPath(cell.path, cell.value);
                                handleDrill(numericRowIdx, col, cell.drillSegment);
                              }}
                              title={`Inspect ${cell.path}`}
                            >
                              <CornerDownRight size={11} />
                              {cell.preview}
                            </button>
                          ) : (
                            <span className={`jv-type-${cell.type}`}>{cell.preview}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {headerCtxMenu && (
        <div
          ref={ctxMenuRef}
          className="jv-ctx-menu"
          style={{ left: headerCtxMenu.x, top: headerCtxMenu.y }}
          role="menu"
        >
          <button
            type="button"
            className="jv-menu-item"
            onClick={() => {
              handleHideColumn(headerCtxMenu.col);
              setHeaderCtxMenu(null);
            }}
          >
            <EyeOff size={13} />
            <span>Hide &ldquo;{headerCtxMenu.col}&rdquo;</span>
          </button>
          <button
            type="button"
            className="jv-menu-item"
            onClick={() => {
              handleMoveToFront(headerCtxMenu.col);
              setHeaderCtxMenu(null);
            }}
          >
            <ArrowLeftToLine size={13} />
            <span>Move to Front</span>
          </button>
          <div className="jv-menu-sep" />
          <button
            type="button"
            className="jv-menu-item"
            disabled={hiddenCount === 0}
            onClick={() => {
              handleShowAllColumns();
              setHeaderCtxMenu(null);
            }}
          >
            <Eye size={13} />
            <span>Show All Columns</span>
          </button>
          <button
            type="button"
            className="jv-menu-item"
            disabled={!isCustomColumnState}
            onClick={() => {
              handleResetColumns();
              setHeaderCtxMenu(null);
            }}
          >
            <RotateCcw size={13} />
            <span>Reset Columns</span>
          </button>
        </div>
      )}
    </div>
  );
};
