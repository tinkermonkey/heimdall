/**
 * The one cleaning step every layout engine runs on its input (#573), so each engine reads a graph
 * the same way whoever calls it:
 *
 * - **Duplicate node ids:** the first copy is kept, the rest are dropped (as GraphCanvas, compound
 *   and the layered index already did). Input order is kept.
 * - **Self-loops:** dropped. A loop says nothing about where its node goes; an engine that returns
 *   routes gives it an empty one, and the renderer decides how to draw it.
 * - **Edges with an unknown end:** dropped, the same way.
 * - **Duplicate edges** (a second edge from the same source to the same target): merged into the
 *   first, so a repeated edge never doubles a spring or a stress term. A reverse edge (B to A beside
 *   A to B) is a different edge and is kept. Engines that draw each edge's route (orthogonal,
 *   compound) keep parallel edges (`parallelEdges: 'keep'`): each is its own line on the canvas.
 * - **Unplaced nodes:** a node whose x or y is not a finite number is unplaced. It is never pinned,
 *   whatever its `pinned` says, since there is no position to hold.
 *
 * Every engine still returns a position for each kept node id, so a duplicate id gets the position
 * of its first copy. When there is nothing to clean, the input arrays come back as they are, so a
 * clean graph runs exactly as it did before and caches keyed on the arrays keep working.
 */

export interface CleanLayoutOptions {
  /** 'merge' (default): one edge per source -> target pair. 'keep': every edge between two known, distinct nodes. */
  parallelEdges?: 'merge' | 'keep'
}

export interface CleanLayoutGraph<N, E> {
  nodes: readonly N[]
  edges: readonly E[]
  /** Per input edge, the index of the cleaned edge that stands for it, or -1 when it was dropped (self-loop, unknown end). */
  edgeIndex: readonly number[]
  /** True when anything was dropped, merged or unpinned. */
  changed: boolean
}

interface PinnableNode {
  id: string
  x?: number
  y?: number
  pinned?: boolean
}

const placed = (n: PinnableNode): boolean => Number.isFinite(n.x) && Number.isFinite(n.y)

export function cleanLayoutGraph<N extends PinnableNode, E extends { source: string; target: string }>(
  nodes: readonly N[],
  edges: readonly E[],
  options: CleanLayoutOptions = {},
): CleanLayoutGraph<N, E> {
  const merge = (options.parallelEdges ?? 'merge') === 'merge'
  const ids = new Set<string>()
  let nodesChanged = false
  const keptNodes: N[] = []
  for (const n of nodes) {
    if (ids.has(n.id)) { nodesChanged = true; continue }
    ids.add(n.id)
    if (n.pinned && !placed(n)) { nodesChanged = true; keptNodes.push({ ...n, pinned: false }); continue }
    keptNodes.push(n)
  }

  let edgesChanged = false
  const keptEdges: E[] = []
  const edgeIndex: number[] = []
  const pairIndex = new Map<string, Map<string, number>>()
  for (const e of edges) {
    if (e.source === e.target || !ids.has(e.source) || !ids.has(e.target)) {
      edgesChanged = true
      edgeIndex.push(-1)
      continue
    }
    if (merge) {
      let targets = pairIndex.get(e.source)
      if (!targets) pairIndex.set(e.source, (targets = new Map()))
      const seen = targets.get(e.target)
      if (seen !== undefined) { edgesChanged = true; edgeIndex.push(seen); continue }
      targets.set(e.target, keptEdges.length)
    }
    edgeIndex.push(keptEdges.length)
    keptEdges.push(e)
  }

  return {
    nodes: nodesChanged ? keptNodes : nodes,
    edges: edgesChanged ? keptEdges : edges,
    edgeIndex,
    changed: nodesChanged || edgesChanged,
  }
}

/**
 * Per-edge results computed on the cleaned edges, back in input order: an input edge gets a copy of
 * the result of the edge that stands for it, and a dropped one gets `empty()`.
 */
export function perInputEdge<T>(cleaned: readonly T[], edgeIndex: readonly number[], copy: (t: T) => T, empty: () => T): T[] {
  return edgeIndex.map((i) => (i < 0 || cleaned[i] === undefined ? empty() : copy(cleaned[i])))
}

const collator = new Intl.Collator('en')

/**
 * Orders text the same way on every machine: a fixed English collation, not the runtime's default
 * locale (which `a.localeCompare(b)` would use). Use it wherever labels decide a layout's order.
 */
export const compareText = (a: string, b: string): number => collator.compare(a, b)
