import { describe, it, expect } from 'vitest'
import { OrthogonalLayout, orthogonalLayout, type OrthogonalLayoutEdge, type OrthogonalLayoutOptions } from '../orthogonalLayout'
import { extendBoundingBoxByPoints } from '../graph'
import type { LayoutNode } from '../graphLayout'

const nodeOf = (id: string): LayoutNode => ({ id, x: NaN, y: NaN, width: 138, height: 30 })

/** Two pages, p1 -> p2 (tree), p1 with `views` sub-views, plus a route p2 -> p1. */
function pageGraph(views: number) {
  const ids = ['p1', 'p2', ...Array.from({ length: views }, (_, i) => `v${String(i).padStart(2, '0')}`)]
  const edges: OrthogonalLayoutEdge[] = [
    { source: 'p1', target: 'p2', structural: true },
    ...ids.filter(id => id.startsWith('v')).map(id => ({ source: 'p1', target: id, structural: true })),
    { source: 'p2', target: 'p1', navigationRoute: true },
  ]
  return { nodes: ids.map(nodeOf), edges }
}
const pageOnly = (id: string) => id.startsWith('p')

describe('OrthogonalLayout class', () => {
  it('orthogonalLayout() is a wrapper: same result as the class with the same options', () => {
    const { nodes, edges } = pageGraph(3)
    const opts: OrthogonalLayoutOptions = { isPageNode: pageOnly, hubBuses: false }
    const a = orthogonalLayout(nodes, edges, opts)
    const b = new OrthogonalLayout(opts).layout(nodes, edges)
    expect(b.routes).toEqual(a.routes)
    expect([...b.positions]).toEqual([...a.positions])
    expect(b.stats).toEqual(a.stats)
  })

  it('a subclass overrides the node and edge classification', () => {
    type N = LayoutNode & { kind: 'page' | 'view' }
    type E = OrthogonalLayoutEdge & { rel: 'contains' | 'goto' }
    class Sub extends OrthogonalLayout<N, E> {
      protected isPageNode(n: N) { return n.kind === 'page' }
      protected isStructural(e: E) { return e.rel === 'contains' }
      protected isNavigationRoute(e: E) { return e.rel === 'goto' }
    }
    const { nodes, edges } = pageGraph(3)
    const sub = new Sub().layout(
      nodes.map(n => ({ ...n, kind: pageOnly(n.id) ? 'page' as const : 'view' as const })),
      edges.map(e => ({ source: e.source, target: e.target, rel: e.navigationRoute ? 'goto' as const : 'contains' as const })),
    )
    const plain = orthogonalLayout(nodes, edges, { isPageNode: pageOnly })
    expect([...sub.positions]).toEqual([...plain.positions])
    expect(sub.routes).toEqual(plain.routes)
    // The views sit beside or below p1 (#559: the refinement may move them off its row).
    const p1 = sub.positions.get('p1')!
    for (const v of ['v00', 'v01', 'v02']) expect(sub.positions.get(v)!.y).toBeGreaterThanOrEqual(p1.y)
  })

  it('subclass default options apply and constructor options override them', () => {
    class Wrapping extends OrthogonalLayout {
      protected defaultOptions(): OrthogonalLayoutOptions { return { viewWrap: 2, isPageNode: pageOnly } }
    }
    expect(new Wrapping().resolveOptions().viewWrap).toBe(2)
    expect(new Wrapping({ viewWrap: 5 }).resolveOptions()).toMatchObject({ viewWrap: 5, isPageNode: pageOnly })
  })

  it('a hook sees the node it is asked about, not just an id', () => {
    const seen: string[] = []
    class Spy extends OrthogonalLayout {
      protected isPageNode(n: LayoutNode) { seen.push(n.id); return pageOnly(n.id) }
    }
    const { nodes, edges } = pageGraph(2)
    new Spy().layout(nodes, edges)
    expect(seen).toContain('p1')
  })
})

