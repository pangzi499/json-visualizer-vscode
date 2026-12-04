# Changelog

## 0.1.3 - 2026-12-04

### Added
- **Column Resizing**: Drag the right edge of any Table header to widen or narrow columns (min 60px); double-click the edge to reset width (or use `Reset Columns`).
- **Inline Primitive Array Chips**: Short primitive arrays (e.g. `os_types`, `tags`) now render directly as clickable tag chips in Table cells, with direct search/sort support and readable CSV export.
- **Object Array Summaries**: Nested object array pills now include a concise first-item preview (e.g. `[1] file.hash.sha256`).
- **Clean Type Badges in Drill-Down Views**: Replaced the redundant `Type` column in object/primitive tables with subtle pure-English inline badges (`string`, `json string`, `string array`, `object array`, `nested array`, `object map`, `array map`, etc.) so CSV exports stay strictly true to source fields.

### Fixed & Improved
- Improved contrast of expandable pills across dark VS Code themes (`--vscode-textLink-foreground`).
- Lazy type-label computation (skipped in multi-row `records` and CSV export paths) and full primitive-array validation to prevent `[object Object]` in long mixed arrays.
- Guaranteed cleanup of window resize listeners if the Table view unmounts mid-drag.

## 0.1.2 - 2026-12-03

### Added
- **Table to CSV Export**: Added a **CSV** menu in Table View supporting **Save as `.csv`** (UTF-8 with BOM for Excel compatibility), **Open CSV in Tab**, and **Copy CSV**, respecting active Smart Focus / drill-down, visible columns, custom column order, search filter, and sort order.

## 0.1.1 - 2026-12-03

### Added
- **VS Code Interactive Walkthrough**: Added built-in **Get Started with JSON Visualizer** walkthrough (`Welcome: Open Walkthrough...`) with visual step-by-step guidance.
- **Visual Documentation**: Added real Graph, Table, and `jq` screenshots and a Quick Start guide to `README.md`.

## 0.1.0 - 2026-12-03

### Added
- **Graph View**: Interactive node-link tree visualization with collapsible subtrees, click-to-focus spotlight, minimap, search match navigation, and pagination for large files.
- **Table View**: Automatic smart focus on nested tabular data (e.g. `$.data`, `$[0].data`, `$.hits.hits`), column sorting, drag-and-drop column reordering, right-click header context menu (`Hide`, `Move to Front`, `Show All`, `Reset`), `Columns` manager popover, breadcrumb drill-down, and lazy paged rendering.
- **Format & Transform**: Format (pretty-print), Minify, Sort Keys, and JSON Array ↔ JSONL conversion directly in VS Code.
- **jq Querying**: Built-in `jq` bar (`Cmd/Ctrl + J`) with automatic native `jq` CLI detection (including macOS Homebrew / system paths, Linux, and Windows) and zero-dependency bundled WebAssembly (`jq-web`) fallback, plus Slurp (`-s`) support for JSONL.
- **JSON & JSONL / NDJSON Support**: Automatic format detection, line-level error recovery for JSONL, and click-to-jump bi-directional source navigation.
- **Two Ways to Open**: Side-by-side live preview panel and optional Custom Editor (`Open With... -> JSON Visualizer`).
