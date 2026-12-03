import { formatPathSegment } from './parser';

export type JsonValueType = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array';

export interface GraphRow {
  key: string;
  path: string;
  type: JsonValueType;
  displayValue: string;
  isExpandable: boolean;
  childNodeId?: string;
  matched?: boolean;
}

export interface GraphNodeModel {
  id: string;
  path: string;
  title: string;
  kind: 'object' | 'array' | 'primitive';
  summary: string;
  rows: GraphRow[];
  width: number;
  height: number;
  x: number;
  y: number;
  hasChildren: boolean;
  collapsed: boolean;
  matched: boolean;
  lineNumber?: number;
}

export interface GraphEdgeModel {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  label?: string;
}

export interface GraphBuildOptions {
  collapsedPaths?: Set<string>;
  searchQuery?: string;
  maxNodes?: number;
  pageOffset?: number;
  pageSize?: number;
  jsonlLines?: number[];
}

export interface GraphBuildResult {
  nodes: GraphNodeModel[];
  edges: GraphEdgeModel[];
  totalRootItems?: number;
  truncated: boolean;
  matchNodeIds: string[];
}

const HEADER_HEIGHT = 30;
const ROW_HEIGHT = 24;
const NODE_PADDING_Y = 10;
const MIN_NODE_WIDTH = 220;
const MAX_NODE_WIDTH = 360;
const HORIZONTAL_GAP = 72;
const VERTICAL_GAP = 20;

export function getJsonType(value: unknown): JsonValueType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return t;
  return 'object';
}

export function formatPrimitivePreview(value: unknown, maxLen = 48): string {
  if (value === null) return 'null';
  if (typeof value === 'string') {
    const escaped = value.replace(/\n/g, '\\n').replace(/\t/g, '\\t');
    const clipped = escaped.length > maxLen ? `${escaped.slice(0, maxLen)}…` : escaped;
    return `"${clipped}"`;
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? '[]' : `[${value.length}]`;
  }
  if (typeof value === 'object') {
    const count = Object.keys(value as Record<string, unknown>).length;
    return count === 0 ? '{}' : `{${count}}`;
  }
  return String(value);
}

function isNonEmptyContainer(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (value !== null && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>).length > 0;
  }
  return false;
}

interface InternalTreeNode {
  model: GraphNodeModel;
  children: { edge: GraphEdgeModel; node: InternalTreeNode }[];
  subtreeHeight: number;
}

