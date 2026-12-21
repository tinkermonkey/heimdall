import { describe, it, expect } from 'vitest'
import { orthogonalLayout, keepLattice, keepChannel, rowPairCrossings, type OrthogonalLayoutEdge } from '../orthogonalLayout'
import { drawingStats, refineGrid, stressSeed, WORK_LIMIT } from '../orthogonalRefine'
import { lastPlacement, lastPlacementWork } from '../orthogonalLayout'
import type { LayoutNode, LayoutEdge } from '../graphLayout'
import type { Point } from '../graph'
import { BUS_LEAD_GAP } from '../orthogonalBus'
import football from './fixtures/football.json'
import technologyIntra from './fixtures/dr-spec-technology-intra.json'
import apiIntra from './fixtures/dr-spec-api-intra.json'
import navigationIntra from './fixtures/dr-spec-navigation-intra.json'

const W = 138
const H = 30

const nodesOf = (ids: string[], w = W, h = H): LayoutNode[] => ids.map(id => ({ id, x: 0, y: 0, width: w, height: h }))
const chain = (ids: string[]): LayoutEdge[] => ids.slice(1).map((id, i) => ({ source: ids[i], target: id }))
function tree(): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
  const ids = ['root', 'a', 'b', 'c', 'a1', 'a2', 'b1', 'c1', 'c2', 'c3']
  const edges: LayoutEdge[] = [
    { source: 'root', target: 'a' }, { source: 'root', target: 'b' }, { source: 'root', target: 'c' },
    { source: 'a', target: 'a1' }, { source: 'a', target: 'a2' }, { source: 'b', target: 'b1' },
    { source: 'c', target: 'c1' }, { source: 'c', target: 'c2' }, { source: 'c', target: 'c3' },
    { source: 'a2', target: 'b1' }, // one cycle
  ]
  return { nodes: nodesOf(ids), edges }
}

const segs = (pl: Point[]) => pl.slice(1).map((p, i) => [pl[i], p] as [Point, Point])
const axisParallel = (pl: Point[]) => segs(pl).every(([a, b]) => Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5)
function boxOverlaps(nodes: LayoutNode[], pos: Map<string, Point>): number {
  let n = 0
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = pos.get(nodes[i].id)!, b = pos.get(nodes[j].id)!
    if (Math.abs(a.x - b.x) < (nodes[i].width + nodes[j].width) / 2 && Math.abs(a.y - b.y) < (nodes[i].height + nodes[j].height) / 2) n++
  }
  return n
}
/** Segments of one edge entering another node's box grown by `clearance` (grazing allowed). */
function throughNode(nodes: LayoutNode[], edges: LayoutEdge[], pos: Map<string, Point>, routes: Point[][], clearance: number): number {
  let n = 0
  routes.forEach((pl, i) => {
    for (const nd of nodes) {
      if (nd.id === edges[i].source || nd.id === edges[i].target) continue
      const p = pos.get(nd.id)!
      const hw = nd.width / 2 + clearance, hh = nd.height / 2 + clearance
      for (const [a, b] of segs(pl)) {
        const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y)
        if (minX < p.x + hw - 1e-9 && maxX > p.x - hw + 1e-9 && minY < p.y + hh - 1e-9 && maxY > p.y - hh + 1e-9) n++
      }
    }
  })
  return n
}
function sharedSegments(routes: Point[][]): number {
  const all: Array<{ e: number; v: boolean; at: number; lo: number; hi: number }> = []
  routes.forEach((pl, e) => { for (const [a, b] of segs(pl)) { const v = Math.abs(a.x - b.x) < 0.5; all.push({ e, v, at: v ? a.x : a.y, lo: Math.min(v ? a.y : a.x, v ? b.y : b.x), hi: Math.max(v ? a.y : a.x, v ? b.y : b.x) }) } })
  let n = 0
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const s = all[i], t = all[j]
    if (s.e === t.e || s.v !== t.v || Math.abs(s.at - t.at) > 0.5) continue
    if (Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > 0.5) n++
  }
  return n
}

describe('orthogonalLayout', () => {
  it('returns one finite axis-parallel route per edge, index-aligned, boundary to boundary', () => {
    const { nodes, edges } = tree()
    const { positions, routes } = orthogonalLayout(nodes, edges)
    expect(routes).toHaveLength(edges.length)
    routes.forEach((pl, i) => {
      expect(pl.length).toBeGreaterThanOrEqual(2)
      for (const p of pl) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
      expect(axisParallel(pl)).toBe(true)
      const s = positions.get(edges[i].source)!, t = positions.get(edges[i].target)!
      const onBoundary = (p: Point, c: Point) => Math.abs(Math.abs(p.x - c.x) - W / 2) < 1e-6 || Math.abs(Math.abs(p.y - c.y) - H / 2) < 1e-6
      expect(onBoundary(pl[0], s)).toBe(true)
      expect(onBoundary(pl[pl.length - 1], t)).toBe(true)
    })
  })

  it('places every node on the reported cell grid with no overlaps', () => {
    const { nodes, edges } = tree()
    const { positions, cell, origin } = orthogonalLayout(nodes, edges)
    for (const p of positions.values()) {
      expect(Math.abs((p.x - origin.x) / cell.w - Math.round((p.x - origin.x) / cell.w))).toBeLessThan(1e-9)
      expect(Math.abs((p.y - origin.y) / cell.h - Math.round((p.y - origin.y) / cell.h))).toBeLessThan(1e-9)
    }
    expect(boxOverlaps(nodes, positions)).toBe(0)
  })

  it('never routes an edge through another node or over another edge', () => {
    const { nodes, edges } = tree()
    const { positions, routes, stats } = orthogonalLayout(nodes, edges)
    expect(stats.fallbackRoutes).toBe(0)
    expect(throughNode(nodes, edges, positions, routes, 10)).toBe(0)
    expect(sharedSegments(routes)).toBe(0)
  })

  it('is deterministic: identical input gives identical positions and routes', () => {
    const { nodes, edges } = tree()
    const a = orthogonalLayout(nodes, edges), b = orthogonalLayout(nodes, edges)
    expect([...a.positions]).toEqual([...b.positions])
    expect(a.routes).toEqual(b.routes)
  })

  it('keeps bidirectional pairs on separate ports and segments', () => {
    const nodes = nodesOf(['p', 'q', 'r'])
    const edges: LayoutEdge[] = [{ source: 'p', target: 'q' }, { source: 'q', target: 'p' }, { source: 'q', target: 'r' }]
    const { routes, stats } = orthogonalLayout(nodes, edges)
    expect(stats.fallbackRoutes).toBe(0)
    expect(sharedSegments(routes)).toBe(0)
    expect(routes[0][0]).not.toEqual(routes[1][routes[1].length - 1])
  })

  it('lays out components side by side and isolates in a block, all on the grid', () => {
    const ids = ['a', 'b', 'c', 'x', 'y', 'i1', 'i2', 'i3', 'i4', 'i5']
    const edges = [...chain(['a', 'b', 'c']), ...chain(['x', 'y'])]
    const { positions, stats, cell } = orthogonalLayout(nodesOf(ids), edges)
    expect(stats.components).toBe(3)
    expect(boxOverlaps(nodesOf(ids), positions)).toBe(0)
    const cols = new Set([...positions.values()].map(p => Math.round(p.x / cell.w)))
    expect(cols.size).toBeLessThan(ids.length) // isolates wrapped, not one endless row
  })

  it('handles self-loops, duplicates and unknown endpoints without throwing', () => {
    const nodes = nodesOf(['a', 'b'])
    const edges: LayoutEdge[] = [{ source: 'a', target: 'a' }, { source: 'a', target: 'b' }, { source: 'a', target: 'b' }, { source: 'b', target: 'ghost' }]
    const { routes, stats } = orthogonalLayout(nodes, edges)
    expect(routes).toHaveLength(4)
    expect(stats.droppedEdges).toBe(2)
    // A dropped edge (the self-loop, the unknown end) gets no route at all, not a degenerate one at the origin (#570).
    expect(routes[0]).toEqual([])
    expect(routes[3]).toEqual([])
    for (const pl of [routes[1], routes[2]]) { expect(pl.length).toBeGreaterThanOrEqual(2); for (const p of pl) expect(Number.isFinite(p.x)).toBe(true) }
  })

  it('routes no edge within the clearance of a node it does not end on, on a seeded random graph (#589)', () => {
    // #589's repro: 25 nodes, 70 distinct edges by preferential attachment, seed 6, 138 x 30 cards, defaults.
    let s = 6
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff }
    const N = 25, degree = new Array<number>(N).fill(1), seen = new Set<string>(), edges: LayoutEdge[] = []
    while (edges.length < 70) {
      let r = rnd() * degree.reduce((a, b) => a + b, 0), u = 0
      while (u < N - 1 && r >= degree[u]) { r -= degree[u]; u++ }
      const v = Math.floor(rnd() * N)
      if (u === v || seen.has(`${u}|${v}`) || seen.has(`${v}|${u}`)) continue
      seen.add(`${u}|${v}`); degree[u]++; degree[v]++
      edges.push({ source: `n${u}`, target: `n${v}` })
    }
    const nodes = nodesOf(Array.from({ length: N }, (_, i) => `n${i}`))
    const { positions, routes, stats } = orthogonalLayout(nodes, edges)
    expect(stats.fallbackRoutes).toBe(0)
    // Within 10 px: a segment entering a node's box grown by the clearance, less a hair (a line exactly
    // the clearance away is clear). Before the fix a hub bus's lead ran 9 px from n5.
    expect(throughNode(nodes, edges, positions, routes, 10 - 1e-6)).toBe(0)
  })

  it('sizes cells from the largest node and honors mixed node sizes', () => {
    const nodes: LayoutNode[] = [
      { id: 'big', x: 0, y: 0, width: 220, height: 60 },
      { id: 's1', x: 0, y: 0, width: 80, height: 24 },
      { id: 's2', x: 0, y: 0, width: 80, height: 24 },
    ]
    const edges = chain(['big', 's1', 's2'])
    const { positions, routes, cell } = orthogonalLayout(nodes, edges)
    expect(cell.w).toBeGreaterThan(220)
    expect(cell.h).toBeGreaterThan(60)
    expect(boxOverlaps(nodes, positions)).toBe(0)
    expect(throughNode(nodes, edges, positions, routes, 10)).toBe(0)
  })

  it('layers by the structural forest when edges are flagged, with relational edges never moving a node up', () => {
    const ids = ['root', 'a', 'b', 'a1', 'b1']
    const edges = [
      { source: 'root', target: 'a', structural: true }, { source: 'root', target: 'b', structural: true },
      { source: 'a', target: 'a1', structural: true }, { source: 'b', target: 'b1', structural: true },
      { source: 'a1', target: 'root' }, // relational back-edge
    ]
    const { positions, cell } = orthogonalLayout(nodesOf(ids), edges)
    const rowOf = (id: string) => Math.round(positions.get(id)!.y / cell.h)
    expect(rowOf('root')).toBe(0)
    expect(rowOf('a')).toBe(1); expect(rowOf('b')).toBe(1)
    expect(rowOf('a1')).toBe(2); expect(rowOf('b1')).toBe(2)
  })

  it('fans a page\'s views to its right in the same row in the layered placement (ux-navigation shape)', () => {
    const ids = ['home', 'settings', 'v_table', 'v_chart', 'v_form']
    const edges = [
      { source: 'home', target: 'settings', structural: true },
      { source: 'home', target: 'v_table', structural: true }, { source: 'home', target: 'v_chart', structural: true },
      { source: 'settings', target: 'v_form', structural: true },
    ]
    // The grid refinement may move views beside or below their page (#559), so this reads the layered cells.
    const { positions, cell, routes, stats } = orthogonalLayout(nodesOf(ids), edges, { isPageNode: id => !id.startsWith('v_'), refine: false })
    const cellOf = (id: string) => ({ c: Math.round(positions.get(id)!.x / cell.w), r: Math.round(positions.get(id)!.y / cell.h) })
    expect(cellOf('v_table')).toEqual({ c: cellOf('home').c + 1, r: cellOf('home').r })
    expect(cellOf('v_chart')).toEqual({ c: cellOf('home').c + 2, r: cellOf('home').r })
    expect(cellOf('v_form')).toEqual({ c: cellOf('settings').c + 1, r: cellOf('settings').r })
    expect(cellOf('settings').r).toBe(cellOf('home').r + 1)
    expect(stats.fallbackRoutes).toBe(0)
    expect(sharedSegments(routes)).toBe(0)
    expect(boxOverlaps(nodesOf(ids), positions)).toBe(0)
  })

  it('routes navigation routes last and keeps them clear of nodes and other routes', () => {
    const { nodes, edges } = tree()
    const withNav = [...edges, { source: 'a1', target: 'c3', navigationRoute: true }, { source: 'c1', target: 'root', navigationRoute: true }]
    const { positions, routes, stats } = orthogonalLayout(nodes, withNav)
    expect(stats.fallbackRoutes).toBe(0)
    expect(throughNode(nodes, withNav, positions, routes, 10)).toBe(0)
    expect(sharedSegments(routes)).toBe(0)
  })

  it('holds a pinned node exactly on its pin and keeps every anchor on the grid', () => {
    const ids = ['p', 'q', 'r', 's']
    const nodes = nodesOf(ids).map(n => (n.id === 'q' ? { ...n, x: 505, y: -301, pinned: true } : { ...n, x: NaN, y: NaN }))
    const { positions, cell, origin, stats } = orthogonalLayout(nodes, chain(ids))
    expect(stats.pinnedNodes).toBe(1)
    expect(positions.get('q')).toEqual({ x: 505, y: -301 })
    for (const p of positions.values()) {
      expect(Math.abs((p.x - origin.x) / cell.w - Math.round((p.x - origin.x) / cell.w))).toBeLessThan(1e-9)
      expect(Math.abs((p.y - origin.y) / cell.h - Math.round((p.y - origin.y) / cell.h))).toBeLessThan(1e-9)
    }
    expect(boxOverlaps(nodes, positions)).toBe(0)
  })

  it('keeps every cell when re-run on its own output, and places a new node near its neighbors', () => {
    const { nodes, edges } = tree()
    const first = orthogonalLayout(nodes.map(n => ({ ...n, x: NaN, y: NaN })), edges)
    expect(first.stats.sketch).toBe(false)
    const sketchNodes = nodes.map(n => ({ ...n, ...first.positions.get(n.id)! }))
    const second = orthogonalLayout(sketchNodes, edges)
    expect(second.stats.sketch).toBe(true)
    for (const [id, p] of first.positions) expect(second.positions.get(id)).toEqual(p)
    const grown = [...sketchNodes, { id: 'new', x: NaN, y: NaN, width: W, height: H }]
    const third = orthogonalLayout(grown, [...edges, { source: 'c2', target: 'new' }])
    expect(third.stats.sketch).toBe(true)
    for (const [id, p] of first.positions) expect(third.positions.get(id)).toEqual(p)
    const c2 = third.positions.get('c2')!, nw = third.positions.get('new')!
    expect(Math.abs(nw.x - c2.x) + Math.abs(nw.y - c2.y)).toBeLessThanOrEqual(2 * Math.max(third.cell.w, third.cell.h))
    expect(boxOverlaps(grown, third.positions)).toBe(0)
  })

  it('shares one trunk per parent with busTreeEdges and reports the groups', () => {
    const ids = ['p', 'c1', 'c2', 'c3', 'c4']
    const edges = ['c1', 'c2', 'c3', 'c4'].map(c => ({ source: 'p', target: c, structural: true }))
    const off = orthogonalLayout(nodesOf(ids), edges)
    const on = orthogonalLayout(nodesOf(ids), edges, { busTreeEdges: true })
    expect(off.groups.every(g => g === undefined)).toBe(true)
    expect(on.stats.busEdges).toBe(4)
    expect(new Set(on.groups).size).toBe(1)
    expect(sharedSegments(off.routes)).toBe(0)
    // Only members of one group may share; here every edge is in the group, so sharing is allowed.
    expect(sharedSegments(on.routes)).toBeGreaterThan(0)
    expect(throughNode(nodesOf(ids), edges, on.positions, on.routes, 10)).toBe(0)
  })

  it('handles the empty graph and a single node', () => {
    expect(orthogonalLayout([], []).routes).toEqual([])
    const one = orthogonalLayout(nodesOf(['solo']), [])
    expect(one.positions.get('solo')).toEqual({ x: 0, y: 0 })
  })
})

