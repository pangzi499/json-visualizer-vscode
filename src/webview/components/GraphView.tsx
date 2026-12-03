import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Map as MapIcon,
} from 'lucide-react';
import { buildGraphModel, type GraphNodeModel } from '../../shared/graphModel';

interface JsonNodeData extends Record<string, unknown> {
  model: GraphNodeModel;
  isSelected: boolean;
  isFocused: boolean;
  isDimmed: boolean;
  isActiveMatch: boolean;
  onSelectPath: (path: string, focusNodeId?: string) => void;
  onToggleCollapse: (path: string) => void;
}

const JsonCardNode: React.FC<NodeProps<Node<JsonNodeData>>> = React.memo(({ data }) => {
  const {
    model,
    isSelected,
    isFocused,
    isDimmed,
    isActiveMatch,
    onSelectPath,
    onToggleCollapse,
  } = data;

  return (
    <div
      className={`jv-node ${isSelected || isFocused ? 'selected' : ''} ${
        model.matched || isActiveMatch ? 'matched' : ''
      } ${isDimmed ? 'dimmed' : ''}`}
      style={{ width: model.width }}
    >
      {model.id !== '$' && (
        <Handle
          type="target"
          position={Position.Left}
          style={{
            background: 'var(--jv-accent)',
            width: 7,
            height: 7,
            border: 'none',
          }}
        />
      )}

      <div
        className="jv-node-header"
        onClick={(e) => {
          e.stopPropagation();
          onSelectPath(model.path, model.id);
        }}
        title={model.path}
      >
        <span className="jv-node-title">{model.title}</span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span className="jv-node-summary">{model.summary}</span>
          {model.hasChildren && (
            <button
              type="button"
              className="jv-node-collapse"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse(model.path);
              }}
              title={model.collapsed ? 'Expand children' : 'Collapse children'}
            >
              {model.collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
          )}
        </div>
      </div>

      <div className="jv-node-rows">
        {model.rows.map((row) => (
          <div
            key={`${model.id}-${row.key}-${row.path}`}
            className={`jv-node-row ${row.matched ? 'matched' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPath(row.path, row.childNodeId ?? model.id);
            }}
            title={`${row.path}: ${row.displayValue}`}
          >
            <span className="jv-row-key">{row.key}</span>
            <span className={`jv-row-val jv-type-${row.type}`}>{row.displayValue}</span>
            {row.isExpandable && !model.collapsed && (
              <Handle
                type="source"
                position={Position.Right}
                id={`row-${model.kind === 'array' ? row.path.slice(row.path.lastIndexOf('[') + 1, -1) : row.key}`}
                style={{
                  background: 'var(--jv-accent)',
                  width: 6,
                  height: 6,
                  right: -3,
                  border: 'none',
                }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

const nodeTypes = {
  jsonCard: JsonCardNode,
};

const miniMapNodeColor = () => 'var(--jv-accent)';

interface GraphViewProps {
  data: unknown;
  jsonlLines?: number[];
  searchQuery: string;
  selectedPath: string;
  onSelectPath: (path: string) => void;
  onMatchNodesChange: (nodeIds: string[]) => void;
  activeMatchNodeId?: string;
}

const PAGE_SIZE = 40;

const GraphCanvasInner: React.FC<GraphViewProps> = ({
  data,
  jsonlLines,
  searchQuery,
  selectedPath,
  onSelectPath,
  onMatchNodesChange,
  activeMatchNodeId,
}) => {
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => new Set());
  const [pageOffset, setPageOffset] = useState(0);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const { fitView, setCenter, getZoom } = useReactFlow();

  // Reset pagination & spotlight when root data changes
  useEffect(() => {
    setPageOffset(0);
    setFocusedNodeId(null);
  }, [data]);

  // Press Escape to clear node focus spotlight
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusedNodeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleCollapse = useCallback((path: string) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  const graph = useMemo(
    () =>
      buildGraphModel(data, {
        collapsedPaths,
        searchQuery,
        pageOffset,
        pageSize: PAGE_SIZE,
        jsonlLines,
        maxNodes: 500,
      }),
    [data, collapsedPaths, searchQuery, pageOffset, jsonlLines],
  );

  useEffect(() => {
    onMatchNodesChange(graph.matchNodeIds);
  }, [graph.matchNodeIds, onMatchNodesChange]);

  // Compute ancestor + descendant spotlight sets for the focused node
  const spotlight = useMemo(() => {
    if (!focusedNodeId || focusedNodeId === '$') {
      return null;
    }
    const nodeExists = graph.nodes.some((n) => n.id === focusedNodeId);
    if (!nodeExists) return null;

    const parentMap = new Map<string, { parent: string; edgeId: string }>();
    const childrenMap = new Map<string, { child: string; edgeId: string }[]>();
    for (const e of graph.edges) {
      parentMap.set(e.target, { parent: e.source, edgeId: e.id });
      const list = childrenMap.get(e.source) ?? [];
      list.push({ child: e.target, edgeId: e.id });
      childrenMap.set(e.source, list);
    }

    const activeNodes = new Set<string>([focusedNodeId]);
    const activeEdges = new Set<string>();

    // Ancestors up to root
    let cur = focusedNodeId;
    while (parentMap.has(cur)) {
      const p = parentMap.get(cur)!;
      activeNodes.add(p.parent);
      activeEdges.add(p.edgeId);
      cur = p.parent;
    }

    // Descendants subtree
    const queue = [focusedNodeId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      const kids = childrenMap.get(id);
      if (!kids) continue;
      for (const k of kids) {
        activeNodes.add(k.child);
        activeEdges.add(k.edgeId);
        queue.push(k.child);
      }
    }

    return { activeNodes, activeEdges };
  }, [focusedNodeId, graph.nodes, graph.edges]);

  const handleNodeOrRowSelect = useCallback(
    (path: string, targetNodeId?: string) => {
      onSelectPath(path);
      if (!targetNodeId || targetNodeId === '$') {
        setFocusedNodeId(null);
        return;
      }
      const target = graph.nodes.find((n) => n.id === targetNodeId);
      if (target) {
        setFocusedNodeId(target.id);
        const currentZoom = getZoom();
        void setCenter(target.x + target.width / 2, target.y + target.height / 2, {
          zoom: Math.max(0.85, Math.min(1.25, currentZoom)),
          duration: 280,
        });
      }
    },
    [onSelectPath, graph.nodes, getZoom, setCenter],
  );

  const rfNodes: Node<JsonNodeData>[] = useMemo(
    () =>
      graph.nodes.map((model) => ({
        id: model.id,
        type: 'jsonCard',
        position: { x: model.x, y: model.y },
        data: {
          model,
          isSelected: selectedPath === model.path,
          isFocused: focusedNodeId === model.id,
          isDimmed: spotlight ? !spotlight.activeNodes.has(model.id) : false,
          isActiveMatch: activeMatchNodeId === model.id,
          onSelectPath: handleNodeOrRowSelect,
          onToggleCollapse: toggleCollapse,
        },
      })),
    [
      graph.nodes,
      selectedPath,
      focusedNodeId,
      spotlight,
      activeMatchNodeId,
      handleNodeOrRowSelect,
      toggleCollapse,
    ],
  );

  const rfEdges: Edge[] = useMemo(
    () =>
      graph.edges.map((e) => {
        const isActive = spotlight ? spotlight.activeEdges.has(e.id) : false;
        const isDimmed = spotlight ? !isActive : false;
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle,
          type: 'smoothstep',
          style: {
            stroke: isActive ? 'var(--jv-accent)' : 'var(--jv-border)',
            strokeWidth: isActive ? 2 : 1.5,
            opacity: isDimmed ? 0.16 : 1,
            transition: 'opacity 180ms ease, stroke 180ms ease',
          },
        };
      }),
    [graph.edges, spotlight],
  );

  // Center on active search match
  useEffect(() => {
    if (!activeMatchNodeId) return;
    const found = graph.nodes.find((n) => n.id === activeMatchNodeId);
    if (found) {
      void setCenter(found.x + found.width / 2, found.y + found.height / 2, {
        zoom: 1,
        duration: 280,
      });
    }
  }, [activeMatchNodeId, graph.nodes, setCenter]);

  // Fit view when root changes
  useEffect(() => {
    const id = setTimeout(() => {
      void fitView({ padding: 0.15, duration: 200, maxZoom: 1.1 });
    }, 30);
    return () => clearTimeout(id);
  }, [data, pageOffset, fitView]);

  const handleCollapseAll = useCallback(() => {
    const all = new Set<string>();
    for (const n of graph.nodes) {
      if (n.id !== '$' && n.hasChildren) {
        all.add(n.id);
      }
    }
    setCollapsedPaths(all);
  }, [graph.nodes]);

  const handleExpandAll = useCallback(() => {
    setCollapsedPaths(new Set());
  }, []);

  const totalItems = graph.totalRootItems ?? 0;
  const showPagination = totalItems > PAGE_SIZE;

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div className="jv-graph-overlay">
        <button
          type="button"
          className="jv-btn"
          onClick={handleExpandAll}
          title="Expand all nodes"
        >
          <ChevronsUpDown size={13} />
          <span className="jv-label">Expand</span>
        </button>
        <button
          type="button"
          className="jv-btn"
          onClick={handleCollapseAll}
          title="Collapse nested nodes"
        >
          <ChevronsDownUp size={13} />
          <span className="jv-label">Collapse</span>
        </button>
        <button
          type="button"
          className={`jv-btn ${showMiniMap ? 'active' : ''}`}
          onClick={() => setShowMiniMap((v) => !v)}
          title="Toggle minimap"
        >
          <MapIcon size={13} />
        </button>

        {showPagination && (
          <>
            <div className="jv-divider" />
            <button
              type="button"
              className="jv-btn"
              disabled={pageOffset === 0}
              onClick={() => setPageOffset(Math.max(0, pageOffset - PAGE_SIZE))}
              title="Previous page"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="jv-meta-pill">
              {pageOffset + 1}–{Math.min(totalItems, pageOffset + PAGE_SIZE)} / {totalItems}
            </span>
            <button
              type="button"
              className="jv-btn"
              disabled={pageOffset + PAGE_SIZE >= totalItems}
              onClick={() => setPageOffset(pageOffset + PAGE_SIZE)}
              title="Next page"
            >
              <ChevronRight size={13} />
            </button>
          </>
        )}

        {graph.truncated && (
          <span className="jv-meta-pill" title="Graph truncated at 500 nodes for responsiveness">
            500+ nodes (capped)
          </span>
        )}
      </div>

      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        minZoom={0.15}
        maxZoom={2}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={true}
        onlyRenderVisibleElements={true}
        onPaneClick={() => setFocusedNodeId(null)}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} color="var(--jv-border)" />
        <Controls showInteractive={false} />
        {showMiniMap && (
          <MiniMap
            nodeColor={miniMapNodeColor}
            nodeStrokeWidth={0}
            maskColor="rgba(0, 0, 0, 0.25)"
            pannable
            zoomable
          />
        )}
      </ReactFlow>
    </div>
  );
};

export const GraphView: React.FC<GraphViewProps> = (props) => (
  <ReactFlowProvider>
    <GraphCanvasInner {...props} />
  </ReactFlowProvider>
);
