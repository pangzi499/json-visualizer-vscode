import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { parseDocument } from '../shared/parser';
import type {
  DocFormat,
  ExtToWebviewMessage,
  FormatMode,
  ViewMode,
} from '../shared/types';
import { GraphView } from './components/GraphView';
import { JqBar, type JqState } from './components/JqBar';
import { TableView } from './components/TableView';
import { Toolbar } from './components/Toolbar';
import { getVsCodeApi } from './vscodeApi';

const INITIAL_JQ_STATE: JqState = {
  running: false,
  hasResult: false,
  ok: false,
  output: '',
  outputFormat: 'json',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function serializeValueForCopy(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export const App: React.FC = () => {
  const vscode = useMemo(() => getVsCodeApi(), []);
  const [fileName, setFileName] = useState<string>('');
  const [rawText, setRawText] = useState<string>('');
  const [format, setFormat] = useState<DocFormat>('json');
  const [userPinnedFormat, setUserPinnedFormat] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('graph');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedPath, setSelectedPath] = useState<string>('$');
  const [selectedValue, setSelectedValue] = useState<unknown>(undefined);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Graph search match navigation
  const [matchNodeIds, setMatchNodeIds] = useState<string[]>([]);
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(0);

  // jq state (collapsed by default to maximize canvas space)
  const [jqOpen, setJqOpen] = useState<boolean>(false);
  const [jqQuery, setJqQuery] = useState<string>('.');
  const [jqSlurp, setJqSlurp] = useState<boolean>(false);
  const [jqState, setJqState] = useState<JqState>(INITIAL_JQ_STATE);
  const [showingJqResult, setShowingJqResult] = useState<boolean>(false);
  const [jqFocusTrigger, setJqFocusTrigger] = useState<number>(0);
  const jqRequestIdRef = useRef<number>(0);

  // Toast
  const [toast, setToast] = useState<{ level: 'info' | 'error'; message: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback((level: 'info' | 'error', message: string) => {
    setToast({ level, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  // Keyboard shortcuts: Cmd/Ctrl+J for jq, '/' for search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setJqOpen((prev) => {
          const next = !prev;
          if (next) setJqFocusTrigger((n) => n + 1);
          return next;
        });
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (!isTyping && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent<ExtToWebviewMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      switch (msg.type) {
        case 'documentUpdate': {
          setFileName(msg.fileName);
          setRawText(msg.text);
          setViewMode((prev) => prev || msg.defaultView);
          if (!userPinnedFormat) {
            setFormat(msg.detectedFormat);
          }
          if (msg.focusJq) {
            setJqOpen(true);
            setJqFocusTrigger((n) => n + 1);
          }
          break;
        }
        case 'jqResult': {
          if (msg.requestId !== jqRequestIdRef.current) return;
          setJqState({
            running: false,
            hasResult: true,
            ok: msg.ok,
            output: msg.output,
            outputFormat: msg.format,
            engine: msg.engine,
            durationMs: msg.durationMs,
            error: msg.error,
          });
          if (msg.ok) {
            setShowingJqResult(true);
          }
          break;
        }
        case 'toast': {
          showToast(msg.level, msg.message);
          break;
        }
      }
    };

    window.addEventListener('message', onMessage);
    vscode.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  }, [vscode, userPinnedFormat, showToast]);

  const activeText = showingJqResult && jqState.ok ? jqState.output : rawText;
  const activeFormat: DocFormat =
    showingJqResult && jqState.ok ? jqState.outputFormat : format;

  const parsed = useMemo(
    () => parseDocument(activeText, activeFormat),
    [activeText, activeFormat],
  );

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [matchNodeIds]);

  const handleFormatToggle = useCallback((nextFormat: DocFormat) => {
    setUserPinnedFormat(true);
    setFormat(nextFormat);
    setShowingJqResult(false);
  }, []);

  const handleFormatAction = useCallback(
    (mode: FormatMode) => {
      vscode.postMessage({ type: 'formatDocument', format, mode });
      if (mode === 'toJsonArray') {
        setFormat('json');
        setUserPinnedFormat(true);
      } else if (mode === 'toJsonl') {
        setFormat('jsonl');
        setUserPinnedFormat(true);
      }
    },
    [vscode, format],
  );

  const handleSelectPath = useCallback(
    (path: string, value?: unknown) => {
      setSelectedPath(path);
      setSelectedValue(value);
      if (!showingJqResult) {
        const loc = parsed.locations[path];
        if (loc) {
          vscode.postMessage({ type: 'revealLocation', location: loc });
        }
      }
    },
    [showingJqResult, parsed.locations, vscode],
  );

  const handleCopyText = useCallback(
    (text: string) => {
      vscode.postMessage({ type: 'copyToClipboard', text });
    },
    [vscode],
  );

  const handleToggleJq = useCallback(() => {
    setJqOpen((prev) => {
      const next = !prev;
      if (next) setJqFocusTrigger((n) => n + 1);
      return next;
    });
  }, []);

  const handleRunJq = useCallback(() => {
    const reqId = ++jqRequestIdRef.current;
    setJqState((prev) => ({ ...prev, running: true }));
    vscode.postMessage({
      type: 'runJq',
      requestId: reqId,
      query: jqQuery,
      format,
      slurp: jqSlurp,
    });
  }, [vscode, jqQuery, format, jqSlurp]);

  const handleClearJq = useCallback(() => {
    setJqState(INITIAL_JQ_STATE);
    setShowingJqResult(false);
  }, []);

  const activeMatchNodeId =
    matchNodeIds.length > 0 ? matchNodeIds[activeMatchIndex % matchNodeIds.length] : undefined;

  const hasRenderableData =
    parsed.valid || (parsed.format === 'jsonl' && parsed.recordCount > 0);

  return (
    <div className="jv-app">
      <Toolbar
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        format={activeFormat}
        onFormatToggle={handleFormatToggle}
        onFormatAction={handleFormatAction}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        matchCount={matchNodeIds.length}
        activeMatchIndex={activeMatchIndex}
        onPrevMatch={() =>
          setActiveMatchIndex((i) =>
            matchNodeIds.length ? (i - 1 + matchNodeIds.length) % matchNodeIds.length : 0,
          )
        }
        onNextMatch={() =>
          setActiveMatchIndex((i) =>
            matchNodeIds.length ? (i + 1) % matchNodeIds.length : 0,
          )
        }
        jqOpen={jqOpen}
        onToggleJq={handleToggleJq}
        showingJqResult={showingJqResult}
      />

      {jqOpen && (
        <JqBar
          query={jqQuery}
          onQueryChange={setJqQuery}
          slurp={jqSlurp}
          onSlurpChange={setJqSlurp}
          format={format}
          jqState={jqState}
          showingResult={showingJqResult}
          onToggleShowResult={setShowingJqResult}
          onRun={handleRunJq}
          onClear={handleClearJq}
          onCopyOutput={() => handleCopyText(jqState.output)}
          onOpenOutputInEditor={() =>
            vscode.postMessage({
              type: 'openInNewEditor',
              content: jqState.output,
              language: jqState.outputFormat,
            })
          }
          focusTrigger={jqFocusTrigger}
        />
      )}

      {parsed.errors.length > 0 && (
        <div className="jv-error-banner">
          {parsed.errors.slice(0, 5).map((e, i) => (
            <div key={i}>
              Line {e.line}
              {e.column ? `:${e.column}` : ''} — {e.message}
            </div>
          ))}
          {parsed.errors.length > 5 && (
            <div>…and {parsed.errors.length - 5} more parse errors</div>
          )}
        </div>
      )}

      <div className="jv-main">
        {!hasRenderableData ? (
          <div className="jv-empty">
            <div>
              {rawText.trim()
                ? 'Unable to parse document. Check syntax errors above or switch JSON / JSONL.'
                : 'Open a JSON or JSONL file to visualize it.'}
            </div>
          </div>
        ) : viewMode === 'graph' ? (
          <GraphView
            data={parsed.data}
            jsonlLines={parsed.jsonlLines}
            searchQuery={deferredSearchQuery}
            selectedPath={selectedPath}
            onSelectPath={handleSelectPath}
            onMatchNodesChange={setMatchNodeIds}
            activeMatchNodeId={activeMatchNodeId}
          />
        ) : (
          <TableView
            data={parsed.data}
            jsonlLines={parsed.jsonlLines}
            searchQuery={deferredSearchQuery}
            fileName={fileName}
            onSelectPath={handleSelectPath}
            onCopyValue={(val) => handleCopyText(serializeValueForCopy(val))}
            onCopyCsv={(csv) => handleCopyText(csv)}
            onOpenCsvInEditor={(csv) =>
              vscode.postMessage({ type: 'openInNewEditor', content: csv, language: 'csv' })
            }
            onSaveCsv={(csv, defaultFileName) =>
              vscode.postMessage({
                type: 'saveFile',
                content: csv,
                defaultFileName,
                addUtf8Bom: true,
              })
            }
          />
        )}
      </div>

      <div className="jv-statusbar">
        <div className="jv-status-left">
          <span className="jv-path-display" title={selectedPath}>
            {selectedPath}
          </span>
          <button
            type="button"
            className="jv-icon-btn"
            onClick={() => handleCopyText(selectedPath)}
            title="Copy JSONPath"
          >
            <Copy size={11} />
          </button>
          {selectedValue !== undefined && (
            <button
              type="button"
              className="jv-status-copy"
              onClick={() => handleCopyText(serializeValueForCopy(selectedValue))}
              title="Copy selected value"
            >
              Copy Value
            </button>
          )}
        </div>
        <div className="jv-status-right">
          <span>
            {activeFormat === 'jsonl' ? `${parsed.recordCount} lines` : `${parsed.recordCount} items`}
          </span>
          <span>·</span>
          <span>{formatBytes(parsed.byteSize)}</span>
          <span className="jv-status-file" title={fileName}>
            · {fileName}
            {showingJqResult ? ' (jq)' : ''}
          </span>
        </div>
      </div>

      {toast && <div className={`jv-toast ${toast.level}`}>{toast.message}</div>}
    </div>
  );
};
