import type { WebviewToExtMessage } from '../shared/types';

interface VsCodeApi {
  postMessage(message: WebviewToExtMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
  }
}

let api: VsCodeApi | null = null;

export function getVsCodeApi(): VsCodeApi {
  if (!api) {
    if (typeof window.acquireVsCodeApi === 'function') {
      api = window.acquireVsCodeApi();
    } else {
      api = {
        postMessage: (msg) => {
          console.debug('[Mock VSCode postMessage]', msg);
        },
        getState: () => undefined,
        setState: () => {},
      };
    }
  }
  return api;
}
