import * as vscode from 'vscode';
import type { WebviewToExtMessage } from '../shared/types';
import { buildDocumentUpdateMessage, handleWebviewMessage } from './documentActions';
import { getWebviewHtml } from './webviewHtml';

export class JsonVisualizerCustomEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'jsonVisualizer.customEditor';

  constructor(private readonly extensionUri: vscode.Uri) {}

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview')],
    };

    webviewPanel.webview.html = getWebviewHtml(webviewPanel.webview, this.extensionUri);

    const pushUpdate = () => {
      void webviewPanel.webview.postMessage(buildDocumentUpdateMessage(document, false));
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const changeSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (
        e.contentChanges.length > 0 &&
        e.document.uri.toString() === document.uri.toString()
      ) {
        if (timer) clearTimeout(timer);
        const delayMs = document.lineCount > 2_000 ? 450 : 180;
        timer = setTimeout(pushUpdate, delayMs);
      }
    });

    const msgSub = webviewPanel.webview.onDidReceiveMessage((msg: WebviewToExtMessage) => {
      void handleWebviewMessage(msg, () => document, webviewPanel.webview, pushUpdate);
    });

    webviewPanel.onDidDispose(() => {
      if (timer) clearTimeout(timer);
      changeSub.dispose();
      msgSub.dispose();
    });
  }
}
