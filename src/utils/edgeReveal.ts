import type { StructuralForest } from './graphHierarchy'
import type { GraphEdge, GraphNodeData } from '../components/GraphCanvas'

/** What `GraphCanvas`'s `revealEdges` hook is given: the focus now, and the graph it is in. */
export interface EdgeRevealContext {
  edges: readonly GraphEdge[]
  nodes: readonly GraphNodeData[]
  /** The node under the pointer or keyboard hover, if any. */
  hoveredNodeId?: string
  /** The selected node, if any. */
  selectedNodeId?: string
  hoveredEdgeId?: string
  selectedEdgeId?: string
  /** The structural hierarchy (from `isStructuralEdge`). */
  forest: StructuralForest
  collapsedNodeIds?: ReadonlySet<string>
}

/**
 * `GraphCanvas`'s `revealEdges` hook: the ids of hidden (non-structural) edges to draw for the
 * current focus. An edge touching the hovered or selected node is always drawn; this adds to those.
 */
export type RevealEdges = (context: EdgeRevealContext) => Iterable<string>

export interface PageRouteRevealOptions {
  /** Whether the node with this id is a page (true) or a view (false). */
  isPageNode: (nodeId: string) => boolean
  /** Whether `edge` is a navigation route, the edges this rule reveals. */
  isRoute: (edge: GraphEdge) => boolean
}

/**
 * The page-route rule as a `revealEdges` hook. Focusing (hovering or selecting) a view shows its own
 * routes; an expanded page shows its own; a collapsed page also shows the routes of its child views
 * (its views are hidden with it, so the page stands for them), but not those of its descendant pages.
 * With no focus, no route is revealed.
 */
export function pageRouteReveal({ isPageNode, isRoute }: PageRouteRevealOptions): RevealEdges {
  return ({ edges, hoveredNodeId, selectedNodeId, forest, collapsedNodeIds }) => {
    const sources = new Set<string>()
    for (const focus of [hoveredNodeId, selectedNodeId]) {
      if (!focus) continue
      sources.add(focus)
      // Only a collapsed page stands for its views.
      if (!isPageNode(focus) || !collapsedNodeIds?.has(focus)) continue
      for (const child of forest.childrenOf.get(focus) ?? []) if (!isPageNode(child)) sources.add(child)
    }
    const revealed: string[] = []
    if (sources.size === 0) return revealed
    for (const edge of edges) {
      if (isRoute(edge) && (sources.has(edge.sourceId) || sources.has(edge.targetId))) revealed.push(edge.id)
    }
    return revealed
  }
}
