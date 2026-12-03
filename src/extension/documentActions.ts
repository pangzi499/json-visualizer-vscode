import * as path from 'node:path';
import * as vscode from 'vscode';
import { formatJsonText } from '../shared/formatter';
import { detectFormat } from '../shared/parser';
import type {
  DocFormat,
  ExtToWebviewMessage,
  FormatMode,
  JqEngineSetting,
  SourceLocation,
  ViewMode,
  WebviewToExtMessage,
} from '../shared/types';
import { runJqQuery } from './jqService';

export function getConfig() {
  const cfg = vscode.workspace.getConfiguration('jsonVisualizer');
  return {
    jqEngine: cfg.get<JqEngineSetting>('jqEngine', 'auto'),
    jqPath: cfg.get<string>('jqPath', 'jq'),
    indentSize: cfg.get<number>('indentSize', 2),
    defaultView: cfg.get<ViewMode>('defaultView', 'graph'),
  };
}

export function buildDocumentUpdateMessage(
  document: vscode.TextDocument,
  focusJq = false,
): ExtToWebviewMessage {
  const text = document.getText();
  const fileName = path.basename(document.fileName || 'Untitled');
  const detectedFormat = detectFormat(text, fileName);
  const { defaultView } = getConfig();
  return {
    type: 'documentUpdate',
    uri: document.uri.toString(),
    fileName,
    text,
    detectedFormat,
    version: document.version,
    defaultView,
    focusJq,
  };
}

export async function applyFormatToDocument(
  document: vscode.TextDocument,
  format: DocFormat,
  mode: FormatMode,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { indentSize } = getConfig();
    const formatted = formatJsonText(document.getText(), format, mode, indentSize);
    const fullRange = new vscode.Range(
      document.positionAt(0),
      document.positionAt(document.getText().length),
    );
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, fullRange, formatted);
    await vscode.workspace.applyEdit(edit);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function revealSourceLocation(
  document: vscode.TextDocument,
  location: SourceLocation,
): Promise<void> {
  const startPos = new vscode.Position(
    Math.max(0, location.startLine - 1),
    Math.max(0, location.startCol - 1),
  );
  const endPos = new vscode.Position(
    Math.max(0, location.endLine - 1),
    Math.max(0, location.endCol - 1),
  );
  const range = new vscode.Range(startPos, endPos);

  const existingEditor = vscode.window.visibleTextEditors.find(
    (ed) => ed.document.uri.toString() === document.uri.toString(),
  );

  const editor =
    existingEditor ??
    (await vscode.window.showTextDocument(document, {
      viewColumn: vscode.ViewColumn.One,
      preserveFocus: true,
    }));

  editor.selection = new vscode.Selection(startPos, endPos);
  editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

export async function handleWebviewMessage(
  message: WebviewToExtMessage,
  getDocument: () => vscode.TextDocument | undefined,
  webview: vscode.Webview,
  onReady: () => void,
): Promise<void> {
  switch (message.type) {
    case 'ready': {
      onReady();
      return;
    }
    case 'revealLocation': {
      const doc = getDocument();
      if (doc) {
        await revealSourceLocation(doc, message.location);
      }
      return;
    }
    case 'formatDocument': {
      const doc = getDocument();
      if (!doc) return;
      const res = await applyFormatToDocument(doc, message.format, message.mode);
      const toast: ExtToWebviewMessage = res.ok
        ? { type: 'toast', level: 'info', message: `Applied ${message.mode}` }
        : { type: 'toast', level: 'error', message: res.error ?? 'Format failed' };
      await webview.postMessage(toast);
      return;
    }
    case 'runJq': {
      const doc = getDocument();
      if (!doc) return;
      const { jqEngine, jqPath } = getConfig();
      const res = await runJqQuery({
        input: doc.getText(),
        query: message.query,
        format: message.format,
        slurp: message.slurp,
        engine: jqEngine,
        jqPath,
      });
      const reply: ExtToWebviewMessage = {
        type: 'jqResult',
        requestId: message.requestId,
        ok: res.ok,
        output: res.output,
        format: res.format,
        engine: res.engine,
        durationMs: res.durationMs,
        error: res.error,
      };
      await webview.postMessage(reply);
      return;
    }
    case 'openInNewEditor': {
      const newDoc = await vscode.workspace.openTextDocument({
        content: message.content,
        language: message.language,
      });
      await vscode.window.showTextDocument(newDoc, {
        viewColumn: vscode.ViewColumn.One,
        preview: false,
      });
      return;
    }
    case 'saveFile': {
      const doc = getDocument();
      const baseDir =
        doc && doc.uri.scheme === 'file' ? path.dirname(doc.uri.fsPath) : undefined;
      const defaultUri = baseDir
        ? vscode.Uri.file(path.join(baseDir, message.defaultFileName))
        : undefined;
      const targetUri = await vscode.window.showSaveDialog({
        defaultUri,
        filters: { 'CSV Files': ['csv'], 'All Files': ['*'] },
        saveLabel: 'Export CSV',
      });
      if (!targetUri) return;
      const payload = message.addUtf8Bom ? `\uFEFF${message.content}` : message.content;
      await vscode.workspace.fs.writeFile(targetUri, Buffer.from(payload, 'utf8'));
      const toast: ExtToWebviewMessage = {
        type: 'toast',
        level: 'info',
        message: `Saved ${path.basename(targetUri.fsPath)}`,
      };
      await webview.postMessage(toast);
      return;
    }
    case 'copyToClipboard': {
      await vscode.env.clipboard.writeText(message.text);
      const toast: ExtToWebviewMessage = {
        type: 'toast',
        level: 'info',
        message: 'Copied to clipboard',
      };
      await webview.postMessage(toast);
      return;
    }
  }
}