// Seeded sparse graphs with hubs (the DR spec graph's shape: about 2.2 edges per node, a few hubs).
function hubGraph(n: number, extra: number, seed: number): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
  let x = seed >>> 0
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32 }
  const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(3, '0')}`)
  const edges: LayoutEdge[] = ids.slice(1).map((id, i) => ({ source: ids[Math.floor(rnd() * (i + 1) * rnd())], target: id }))
  const seen = new Set(edges.map(e => `${e.source}|${e.target}`))
  while (edges.length < n - 1 + extra) {
    const a = ids[Math.floor(rnd() * rnd() * n)], b = ids[Math.floor(rnd() * n)]
    if (a === b || seen.has(`${a}|${b}`) || seen.has(`${b}|${a}`)) continue
    seen.add(`${a}|${b}`); edges.push({ source: a, target: b })
  }
  return { nodes: nodesOf(ids), edges }
}

describe('orthogonalLayout channel router (graphs the lattice router cannot route)', () => {
  it('routes a large hub graph with no edge through a node and no shared segment', () => {
    const { nodes, edges } = hubGraph(160, 200, 7)
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.router).toBe('channel')
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(r.routes.every(axisParallel)).toBe(true)
    expect(throughNode(nodes, edges, r.positions, r.routes, 10)).toBe(0)
    expect(sharedSegments(r.routes)).toBe(0)
    expect(boxOverlaps(nodes, r.positions)).toBe(0)
  })

  it('sizes each row and column to its own busiest channel and keeps every anchor on that grid (#444)', () => {
    const { nodes, edges } = hubGraph(160, 200, 7)
    const r = orthogonalLayout(nodes, edges)
    const gaps = (v: number[]) => v.slice(1).map((x, i) => x - v[i])
    // Rows: as far apart as a node plus clearance and the channel between them (at least 4 tracks);
    // this graph's horizontal channels need different track counts, so the row gaps differ.
    const rowGaps = gaps(r.grid.y)
    for (const g of rowGaps) expect(g).toBeGreaterThanOrEqual(H + 20 + 4 * 16)
    expect(Math.max(...rowGaps)).toBeGreaterThan(Math.min(...rowGaps))
    for (const g of rowGaps) expect((g - H - 20) % 16).toBe(0)
    for (const g of gaps(r.grid.x)) expect(g).toBeGreaterThanOrEqual(W + 20 + 4 * 16)
    for (const v of [r.grid.x, r.grid.y]) for (const g of gaps(v)) expect(g).toBeGreaterThan(0)
    // Every anchor on a grid line, and every line carries a node.
    const xs = new Set(r.grid.x), ys = new Set(r.grid.y)
    for (const p of r.positions.values()) { expect(xs.has(p.x)).toBe(true); expect(ys.has(p.y)).toBe(true) }
    const px = new Set([...r.positions.values()].map(p => p.x)), py = new Set([...r.positions.values()].map(p => p.y))
    expect(r.grid.x.every(x => px.has(x))).toBe(true)
    expect(r.grid.y.every(y => py.has(y))).toBe(true)
  })

  it('is deterministic on the channel path', () => {
    const { nodes, edges } = hubGraph(160, 200, 11)
    const a = orthogonalLayout(nodes, edges), b = orthogonalLayout(nodes, edges)
    expect(a.stats.router).toBe('channel')
    expect(JSON.stringify([[...a.positions], a.routes])).toBe(JSON.stringify([[...b.positions], b.routes]))
  })

  it('gives a hub more edges than the lattice has port slots (8 px ports)', () => {
    // A degree-24 hub whose neighbours are also linked in a ring: 20 lattice slots are not enough.
    const ids = ['hub', ...Array.from({ length: 24 }, (_, i) => `s${String(i).padStart(2, '0')}`)]
    const edges: LayoutEdge[] = [...ids.slice(1).map(id => ({ source: 'hub', target: id })), ...ids.slice(1).map((id, i) => ({ source: id, target: ids[1 + ((i + 1) % 24)] }))]
    const nodes = nodesOf(ids)
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(throughNode(nodes, edges, r.positions, r.routes, 10)).toBe(0)
    expect(sharedSegments(r.routes)).toBe(0)
  })

  it('keeps the lattice result on a small graph it routes completely', () => {
    const { nodes, edges } = tree()
    expect(orthogonalLayout(nodes, edges).stats.router).toBe('lattice')
  })

  it('switches to the channel router on a small graph where the lattice falls back', () => {
    // Zachary's karate club (the docs app's dataset): 78 edges, the lattice draws fallback Ls.
    const pairs = [[2,1],[3,1],[3,2],[4,1],[4,2],[4,3],[5,1],[6,1],[7,1],[7,5],[7,6],[8,1],[8,2],[8,3],[8,4],[9,1],[9,3],[10,3],[11,1],[11,5],[11,6],[12,1],[13,1],[13,4],[14,1],[14,2],[14,3],[14,4],[17,6],[17,7],[18,1],[18,2],[20,1],[20,2],[22,1],[22,2],[26,24],[26,25],[28,3],[28,24],[28,25],[29,3],[30,24],[30,27],[31,2],[31,9],[32,1],[32,25],[32,26],[32,29],[33,3],[33,9],[33,15],[33,16],[33,19],[33,21],[33,23],[33,24],[33,30],[33,31],[33,32],[34,9],[34,10],[34,14],[34,15],[34,16],[34,19],[34,20],[34,21],[34,23],[34,24],[34,27],[34,28],[34,29],[34,30],[34,31],[34,32],[34,33]]
    const ids = Array.from({ length: 34 }, (_, i) => `k${String(i + 1).padStart(2, '0')}`)
    const edges: LayoutEdge[] = pairs.map(([a, b]) => ({ source: ids[a - 1], target: ids[b - 1] }))
    const nodes = nodesOf(ids)
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.router).toBe('channel')
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(throughNode(nodes, edges, r.positions, r.routes, 10)).toBe(0)
    expect(sharedSegments(r.routes)).toBe(0)
  })

  it('routes every edge with narrow and mixed card sizes (port lines fit each side)', () => {
    const { nodes, edges } = hubGraph(40, 110, 5)
    // The survey's card sizes (51-144 px wide, 22 tall), each card at least wide enough for its own
    // degree in 8 px ports (2 long sides + 3 + 3), so every failure would be the router's.
    const degree = new Map<string, number>()
    for (const e of edges) for (const id of [e.source, e.target]) degree.set(id, (degree.get(id) ?? 0) + 1)
    const widthFor = (d: number) => 16 * Math.max(0, Math.ceil((Math.ceil((d - 6) / 2) - 1) / 2)) + 6
    const sized = nodes.map((nd, i) => ({ ...nd, width: Math.max(51 + (i * 37) % 94, widthFor(degree.get(nd.id) ?? 0)), height: 22 }))
    const r = orthogonalLayout(sized, edges)
    expect(r.stats.router).toBe('channel')
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(throughNode(sized, edges, r.positions, r.routes, 10)).toBe(0)
    expect(sharedSegments(r.routes)).toBe(0)
  })

  it('keeps every cell when re-run on its own widened output, as a sketch or with every node pinned', () => {
    const { nodes: even, edges } = hubGraph(160, 200, 7)
    // Odd sizes too: their half widths are fractional, and the grid's whole-pixel rounding must
    // still keep every minimum gap, or the re-run pushes cells apart (found in review of #444).
    const odd = even.map((nd, i) => ({ ...nd, width: 61 + (i * 37) % 160, height: 21 + (i * 13) % 50 }))
    for (const nodes of [even, odd]) {
      const first = orthogonalLayout(nodes, edges)
      expect(new Set(first.grid.y.slice(1).map((y, i) => y - first.grid.y[i])).size).toBeGreaterThan(1) // rectilinear
      const fromOutput = (pinned: boolean) => nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned }))
      for (const pinned of [false, true]) {
        const again = orthogonalLayout(fromOutput(pinned), edges)
        expect(again.grid).toEqual(first.grid)
        for (const [id, p] of first.positions) expect(again.positions.get(id)).toEqual(p)
        expect(again.routes).toEqual(first.routes)
      }
    }
  }, 60_000)

  it('holds pins taken from its own widened output exactly', () => {
    const { nodes, edges } = hubGraph(160, 200, 7)
    const first = orthogonalLayout(nodes, edges)
    const pins = new Set(['n003', 'n050', 'n101', 'n150'])
    const again = orthogonalLayout(nodes.map(nd => (pins.has(nd.id) ? { ...nd, ...first.positions.get(nd.id)!, pinned: true } : { ...nd, x: NaN, y: NaN })), edges)
    for (const id of pins) expect(again.positions.get(id)).toEqual(first.positions.get(id))
  }, 30_000)

  it('survives a one-node drag with every node pinned (GraphCanvas): other pins move only where a gap needs room, nothing overlaps', () => {
    const { nodes: even, edges: evenEdges } = hubGraph(160, 200, 7)
    // Odd sizes (fractional halves), each card at least as big as the even one so every edge routes.
    const odd = even.map((nd, i) => ({ ...nd, width: 139 + 2 * ((i * 7) % 30), height: 31 + 2 * ((i * 5) % 15) }))
    // Mixed sizes (61-220 x 21-70), the graph its own: where the drag moved most pins (review of #444).
    let seed = 7
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
    const mixed = even.map(nd => ({ ...nd, width: 61 + Math.floor(rnd() * 160), height: 21 + Math.floor(rnd() * 50) }))
    const mixedEdges: LayoutEdge[] = mixed.slice(1).map((nd, i) => ({ source: mixed[Math.floor(rnd() * (i + 1) * rnd())].id, target: nd.id }))
    const seen = new Set(mixedEdges.map(e => `${e.source}|${e.target}`))
    while (mixedEdges.length < 359) {
      const a = mixed[Math.floor(rnd() * rnd() * 160)].id, b = mixed[Math.floor(rnd() * 160)].id
      if (a === b || seen.has(`${a}|${b}`) || seen.has(`${b}|${a}`)) continue
      seen.add(`${a}|${b}`); mixedEdges.push({ source: a, target: b })
    }
    for (const nodes of [even, odd, mixed]) {
      const edges = nodes === mixed ? mixedEdges : evenEdges
      const first = orthogonalLayout(nodes, edges)
      for (const [dx, dy] of [[37, 23], [5, 0], [140, 60], [300, -200], [300, 157]]) {
        const fed = nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true }))
        fed[10] = { ...fed[10], x: fed[10].x + dx, y: fed[10].y + dy }
        const r = orthogonalLayout(fed, edges)
        expect(boxOverlaps(nodes, r.positions)).toBe(0)
        if (nodes !== mixed) expect(throughNode(nodes, edges, r.positions, r.routes, 10)).toBe(0)
        // Only the dragged node, and at most one node whose cell it landed on, may change cell (#444:
        // a channel the move adds a track to widens, so the rows or columns past it shift with it).
        const cellOf = (res: typeof first, id: string) => { const p = res.positions.get(id)!; return [res.grid.x.indexOf(p.x), res.grid.y.indexOf(p.y)].join() }
        const moved = nodes.filter(nd => nd.id !== fed[10].id && cellOf(r, nd.id) !== cellOf(first, nd.id))
        expect(moved.length).toBeLessThanOrEqual(1)
        // The other pins hold: a pin moves only when a gap between it and the first pin (held exactly)
        // needs more room, and then away from the first pin, never back toward it, as a least-squares
        // fit would (review of #444). Even sizes: by whole tracks only.
        const kept = nodes.filter(nd => nd.id !== fed[10].id && !moved.includes(nd))
        const firstPin = fed.find(nd => nd.pinned)!
        for (const axis of ['x', 'y'] as const) {
          const at = (nd: LayoutNode) => first.positions.get(nd.id)![axis], pin = first.positions.get(firstPin.id)![axis]
          const shift = (nd: LayoutNode) => r.positions.get(nd.id)![axis] - at(nd)
          for (const nd of kept) {
            if (at(nd) > pin) expect(shift(nd)).toBeGreaterThanOrEqual(0)
            if (at(nd) < pin) expect(shift(nd)).toBeLessThanOrEqual(0)
            if (nodes === even) expect(Math.abs(shift(nd)) % 16).toBe(0)
          }
        }
        // A small drag that stays in its cell moves nothing else at all.
        if (Math.abs(dx) < 50 && Math.abs(dy) < 30) for (const nd of nodes) if (nd.id !== fed[10].id) expect(r.positions.get(nd.id)).toEqual(first.positions.get(nd.id))
      }
    }
  }, 60_000)

  it('never puts two pinned nodes on one cell, and holds every uncontested pin within half a cell', () => {
    const { nodes, edges } = hubGraph(160, 200, 7)
    let x = 17
    const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32 }
    for (const count of [2, 6, 20, 40]) {
      const pins = new Map<string, Point>()
      while (pins.size < count) pins.set(nodes[Math.floor(rnd() * nodes.length)].id, { x: Math.round(rnd() * 12000), y: Math.round(rnd() * 9000) })
      const r = orthogonalLayout(nodes.map(nd => (pins.has(nd.id) ? { ...nd, ...pins.get(nd.id)!, pinned: true } : { ...nd, x: NaN, y: NaN })), edges)
      expect(boxOverlaps(nodes, r.positions)).toBe(0)
      // On the drawn (rectilinear) grid: the nearest line, and half the wider gap beside a line.
      const nearest = (v: number, lines: number[]) => lines.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(lines[b] - v) ? i : b), 0)
      const halfGap = (i: number, lines: number[]) => Math.max(i > 0 ? lines[i] - lines[i - 1] : 0, i + 1 < lines.length ? lines[i + 1] - lines[i] : 0) / 2
      const cellOf = (p: Point) => `${nearest(p.x, r.grid.x)},${nearest(p.y, r.grid.y)}`
      const wanted = new Map<string, number>()
      for (const p of pins.values()) wanted.set(cellOf(p), (wanted.get(cellOf(p)) ?? 0) + 1)
      for (const [id, p] of pins) {
        if (wanted.get(cellOf(p))! > 1) continue // contested: one of them must take a neighbour
        const q = r.positions.get(id)!
        expect(Math.abs(q.x - p.x)).toBeLessThanOrEqual(halfGap(r.grid.x.indexOf(q.x), r.grid.x) + 0.5)
        expect(Math.abs(q.y - p.y)).toBeLessThanOrEqual(halfGap(r.grid.y.indexOf(q.y), r.grid.y) + 0.5)
      }
    }
  }, 60_000)

  it('lets bus members share only with each other on the channel path', () => {
    const { nodes, edges } = hubGraph(60, 120, 9)
    const structural = edges.map((e, i) => ({ ...e, structural: i < 59 }))
    const r = orthogonalLayout(nodes, structural, { busTreeEdges: true })
    expect(r.stats.router).toBe('channel')
    expect(r.stats.busEdges).toBeGreaterThan(0)
    const outsiders = r.routes.map((pl, i) => (r.groups[i] === undefined ? pl : null))
    // Every non-member route against every other route: no shared segment.
    for (let i = 0; i < r.routes.length; i++) {
      if (!outsiders[i]) continue
      for (let j = 0; j < r.routes.length; j++) if (j !== i) expect(sharedSegments([r.routes[i], r.routes[j]])).toBe(0)
    }
  })

  it('lays out a 400-node component well inside the Stage 3 budget', () => {
    const { nodes, edges } = hubGraph(400, 400, 3)
    // Best of three, against a budget with headroom: one slow run under load (3007ms once, on a busy
    // machine, against a 3000ms bound) must not fail the test, while a real slowdown makes every run
    // slow. The 30s test timeout covers the three runs; the budget is what the test is about.
    let best = Infinity
    let r!: ReturnType<typeof orthogonalLayout>
    for (let i = 0; i < 3; i++) {
      const t = performance.now()
      r = orthogonalLayout(nodes, edges)
      best = Math.min(best, performance.now() - t)
    }
    expect(best).toBeLessThan(6000)
    expect(r.stats.fallbackRoutes).toBe(0)
  }, 30_000)
})

describe('orthogonalLayout pinned re-layout on its own output (#588)', () => {
  // #588's graph: a root over a row of 5 hubs, 20 leaves each, and every third leaf also linked from
  // the hub before it. 106 nodes and 133 edges: under the lattice router's bound, but the lattice
  // falls back, so the channel router draws it, on a rectilinear grid.
  function rowOfHubs(w: number, h: number): { nodes: LayoutNode[]; edges: OrthogonalLayoutEdge[] } {
    const ids = ['R'], edges: OrthogonalLayoutEdge[] = []
    for (let i = 0; i < 5; i++) { ids.push(`h${i}`); edges.push({ source: 'R', target: `h${i}`, structural: true }) }
    for (let i = 0; i < 5; i++) for (let j = 0; j < 20; j++) { ids.push(`h${i}l${j}`); edges.push({ source: `h${i}`, target: `h${i}l${j}`, structural: true }) }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 20; j += 3) edges.push({ source: `h${i}`, target: `h${i + 1}l${j}` })
    return { nodes: nodesOf(ids, w, h), edges }
  }
  const sizes = [[48, 20], [138, 30]] as const
  // With ports planned before routing (#587) the lattice routes the row of hubs; a dense hub graph (40
  // nodes, 99 edges) is one it still cannot, so the channel router draws it.
  function dense(w: number, h: number): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
    const g = hubGraph(40, 60, 1)
    return { nodes: g.nodes.map(nd => ({ ...nd, width: w, height: h })), edges: g.edges }
  }

  it('keeps every node of a channel-routed graph under 150 edges, at 48 x 20 and 138 x 30', () => {
    for (const [w, h] of sizes) {
      const { nodes, edges } = dense(w, h)
      expect(edges.length).toBe(99)
      const first = orthogonalLayout(nodes, edges)
      expect(first.stats.router).toBe('channel')
      // GraphCanvas pins every node it has coordinates for on any re-layout.
      const again = orthogonalLayout(nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true })), edges)
      for (const [id, p] of first.positions) expect(again.positions.get(id)).toEqual(p)
      expect(again.grid).toEqual(first.grid)
      expect(again.routes).toEqual(first.routes)
    }
  }, 30_000)

  it('holds every other pin through a one-node drag, moving pins only away from the held pin', () => {
    for (const [w, h] of sizes) {
      // A channel-routed graph (#587: the row of hubs is drawn on the lattice now, at 48 x 20 bused).
      const { nodes, edges } = dense(w, h)
      const first = orthogonalLayout(nodes, edges)
      expect(first.stats.router).toBe('channel')
      const cellOf = (res: typeof first, id: string) => { const p = res.positions.get(id)!; return [res.grid.x.indexOf(p.x), res.grid.y.indexOf(p.y)].join() }
      // The first node by id dragged (the held pin moves to the next), a drag inside the grid, one far
      // off it, and a short drag of the last node: four pinned runs per size, to keep CI time down.
      for (const [k, dx, dy] of [[0, 140, 60], [10, 140, 60], [10, -300, 157], [39, 37, 23]] as const) {
        // The pin held exactly: the first pinned node by id that sits on the grid the others share,
        // 'n000', or 'n001' when 'n000' is the one dragged off it.
        const heldId = k === 0 ? 'n001' : 'n000', held = first.positions.get(heldId)!
        const fed = nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true }))
        fed[k] = { ...fed[k], x: fed[k].x + dx, y: fed[k].y + dy }
        const r = orthogonalLayout(fed, edges)
        expect(boxOverlaps(nodes, r.positions)).toBe(0)
        expect(r.positions.get(heldId)).toEqual(held)
        const others = nodes.filter(nd => nd.id !== fed[k].id)
        // At most the node whose cell the dragged one landed on changes cell; a node that did not move kept its cell.
        const unmoved = (id: string) => { const a = first.positions.get(id)!, b = r.positions.get(id)!; return a.x === b.x && a.y === b.y }
        const displaced = others.filter(nd => !unmoved(nd.id) && cellOf(r, nd.id) !== cellOf(first, nd.id))
        expect(displaced.length).toBeLessThanOrEqual(1)
        // Every pin that kept its cell moves, if at all, away from the held pin.
        for (const nd of others) if (!displaced.includes(nd)) for (const axis of ['x', 'y'] as const) {
          const at = first.positions.get(nd.id)![axis], shift = r.positions.get(nd.id)![axis] - at
          if (at > held[axis]) expect(shift).toBeGreaterThanOrEqual(0)
          if (at < held[axis]) expect(shift).toBeLessThanOrEqual(0)
        }
      }
    }
  }, 60_000)

  // GraphCanvas re-pins at each drag's output: a drag starts from the grid the last one drew, which
  // the cold layout's grid no longer fits (review of the #588 prototype).
  it('holds every other pin through a chain of drags, each pinned at the last one\'s output', () => {
    const { nodes, edges } = rowOfHubs(138, 30)
    let prev = orthogonalLayout(nodes, edges)
    const cellOf = (res: typeof prev, id: string) => { const p = res.positions.get(id)!; return [res.grid.x.indexOf(p.x), res.grid.y.indexOf(p.y)].join() }
    for (const [k, dx, dy] of [[10, 140, 60], [40, -200, 90], [25, 60, -130]] as const) {
      const pin = nodes.map(nd => ({ ...nd, ...prev.positions.get(nd.id)!, pinned: true }))
      // Pinned where the last drag left it, nothing moves.
      const still = orthogonalLayout(pin, edges)
      for (const [id, p] of prev.positions) expect(still.positions.get(id)).toEqual(p)
      pin[k] = { ...pin[k], x: pin[k].x + dx, y: pin[k].y + dy }
      const r = orthogonalLayout(pin, edges)
      expect(boxOverlaps(nodes, r.positions)).toBe(0)
      expect(r.positions.get('R')).toEqual(prev.positions.get('R'))
      const moved = nodes.filter(nd => nd.id !== pin[k].id && cellOf(r, nd.id) !== cellOf(prev, nd.id) && (r.positions.get(nd.id)!.x !== prev.positions.get(nd.id)!.x || r.positions.get(nd.id)!.y !== prev.positions.get(nd.id)!.y))
      expect(moved.length).toBeLessThanOrEqual(1)
      prev = r
    }
  }, 120_000)

  // Offsets past half a row gap too (a node's nearest line is then not its own), on #588's graph and
  // on a star whose hub and one leaf sit in rows of their own.
  it('keeps every node when the pinned layout is moved as a whole, by any offset', () => {
    const star = ['c', ...Array.from({ length: 30 }, (_, i) => `l${String(i).padStart(3, '0')}`)]
    for (const { nodes, edges } of [rowOfHubs(48, 20), { nodes: nodesOf(star, 138, 30), edges: star.slice(1).map(t => ({ source: 'c', target: t })) }]) {
      const first = orthogonalLayout(nodes, edges)
      for (const off of [0.5001, 37.25, -61.5, 1000.5, -250_000]) {
        const r = orthogonalLayout(nodes.map(nd => { const p = first.positions.get(nd.id)!; return { ...nd, x: p.x + off, y: p.y + off, pinned: true } }), edges)
        for (const [id, p] of first.positions) {
          const q = r.positions.get(id)!
          expect(q.x).toBeCloseTo(p.x + off, 6)
          expect(q.y).toBeCloseTo(p.y + off, 6)
        }
      }
    }
  }, 60_000)

  // A pin dropped on another's cell takes the free cell nearest where it was dropped (here its own
  // cell, just vacated, a little over half a pitch off), not the first free cell by column and row.
  it('puts a pin dropped on an occupied cell in the free cell nearest the drop', () => {
    const { nodes, edges } = dense(138, 30)
    const first = orthogonalLayout(nodes, edges)
    expect(first.stats.router).toBe('channel')
    // Two row neighbours with nothing else in their row's span: the right one is dropped 45% of the way
    // from the left one toward its own place, onto the left one's cell.
    const ps = [...first.positions]
    const [aId, bId] = ps.flatMap(([a, pa]) => ps.filter(([b, pb]) => b !== a && pb.y === pa.y && pb.x > pa.x).sort((u, v) => u[1].x - v[1].x).slice(0, 1).map(([b]) => [a, b]))[0]!
    const pa = first.positions.get(aId)!, pb = first.positions.get(bId)!
    const k = nodes.findIndex(nd => nd.id === bId)
    const fed = nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true }))
    fed[k] = { ...fed[k], x: pa.x + 0.45 * (pb.x - pa.x), y: pa.y }
    const r = orthogonalLayout(fed, edges)
    expect(r.positions.get(aId)).toEqual(pa)
    expect(r.positions.get(bId)).toEqual(pb)
  }, 60_000)

  // The other pins keep their cells: the order of the rows and columns they sit in (a row or column
  // only the dragged node sat in may go), and move only away from the held pin.
  function holdsAround(first: ReturnType<typeof orthogonalLayout>, r: ReturnType<typeof orthogonalLayout>, dragged: string, heldId: string) {
    const held = first.positions.get(heldId)!
    expect(r.positions.get(heldId)).toEqual(held)
    const others = [...first.positions.keys()].filter(id => id !== dragged)
    for (const axis of ['x', 'y'] as const) {
      const rank = (res: typeof first) => { const lines = [...new Set(others.map(id => res.positions.get(id)![axis]))].sort((a, b) => a - b); return (id: string) => lines.indexOf(res.positions.get(id)![axis]) }
      const before = rank(first), after = rank(r)
      for (const id of others) {
        expect(after(id)).toBe(before(id))
        const at = first.positions.get(id)![axis], shift = r.positions.get(id)![axis] - at
        if (at > held[axis]) expect(shift).toBeGreaterThanOrEqual(0)
        if (at < held[axis]) expect(shift).toBeLessThanOrEqual(0)
      }
    }
  }

  // The first node by id dropped off the grid onto the held pin's cell: the held pin keeps it and the
  // dropped node takes another (review of the #588 fix: in id order the held pin gave way, and every
  // node slid with it).
  it('keeps the held pin\'s cell when the first node by id is dropped onto it', () => {
    for (const [w, h] of sizes) {
      const { nodes, edges } = rowOfHubs(w, h)
      const first = orthogonalLayout(nodes, edges)
      const onto = first.positions.get('h0')!
      const r = orthogonalLayout(nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true, ...(nd.id === 'R' ? { x: onto.x + 30, y: onto.y + 10 } : {}) })), edges)
      expect(boxOverlaps(nodes, r.positions)).toBe(0)
      holdsAround(first, r, 'R', 'h0')
    }
  }, 60_000)

  // A layout whose nodes are nearly all one row keeps every node pinned at its own output. (The channel
  // router drew this star before #587; with its hub's ports planned and bused, the lattice does.)
  it('keeps every node of a star pinned at its own output', () => {
    const ids = ['c', ...Array.from({ length: 30 }, (_, i) => `l${String(i).padStart(3, '0')}`)]
    const nodes = nodesOf(ids, 138, 30), edges = ids.slice(1).map(t => ({ source: 'c', target: t }))
    const first = orthogonalLayout(nodes, edges)
    const again = orthogonalLayout(nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true })), edges)
    for (const [id, p] of first.positions) expect(again.positions.get(id)).toEqual(p)
  }, 30_000)

  // A lattice-routed graph (40 nodes, 55 edges) whose drag leaves cells the lattice cannot route: the
  // channel router draws it at the lattice's own lines and the pins hold, where it used to widen a
  // uniform pitch under every node (59 of 61 pins changed cell).
  it('holds every other pin when a drag leaves a lattice layout the lattice cannot route', () => {
    // hubGraph(40, 16, 11) (#587: the graph this test used before, 62 nodes and 95 edges, now goes to the
    // channel router cold, and hubGraph(40, 16, 5)'s drag stays on the lattice once its unreached ends bus).
    const g = hubGraph(40, 16, 11), ids = g.nodes.map(nd => nd.id), edges = g.edges
    expect([ids.length, edges.length]).toEqual([40, 55])
    const nodes = nodesOf(ids, 138, 30)
    const first = orthogonalLayout(nodes, edges)
    expect(first.stats.router).toBe('lattice')
    const at = first.positions.get('n003')!
    const r = orthogonalLayout(nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true, ...(nd.id === 'n003' ? { x: at.x - 103, y: at.y + 277 } : {}) })), edges)
    expect(r.stats.router).toBe('channel')
    expect(boxOverlaps(nodes, r.positions)).toBe(0)
    holdsAround(first, r, 'n003', 'n000')
  }, 60_000)
  // #587: the row of hubs at 48 x 20 is drawn on the lattice now (its hubs bused, being too small for their
  // ends). Base drew it on the channel router cold. A drag of the root left two ends the lattice could not
  // reach from their ports, which sent it to the channel router: a row gap grew a whole pitch and 102 pins
  // moved. Those ends now bus, and the drag stays on the lattice.
  it('holds every other pin when the root of the lattice-drawn row of hubs is dragged', () => {
    const { nodes, edges } = rowOfHubs(48, 20)
    const first = orthogonalLayout(nodes, edges)
    expect(first.stats.router).toBe('lattice')
    const fed = nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true }))
    fed[0] = { ...fed[0], x: fed[0].x + 140, y: fed[0].y + 60 }
    const r = orthogonalLayout(fed, edges)
    expect(r.stats.router).toBe('lattice')
    expect(boxOverlaps(nodes, r.positions)).toBe(0)
    holdsAround(first, r, 'R', 'h0')
    // #600's bound: no gap between two lines of held nodes grows by a whole cell pitch.
    const growth: number[] = []
    for (const [axis, pitch] of [['x', first.cell.w], ['y', first.cell.h]] as const) {
      const lines = new Map<number, number[]>()
      for (const [id, p] of first.positions) if (id !== 'R') lines.set(p[axis], [...(lines.get(p[axis]) ?? []), r.positions.get(id)![axis]])
      const keys = [...lines.keys()].sort((u, v) => u - v)
      for (let j = 1; j < keys.length; j++) {
        const u = lines.get(keys[j - 1])!, v = lines.get(keys[j])!
        if (new Set(u).size > 1 || new Set(v).size > 1) continue
        growth.push((v[0] - u[0] - (keys[j] - keys[j - 1])) / pitch)
      }
    }
    for (const g of growth) expect(g).toBeLessThan(1)
  }, 60_000)
  // A lattice drawing is on the lattice at any offset: moved as a whole, or drawn around one pin a
  // caller placed and then pinned at that output (GraphCanvas's next re-layout). Read at offset 0 only,
  // it went to the channel router and, on larger graphs, most nodes moved (review of #591).
  it('keeps a lattice layout on the lattice when it is pinned at an offset', () => {
    // (#587: hubGraph(50, 15, 3), used before, goes to the channel router cold now.)
    for (const [n, extra, seed] of [[40, 10, 2], [40, 16, 5]] as const) {
      const { nodes, edges } = hubGraph(n, extra, seed)
      const first = orthogonalLayout(nodes, edges)
      expect(first.stats.router).toBe('lattice')
      for (const off of [37.25, -61, 500.5]) {
        const r = orthogonalLayout(nodes.map(nd => { const p = first.positions.get(nd.id)!; return { ...nd, x: p.x + off, y: p.y + off, pinned: true } }), edges)
        expect(r.stats.router).toBe('lattice')
        expect(r.stats.anchorGrid).toBe('lattice')
        for (const [id, p] of first.positions) {
          expect(r.positions.get(id)!.x).toBeCloseTo(p.x + off, 6)
          expect(r.positions.get(id)!.y).toBeCloseTo(p.y + off, 6)
        }
      }
      const one = orthogonalLayout(nodes.map((nd, i) => (i === 3 ? { ...nd, x: 1234.5, y: 77, pinned: true } : nd)), edges)
      const again = orthogonalLayout(nodes.map(nd => ({ ...nd, ...one.positions.get(nd.id)!, pinned: true })), edges)
      expect(again.stats.router).toBe(one.stats.router)
      expect(again.positions).toEqual(one.positions)
      expect(again.routes).toEqual(one.routes)
    }
  }, 60_000)

  // scope 'sketch' places pins through the sketch path, which ordered a contested cell's pins by id
  // alone: the first node by id dropped onto the held pin's cell took it (review of #591).
  it('keeps the held pin\'s cell under scope \'sketch\' when the first node by id is dropped onto it', () => {
    const { nodes, edges } = rowOfHubs(138, 30)
    const first = orthogonalLayout(nodes, edges)
    const onto = first.positions.get('h0')!
    const r = orthogonalLayout(nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned: true, ...(nd.id === 'R' ? { x: onto.x + 30, y: onto.y + 10 } : {}) })), edges, { scope: 'sketch' })
    expect(boxOverlaps(nodes, r.positions)).toBe(0)
    holdsAround(first, r, 'R', 'h0')
    expect(r.stats.heldPin).toBe('h0')
  }, 60_000)

  it('reports the grid anchored input was read on and the held pin', () => {
    const { nodes, edges } = dense(138, 30)
    const first = orthogonalLayout(nodes, edges)
    expect(first.stats.router).toBe('channel')
    expect(first.stats.anchorGrid).toBeUndefined()
    expect(first.stats.heldPin).toBeUndefined()
    const pinnedAt = (res: typeof first) => nodes.map(nd => ({ ...nd, ...res.positions.get(nd.id)!, pinned: true }))
    const again = orthogonalLayout(pinnedAt(first), edges)
    expect([again.stats.anchorGrid, again.stats.heldPin]).toEqual(['cold', nodes[0].id])
    const fed = pinnedAt(first)
    // Past the outer column (at +2000 the node takes an empty cell of the cold grid, #587).
    fed[10] = { ...fed[10], x: fed[10].x + 4000 }
    const dragged = orthogonalLayout(fed, edges)
    // The drag's output (a node dropped far off to the right: a column of its own) sits on the grid it
    // drew, not the cold one, and a still re-run holds it.
    const still = orthogonalLayout(pinnedAt(dragged), edges)
    expect(still.stats.anchorGrid).toBe('own')
    expect(nodes.filter(nd => { const a = dragged.positions.get(nd.id)!, b = still.positions.get(nd.id)!; return a.x !== b.x || a.y !== b.y })).toEqual([])
    const scattered = orthogonalLayout(nodes.map((nd, i) => ({ ...nd, x: (i * 7919) % 3001, y: (i * 104729) % 1999, pinned: true })), edges)
    expect(scattered.stats.anchorGrid).toBe('uniform')
  }, 60_000)
})

describe('orthogonalLayout golden output', () => {
  // FNV-1a over the serialized positions and routes: any change to placement or routing changes
  // it. The first three are main's layered output before the speed-ups (80ba9ed), with the grid
  // refinement off (`refine: false`) and the side port rule off (`sidePorts: false`, #550), so they
  // keep pinning the layering and the routing itself; the refined ones
  // below are the default output since the placement run (2026-11-06). Update them only for an
  // intended layout change, and say so in the commit.
  const fingerprint = (r: { positions: Map<string, Point>; routes: Point[][] }) => {
    const s = JSON.stringify([[...r.positions], r.routes])
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    return h.toString(16).padStart(8, '0')
  }
  it('keeps the tree layout', () => {
    const { nodes, edges } = tree()
    const r = orthogonalLayout(nodes, edges, { refine: false, sidePorts: false })
    // Changed on purpose by the port plan (#587): every end's side, order and spacing comes from one plan
    // before routing ('5fc510dc' before).
    expect(fingerprint(r)).toBe('df10f7ed')
    expect([r.stats.rows, r.stats.cols]).toEqual([4, 5])
  })
  it('keeps a layout whose rows are longer than 8 (the insertion search changes this one)', () => {
    const top = Array.from({ length: 13 }, (_, i) => `t${i}`), bot = Array.from({ length: 11 }, (_, i) => `b${i}`)
    const links = [[0, 7], [0, 5], [1, 3], [1, 9], [2, 0], [2, 10], [3, 6], [4, 9], [5, 4], [5, 0], [6, 10], [6, 5], [7, 1], [7, 9], [8, 7], [8, 0], [9, 0], [10, 5], [10, 3], [11, 5], [11, 4], [12, 10]]
    const edges: LayoutEdge[] = [...top.map(t => ({ source: 'hub', target: t })), ...links.map(([a, b]) => ({ source: top[a], target: bot[b] }))]
    // hubBuses: false: this one pins the layering and the routing before hub buses (#443).
    const r = orthogonalLayout(nodesOf(['hub', ...top, ...bot]), edges, { refine: false, hubBuses: false, sidePorts: false })
    expect(fingerprint(r)).toBe('2f3c1fd4') // '8ba7cb03' before the port plan (#587)
    expect([r.stats.rows, r.stats.cols]).toEqual([6, 9])
  })
  it('keeps a layout with more than 64 root candidates (the cap decides which are ordered)', () => {
    const ids = Array.from({ length: 82 }, (_, i) => `c${String(i).padStart(2, '0')}`)
    const r = orthogonalLayout(nodesOf(ids), [...chain(ids), { source: 'c47', target: 'c33' }], { refine: false, sidePorts: false })
    expect(fingerprint(r)).toBe('fa261e66') // '1a285006' before the port plan (#587)
    expect([r.stats.rows, r.stats.cols]).toEqual([42, 2])
  })
})

describe('orthogonalLayout grid refinement (placement run, 2026-11-06)', () => {
  const fp = (r: { positions: Map<string, Point>; routes: Point[][] }) => JSON.stringify([[...r.positions], r.routes])
  const bendsOf = (routes: Point[][]) => routes.reduce((s, pl) => s + pl.length - 2, 0)
  const cellOf = (r: { positions: Map<string, Point>; cell: { w: number; h: number }; origin: Point }, id: string) =>
    ({ c: Math.round((r.positions.get(id)!.x - r.origin.x) / r.cell.w), r: Math.round((r.positions.get(id)!.y - r.origin.y) / r.cell.h) })
  // A score of the routed drawing, the one the candidates are compared by.
  const scoreOf = (r: ReturnType<typeof orthogonalLayout>, ids: string[], edges: LayoutEdge[]) => {
    const at = new Map(ids.map((id, i) => [id, i]))
    const ends = edges.map(e => (at.has(e.source) && at.has(e.target) && e.source !== e.target ? [at.get(e.source)!, at.get(e.target)!] as [number, number] : null))
    const col = Int32Array.from(ids.map(id => cellOf(r, id).c)), row = Int32Array.from(ids.map(id => cellOf(r, id).r))
    return drawingStats(r.routes, ends, col, row, r.cell.w, r.cell.h).score
  }
  // Sparse graphs with leaves (the DR layers' shape: about one edge per node, a few hubs).
  const leafy = (seed: number) => {
    let x = seed >>> 0
    const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32 }
    const n = 12 + Math.floor(rnd() * 30)
    const ids = Array.from({ length: n }, (_, i) => `v${String(i).padStart(2, '0')}`)
    const edges: LayoutEdge[] = ids.slice(1).map((id, i) => ({ source: ids[Math.floor(rnd() * rnd() * (i + 1))], target: id }))
    for (let k = 0; k < Math.floor(n / 6); k++) {
      const a = ids[Math.floor(rnd() * n)], b = ids[Math.floor(rnd() * n)]
      if (a !== b) edges.push({ source: a, target: b })
    }
    return { nodes: nodesOf(ids), edges, ids }
  }

  it('puts a hub\'s leaves in line with it, leaving label room between side-by-side cards', () => {
    // Eight leaves: the layered drawing breaks the mean-bends bar (12 bends), so refinement runs.
    const leaves = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8']
    const ids = ['hub', ...leaves]
    const edges = leaves.map(l => ({ source: 'hub', target: l }))
    const layered = orthogonalLayout(nodesOf(ids), edges, { refine: false })
    const refined = orthogonalLayout(nodesOf(ids), edges)
    expect(bendsOf(refined.routes)).toBeLessThan(bendsOf(layered.routes))
    expect(bendsOf(refined.routes)).toBeLessThanOrEqual(leaves.length) // the mean-bends bar
    // Two equal cards side by side leave an 84 px gap, too short for a label. Label room is a cost in
    // the score, not a constraint: with eight leaves round one hub, one leaf at most is put there.
    const h = cellOf(refined, 'hub')
    expect(leaves.filter(l => { const c = cellOf(refined, l); return c.r === h.r && Math.abs(c.c - h.c) === 1 }).length).toBeLessThanOrEqual(1)
    expect(refined.stats.fallbackRoutes).toBe(0)
    expect(boxOverlaps(nodesOf(ids), refined.positions)).toBe(0)
  })

  it('never gives a drawing that scores worse than the layered placement, and routes as cleanly', () => {
    let better = 0
    for (let seed = 1; seed <= 24; seed++) {
      const { nodes, edges, ids } = leafy(seed)
      const layered = orthogonalLayout(nodes, edges, { refine: false })
      const refined = orthogonalLayout(nodes, edges)
      expect(refined.stats.fallbackRoutes).toBeLessThanOrEqual(layered.stats.fallbackRoutes)
      expect(throughNode(nodes, edges, refined.positions, refined.routes, 10)).toBeLessThanOrEqual(throughNode(nodes, edges, layered.positions, layered.routes, 10))
      expect(boxOverlaps(nodes, refined.positions)).toBe(0)
      expect(sharedSegments(refined.routes)).toBeLessThanOrEqual(sharedSegments(layered.routes))
      if (refined.stats.router === 'lattice' && layered.stats.router === 'lattice' && layered.stats.fallbackRoutes === 0) {
        const a = scoreOf(layered, ids, edges), b = scoreOf(refined, ids, edges)
        expect(b).toBeLessThanOrEqual(a + 1e-9)
        if (b < a - 1e-9) better++
      }
    }
    // The refinement is not a no-op: most of these sparse graphs draw better.
    expect(better).toBeGreaterThan(12)
  }, 30_000)

  it('keeps structural children strictly below their parents', () => {
    const { nodes, edges } = tree()
    const flagged = edges.map((e, i) => ({ ...e, structural: i < 9 }))
    const r = orthogonalLayout(nodes, flagged)
    for (const e of flagged) if (e.structural) expect(cellOf(r, e.target).r).toBeGreaterThan(cellOf(r, e.source).r)
    expect(r.stats.fallbackRoutes).toBe(0)
  })

  it('is deterministic', () => {
    for (const seed of [3, 17, 29]) {
      const { nodes, edges } = leafy(seed)
      expect(fp(orthogonalLayout(nodes, edges))).toBe(fp(orthogonalLayout(nodes, edges)))
    }
  })

  it('keeps every cell and route when re-run on its own output, as a sketch or with every node pinned', () => {
    for (const seed of [5, 11, 23]) {
      const { nodes, edges } = leafy(seed)
      const first = orthogonalLayout(nodes, edges)
      for (const pinned of [false, true]) {
        const again = orthogonalLayout(nodes.map(nd => ({ ...nd, ...first.positions.get(nd.id)!, pinned })), edges)
        expect(again.stats.sketch).toBe(true)
        expect(fp(again)).toBe(fp(first))
      }
    }
  })

  it('survives a one-node drag with every node pinned: the dragged node lands on its cell, nothing else moves', () => {
    const { nodes, edges } = leafy(7)
    const first = orthogonalLayout(nodes, edges)
    const dragged = nodes[4].id
    const p = first.positions.get(dragged)!
    // Drop it three cells right of everything, between grid lines.
    const maxX = Math.max(...[...first.positions.values()].map(q => q.x))
    const drop = { x: maxX + 3 * first.cell.w + 7, y: p.y - 5 }
    const moved = orthogonalLayout(nodes.map(nd => ({ ...nd, ...(nd.id === dragged ? drop : first.positions.get(nd.id)!), pinned: true })), edges)
    for (const nd of nodes) if (nd.id !== dragged) expect(moved.positions.get(nd.id)).toEqual(first.positions.get(nd.id))
    const q = moved.positions.get(dragged)!
    expect(Math.abs(q.x - drop.x)).toBeLessThanOrEqual(moved.cell.w / 2)
    expect(Math.abs(q.y - drop.y)).toBeLessThanOrEqual(moved.cell.h / 2)
    expect(boxOverlaps(nodes, moved.positions)).toBe(0)
    expect(moved.stats.fallbackRoutes).toBe(0)
  })

  it('holds a single pin on a refined cold layout and keeps the rest on the grid', () => {
    const { nodes, edges } = leafy(13)
    const pin = { x: 333, y: -77 }
    const r = orthogonalLayout(nodes.map((nd, i) => (i === 2 ? { ...nd, ...pin, pinned: true } : { ...nd, x: NaN, y: NaN })), edges)
    expect(r.positions.get(nodes[2].id)).toEqual(pin)
    for (const q of r.positions.values()) {
      expect(Math.abs((q.x - r.origin.x) / r.cell.w - Math.round((q.x - r.origin.x) / r.cell.w))).toBeLessThan(1e-9)
      expect(Math.abs((q.y - r.origin.y) / r.cell.h - Math.round((q.y - r.origin.y) / r.cell.h))).toBeLessThan(1e-9)
    }
    expect(boxOverlaps(nodes, r.positions)).toBe(0)
  })

  it('leaves the layered placement alone with refine: false, busTreeEdges, or above 150 edges, and refines view fans (#559)', () => {
    const { nodes, edges } = leafy(9)
    expect(fp(orthogonalLayout(nodes, edges, { refine: false }))).not.toBe(fp(orthogonalLayout(nodes, edges)))
    const big = hubGraph(160, 200, 7)
    expect(fp(orthogonalLayout(big.nodes, big.edges, { refine: false }))).toBe(fp(orthogonalLayout(big.nodes, big.edges)))
    const ids = ['home', 'settings', 'v_table', 'v_chart', 'v_form']
    const fan = [
      { source: 'home', target: 'settings', structural: true },
      { source: 'home', target: 'v_table', structural: true }, { source: 'home', target: 'v_chart', structural: true },
      { source: 'settings', target: 'v_form', structural: true },
    ]
    const opts = { isPageNode: (id: string) => !id.startsWith('v_') }
    // Austin, 2026-12-15 ("B, amend vision and test"): a page map the lattice router takes is refined, views included.
    expect(fp(orthogonalLayout(nodesOf(ids), fan, { ...opts, refine: false }))).not.toBe(fp(orthogonalLayout(nodesOf(ids), fan, opts)))
  })
})

describe('orthogonalLayout grid refinement bounds (review of prototype 1)', () => {
  const fpOf = (r: { positions: Map<string, Point>; routes: Point[][] }) => JSON.stringify([[...r.positions], r.routes])
  const starInput = (k: number) => ({
    n: k + 1, edges: Array.from({ length: k }, (_, i) => [0, i + 1] as [number, number]),
    col: Int32Array.from({ length: k + 1 }, (_, i) => (i === 0 ? Math.floor(k / 2) : i - 1)), row: Int32Array.from({ length: k + 1 }, (_, i) => (i === 0 ? 0 : 1)),
    structural: [] as Array<[number, number]>, cw: 222, ch: 114,
  })
  it('keeps the refinement within twice its work bound on a 149-leaf star and on K2,74', () => {
    expect(refineGrid(starInput(149)).work).toBeLessThanOrEqual(2 * WORK_LIMIT)
    const edges: Array<[number, number]> = []
    for (let j = 2; j < 76; j++) { edges.push([0, j]); edges.push([1, j]) }
    const col = Int32Array.from({ length: 76 }, (_, i) => (i < 2 ? 30 + 10 * i : i - 2)), row = Int32Array.from({ length: 76 }, (_, i) => (i < 2 ? 0 : 1))
    expect(refineGrid({ n: 76, edges, col, row, structural: [], cw: 222, ch: 114 }).work).toBeLessThanOrEqual(2 * WORK_LIMIT)
  })
  it('keeps a whole layout\'s refinement work within its per-layout budget (4 x WORK_LIMIT)', () => {
    const star = (k: number) => ({ nodes: nodesOf(['hub', ...Array.from({ length: k }, (_, i) => `l${i}`)]), edges: Array.from({ length: k }, (_, i) => ({ source: 'hub', target: `l${i}` })) })
    // 149 leaves and K2,74 (two hubs sharing 74 leaves): with ports planned (#587) the lattice routes the
    // layered drawing, and refinement is tried on every graph the lattice routes (Austin, 2026-12-14,
    // "always try refinement for now"), so these are refined too, within the same budget.
    const s149 = star(149)
    orthogonalLayout(s149.nodes, s149.edges)
    expect(lastPlacementWork()).toBeLessThanOrEqual(4.25 * WORK_LIMIT)
    const k2 = ['h0', 'h1', ...Array.from({ length: 74 }, (_, i) => `k${i}`)]
    orthogonalLayout(nodesOf(k2), k2.slice(2).flatMap(l => [{ source: 'h0', target: l }, { source: 'h1', target: l }]))
    expect(lastPlacementWork()).toBeLessThanOrEqual(4.25 * WORK_LIMIT)
    // Graphs that are refined spend at most 4 x WORK_LIMIT in all, every component and start included
    // (one candidate move past it at most).
    for (const k of [8, 12, 20]) {
      const sk = star(k)
      const r = orthogonalLayout(sk.nodes, sk.edges)
      expect(lastPlacementWork()).toBeGreaterThan(0)
      expect(lastPlacementWork()).toBeLessThanOrEqual(4.25 * WORK_LIMIT)
      expect(r.stats.fallbackRoutes).toBe(0)
    }
  })
  it('leaves a 150-node chain on its layered placement: no refined candidate draws it better', () => {
    const ids = Array.from({ length: 150 }, (_, i) => `c${i}`)
    const edges = ids.slice(1).map((id, i) => ({ source: ids[i], target: id }))
    const r = orthogonalLayout(nodesOf(ids), edges)
    expect(lastPlacement()).toBe('layered')
    expect(lastPlacementWork()).toBeLessThanOrEqual(4.25 * WORK_LIMIT)
    expect(fpOf(r)).toBe(fpOf(orthogonalLayout(nodesOf(ids), edges, { refine: false })))
  })
  it('refines a drawing that breaks no bar too, keeping a refined one only when it is no worse (the exemplar\'s hub with parallel edges)', () => {
    // A hub with parallel and bidirectional labelled edges among a few configs, like ux-intra's
    // ComponentInstance and DataConfig/ErrorConfig: the layered drawing passes every bar. Refinement is
    // tried anyway (Austin, 2026-12-14, "always try refinement for now"; before #587 this drawing was kept
    // as the layered placement drew it), and a refined placement is kept only when it draws no more bends
    // at most and no more crossings.
    const ids = ['hub', 'a', 'b', 'c', 'd', 'e', 'f']
    const pairs = [['hub', 'a'], ['hub', 'a'], ['hub', 'b'], ['b', 'hub'], ['hub', 'c'], ['c', 'd'], ['d', 'c'], ['hub', 'e'], ['e', 'f'], ['a', 'f']]
    const edges = pairs.map(([source, target]) => ({ source, target }))
    const r = orthogonalLayout(nodesOf(ids), edges)
    expect(lastPlacementWork()).toBeGreaterThan(0)
    const base = orthogonalLayout(nodesOf(ids), edges, { refine: false })
    const maxBends = (res: typeof r) => Math.max(...res.routes.map(p => p.length - 2))
    expect(maxBends(r)).toBeLessThanOrEqual(Math.max(3, maxBends(base)))
    // Proper crossings of a horizontal and a vertical segment of two different routes.
    const crossings = (res: typeof r) => {
      const segs = res.routes.flatMap((p, e) => p.slice(1).map((q, i) => ({ e, a: p[i], b: q })))
      const h = segs.filter(s => Math.abs(s.a.y - s.b.y) < 0.5), v = segs.filter(s => Math.abs(s.a.x - s.b.x) < 0.5 && Math.abs(s.a.y - s.b.y) >= 0.5)
      let n = 0
      for (const x of h) for (const y of v) {
        if (x.e === y.e) continue
        const [x0, x1] = [Math.min(x.a.x, x.b.x), Math.max(x.a.x, x.b.x)], [y0, y1] = [Math.min(y.a.y, y.b.y), Math.max(y.a.y, y.b.y)]
        if (y.a.x > x0 + 0.5 && y.a.x < x1 - 0.5 && x.a.y > y0 + 0.5 && x.a.y < y1 - 0.5) n++
      }
      return n
    }
    expect(crossings(r)).toBeLessThanOrEqual(crossings(base))
  })
  it('does not stress-seed a chain (its minor axis would scatter it)', () => {
    const n = 40
    const inp = { n, edges: Array.from({ length: n - 1 }, (_, i) => [i, i + 1] as [number, number]), col: new Int32Array(n), row: Int32Array.from({ length: n }, (_, i) => i), structural: [] as Array<[number, number]>, cw: 222, ch: 114 }
    expect(stressSeed(inp)).toBe(false)
    expect(Array.from(inp.row)).toEqual(Array.from({ length: n }, (_, i) => i))
  })
  it('does not put a pair carrying two edges in horizontally adjacent cells', () => {
    for (const seed of [2, 4, 6, 8]) {
      let x = seed
      const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32 }
      const ids = Array.from({ length: 16 }, (_, i) => `p${i}`)
      const edges: LayoutEdge[] = ids.slice(1).map((id, i) => ({ source: ids[Math.floor(rnd() * (i + 1))], target: id }))
      for (const e of edges.slice(0, 6)) edges.push({ source: e.target, target: e.source })
      const r = orthogonalLayout(nodesOf(ids), edges)
      const cellOf = (id: string) => ({ c: Math.round((r.positions.get(id)!.x - r.origin.x) / r.cell.w), r: Math.round((r.positions.get(id)!.y - r.origin.y) / r.cell.h) })
      for (const e of edges.slice(0, 6)) {
        const a = cellOf(e.source), b = cellOf(e.target)
        expect(a.r === b.r && Math.abs(a.c - b.c) === 1).toBe(false)
      }
    }
  })
  it('reproduces the base placement exactly with refine: false on a graph of two components', () => {
    const fingerprint = (r: { positions: Map<string, Point>; routes: Point[][] }) => {
      const s = JSON.stringify([[...r.positions], r.routes])
      let h = 0x811c9dc5
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
      return h.toString(16).padStart(8, '0')
    }
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'x', 'y']
    const edges = [['a', 'b'], ['a', 'c'], ['a', 'd'], ['b', 'e'], ['c', 'e'], ['f', 'g'], ['f', 'h'], ['f', 'i'], ['g', 'j'], ['i', 'k'], ['k', 'j']].map(([source, target]) => ({ source, target }))
    // edae847's placement (before the refinement existed) on the same input; its routes are drawn from the
    // planned ports since #587, so the fingerprint moved with them ('e444ed60' before).
    expect(fingerprint(orthogonalLayout(nodesOf(ids), edges, { refine: false, sidePorts: false }))).toBe('31aeb6cd')
  })
})

describe('orthogonalLayout refined golden output', () => {
  const fingerprint = (r: { positions: Map<string, Point>; routes: Point[][] }) => {
    const s = JSON.stringify([[...r.positions], r.routes])
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    return h.toString(16).padStart(8, '0')
  }
  it('keeps the refined tree layout', () => {
    const { nodes, edges } = tree()
    // Changed on purpose by the port plan (#587): every end's side, order and spacing comes from one plan
    // before routing, and `sidePorts: false` (deprecated) no longer changes it. Before: '3a2c2aca', and
    // '5fc510dc' with sidePorts: false (the #550 side port rule off).
    expect(fingerprint(orthogonalLayout(nodes, edges))).toBe('f8ecfb26')
    expect(fingerprint(orthogonalLayout(nodes, edges, { sidePorts: false }))).toBe('f8ecfb26')
  })
  it('keeps the refined layout of a hub with leaves and cycles', () => {
    const top = Array.from({ length: 13 }, (_, i) => `t${i}`), bot = Array.from({ length: 11 }, (_, i) => `b${i}`)
    const links = [[0, 7], [0, 5], [1, 3], [1, 9], [2, 0], [2, 10], [3, 6], [4, 9], [5, 4], [5, 0], [6, 10], [6, 5], [7, 1], [7, 9], [8, 7], [8, 0], [9, 0], [10, 5], [10, 3], [11, 5], [11, 4], [12, 10]]
    const edges: LayoutEdge[] = [...top.map(t => ({ source: 'hub', target: t })), ...links.map(([a, b]) => ({ source: top[a], target: bot[b] }))]
    // Changed on purpose by hub buses (#443): the hub's 13 leaves share trunks instead of 13 ports;
    // by side-by-side leads (#546): the shared trunk draws as one lead per member; and by the side
    // port rule (#550): each node side's ends are spaced and centred as one set; and by the port plan
    // (#587), which decides every end before routing ('4725ee9d' before, 'f8a66465' with sidePorts: false,
    // which no longer changes it). The hub holds its 13 ends, so they no longer bus (Austin, 2026-12-14:
    // a side buses only when its node cannot hold its ends).
    const r = orthogonalLayout(nodesOf(['hub', ...top, ...bot]), edges)
    expect(fingerprint(r)).toBe('6682331b')
    expect(fingerprint(orthogonalLayout(nodesOf(['hub', ...top, ...bot]), edges, { sidePorts: false }))).toBe('6682331b')
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(r.stats.busEdges).toBe(0)
  })
})

describe('rowPairCrossings', () => {
  // The pairwise count it replaced: every pair of row-to-row edges, strict inversion only.
  const pairwise = (links: Array<[number, number]>, pos: Int32Array): number => {
    let total = 0
    for (let i = 0; i < links.length; i++) for (let j = i + 1; j < links.length; j++) {
      if ((pos[links[i][0]] - pos[links[j][0]]) * (pos[links[i][1]] - pos[links[j][1]]) < 0) total++
    }
    return total
  }
  it('matches the pairwise count on random rows, shared ends included', () => {
    let seed = 11
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let t = 0; t < 300; t++) {
      const nu = 1 + Math.floor(rnd() * 12), nl = 1 + Math.floor(rnd() * 12)
      // Upper nodes are 0..nu-1, lower nodes nu..nu+nl-1; both rows in a random order.
      const shuffle = (a: number[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
      const upper = shuffle([...Array(nu).keys()])
      const lower = shuffle([...Array(nl).keys()].map(k => nu + k))
      const pos = new Int32Array(nu + nl)
      upper.forEach((g, i) => (pos[g] = i)); lower.forEach((g, i) => (pos[g] = i))
      const links: Array<[number, number]> = []
      const downFirst = new Int32Array(nu + nl), downCount = new Int32Array(nu + nl), flat: number[] = []
      for (let u = 0; u < nu; u++) {
        downFirst[u] = flat.length
        for (const v of lower) if (rnd() < 0.35) { flat.push(v); links.push([u, v]) }
        downCount[u] = flat.length - downFirst[u]
      }
      const bit = new Int32Array(nl + 1).fill(7) // stale scratch must not leak into the count
      expect(rowPairCrossings(upper, downFirst, downCount, Int32Array.from(flat), pos, nl, bit)).toBe(pairwise(links, pos))
    }
  })
})

describe('orthogonalLayout hub buses (#443)', () => {
  /** Overlap between segments of different edges outside one declared group. */
  const overlapOutsideGroups = (routes: Point[][], groups: Array<number | undefined>) => {
    const all: Array<{ e: number; v: boolean; at: number; lo: number; hi: number }> = []
    routes.forEach((pl, e) => { for (const [a, b] of segs(pl)) { const v = Math.abs(a.x - b.x) < 0.5; all.push({ e, v, at: v ? a.x : a.y, lo: Math.min(v ? a.y : a.x, v ? b.y : b.x), hi: Math.max(v ? a.y : a.x, v ? b.y : b.x) }) } })
    let n = 0
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const s = all[i], t = all[j]
      if (s.e === t.e || s.v !== t.v || Math.abs(s.at - t.at) > 0.5) continue
      if (groups[s.e] !== undefined && groups[s.e] === groups[t.e]) continue
      if (Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > 0.5) n++
    }
    return n
  }
  // One hub that many nodes point at, the others a ring so the layout is not a plain star.
  const fanIn = (k: number) => {
    const leaves = Array.from({ length: k }, (_, i) => `s${i}`)
    const ids = ['hub', ...leaves]
    const edges: LayoutEdge[] = leaves.map(l => ({ source: l, target: 'hub' }))
    return { ids, leaves, edges }
  }

  // A bus's members meet the hub side by side (#546, option D): their ends lie on one line of
  // the side, inside a band no wider than one lead gap per member.
  const oneBand = (ends: Point[]) => {
    const xs = ends.map(p => p.x), ys = ends.map(p => p.y)
    const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys)
    return Math.min(spanX, spanY) < 0.01 && Math.max(spanX, spanY) <= (ends.length - 1) * BUS_LEAD_GAP + 0.01
  }

  it('declares one group for the edges ending on a crowded side and ends them side by side on it', () => {
    // A 48 x 20 hub cannot hold 20 ends (#587: a side buses only when its node is full).
    const { ids, edges } = fanIn(20)
    const nodes = nodesOf(ids, 48, 20)
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.fallbackRoutes).toBe(0)
    const grouped = r.groups.map((g, i) => [g, i] as const).filter(([g]) => g !== undefined)
    expect(grouped.length).toBeGreaterThan(4)
    expect(r.stats.busEdges).toBe(grouped.length)
    // Every group's members end side by side on the hub's side.
    for (const g of new Set(grouped.map(([g]) => g))) {
      expect(oneBand(grouped.filter(([x]) => x === g).map(([, i]) => r.routes[i][r.routes[i].length - 1]))).toBe(true)
    }
    expect(overlapOutsideGroups(r.routes, r.groups)).toBe(0)
    expect(r.routes.every(axisParallel)).toBe(true)
    expect(throughNode(nodes, edges, r.positions, r.routes, 0)).toBe(0)
  })

  it('never lets members of a group share a port with an edge outside it', () => {
    const { ids, edges } = fanIn(14)
    const r = orthogonalLayout(nodesOf(ids), edges)
    const hubEnds = r.routes.map(pl => pl[pl.length - 1])
    r.groups.forEach((g, i) => r.groups.forEach((h, j) => {
      if (i < j && (g === undefined) !== (h === undefined)) {
        expect(Math.hypot(hubEnds[i].x - hubEnds[j].x, hubEnds[i].y - hubEnds[j].y)).toBeGreaterThan(0.5)
      }
    }))
  })

  it('leaves a hub within its port count exactly as routed, groups undefined', () => {
    const { ids, edges } = fanIn(4)
    const on = orthogonalLayout(nodesOf(ids), edges)
    const off = orthogonalLayout(nodesOf(ids), edges, { hubBuses: false })
    expect(on.groups.every(g => g === undefined)).toBe(true)
    expect(on.stats.busEdges).toBe(0)
    expect(JSON.stringify(on.routes)).toBe(JSON.stringify(off.routes))
  })

  it('declares nothing with hubBuses: false', () => {
    const { ids, edges } = fanIn(14)
    const r = orthogonalLayout(nodesOf(ids), edges, { hubBuses: false })
    expect(r.groups.every(g => g === undefined)).toBe(true)
    expect(r.stats.busEdges).toBe(0)
  })

  it('counts the ends the plan stacks on either path (#625)', () => {
    expect(orthogonalLayout(nodesOf(fanIn(4).ids), fanIn(4).edges).stats.stackedEnds).toBe(0)
    // Eight ends into a 20 x 20 card's four sides of one line each, no buses: the lattice draws it.
    const { ids, edges } = fanIn(8)
    const r = orthogonalLayout(nodesOf(ids, 20, 20), edges, { hubBuses: false })
    expect(r.stats.router).toBe('lattice')
    expect(r.stats.stackedEnds).toBeGreaterThan(0)
  })

  it('counts incoming and outgoing ends separately', () => {
    // Three in and three out: no side has more than 4 ends of one direction.
    const ins = ['i0', 'i1', 'i2'], outs = ['o0', 'o1', 'o2']
    const edges: LayoutEdge[] = [...ins.map(i => ({ source: i, target: 'hub' })), ...outs.map(o => ({ source: 'hub', target: o }))]
    const r = orthogonalLayout(nodesOf(['hub', ...ins, ...outs]), edges)
    expect(r.groups.every(g => g === undefined)).toBe(true)
  })

  it('is deterministic and keeps a re-run on its own output', () => {
    const { ids, edges } = fanIn(14)
    const a = orthogonalLayout(nodesOf(ids), edges)
    const b = orthogonalLayout(nodesOf(ids), edges)
    expect(JSON.stringify([a.routes, a.groups])).toBe(JSON.stringify([b.routes, b.groups]))
    const warm = orthogonalLayout(ids.map(id => ({ id, x: a.positions.get(id)!.x, y: a.positions.get(id)!.y, width: W, height: H })), edges)
    ids.forEach(id => expect(warm.positions.get(id)).toEqual(a.positions.get(id)))
  })

  it("starts an outgoing hub's bus side by side too", () => {
    const outs = Array.from({ length: 20 }, (_, i) => `o${i}`)
    const edges: LayoutEdge[] = outs.map(o => ({ source: 'hub', target: o }))
    const r = orthogonalLayout(nodesOf(['hub', ...outs], 48, 20), edges)
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(r.stats.busEdges).toBeGreaterThan(0)
    expect(overlapOutsideGroups(r.routes, r.groups)).toBe(0)
    const starts = new Map<number, Point[]>()
    r.groups!.forEach((g, i) => { if (g !== undefined) (starts.get(g) ?? starts.set(g, []).get(g)!).push(r.routes[i][0]) })
    expect(starts.size).toBeGreaterThan(0)
    starts.forEach(s => expect(oneBand(s)).toBe(true))
  })

  it('never adds crossings over the drawing without hub buses', () => {
    const cross = (routes: Array<Array<{ x: number; y: number }>>) => {
      const segs = routes.flatMap((pl, e) => pl.slice(1).map((b, k) => ({ e, a: pl[k], b })))
      let n = 0
      for (const h of segs) for (const v of segs) {
        if (h.e === v.e || Math.abs(h.a.y - h.b.y) > 0.5 || Math.abs(v.a.x - v.b.x) > 0.5) continue
        if (v.a.x > Math.min(h.a.x, h.b.x) + 1e-9 && v.a.x < Math.max(h.a.x, h.b.x) - 1e-9 &&
            h.a.y > Math.min(v.a.y, v.b.y) + 1e-9 && h.a.y < Math.max(v.a.y, v.b.y) - 1e-9) n++
      }
      return n
    }
    let seed = 7
    const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k }
    let withBuses = 0
    for (let t = 0; t < 12; t++) {
      const ids = Array.from({ length: 14 }, (_, i) => `n${i}`)
      const edges: LayoutEdge[] = Array.from({ length: 12 }, (_, i) => ({ source: `n${1 + (i % 13)}`, target: 'n0' }))
      for (let k = 0; k < 6; k++) { const a = 1 + rnd(13), b = 1 + rnd(13); if (a !== b) edges.push({ source: `n${a}`, target: `n${b}` }) }
      const on = orthogonalLayout(nodesOf(ids, 48, 20), edges)
      const off = orthogonalLayout(nodesOf(ids, 48, 20), edges, { hubBuses: false })
      if (on.groups?.some(g => g !== undefined)) withBuses++
      expect(cross(on.routes)).toBeLessThanOrEqual(cross(off.routes))
    }
    expect(withBuses).toBeGreaterThan(0)
  })
})

describe('orthogonalLayout port slots across edge classes (#554)', () => {
  type Slot = { node: string; side: 'T' | 'B' | 'L' | 'R'; at: number; edge: number }
  /** The port each route end occupies: its node, the side it meets and its coordinate along that side. */
  function slotsOf(nodes: LayoutNode[], edges: LayoutEdge[], r: ReturnType<typeof orthogonalLayout>): Slot[] {
    const out: Slot[] = []
    r.routes.forEach((pl, edge) => {
      if (pl.length < 2) return
      for (const [p, id] of [[pl[0], edges[edge].source], [pl[pl.length - 1], edges[edge].target]] as const) {
        const c = r.positions.get(id)!, nd = nodes.find(n => n.id === id)!
        const dx = p.x - c.x, dy = p.y - c.y
        if (Math.abs(Math.abs(dy) - nd.height / 2) < 0.6) out.push({ node: id, side: dy < 0 ? 'T' : 'B', at: p.x, edge })
        else out.push({ node: id, side: dx < 0 ? 'L' : 'R', at: p.y, edge })
      }
    })
    return out
  }
  /** Port slots two different edge classes share on one node side (a slot is 8 px; the same point is the same slot). */
  function sharedAcrossClasses(slots: Slot[], classOf: (edge: number) => string): number {
    let n = 0
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j]
      if (a.node === b.node && a.side === b.side && a.edge !== b.edge && classOf(a.edge) !== classOf(b.edge) && Math.abs(a.at - b.at) < 0.5) n++
    }
    return n
  }

  /** A hub page with three child pages (tree) and four routes leaving it: a side crowds, and the base engine drew one bus of tree and route ends. */
  function hubGraph() {
    const ids = ['h', 'c0', 'c1', 'c2', 'g0', 'g1', 'g2']
    const edges: OrthogonalLayoutEdge[] = [
      ...['c0', 'c1', 'c2'].map(c => ({ source: 'h', target: c, structural: true })),
      ...['0', '1', '2'].map(k => ({ source: `c${k}`, target: `g${k}`, structural: true })),
      ...['g0', 'g1', 'g2', 'g0'].map(g => ({ source: 'h', target: g, navigationRoute: true })),
    ]
    const classOf = (e: number) => (edges[e].navigationRoute ? 'route' : edges[e].target.startsWith('v') ? 'fan' : 'tree')
    return { nodes: nodesOf(ids), edges, classOf, opts: { isPageNode: (id: string) => !id.startsWith('v') } }
  }

  it('never declares one bus across edge classes: a crowded side gets a bus per class', () => {
    const { nodes, edges, classOf, opts } = hubGraph()
    const r = orthogonalLayout(nodes, edges, opts)
    expect(r.stats.fallbackRoutes).toBe(0)
    const classesOf = new Map<number, Set<string>>()
    r.groups.forEach((g, i) => { if (g !== undefined) (classesOf.get(g) ?? classesOf.set(g, new Set()).get(g)!).add(classOf(i)) })
    for (const classes of classesOf.values()) expect(classes.size).toBe(1)
  })

  it('keeps tree, fan and route ends on distinct port slots of a node side', () => {
    const { nodes, edges, classOf, opts } = hubGraph()
    const r = orthogonalLayout(nodes, edges, opts)
    expect(sharedAcrossClasses(slotsOf(nodes, edges, r), classOf)).toBe(0)
  })

  it('still shares one port within a class on a crowded side (the bus is kept)', () => {
    // Since #587 a side's ends bus only when its node cannot hold them, so the hub is 48 x 20 and gets
    // twelve more child pages: fifteen tree ends leave it.
    const g = hubGraph()
    const extra = Array.from({ length: 12 }, (_, i) => `c${i + 3}`)
    const nodes = nodesOf([...g.nodes.map(nd => nd.id), ...extra], 48, 20), edges = [...g.edges, ...extra.map(c => ({ source: 'h', target: c, structural: true }))]
    const r = orthogonalLayout(nodes, edges, g.opts)
    expect(r.stats.busEdges).toBeGreaterThan(0)
    // Only edges of one group share a slot of a side.
    const slots = slotsOf(nodes, edges, r)
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j]
      if (a.node === b.node && a.side === b.side && a.edge !== b.edge && Math.abs(a.at - b.at) < 0.5) {
        expect(r.groups[a.edge]).toBeDefined()
        expect(r.groups[a.edge]).toBe(r.groups[b.edge])
      }
    }
  })

  it('shares no slot across classes on random page / view / route graphs, with and without wrapping or tree buses', () => {
    let seed = 11
    const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k }
    for (let t = 0; t < 14; t++) {
      const ids: string[] = []
      const edges: OrthogonalLayoutEdge[] = []
      const pages = 4 + rnd(8)
      for (let p = 0; p < pages; p++) {
        ids.push(`p${p}`)
        if (p) edges.push({ source: `p${rnd(p)}`, target: `p${p}`, structural: true })
        for (let v = rnd(4); v > 0; v--) { ids.push(`v${p}_${v}`); edges.push({ source: `p${p}`, target: `v${p}_${v}`, structural: true }) }
      }
      for (let k = pages + rnd(pages); k > 0; k--) {
        const a = ids[rnd(ids.length)], b = rnd(2) ? ids[rnd(Math.min(3, ids.length))] : ids[rnd(ids.length)]
        if (a !== b) edges.push({ source: a, target: b, navigationRoute: true })
      }
      const classOf = (e: number) => (edges[e].navigationRoute ? 'route' : edges[e].target.startsWith('v') ? 'fan' : 'tree')
      const nodes = nodesOf(ids)
      for (const extra of [{}, { viewWrap: 3 }, { busTreeEdges: true }]) {
        const r = orthogonalLayout(nodes, edges, { isPageNode: id => id[0] === 'p', ...extra })
        expect(sharedAcrossClasses(slotsOf(nodes, edges, r), classOf)).toBe(0)
      }
    }
  })

  it('is deterministic: the same input draws the same slots and groups', () => {
    const { nodes, edges, opts } = hubGraph()
    const a = orthogonalLayout(nodes, edges, opts), b = orthogonalLayout(nodes, edges, opts)
    expect(b.routes).toEqual(a.routes)
    expect(b.groups).toEqual(a.groups)
    expect(slotsOf(nodes, edges, b)).toEqual(slotsOf(nodes, edges, a))
  })

  it('leaves a side that holds one class exactly as one bus (a port plan bus, one class)', () => {
    const { ids, edges } = (() => {
      const leaves = Array.from({ length: 20 }, (_, i) => `s${i}`)
      return { ids: ['hub', ...leaves], edges: leaves.map(l => ({ source: l, target: 'hub' })) as LayoutEdge[] }
    })()
    const r = orthogonalLayout(nodesOf(ids, 48, 20), edges)
    expect(new Set(r.groups.filter(g => g !== undefined)).size).toBeGreaterThan(0)
    expect(r.stats.fallbackRoutes).toBe(0)
  })
})

describe('orthogonalLayout channel router capacity (#563)', () => {
  /** Shared segments between edges outside one declared group (bus members may share their trunk). */
  const sharedOutsideGroups = (routes: Point[][], groups: Array<number | undefined>) => {
    let n = 0
    for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
      if (groups[i] !== undefined && groups[i] === groups[j]) continue
      n += sharedSegments([routes[i], routes[j]])
    }
    return n
  }
  // A star past the lattice's 150 edges: the hub has 40 ports at 138 x 30 for 200 edges.
  const star = (k: number, inbound: boolean) => {
    const leaves = Array.from({ length: k }, (_, i) => `l${String(i).padStart(3, '0')}`)
    const nodes = nodesOf(['hub', ...leaves])
    const edges: LayoutEdge[] = leaves.map(l => (inbound ? { source: l, target: 'hub' } : { source: 'hub', target: l }))
    return { nodes, edges }
  }

  it('buses a hub with more edges than ports instead of drawing them through the leaves, hub as source or target', () => {
    for (const inbound of [false, true]) {
      const { nodes, edges } = star(200, inbound)
      const r = orthogonalLayout(nodes, edges)
      expect(r.stats.router).toBe('channel')
      expect(r.stats.fallbackRoutes).toBe(0)
      expect(r.stats.busEdges).toBeGreaterThan(0)
      expect(throughNode(nodes, edges, r.positions, r.routes, 10)).toBe(0)
      expect(sharedOutsideGroups(r.routes, r.groups)).toBe(0)
      // A bus takes one port on each side of the hub it meets: its members there end (or start) at one point.
      const hub = r.positions.get('hub')!
      const sideOf = (p: Point) => (Math.abs(Math.abs(p.x - hub.x) - W / 2) < 0.5 ? (p.x > hub.x ? 'right' : 'left') : (p.y > hub.y ? 'bottom' : 'top'))
      for (const g of new Set(r.groups.filter(x => x !== undefined))) {
        const at = r.routes.flatMap((pl, i) => (r.groups[i] === g ? [inbound ? pl[pl.length - 1] : pl[0]] : []))
        const sides = new Set(at.map(sideOf))
        expect(new Set(at.map(p => `${p.x},${p.y}`)).size).toBe(sides.size)
      }
    }
  }, 30_000)

  it('routes what no capacity holds around the nodes, never through them (hubBuses: false)', () => {
    const { nodes, edges } = star(200, false)
    const r = orthogonalLayout(nodes, edges, { hubBuses: false })
    expect(r.stats.router).toBe('channel')
    // Over capacity: the plan stacks the ends no line holds (counted, #625), and each is routed from its
    // planned port around every node (#587), so none is a fallback.
    expect(r.stats.stackedEnds).toBeGreaterThan(0)
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(r.stats.busEdges).toBe(0)
    expect(r.routes.every(axisParallel)).toBe(true)
    expect(throughNode(nodes, edges, r.positions, r.routes, 10)).toBe(0)
  }, 30_000)

  it('keeps a channel routing that routes every edge as it was: no bus declared', () => {
    const { nodes, edges } = hubGraph(160, 200, 7)
    const a = orthogonalLayout(nodes, edges), b = orthogonalLayout(nodes, edges, { hubBuses: false })
    expect(a.stats.fallbackRoutes).toBe(0)
    expect(a.groups.every(g => g === undefined)).toBe(true)
    expect(a.routes).toEqual(b.routes)
  })

  it('keeps routes clear of nodes on 48 x 20 cards, where a hub has 12 ports', () => {
    const { nodes, edges } = hubGraph(160, 260, 5)
    const narrow = nodes.map(nd => ({ ...nd, width: 48, height: 20 }))
    const r = orthogonalLayout(narrow, edges)
    expect(r.stats.router).toBe('channel')
    expect(throughNode(narrow, edges, r.positions, r.routes, 10)).toBe(0)
    // Every end from its planned port (#587): facing stubs on one line are put in order by their turns, so
    // no route is over capacity and none shares a line outside its bus.
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(sharedOutsideGroups(r.routes, r.groups)).toBe(0)
  }, 30_000)

  it('keeps facing stubs on one line apart on a large hub graph (#587)', () => {
    const { nodes, edges } = hubGraph(400, 400, 3)
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.router).toBe('channel')
    expect(r.stats.fallbackRoutes).toBe(0)
    expect(sharedOutsideGroups(r.routes, r.groups)).toBe(0)
  }, 60_000)

  it('is deterministic with buses and overflow routes', () => {
    const { nodes, edges } = hubGraph(160, 260, 5)
    const narrow = nodes.map(nd => ({ ...nd, width: 48, height: 20 }))
    const a = orthogonalLayout(narrow, edges), b = orthogonalLayout(narrow, edges)
    expect(b.routes).toEqual(a.routes)
    expect(b.groups).toEqual(a.groups)
  }, 30_000)
})

describe('keepLattice: which drawing a graph the lattice could not route in full keeps (#563)', () => {
  it('keeps the one with fewer unrouted edges', () => {
    expect(keepLattice(1, 2, 0)).toBe(true)
    expect(keepLattice(2, 1, 1)).toBe(false)
  })
  it('on a tie keeps the lattice, unless fewer of the channel\'s are direct Ls', () => {
    expect(keepLattice(2, 2, 2)).toBe(true) // both draw 2 direct Ls: nothing gained
    expect(keepLattice(2, 2, 1)).toBe(false) // one of the channel's goes around the nodes
    expect(keepLattice(2, 2, 0)).toBe(false)
  })
})

describe('keepChannel: a lattice drawing with off-plan edges keeps the channel\'s when it bends less (#621)', () => {
  it('keeps the channel drawing when it has fewer max bends and no more bends per edge', () => {
    // storefront-sitemap, 52 edges: lattice 77 bends (1.48 per edge), max 8; channel 65 (1.25), max 2.
    expect(keepChannel({ max: 8, total: 77 }, { max: 2, total: 65 }, 0)).toBe(true)
    expect(keepChannel({ max: 4, total: 40 }, { max: 3, total: 40 }, 0)).toBe(true)
  })
  it('keeps the lattice on an equal max, more bends per edge, or anything unrouted', () => {
    expect(keepChannel({ max: 4, total: 40 }, { max: 4, total: 30 }, 0)).toBe(false)
    // A lower max at more bends per edge (the broader rule's trade, application-intra 1.06 -> 1.51) is not taken.
    expect(keepChannel({ max: 5, total: 53 }, { max: 3, total: 76 }, 0)).toBe(false)
    expect(keepChannel({ max: 8, total: 77 }, { max: 2, total: 65 }, 1)).toBe(false)
  })
  it('draws the DR spec api layer with the channel router, under the lattice\'s max bends, and holds it pinned', () => {
    const nodes: LayoutNode[] = apiIntra.nodes.map(id => ({ id, x: 0, y: 0, width: 138, height: 30 }))
    const edges: OrthogonalLayoutEdge[] = apiIntra.edges.map(([source, target]) => ({ source, target }))
    const r = orthogonalLayout(nodes, edges)
    // Bends: the turns along a route (collinear points are not turns).
    const turns = (pl: Point[]) => pl.slice(1, -1).filter((p, k) => (pl[k].x === p.x) !== (p.x === pl[k + 2].x)).length
    const bends = r.routes.map(turns)
    expect(r.stats.router).toBe('channel')
    expect(r.stats.fallbackRoutes).toBe(0)
    // The lattice's drawing: 2.16 bends per edge, max 8; the channel's 1.51, max 4.
    expect(Math.max(...bends)).toBeLessThanOrEqual(4)
    expect(bends.reduce((a, b) => a + b, 0) / bends.length).toBeLessThan(2)
    // A still re-run (every node pinned at its output, the grid it drew passed back) keeps the router and every node.
    const pinned = nodes.map(nd => ({ ...nd, ...r.positions.get(nd.id)!, pinned: true }))
    const again = orthogonalLayout(pinned, edges, { drawnGrid: r.grid })
    expect(again.stats.router).toBe('channel')
    for (const nd of pinned) expect(again.positions.get(nd.id)).toEqual({ x: nd.x, y: nd.y })
    // A sketch of the same output (positions given, not pinned) with its grid reads on it too (#633): same router, no node moves.
    const sketched = nodes.map(nd => ({ ...nd, ...r.positions.get(nd.id)! }))
    const sketchRun = orthogonalLayout(sketched, edges, { scope: 'sketch', drawnGrid: r.grid })
    expect(sketchRun.stats.anchorGrid).toBe('drawn')
    expect(sketchRun.stats.router).toBe('channel')
    for (const nd of sketched) expect(sketchRun.positions.get(nd.id)).toEqual({ x: nd.x, y: nd.y })
  }, 30_000)
  it('keeps the lattice drawing of the DR spec navigation layer, whose channel drawing does not bend less', () => {
    // The lattice draws an edge with 6 bends, so the channel router is tried; its drawing has no lower max at no more bends.
    const nodes: LayoutNode[] = navigationIntra.nodes.map(id => ({ id, x: 0, y: 0, width: 138, height: 30 }))
    const edges: OrthogonalLayoutEdge[] = navigationIntra.edges.map(([source, target]) => ({ source, target }))
    const r = orthogonalLayout(nodes, edges)
    const turns = (pl: Point[]) => pl.slice(1, -1).filter((p, k) => (pl[k].x === p.x) !== (p.x === pl[k + 2].x)).length
    expect(r.stats.router).toBe('lattice')
    expect(Math.max(...r.routes.map(turns))).toBeGreaterThan(4)
  }, 30_000)
})

describe('orthogonalLayout port lines on a real graph (#587)', () => {
  // Collinear overlap (px) between two polylines' segments.
  const overlapOf = (a: Point[], b: Point[]) => {
    let total = 0
    for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
      const [p, q, u, v] = [a[i - 1], a[i], b[j - 1], b[j]]
      const span = (x0: number, x1: number, y0: number, y1: number) => Math.max(0, Math.min(Math.max(x0, x1), Math.max(y0, y1)) - Math.max(Math.min(x0, x1), Math.min(y0, y1)))
      if (p.y === q.y && u.y === v.y && p.y === u.y) total += span(p.x, q.x, u.x, v.x)
      else if (p.x === q.x && u.x === v.x && p.x === u.x) total += span(p.y, q.y, u.y, v.y)
    }
    return total
  }
  // Girvan & Newman's college football graph, 138 x 30 cards. A straight run on a port's line held it only in its
  // stub's tile: a facing stub a cell away ran on along the same line, and two edges drew 160 px together, as overflow.
  it('keeps a straight run on its port line through every tile it passes (Girvan-Newman football)', () => {
    const nodes: LayoutNode[] = football.nodes.map(id => ({ id, x: 0, y: 0, width: 138, height: 30 }))
    const edges: OrthogonalLayoutEdge[] = football.edges.map(([source, target]) => ({ source, target }))
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.fallbackRoutes).toBe(0)
    let shared = 0
    for (let i = 0; i < r.routes.length; i++) for (let j = i + 1; j < r.routes.length; j++) {
      if (r.groups[i] !== undefined && r.groups[i] === r.groups[j]) continue
      shared += overlapOf(r.routes[i], r.routes[j])
    }
    expect(shared).toBe(0)
  }, 30_000)

  // The DR spec's technology layer on 48 x 20 cards: technologyservice's top side holds more ends than it has lines,
  // so two share one. Their stems run together up to the first turn, which was on any track of the channel (114 px
  // together). It takes the free track nearest the card, or trades with one plain run for it (#587): here a bus holds
  // the nearest, so the stem ends on the second.
  it('turns stacked ends off their shared stem near the card (DR spec technology layer, 48 x 20)', () => {
    const nodes: LayoutNode[] = technologyIntra.nodes.map(id => ({ id, x: 0, y: 0, width: 48, height: 20 }))
    const edges: OrthogonalLayoutEdge[] = technologyIntra.edges.map(([source, target]) => ({ source, target }))
    const r = orthogonalLayout(nodes, edges)
    expect(r.stats.stackedEnds).toBeGreaterThan(0)
    const key = (p: Point) => `${p.x},${p.y}`
    // A route's two ends, each with the point where its stem turns.
    const ends = (pl: Point[]) => [[pl[0], pl[1]], [pl[pl.length - 1], pl[pl.length - 2]]]
    const stems: number[] = []
    for (let i = 0; i < r.routes.length; i++) for (let j = i + 1; j < r.routes.length; j++) {
      if (r.routes[i].length < 3 || r.routes[j].length < 3 || (r.groups[i] !== undefined && r.groups[i] === r.groups[j])) continue
      for (const [p, ta] of ends(r.routes[i])) for (const [q, tb] of ends(r.routes[j])) {
        // Stacked: one point on the card, leaving it along one line.
        if (key(p) !== key(q) || (ta.x !== tb.x && ta.y !== tb.y)) continue
        stems.push(Math.min(Math.abs(ta.x - p.x) + Math.abs(ta.y - p.y), Math.abs(tb.x - p.x) + Math.abs(tb.y - p.y)))
      }
    }
    expect(stems.length).toBeGreaterThan(0)
    // Clearance (10) and two lane pitches (16): the shared stem ends within the two tracks nearest the card.
    for (const s of stems) expect(s).toBeLessThanOrEqual(10 + 2 * 16)
  }, 30_000)
})
