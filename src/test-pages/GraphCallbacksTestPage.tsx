import { useCallback, useMemo, useState } from 'react'
import { GraphCanvas, type GraphNodeData, type GraphEdgeData } from '../index'

// Target of tests/graph-callbacks.spec.ts (tinkermonkey/heimdall#440, #441). Every
// onBackgroundClick and onToggleCollapse call is pushed onto window.__graphCallbacks, so the spec
// can assert on what GraphCanvas reported. Collapsing is wired the way a caller would: the page
// owns collapsedNodeIds and flips the node's entry when onToggleCollapse fires.
//
// Query param: custom=1 draws nodes through a custom renderNode, which is where GraphCanvas
// handles Shift+Enter on a focused node. tall=1 does the same with nodes 72 units tall, taller than the
// 24-unit collapse control, for the pointer paths that leave a node away from the control's band (#777); it
// also adds a node to the lower right with an edge from `parent` that crosses the strip beside parent's right
// side below the control, for the edge hover and click that strip must leave alone (#798).

const NODES: GraphNodeData[] = [
  { id: 'parent', label: 'Parent', kind: 'C', x: 200, y: 120 },
  { id: 'child_a', label: 'Child A', kind: 'C', x: 80, y: 260 },
  { id: 'child_b', label: 'Child B', kind: 'C', x: 320, y: 260 },
]

const EDGES: GraphEdgeData[] = [
  { id: 'e1', sourceId: 'parent', targetId: 'child_a' },
  { id: 'e2', sourceId: 'parent', targetId: 'child_b' },
]

// Only in tall mode: `e3` leaves parent's right side below the 24-unit control (a slope of 0.6), so it crosses the
// corridor between the node and the control away from the control itself.
const TALL_NODES: GraphNodeData[] = [{ id: 'right_low', label: 'Right low', kind: 'C', x: 500, y: 300 }]
const TALL_EDGES: GraphEdgeData[] = [{ id: 'e3', sourceId: 'parent', targetId: 'right_low' }]

export type GraphCallbackEvent =
  | { type: 'toggle'; nodeId: string }
  | { type: 'background' }
  | { type: 'edgeSelect'; edgeId: string }

declare global {
  interface Window {
    __graphCallbacks?: GraphCallbackEvent[]
    /** Every onNodeHover value, in order (undefined is stored as null). */
    __graphHovers?: (string | null)[]
    /** Every onEdgeHover value, in order (undefined is stored as null). */
    __graphEdgeHovers?: (string | null)[]
  }
}

export default function GraphCallbacksTestPage() {
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const custom = params.get('custom') === '1'
  const tall = params.get('tall') === '1'
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())

  if (!window.__graphCallbacks) window.__graphCallbacks = []
  if (!window.__graphHovers) window.__graphHovers = []
  if (!window.__graphEdgeHovers) window.__graphEdgeHovers = []

  const handleNodeHover = useCallback((nodeId: string | undefined) => {
    window.__graphHovers!.push(nodeId ?? null)
  }, [])

  const handleEdgeHover = useCallback((edgeId: string | undefined) => {
    window.__graphEdgeHovers!.push(edgeId ?? null)
  }, [])

  const handleEdgeSelect = useCallback((edgeId: string) => {
    window.__graphCallbacks!.push({ type: 'edgeSelect', edgeId })
  }, [])

  const handleToggleCollapse = useCallback((nodeId: string) => {
    window.__graphCallbacks!.push({ type: 'toggle', nodeId })
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(nodeId)) next.delete(nodeId)
      else next.add(nodeId)
      return next
    })
  }, [])

  const handleBackgroundClick = useCallback(() => {
    window.__graphCallbacks!.push({ type: 'background' })
  }, [])

  return (
    <div style={{ height: '100vh', padding: 20, backgroundColor: 'rgb(var(--canvas-bg))' }}>
      <GraphCanvas
        data-testid="callbacks-canvas"
        nodes={tall ? [...NODES, ...TALL_NODES] : NODES}
        edges={tall ? [...EDGES, ...TALL_EDGES] : EDGES}
        fitView
        collapsedNodeIds={collapsed}
        onToggleCollapse={handleToggleCollapse}
        onBackgroundClick={handleBackgroundClick}
        onNodeHover={handleNodeHover}
        onEdgeHover={handleEdgeHover}
        onEdgeSelect={handleEdgeSelect}
        renderNode={
          tall
            ? (node) => <div style={{ padding: '6px 12px', minHeight: 72 }}>{node.label}</div>
            : custom
              ? (node) => <div style={{ padding: '6px 12px' }}>{node.label}</div>
              : undefined
        }
        style={{ height: '100%' }}
      />
    </div>
  )
}
