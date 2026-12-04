# Changelog

## 0.1.3 - 2026-12-04

### Highlights
- **Column Resizing**: Drag the right edge of any Table header to widen or shrink columns (minimum `60px`). Double-click the edge to reset a single column, or use **Reset Columns** to restore all.
- **Inline Array Chips**: Short primitive arrays (such as `os_types` and `tags`) now render directly as clickable tag chips in Table cells — with full support for search, sorting, drill-down, and readable CSV export (`policy:all, ownerSpaceId:default`).
- **Object Array Summaries**: Expandable object-array pills now preview a concise first-item field (for example, `[1] file.hash.sha256`).
- **Clean Pure-English Type Badges**: Removed the redundant `Type` column from object/primitive drill-down views and replaced it with subtle inline badges (`string`, `json string`, `string array`, `object array`, `nested array`, `object map`, `array map`), keeping CSV exports strictly true to source data.

### Fixes & Performance
- Improved contrast of expandable pills across dark VS Code themes (`--vscode-textLink-foreground`).
- Prevented long cell text from pushing inline type badges out of view.
- Computed type badges lazily only in drill-down views, keeping 10,000-row tables and CSV exports fast.
- Validated full array elements before inline CSV joining to prevent `[object Object]` on long mixed arrays.
- Added unmount cleanup for active column-resize listeners.

## 0.1.2 - 2026-12-03

### Highlights
- **Table to CSV Export**: Added a **CSV** export menu in Table View supporting:
  - **Save as `.csv`** (native VS Code save dialog with UTF-8 BOM for Excel compatibility)
  - **Open CSV in Tab** (opens a new untitled CSV editor tab)
  - **Copy CSV** (copies directly to clipboard)
- Exports respect active Smart Focus / drill-down path, visible columns, custom column order, search filter, and sort order across all matching rows.

## 0.1.1 - 2026-12-03

### Highlights
- **VS Code Interactive Walkthrough**: Added built-in **Get Started with JSON Visualizer** walkthrough (`Welcome: Open Walkthrough...`) with visual step-by-step guidance.
- **Visual Documentation**: Added real Graph, Table, and `jq` screenshots and a Quick Start guide to `README.md`.

## 0.1.0 - 2026-12-03

### Highlights
- **Graph View**: Interactive node-link tree visualization with collapsible subtrees, click-to-focus spotlight, minimap, search match navigation, and pagination for large files.
- **Table View**: Automatic smart focus on nested tabular data (`$.data`, `$[0].data`, `$.hits.hits`), column sorting, drag-and-drop column reordering, right-click header context menu (`Hide`, `Move to Front`, `Show All`, `Reset`), `Columns` manager popover, breadcrumb drill-down, and lazy paged rendering.
- **Format & Transform**: Format (pretty-print), Minify, Sort Keys, and JSON Array ↔ JSONL conversion directly in VS Code.
- **jq Querying**: Built-in `jq` bar (`Cmd/Ctrl + J`) with automatic native `jq` CLI detection (macOS Homebrew / system paths, Linux, and Windows) and zero-dependency bundled WebAssembly (`jq-web`) fallback, plus Slurp (`-s`) support for JSONL.
- **JSON & JSONL / NDJSON Support**: Automatic format detection, line-level error recovery for JSONL, and click-to-jump bi-directional source navigation.
- **Two Ways to Open**: Side-by-side live preview panel and optional Custom Editor (`Open With... -> JSON Visualizer`).
