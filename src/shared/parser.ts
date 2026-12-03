import type { DocFormat, JsonLineError, ParseResult, SourceLocation } from './types';

const MAX_INDEXED_LOCATIONS = 50_000;
const FAST_PATH_CHAR_THRESHOLD = 512_000; // 500 KB: switch to native V8 JSON.parse fast-path

/** Zero-allocation UTF-8 byte length calculation */
function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++; // surrogate pair
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function formatPathSegment(parentPath: string, key: string | number): string {
  if (typeof key === 'number') {
    return `${parentPath}[${key}]`;
  }
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${parentPath}.${key}`;
  }
  return `${parentPath}[${JSON.stringify(key)}]`;
}

export function detectFormat(text: string, fileName?: string): DocFormat {
  if (fileName) {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) {
      return 'jsonl';
    }
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return 'json';
  }

  try {
    JSON.parse(trimmed);
    return 'json';
  } catch {
    // Check if multiple non-empty lines parse individually as JSON
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length >= 2) {
      let validCount = 0;
      const sample = Math.min(lines.length, 5);
      for (let i = 0; i < sample; i++) {
        try {
          JSON.parse(lines[i]);
          validCount++;
        } catch {
          // ignore
        }
      }
      if (validCount >= 2 || validCount === sample) {
        return 'jsonl';
      }
    }
    return 'json';
  }
}

class JsonWithLocationsParser {
  private pos = 0;
  private line: number;
  private col = 1;
  private readonly len: number;
  private locationCount = 0;

  constructor(
    private readonly text: string,
    private readonly locations: Record<string, SourceLocation>,
    private readonly baseLine = 1,
    private readonly baseOffset = 0,
  ) {
    this.len = text.length;
    this.line = baseLine;
  }

  parse(rootPath: string): unknown {
    this.skipWhitespace();
    const val = this.parseValue(rootPath);
    this.skipWhitespace();
    if (this.pos < this.len) {
      throw this.syntaxError(`Unexpected token '${this.text[this.pos]}'`);
    }
    return val;
  }

  private peek(): string {
    return this.text[this.pos] ?? '';
  }

  private advance(): string {
    const ch = this.text[this.pos++];
    if (ch === '\n') {
      this.line++;
      this.col = 1;
    } else {
      this.col++;
    }
    return ch;
  }

  private skipWhitespace(): void {
    while (this.pos < this.len) {
      const ch = this.text[this.pos];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.advance();
      } else {
        break;
      }
    }
  }

  private recordLocation(
    path: string,
    startLine: number,
    startCol: number,
    startOffset: number,
  ): void {
    if (this.locationCount >= MAX_INDEXED_LOCATIONS) return;
    this.locations[path] = {
      startLine,
      startCol,
      endLine: this.line,
      endCol: this.col,
      startOffset: this.baseOffset + startOffset,
      endOffset: this.baseOffset + this.pos,
    };
    this.locationCount++;
  }

  private parseValue(path: string): unknown {
    this.skipWhitespace();
    const startLine = this.line;
    const startCol = this.col;
    const startOffset = this.pos;

    const ch = this.peek();
    let result: unknown;
    if (ch === '{') {
      result = this.parseObject(path);
    } else if (ch === '[') {
      result = this.parseArray(path);
    } else if (ch === '"') {
      result = this.parseString();
    } else if (ch === 't') {
      this.expectLiteral('true');
      result = true;
    } else if (ch === 'f') {
      this.expectLiteral('false');
      result = false;
    } else if (ch === 'n') {
      this.expectLiteral('null');
      result = null;
    } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
      result = this.parseNumber();
    } else {
      throw this.syntaxError(
        ch ? `Unexpected character '${ch}'` : 'Unexpected end of JSON input',
      );
    }

    this.recordLocation(path, startLine, startCol, startOffset);
    return result;
  }

  private parseObject(path: string): Record<string, unknown> {
    this.advance(); // '{'
    const obj: Record<string, unknown> = {};
    this.skipWhitespace();
    if (this.peek() === '}') {
      this.advance();
      return obj;
    }

    while (true) {
      this.skipWhitespace();
      if (this.peek() !== '"') {
        throw this.syntaxError('Expected string property name in object');
      }
      const keyStartLine = this.line;
      const keyStartCol = this.col;
      const keyStartOffset = this.pos;
      const key = this.parseString();
      this.skipWhitespace();
      if (this.peek() !== ':') {
        throw this.syntaxError(`Expected ':' after property name "${key}"`);
      }
      this.advance();
      const childPath = formatPathSegment(path, key);
      const value = this.parseValue(childPath);
      // Expand location start to include key for nicer editor jump
      const existing = this.locations[childPath];
      if (existing) {
        existing.startLine = keyStartLine;
        existing.startCol = keyStartCol;
        existing.startOffset = this.baseOffset + keyStartOffset;
      }
      obj[key] = value;

      this.skipWhitespace();
      const next = this.peek();
      if (next === ',') {
        this.advance();
      } else if (next === '}') {
        this.advance();
        return obj;
      } else {
        throw this.syntaxError(`Expected ',' or '}' in object`);
      }
    }
  }

  private parseArray(path: string): unknown[] {
    this.advance(); // '['
    const arr: unknown[] = [];
    this.skipWhitespace();
    if (this.peek() === ']') {
      this.advance();
      return arr;
    }

    let idx = 0;
    while (true) {
      const childPath = formatPathSegment(path, idx);
      arr.push(this.parseValue(childPath));
      idx++;

      this.skipWhitespace();
      const next = this.peek();
      if (next === ',') {
        this.advance();
      } else if (next === ']') {
        this.advance();
        return arr;
      } else {
        throw this.syntaxError(`Expected ',' or ']' in array`);
      }
    }
  }

  private parseString(): string {
    const start = this.pos;
    this.advance(); // '"'
    while (this.pos < this.len) {
      const ch = this.text[this.pos];
      if (ch === '"') {
        this.advance();
        return JSON.parse(this.text.slice(start, this.pos)) as string;
      }
      if (ch === '\\') {
        this.advance();
        if (this.pos >= this.len) {
          throw this.syntaxError('Unterminated escape sequence in string');
        }
        const esc = this.advance();
        if (esc === 'u') {
          for (let i = 0; i < 4; i++) {
            if (this.pos >= this.len || !/[0-9a-fA-F]/.test(this.text[this.pos])) {
              throw this.syntaxError('Invalid unicode escape sequence');
            }
            this.advance();
          }
        }
      } else if (ch < ' ') {
        throw this.syntaxError('Unescaped control character in string');
      } else {
        this.advance();
      }
    }
    throw this.syntaxError('Unterminated string literal');
  }

  private parseNumber(): number {
    const start = this.pos;
    if (this.peek() === '-') this.advance();
    if (this.peek() === '0') {
      this.advance();
    } else if (this.peek() >= '1' && this.peek() <= '9') {
      while (this.peek() >= '0' && this.peek() <= '9') this.advance();
    } else {
      throw this.syntaxError('Invalid number');
    }
    if (this.peek() === '.') {
      this.advance();
      if (!(this.peek() >= '0' && this.peek() <= '9')) {
        throw this.syntaxError('Invalid fractional number');
      }
      while (this.peek() >= '0' && this.peek() <= '9') this.advance();
    }
    if (this.peek() === 'e' || this.peek() === 'E') {
      this.advance();
      if (this.peek() === '+' || this.peek() === '-') this.advance();
      if (!(this.peek() >= '0' && this.peek() <= '9')) {
        throw this.syntaxError('Invalid exponent in number');
      }
      while (this.peek() >= '0' && this.peek() <= '9') this.advance();
    }
    return Number(this.text.slice(start, this.pos));
  }

  private expectLiteral(lit: string): void {
    for (let i = 0; i < lit.length; i++) {
      if (this.peek() !== lit[i]) {
        throw this.syntaxError(`Expected '${lit}'`);
      }
      this.advance();
    }
  }

  private syntaxError(message: string): Error & { line: number; column: number } {
    const err = new Error(`${message} (line ${this.line}, col ${this.col})`) as Error & {
      line: number;
      column: number;
    };
    err.line = this.line;
    err.column = this.col;
    return err;
  }
}

export function parseDocument(text: string, format: DocFormat): ParseResult {
  const byteSize = utf8ByteLength(text);
  const locations: Record<string, SourceLocation> = {};

  if (!text.trim()) {
    return {
      format,
      valid: false,
      data: null,
      locations,
      errors: [{ line: 1, column: 1, message: 'Document is empty' }],
      recordCount: 0,
      byteSize,
    };
  }

  const useFastPath = text.length > FAST_PATH_CHAR_THRESHOLD;

  if (format === 'json') {
    if (useFastPath) {
      try {
        const data = JSON.parse(text);
        const recordCount = Array.isArray(data) ? data.length : 1;
        locations['$'] = {
          startLine: 1,
          startCol: 1,
          endLine: 1,
          endCol: 1,
          startOffset: 0,
          endOffset: text.length,
        };
        return {
          format: 'json',
          valid: true,
          data,
          locations,
          errors: [],
          recordCount,
          byteSize,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          format: 'json',
          valid: false,
          data: null,
          locations,
          errors: [{ line: 1, column: 1, message: msg }],
          recordCount: 0,
          byteSize,
        };
      }
    }

    try {
      const parser = new JsonWithLocationsParser(text, locations, 1, 0);
      const data = parser.parse('$');
      const recordCount = Array.isArray(data) ? data.length : 1;
      return {
        format: 'json',
        valid: true,
        data,
        locations,
        errors: [],
        recordCount,
        byteSize,
      };
    } catch (err) {
      const e = err as Error & { line?: number; column?: number };
      return {
        format: 'json',
        valid: false,
        data: null,
        locations,
        errors: [
          {
            line: e.line ?? 1,
            column: e.column ?? 1,
            message: e.message,
          },
        ],
        recordCount: 0,
        byteSize,
      };
    }
  }

  // JSONL parsing: one JSON value per non-empty line, resilient to individual bad lines
  const records: unknown[] = [];
  const jsonlLines: number[] = [];
  const errors: JsonLineError[] = [];

  const rawLines = text.split('\n');
  let offset = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    const lineNum = i + 1;
    const cleanLine = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const trimmed = cleanLine.trim();

    if (trimmed.length > 0) {
      const recordIdx = records.length;
      const rootPath = `$[${recordIdx}]`;
      if (useFastPath) {
        try {
          const value = JSON.parse(trimmed);
          records.push(value);
          jsonlLines.push(lineNum);
          if (recordIdx < MAX_INDEXED_LOCATIONS) {
            locations[rootPath] = {
              startLine: lineNum,
              startCol: 1,
              endLine: lineNum,
              endCol: cleanLine.length + 1,
              startOffset: offset,
              endOffset: offset + cleanLine.length,
            };
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push({
            line: lineNum,
            message: msg,
            raw: trimmed.slice(0, 160),
          });
        }
      } else {
        try {
          const parser = new JsonWithLocationsParser(cleanLine, locations, lineNum, offset);
          const value = parser.parse(rootPath);
          records.push(value);
          jsonlLines.push(lineNum);
        } catch (err) {
          const e = err as Error & { line?: number; column?: number };
          errors.push({
            line: lineNum,
            column: e.column,
            message: e.message,
            raw: trimmed.slice(0, 160),
          });
        }
      }
    }

    offset += rawLine.length + 1; // +1 for '\n'
  }

  locations['$'] = {
    startLine: 1,
    startCol: 1,
    endLine: Math.max(1, rawLines.length),
    endCol: (rawLines[rawLines.length - 1]?.length ?? 0) + 1,
    startOffset: 0,
    endOffset: text.length,
  };

  return {
    format: 'jsonl',
    valid: errors.length === 0 && records.length > 0,
    data: records,
    jsonlLines,
    locations,
    errors,
    recordCount: records.length,
    byteSize,
  };
}
