import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Filter,
  GitFork,
  Minimize2,
  MoreHorizontal,
  Search,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import type { DocFormat, FormatMode, ViewMode } from '../../shared/types';

interface ToolbarProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  format: DocFormat;
  onFormatToggle: (format: DocFormat) => void;
  onFormatAction: (mode: FormatMode) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  matchCount: number;
  activeMatchIndex: number;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  jqOpen: boolean;
  onToggleJq: () => void;
  showingJqResult: boolean;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  viewMode,
  onViewModeChange,
  format,
  onFormatToggle,
  onFormatAction,
  searchQuery,
  onSearchChange,
  searchInputRef,
  matchCount,
  activeMatchIndex,
  onPrevMatch,
  onNextMatch,
  jqOpen,
  onToggleJq,
  showingJqResult,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const runAction = (mode: FormatMode) => {
    setMenuOpen(false);
    onFormatAction(mode);
  };

  return (
    <div className="jv-toolbar">
      <div className="jv-seg" role="group" aria-label="View mode">
        <button
          type="button"
          className={viewMode === 'graph' ? 'active' : ''}
          onClick={() => onViewModeChange('graph')}
          title="Graph View"
        >
          <GitFork size={14} />
          <span className="jv-label">Graph</span>
        </button>
        <button
          type="button"
          className={viewMode === 'table' ? 'active' : ''}
          onClick={() => onViewModeChange('table')}
          title="Table View"
        >
          <Table2 size={14} />
          <span className="jv-label">Table</span>
        </button>
      </div>

      <div className="jv-seg" role="group" aria-label="Document format">
        <button
          type="button"
          className={format === 'json' ? 'active' : ''}
          onClick={() => onFormatToggle('json')}
          title="Parse as JSON"
        >
          JSON
        </button>
        <button
          type="button"
          className={format === 'jsonl' ? 'active' : ''}
          onClick={() => onFormatToggle('jsonl')}
          title="Parse as JSON Lines (JSONL / NDJSON)"
        >
          JSONL
        </button>
      </div>

      <div className="jv-divider" />

      <button
        type="button"
        className="jv-btn"
        onClick={() => onFormatAction('pretty')}
        title={format === 'jsonl' ? 'Normalize JSONL (1 record per line)' : 'Format (Prettify JSON)'}
      >
        <Sparkles size={13} />
        <span className="jv-label">Format</span>
      </button>

      <button
        type="button"
        className="jv-btn"
        onClick={() => onFormatAction('minify')}
        title="Minify JSON / JSONL"
      >
        <Minimize2 size={13} />
        <span className="jv-label">Minify</span>
      </button>

      <div className="jv-menu-wrap" ref={menuRef}>
        <button
          type="button"
          className={`jv-btn ${menuOpen ? 'active' : ''}`}
          onClick={() => setMenuOpen((v) => !v)}
          title="More tools (Sort Keys, Convert JSON / JSONL)"
          aria-expanded={menuOpen}
        >
          <MoreHorizontal size={14} />
        </button>

        {menuOpen && (
          <div className="jv-menu" role="menu">
            <button type="button" className="jv-menu-item" onClick={() => runAction('sortKeys')}>
              <ArrowDownAZ size={13} />
              <span>Sort Keys</span>
            </button>
            <button
              type="button"
              className="jv-menu-item"
              onClick={() => runAction(format === 'jsonl' ? 'toJsonArray' : 'toJsonl')}
            >
              <ArrowLeftRight size={13} />
              <span>{format === 'jsonl' ? 'Convert to JSON Array' : 'Convert to JSONL'}</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        className={`jv-btn ${jqOpen || showingJqResult ? 'active' : ''}`}
        onClick={onToggleJq}
        title="Toggle jq query bar (⌘J / Ctrl+J)"
      >
        <Filter size={13} />
        <span>jq</span>
        {showingJqResult && <span className="jv-dot" title="Viewing jq result" />}
      </button>

      <div className="jv-spacer" />

      <div className="jv-search-wrap">
        <Search size={13} className="jv-search-icon" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onSearchChange('');
              e.currentTarget.blur();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (e.shiftKey) {
                onPrevMatch();
              } else {
                onNextMatch();
              }
            }
          }}
          placeholder="Search ( / )"
          aria-label="Search keys or values"
        />
        {searchQuery && (
          <>
            <span className="jv-search-count">
              {matchCount > 0 ? `${activeMatchIndex + 1}/${matchCount}` : '0'}
            </span>
            <button
              type="button"
              className="jv-icon-btn"
              onClick={onPrevMatch}
              disabled={matchCount === 0}
              title="Previous match (Shift+Enter)"
            >
              <ChevronUp size={12} />
            </button>
            <button
              type="button"
              className="jv-icon-btn"
              onClick={onNextMatch}
              disabled={matchCount === 0}
              title="Next match (Enter)"
            >
              <ChevronDown size={12} />
            </button>
            <button
              type="button"
              className="jv-icon-btn"
              onClick={() => onSearchChange('')}
              title="Clear search"
            >
              <X size={12} />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