describe('viewWrap', () => {
  // The layered fan: the grid refinement may then move views off it on small maps (#559).
  const place = (views: number, viewWrap?: number) => {
    const { nodes, edges } = pageGraph(views)
    return orthogonalLayout(nodes, edges, { isPageNode: pageOnly, viewWrap, refine: false })
  }
  const vids = (n: number) => Array.from({ length: n }, (_, i) => `v${String(i).padStart(2, '0')}`)

  it('without viewWrap a long fan stays on one line', () => {
    const r = place(6)
    const ys = new Set(vids(6).map(v => r.positions.get(v)!.y))
    expect(ys.size).toBe(1)
  })

  it('wraps after N cells onto lines of the page row band, in fan order', () => {
    const r = place(6, 4)
    const p1 = r.positions.get('p1')!
    const pos = vids(6).map(v => r.positions.get(v)!)
    // First four on the page row, the last two on the next line, under the first two cells.
    for (let k = 0; k < 4; k++) expect(pos[k].y).toBe(p1.y)
    expect(pos[4].y).toBeGreaterThan(p1.y)
    expect(pos[5].y).toBe(pos[4].y)
    expect(pos[4].x).toBe(pos[0].x)
    expect(pos[5].x).toBe(pos[1].x)
    // The row below the fan (p2) sits under the wrapped line, not on it.
    expect(r.positions.get('p2')!.y).toBeGreaterThan(pos[4].y)
  })

  it('a short fan is not changed by viewWrap', () => {
    const a = place(3), b = place(3, 4)
    expect([...b.positions]).toEqual([...a.positions])
  })

  it('wrapping keeps every node in its own cell and routes everything', () => {
    const r = place(9, 4)
    const cells = new Set([...r.positions.values()].map(p => `${p.x},${p.y}`))
    expect(cells.size).toBe(r.positions.size)
    expect(r.stats.droppedEdges).toBe(0)
    expect(r.routes.every(rt => rt.length >= 2)).toBe(true)
  })
})

describe('viewWrap with busTreeEdges', () => {
  it('buses a page to its child pages across the wrapped band, never the wrapped views', () => {
    const ids = ['p1', 'p2', 'p3', ...Array.from({ length: 6 }, (_, i) => `v0${i}`)]
    const edges: OrthogonalLayoutEdge[] = [
      { source: 'p1', target: 'p2', structural: true }, { source: 'p1', target: 'p3', structural: true },
      ...ids.filter(id => id.startsWith('v')).map(id => ({ source: 'p1', target: id, structural: true })),
    ]
    const r = orthogonalLayout(ids.map(nodeOf), edges, { isPageNode: pageOnly, viewWrap: 4, busTreeEdges: true })
    const grouped = edges.map((e, i) => [e.target, r.groups[i]] as const).filter(([, g]) => g !== undefined).map(([t]) => t)
    expect(grouped.sort()).toEqual(['p2', 'p3'])
  })
})

describe('extendBoundingBoxByPoints', () => {
  const bbox = { minX: 0, maxX: 100, minY: 0, maxY: 50 }
  it('grows to take in route vertices on every side', () => {
    expect(extendBoundingBoxByPoints(bbox, [{ x: -10, y: 20 }, { x: 40, y: 80 }, { x: 130, y: 10 }, { x: 5, y: -7 }]))
      .toEqual({ minX: -10, maxX: 130, minY: -7, maxY: 80 })
  })
  it('skips non-finite points and returns the box itself when none count', () => {
    expect(extendBoundingBoxByPoints(bbox, [{ x: NaN, y: 1 }, { x: 1, y: Infinity }])).toBe(bbox)
    expect(extendBoundingBoxByPoints(bbox, [])).toBe(bbox)
  })
  it('leaves a box that already holds the points unchanged', () => {
    expect(extendBoundingBoxByPoints(bbox, [{ x: 10, y: 10 }])).toEqual(bbox)
  })
})
