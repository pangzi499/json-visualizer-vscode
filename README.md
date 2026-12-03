# JSON Visualizer for VS Code

A VS Code extension inspired by [json4u.com](https://json4u.com/) that brings **Format**, **Graph & Table visualization**, and **jq querying** directly into VS Code — with first-class support for both **JSON** and **JSONL / NDJSON**.

## Features

- **Graph View**: Interactive node-link tree view with collapsible subtrees, search highlighting & match jumping, pan/zoom, minimap, and pagination for large arrays / JSONL files.
- **Table View**: Structured tabular inspection for arrays of objects and JSONL records, sortable columns, search filtering, pagination, and breadcrumb drill-down into nested objects/arrays.
- **Format & Transform**: Prettify, Minify, Sort Keys, and convert between JSON Array and JSONL directly on the active document.
- **Built-in `jq` Querying**:
  - Automatically uses your local `jq` CLI when available, and seamlessly falls back to a bundled WebAssembly (`jq-web`) engine when `jq` is not installed.
  - Supports **Slurp (`-s`)** for JSONL aggregations, viewing `jq` results directly in Graph/Table views, copying output, or opening the result in a new editor tab.
- **Bi-directional Navigation**: Clicking any node, row, or cell jumps to and highlights the exact line in your VS Code text editor.
- **Two Ways to Open**:
  - **Side-by-Side Preview** (recommended): Click the Graph icon in the top-right editor toolbar or run `JSON Visualizer: Open Preview (Graph & Table)`.
  - **Custom Editor**: Right-click a `.json` / `.jsonl` / `.ndjson` file → **Open With...** → **JSON Visualizer**.

## Development

```bash
npm install
npm run compile
npm run build
npm test
```

Press **F5** in VS Code to launch an Extension Development Host with `examples/sample.json` and `examples/sample.jsonl`.

## Settings

| Setting | Default | Description |
|---|---|---|
| `jsonVisualizer.jqEngine` | `"auto"` | `"auto"` (CLI first, fallback to WASM), `"cli"`, or `"wasm"` |
| `jsonVisualizer.jqPath` | `"jq"` | Path to native `jq` executable |
| `jsonVisualizer.indentSize` | `2` | Spaces used when formatting JSON |
| `jsonVisualizer.defaultView` | `"graph"` | Default visualization mode (`"graph"` or `"table"`) |
