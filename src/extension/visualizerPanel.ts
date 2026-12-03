import * as path from 'node:path';
import * as vscode from 'vscode';
import type { WebviewToExtMessage } from '../shared/types';
import { buildDocumentUpdateMessage, handleWebviewMessage } from './documentActions';
import { getWebviewHtml } from './webviewHtml';

export class JsonVisualizerPanel {
  public static currentPanel: JsonVisualizerPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private document: vscode.TextDocument;
  private readonly disposables: vscode.Disposable[] = [];
  private updateTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingFocusJq = false;

  public static createOrShow(
    extensionUri: vscode.Uri,
    document: vscode.TextDocument,
    focusJq = false,
  ): void {
    if (JsonVisualizerPanel.currentPanel) {
      JsonVisualizerPanel.currentPanel.setDocument(document, focusJq);
      JsonVisualizerPanel.currentPanel.panel.reveal(vscode.ViewColumn.Beside, true);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'jsonVisualizer.preview',
      `JSON Visualizer: ${path.basename(document.fileName || 'Untitled')}`,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: !focusJq },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist', 'webview')],
      },
    );

    JsonVisualizerPanel.currentPanel = new JsonVisualizerPanel(
      panel,
      extensionUri,
      document,
      focusJq,
    );
  }

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    document: vscode.TextDocument,
    focusJq: boolean,
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.document = document;
    this.pendingFocusJq = focusJq;

    this.panel.webview.html = getWebviewHtml(this.panel.webview, this.extensionUri);

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    this.panel.webview.onDidReceiveMessage(
      (msg: WebviewToExtMessage) => {
        void handleWebviewMessage(
          msg,
          () => this.document,
          this.panel.webview,
          () => {
            this.pushDocument(this.pendingFocusJq);
            this.pendingFocusJq = false;
          },
        );
      },
      null,
      this.disposables,
    );

    vscode.workspace.onDidChangeTextDocument(
      (event) => {
        if (
          event.contentChanges.length > 0 &&
          event.document.uri.toString() === this.document.uri.toString()
        ) {
          this.document = event.document;
          this.scheduleUpdate();
        }
      },
      null,
      this.disposables,
    );

    vscode.window.onDidChangeActiveTextEditor(
      (editor) => {
        if (!editor) return;
        const doc = editor.document;
        if (this.isJsonLikeDocument(doc)) {
          this.setDocument(doc, false);
        }
      },
      null,
      this.disposables,
    );
  }

  private isJsonLikeDocument(doc: vscode.TextDocument): boolean {
    if (
      doc.languageId === 'json' ||
      doc.languageId === 'jsonc' ||
      doc.languageId === 'jsonl'
    ) {
      return true;
    }
    const lower = doc.fileName.toLowerCase();
    return lower.endsWith('.json') || lower.endsWith('.jsonl') || lower.endsWith('.ndjson');
  }

  public setDocument(document: vscode.TextDocument, focusJq: boolean): void {
    this.document = document;
    this.panel.title = `JSON Visualizer: ${path.basename(document.fileName || 'Untitled')}`;
    this.pushDocument(focusJq);
  }

  private scheduleUpdate(): void {
    if (this.updateTimer) clearTimeout(this.updateTimer);
    const delayMs = this.document.lineCount > 2_000 ? 450 : 180;
    this.updateTimer = setTimeout(() => {
      this.pushDocument(false);
    }, delayMs);
  }

  private pushDocument(focusJq: boolean): void {
    void this.panel.webview.postMessage(
      buildDocumentUpdateMessage(this.document, focusJq),
    );
  }

  public dispose(): void {
    JsonVisualizerPanel.currentPanel = undefined;
    if (this.updateTimer) clearTimeout(this.updateTimer);
    while (this.disposables.length) {
      const d = this.disposables.pop();
      d?.dispose();
    }
  }
}
