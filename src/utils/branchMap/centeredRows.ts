/**
 * Rows for the centered branch map: the longest path over the nodes' edges. A node sits one row
 * below everything it follows, so tasks in play at the same time on different lanes share a row,
 * and a wait pushes the waiting node below what it waits for. Deterministic, no iteration to
 * converge: one pass in topological order.
 */

/** `from` must sit above `to`. */
export interface RowEdge {
  from: string
  to: string
}

export interface RowResult {
  /** Row per node id, from 0. */
  rows: Map<string, number>
  /** Node ids left in a cycle: their incoming edges from other cycle members were ignored. */
  cyclic: string[]
}

/**
 * `nodes` is the order ties are broken in. An edge naming an unknown node is ignored. Nodes in a
 * cycle are reported in `cyclic` and still get a row (below everything that was resolved first).
 */
export function placeCenteredRows(nodes: readonly string[], edges: readonly RowEdge[]): RowResult {
  const known = new Set(nodes)
  const out = new Map<string, string[]>()
  const indegree = new Map<string, number>(nodes.map((n) => [n, 0]))
  for (const e of edges) {
    if (e.from === e.to || !known.has(e.from) || !known.has(e.to)) continue
    if (!out.has(e.from)) out.set(e.from, [])
    out.get(e.from)!.push(e.to)
    indegree.set(e.to, indegree.get(e.to)! + 1)
  }
  const rows = new Map<string, number>(nodes.map((n) => [n, 0]))
  const done = new Set<string>()
  const settle = (n: string) => {
    done.add(n)
    for (const m of out.get(n) ?? []) {
      if (done.has(m)) continue // a cycle was broken at m: its row stays
      rows.set(m, Math.max(rows.get(m)!, rows.get(n)! + 1))
      indegree.set(m, indegree.get(m)! - 1)
    }
  }
  const drain = () => {
    // A queue in node order keeps ties stable; a node is ready when everything it follows is settled.
    let progressed = true
    while (progressed) {
      progressed = false
      for (const n of nodes) {
        if (!done.has(n) && indegree.get(n) === 0) {
          settle(n)
          progressed = true
        }
      }
    }
  }
  drain()
  const cyclic: string[] = []
  while (done.size < nodes.length) {
    // Break the cycle at the first unsettled node (in node order): its remaining predecessors are ignored.
    const n = nodes.find((x) => !done.has(x))!
    cyclic.push(n)
    indegree.set(n, 0)
    drain()
  }
  return { rows, cyclic }
}
