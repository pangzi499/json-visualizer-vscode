import React, { useEffect, useRef } from 'react';
import { Copy, ExternalLink, Play, RotateCcw } from 'lucide-react';
import type { DocFormat, JqEngineUsed } from '../../shared/types';

export interface JqState {
  running: boolean;
  hasResult: boolean;
  ok: boolean;
  output: string;
  outputFormat: DocFormat;
  engine?: JqEngineUsed;
  durationMs?: number;
  error?: string;
}

interface JqBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  slurp: boolean;
  onSlurpChange: (s: boolean) => void;
  format: DocFormat;
  jqState: JqState;
  showingResult: boolean;
  onToggleShowResult: (show: boolean) => void;
  onRun: () => void;
  onClear: () => void;
  onCopyOutput: () => void;
  onOpenOutputInEditor: () => void;
  focusTrigger: number;
}

const PRESETS: { label: string; query: string }[] = [
  { label: 'Presets…', query: '' },
  { label: 'Identity (.)', query: '.' },
  { label: 'Keys (keys)', query: 'keys' },
  { label: 'Length (length)', query: 'length' },
  { label: 'First 10 (.[0:10])', query: '.[0:10]' },
  { label: 'Flatten array (.[] )', query: '.[]' },
  { label: 'Select non-null (select(. != null))', query: 'select(. != null)' },
  { label: 'Map keys (map(keys))', query: 'map(keys)' },
];

export const JqBar: React.FC<JqBarProps> = ({
  query,
  onQueryChange,
  slurp,
  onSlurpChange,
  format,
  jqState,
  showingResult,
  onToggleShowResult,
  onRun,
  onClear,
  onCopyOutput,
  onOpenOutputInEditor,
  focusTrigger,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusTrigger > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [focusTrigger]);

  return (
    <div className="jv-jqbar">
      <div className="jv-jq-input-wrap">
        <span className="jv-jq-prefix">jq</span>
        <input
          ref={inputRef}
          type="text"
          className="jv-jq-input"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onRun();
            }
          }}
          placeholder={
            format === 'jsonl'
              ? 'e.g. select(.level == "error") or enable -s for map(...)'
              : 'e.g. .items[] | select(.active == true)'
          }
          aria-label="jq filter expression"
        />
      </div>

      <select
        className="jv-select"
        value=""
        onChange={(e) => {
          if (e.target.value) {
            onQueryChange(e.target.value);
          }
        }}
        aria-label="jq presets"
      >
        {PRESETS.map((p) => (
          <option key={p.label} value={p.query}>
            {p.label}
          </option>
        ))}
      </select>

      <label
        className="jv-checkbox"
        title="Slurp (-s): read all JSONL lines into a single JSON array before running jq"
      >
        <input
          type="checkbox"
          checked={slurp}
          onChange={(e) => onSlurpChange(e.target.checked)}
        />
        Slurp (-s)
      </label>

      <button
        type="button"
        className="jv-btn primary"
        onClick={onRun}
        disabled={jqState.running}
      >
        <Play size={13} />
        {jqState.running ? 'Running…' : 'Run'}
      </button>

      {jqState.hasResult && (
        <>
          <button
            type="button"
            className={`jv-btn ${showingResult ? 'active' : ''}`}
            onClick={() => onToggleShowResult(!showingResult)}
            title="Switch between jq result and original document"
          >
            {showingResult ? 'Viewing Result' : 'Viewing Original'}
          </button>

          {jqState.ok && (
            <>
              <button
                type="button"
                className="jv-btn"
                onClick={onCopyOutput}
                title="Copy jq output"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                className="jv-btn"
                onClick={onOpenOutputInEditor}
                title="Open jq output in a new VS Code editor tab"
              >
                <ExternalLink size={13} />
                Open Tab
              </button>
            </>
          )}

          <button
            type="button"
            className="jv-btn"
            onClick={onClear}
            title="Reset jq result"
          >
            <RotateCcw size={13} />
          </button>
        </>
      )}

      {jqState.hasResult && (
        <div className={`jv-jq-status ${jqState.ok ? 'ok' : 'error'}`}>
          {jqState.ok ? (
            <>
              <span>
                Engine: <strong>{jqState.engine === 'cli' ? 'jq CLI' : 'jq WASM'}</strong>
              </span>
              <span>· {jqState.durationMs ?? 0}ms</span>
              <span>· Output: {jqState.outputFormat.toUpperCase()}</span>
            </>
          ) : (
            <span>jq error ({jqState.engine ?? 'jq'}): {jqState.error}</span>
          )}
        </div>
      )}
    </div>
  );
};
