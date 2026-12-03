import * as path from 'node:path';
import * as vscode from 'vscode';
import { detectFormat } from '../shared/parser';
import { JsonVisualizerCustomEditorProvider } from './customEditorProvider';
import { applyFormatToDocument } from './documentActions';
import { JsonVisualizerPanel } from './visualizerPanel';

async function resolveTargetDocument(uri?: vscode.Uri): Promise<vscode.TextDocument | undefined> {
  if (uri) {
    return vscode.workspace.openTextDocument(uri);
  }
  return vscode.window.activeTextEditor?.document;
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('jsonVisualizer.openPreview', async (uri?: vscode.Uri) => {
      const doc = await resolveTargetDocument(uri);
      if (!doc) {
        void vscode.window.showWarningMessage('Open a JSON or JSONL file first.');
        return;
      }
      JsonVisualizerPanel.createOrShow(context.extensionUri, doc, false);
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jsonVisualizer.runJq', async (uri?: vscode.Uri) => {
      const doc = await resolveTargetDocument(uri);
      if (!doc) {
        void vscode.window.showWarningMessage('Open a JSON or JSONL file first.');
        return;
      }
      JsonVisualizerPanel.createOrShow(context.extensionUri, doc, true);
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jsonVisualizer.formatDocument', async (uri?: vscode.Uri) => {
      const doc = await resolveTargetDocument(uri);
      if (!doc) return;
      const format = detectFormat(doc.getText(), path.basename(doc.fileName));
      const res = await applyFormatToDocument(doc, format, 'pretty');
      if (!res.ok) {
        void vscode.window.showErrorMessage(`Format failed: ${res.error}`);
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jsonVisualizer.minifyDocument', async (uri?: vscode.Uri) => {
      const doc = await resolveTargetDocument(uri);
      if (!doc) return;
      const format = detectFormat(doc.getText(), path.basename(doc.fileName));
      const res = await applyFormatToDocument(doc, format, 'minify');
      if (!res.ok) {
        void vscode.window.showErrorMessage(`Minify failed: ${res.error}`);
      }
    }),
  );

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      JsonVisualizerCustomEditorProvider.viewType,
      new JsonVisualizerCustomEditorProvider(context.extensionUri),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    ),
  );
}

export function deactivate(): void {
  // noop
}