export function buildGraphModel(
  data: unknown,
  options: GraphBuildOptions = {},
): GraphBuildResult {
  const collapsed = options.collapsedPaths ?? new Set<string>();
  const query = (options.searchQuery ?? '').trim().toLowerCase();
  const maxNodes = options.maxNodes ?? 500;
  const pageOffset = options.pageOffset ?? 0;
  const pageSize = options.pageSize ?? 50;
  const jsonlLines = options.jsonlLines;

  let nodeCount = 0;
  let truncated = false;
  const matchNodeIds: string[] = [];

  const matchesText = (text: string): boolean =>
    query.length > 0 && text.toLowerCase().includes(query);

  function estimateWidth(title: string, rows: GraphRow[]): number {
    let maxChars = title.length + 8;
    for (const r of rows) {
      const len = r.key.length + r.displayValue.length + 6;
      if (len > maxChars) maxChars = len;
    }
    return Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, maxChars * 7.6 + 32));
  }

  function buildNode(
    value: unknown,
    path: string,
    title: string,
    isRoot: boolean,
    lineNumber?: number,
  ): InternalTreeNode | null {
    if (nodeCount >= maxNodes) {
      truncated = true;
      return null;
    }
    nodeCount++;

    const type = getJsonType(value);
    const isCollapsed = collapsed.has(path);
    const rows: GraphRow[] = [];
    const childSpecs: {
      childPath: string;
      childTitle: string;
      childVal: unknown;
      handleId: string;
      edgeLabel?: string;
      lineNum?: number;
    }[] = [];

    let kind: 'object' | 'array' | 'primitive' = 'primitive';
    let summary = '';
    let nodeMatched = matchesText(title);

    if (type === 'object') {
      kind = 'object';
      const entries = Object.entries(value as Record<string, unknown>);
      summary = `{${entries.length}}`;
      for (const [k, v] of entries) {
        const childPath = formatPathSegment(path, k);
        const childType = getJsonType(v);
        const expandable = isNonEmptyContainer(v);
        const displayValue = formatPrimitivePreview(v);
        const rowMatched = matchesText(k) || (!expandable && matchesText(displayValue));
        if (rowMatched) nodeMatched = true;

        const handleId = `row-${k}`;
        rows.push({
          key: k,
          path: childPath,
          type: childType,
          displayValue,
          isExpandable: expandable,
          childNodeId: expandable ? childPath : undefined,
          matched: rowMatched,
        });

        if (expandable && !isCollapsed) {
          childSpecs.push({
            childPath,
            childTitle: k,
            childVal: v,
            handleId,
          });
        }
      }
    } else if (type === 'array') {
      kind = 'array';
      const arr = value as unknown[];
      summary = `[${arr.length}]`;

      const start = isRoot ? pageOffset : 0;
      const end = isRoot ? Math.min(arr.length, pageOffset + pageSize) : Math.min(arr.length, 100);

      for (let i = start; i < end; i++) {
        const item = arr[i];
        const childPath = formatPathSegment(path, i);
        const childType = getJsonType(item);
        const expandable = isNonEmptyContainer(item);
        const displayValue = formatPrimitivePreview(item);
        const keyLabel = isRoot && jsonlLines ? `Line ${jsonlLines[i] ?? i + 1}` : `[${i}]`;
        const rowMatched = matchesText(keyLabel) || (!expandable && matchesText(displayValue));
        if (rowMatched) nodeMatched = true;

        const handleId = `row-${i}`;
        rows.push({
          key: keyLabel,
          path: childPath,
          type: childType,
          displayValue,
          isExpandable: expandable,
          childNodeId: expandable ? childPath : undefined,
          matched: rowMatched,
        });

        if (expandable && !isCollapsed) {
          childSpecs.push({
            childPath,
            childTitle: keyLabel,
            childVal: item,
            handleId,
            lineNum: isRoot && jsonlLines ? jsonlLines[i] : undefined,
          });
        }
      }
      if (!isRoot && arr.length > end) {
        rows.push({
          key: '…',
          path,
          type: 'null',
          displayValue: `${arr.length - end} more items`,
          isExpandable: false,
        });
      }
    } else {
      kind = 'primitive';
      const displayValue = formatPrimitivePreview(value, 80);
      summary = type;
      const rowMatched = matchesText(displayValue);
      if (rowMatched) nodeMatched = true;
      rows.push({
        key: 'value',
        path,
        type,
        displayValue,
        isExpandable: false,
        matched: rowMatched,
      });
    }

    if (nodeMatched) {
      matchNodeIds.push(path);
    }

    const width = estimateWidth(title, rows);
    const height = HEADER_HEIGHT + Math.max(1, rows.length) * ROW_HEIGHT + NODE_PADDING_Y;
    const hasChildren = rows.some((r) => r.isExpandable);

    const model: GraphNodeModel = {
      id: path,
      path,
      title,
      kind,
      summary,
      rows,
      width,
      height,
      x: 0,
      y: 0,
      hasChildren,
      collapsed: isCollapsed,
      matched: nodeMatched,
      lineNumber,
    };

    const children: { edge: GraphEdgeModel; node: InternalTreeNode }[] = [];
    for (const spec of childSpecs) {
      const childTree = buildNode(
        spec.childVal,
        spec.childPath,
        spec.childTitle,
        false,
        spec.lineNum,
      );
      if (childTree) {
        children.push({
          edge: {
            id: `${path}->${spec.childPath}`,
            source: path,
            target: spec.childPath,
            sourceHandle: spec.handleId,
            label: spec.edgeLabel,
          },
          node: childTree,
        });
      }
    }

    return { model, children, subtreeHeight: height };
  }

  function computeSubtreeHeight(tree: InternalTreeNode): number {
    if (tree.children.length === 0) {
      tree.subtreeHeight = tree.model.height;
      return tree.subtreeHeight;
    }
    let total = 0;
    for (let i = 0; i < tree.children.length; i++) {
      total += computeSubtreeHeight(tree.children[i].node);
      if (i > 0) total += VERTICAL_GAP;
    }
    tree.subtreeHeight = Math.max(tree.model.height, total);
    return tree.subtreeHeight;
  }

  const nodes: GraphNodeModel[] = [];
  const edges: GraphEdgeModel[] = [];

  function assignPositions(tree: InternalTreeNode, x: number, topY: number): void {
    tree.model.x = x;
    tree.model.y = topY + (tree.subtreeHeight - tree.model.height) / 2;
    nodes.push(tree.model);

    if (tree.children.length === 0) return;

    const childX = x + tree.model.width + HORIZONTAL_GAP;
    let totalChildrenHeight = 0;
    for (let i = 0; i < tree.children.length; i++) {
      totalChildrenHeight += tree.children[i].node.subtreeHeight;
      if (i > 0) totalChildrenHeight += VERTICAL_GAP;
    }

    let cursorY = topY + (tree.subtreeHeight - totalChildrenHeight) / 2;
    for (const child of tree.children) {
      edges.push(child.edge);
      assignPositions(child.node, childX, cursorY);
      cursorY += child.node.subtreeHeight + VERTICAL_GAP;
    }
  }

  const rootTitle = jsonlLines ? 'JSONL Root' : 'Root';
  const rootTree = buildNode(data, '$', rootTitle, true);
  if (rootTree) {
    computeSubtreeHeight(rootTree);
    assignPositions(rootTree, 0, 0);
  }

  return {
    nodes,
    edges,
    totalRootItems: Array.isArray(data) ? data.length : undefined,
    truncated,
    matchNodeIds,
  };
}
