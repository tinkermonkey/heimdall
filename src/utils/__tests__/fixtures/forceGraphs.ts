// Graphs for the force layouts' unit tests, built here so the tests need no fixture files beyond
// football.json. Each node starts on a circle, as GraphCanvas seeds nodes that carry no coordinates.
import type { LayoutEdge, LayoutNode } from '../../graphLayout'

/** Small deterministic PRNG (mulberry32), so a "random" graph is the same on every run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function circleSeed(ids: readonly string[], width: number, height: number, radius = 120): LayoutNode[] {
  return ids.map((id, i) => ({
    id,
    x: Math.cos((2 * Math.PI * i) / ids.length) * radius,
    y: Math.sin((2 * Math.PI * i) / ids.length) * radius,
    width,
    height,
  }))
}

/** One hub joined to `leaves` leaves; the loop's `pathological/star` is 400. */
export function starGraph(leaves: number, width = 138, height = 30): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
  const ids = ['hub', ...Array.from({ length: leaves }, (_, i) => `leaf${String(i).padStart(4, '0')}`)]
  return {
    nodes: circleSeed(ids, width, height),
    edges: ids.slice(1).map(id => ({ source: 'hub', target: id })),
  }
}

/**
 * 150 cards of mixed sizes (80 to 220 wide, 24 to 64 tall) on a random graph with a few more
 * edges than nodes: the shape of the loop's `medium/mixed-random`, which is not in the repo.
 */
export function mixedRandomGraph(seed = 7, n = 150): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
  const rand = seededRandom(seed)
  const nodes = circleSeed(Array.from({ length: n }, (_, i) => `n${String(i).padStart(3, '0')}`), 0, 0).map(node => ({
    ...node,
    width: Math.round(80 + rand() * 140),
    height: Math.round(24 + rand() * 40),
  }))
  const edges: LayoutEdge[] = []
  const seen = new Set<string>()
  while (edges.length < Math.round(n * 1.6)) {
    const a = Math.floor(rand() * n)
    const b = Math.floor(rand() * n)
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    if (a === b || seen.has(key)) continue
    seen.add(key)
    edges.push({ source: nodes[a].id, target: nodes[b].id })
  }
  return { nodes, edges }
}
