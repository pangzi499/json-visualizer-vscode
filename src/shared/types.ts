export type DocFormat = 'json' | 'jsonl';
export type ViewMode = 'graph' | 'table';
export type JqEngineSetting = 'auto' | 'cli' | 'wasm';
export type JqEngineUsed = 'cli' | 'wasm';
export type FormatMode = 'pretty' | 'minify' | 'sortKeys' | 'toJsonArray' | 'toJsonl';

export interface SourceLocation {
  startLine: number; // 1-based
  startCol: number; // 1-based
  endLine: number; // 1-based
  endCol: number; // 1-based
  startOffset: number;
  endOffset: number;
}

export interface JsonLineError {
  line: number; // 1-based
  column?: number; // 1-based
  message: string;
  raw?: string;
}

export interface ParseResult {
  format: DocFormat;
  valid: boolean;
  data: unknown;
  /** For JSONL, maps record index i -> 1-based source line number */
  jsonlLines?: number[];
  /** Maps JSONPath (e.g. "$", "$.a[0].b", "$[2].id") -> SourceLocation */
  locations: Record<string, SourceLocation>;
  errors: JsonLineError[];
  recordCount: number;
  byteSize: number;
}

export type ExtToWebviewMessage =
  | {
      type: 'documentUpdate';
      uri: string;
      fileName: string;
      text: string;
      detectedFormat: DocFormat;
      version: number;
      defaultView: ViewMode;
      focusJq?: boolean;
    }
  | {
      type: 'jqResult';
      requestId: number;
      ok: boolean;
      output: string;
      format: DocFormat;
      engine: JqEngineUsed;
      durationMs: number;
      error?: string;
    }
  | {
      type: 'toast';
      level: 'info' | 'error';
      message: string;
    };

export type WebviewToExtMessage =
  | { type: 'ready' }
  | { type: 'revealLocation'; location: SourceLocation }
  | { type: 'formatDocument'; format: DocFormat; mode: FormatMode }
  | {
      type: 'runJq';
      requestId: number;
      query: string;
      format: DocFormat;
      slurp: boolean;
    }
  | { type: 'openInNewEditor'; content: string; language: 'json' | 'jsonl' | 'csv' }
  | { type: 'saveFile'; content: string; defaultFileName: string; addUtf8Bom?: boolean }
  | { type: 'copyToClipboard'; text: string };
