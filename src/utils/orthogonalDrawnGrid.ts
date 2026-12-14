import type { OrthogonalLayoutResult } from './orthogonalLayout'

/**
 * What GraphCanvas keeps of an orthogonal run to pass its grid back (OrthogonalLayoutOptions.drawnGrid, #606): the
 * engine that drew it, the grid, and each node's output position and size.
 */
export interface DrawnGridRecord {
  engine: unknown
  grid: OrthogonalLayoutResult['grid']
  at: Map<string, { x: number; y: number; width: number; height: number }>
}

interface SizedNode { id: string; x: number; y: number; width: number; height: number; pinned?: boolean }

/** The record of a run: `nodes` are its input (for the sizes), `result` its output. */
export function recordDrawnGrid(engine: unknown, nodes: readonly SizedNode[], result: OrthogonalLayoutResult): DrawnGridRecord {
  const at = new Map<string, { x: number; y: number; width: number; height: number }>()
  for (const nd of nodes) {
    const p = result.positions.get(nd.id)
    if (p) at.set(nd.id, { x: p.x, y: p.y, width: nd.width, height: nd.height })
  }
  return { engine, grid: result.grid, at }
}

/**
 * The grid to pass back to a run on `nodes`, or undefined: only when the same engine runs again on the same nodes, at
 * the same sizes, every one pinned where the recorded run put it (to half a pixel): a re-run of that run's own output.
 * A drag, a resize (#606 review: a stale grid read at another cell size sent a lattice drawing to the channel router),
 * an added or removed node, or a caller's new positions get none, and are read as without it.
 */
export function drawnGridFor(record: DrawnGridRecord | null, engine: unknown, nodes: readonly SizedNode[]): OrthogonalLayoutResult['grid'] | undefined {
  if (!record || record.engine !== engine || record.at.size !== nodes.length) return undefined
  for (const nd of nodes) {
    const r = record.at.get(nd.id)
    if (!r || !nd.pinned || r.width !== nd.width || r.height !== nd.height) return undefined
    if (!(Math.abs(r.x - nd.x) <= 0.5 && Math.abs(r.y - nd.y) <= 0.5)) return undefined
  }
  return record.grid
}
