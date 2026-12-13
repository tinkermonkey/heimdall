import { describe, it, expect } from 'vitest'
import { OrthogonalLayout, type OrthogonalLayoutEdge } from '../orthogonalLayout'
import type { LayoutNode } from '../graphLayout'
import type { Point } from '../graph'

// What the page-map layout (the retired layout="ux-navigation") promised, held on the orthogonal
// engine through the `OrthogonalLayout` subclass a caller writes: heimdall-layout-loop's Stage 1
// post-conditions for a page tree with view fans and navigation routes (every node placed, none
// overlapping, children below their parent, views on their page's row, routes axis-parallel,
// clear of the boxes and ending on their own). The same checks run over the loop's fixtures
// before each release; this keeps the shape in the unit suite.

type PageNode = LayoutNode & { page: boolean }
type PageEdge = OrthogonalLayoutEdge & { label: 'contains' | 'navigatesTo' }

class PageMapLayout extends OrthogonalLayout<PageNode, PageEdge> {
  protected isPageNode(n: PageNode) { return n.page }
  protected isStructural(e: PageEdge) { return e.label === 'contains' }
  protected isNavigationRoute(e: PageEdge) { return e.label === 'navigatesTo' }
}

const W = 138, H = 30

/** Two sitemaps (depth 2), four views each page, then routes of every kind between them. */
function sitemap() {
  const nodes: PageNode[] = []
  const edges: PageEdge[] = []
  const page = (id: string) => nodes.push({ id, x: NaN, y: NaN, width: W, height: H, page: true })
  const view = (id: string, parent: string) => {
    nodes.push({ id, x: NaN, y: NaN, width: W, height: H, page: false })
    edges.push({ source: parent, target: id, label: 'contains' })
  }
  for (const root of ['shop', 'help']) {
    page(root)
    for (let c = 0; c < 3; c++) {
      const child = `${root}_${c}`
      page(child)
      edges.push({ source: root, target: child, label: 'contains' })
      for (let g = 0; g < 2; g++) {
        const grand = `${child}_${g}`
        page(grand)
        edges.push({ source: child, target: grand, label: 'contains' })
        for (let v = 0; v < 2; v++) view(`${grand}_v${v}`, grand)
      }
      for (let v = 0; v < 4; v++) view(`${child}_v${v}`, child)
    }
  }
  const route = (source: string, target: string) => edges.push({ source, target, label: 'navigatesTo' })
  route('shop_0_0', 'shop_2_1')
  route('shop_1_v0', 'help_0')
  route('help_1_0_v1', 'shop')
  route('shop_2', 'shop_2_0')
  route('shop_2_0', 'shop_2')
  route('help_2_v3', 'help_0_1')
  return { nodes, edges }
}

const box = (positions: Map<string, Point>, id: string) => {
  const p = positions.get(id)!
  return { l: p.x - W / 2, r: p.x + W / 2, t: p.y - H / 2, b: p.y + H / 2 }
}
const onBoundary = (p: Point, b: ReturnType<typeof box>, eps = 1) =>
  p.x >= b.l - eps && p.x <= b.r + eps && p.y >= b.t - eps && p.y <= b.b + eps &&
  (Math.abs(p.x - b.l) <= eps || Math.abs(p.x - b.r) <= eps || Math.abs(p.y - b.t) <= eps || Math.abs(p.y - b.b) <= eps)

describe('a page map on the orthogonal engine', () => {
  const { nodes, edges } = sitemap()
  const result = new PageMapLayout().layout(nodes, edges)

  it('places every node, none overlapping another', () => {
    expect(result.positions.size).toBe(nodes.length)
    for (const p of result.positions.values()) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
    const ids = nodes.map(n => n.id)
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = box(result.positions, ids[i]), b = box(result.positions, ids[j])
      const overlap = Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5
      expect(overlap, `${ids[i]} overlaps ${ids[j]}`).toBe(false)
    }
  })

  it('puts every child page below its parent and every view on its page\'s row, to its right', () => {
    for (const e of edges.filter(e => e.label === 'contains')) {
      const parent = result.positions.get(e.source)!, child = result.positions.get(e.target)!
      if (nodes.find(n => n.id === e.target)!.page) expect(child.y, `${e.target} below ${e.source}`).toBeGreaterThan(parent.y)
      else {
        expect(child.y, `${e.target} on the row of ${e.source}`).toBe(parent.y)
        expect(child.x, `${e.target} right of ${e.source}`).toBeGreaterThan(parent.x)
      }
    }
  })

  it('draws every navigation route axis-parallel, clear of the other boxes and between its own', () => {
    edges.forEach((e, i) => {
      if (e.label !== 'navigatesTo') return
      const pts = result.routes[i]
      expect(pts.length, `${e.source} -> ${e.target} has a route`).toBeGreaterThanOrEqual(2)
      for (let k = 1; k < pts.length; k++) expect(pts[k].x === pts[k - 1].x || pts[k].y === pts[k - 1].y).toBe(true)
      expect(onBoundary(pts[0], box(result.positions, e.source)), `${e.source} start on its box`).toBe(true)
      expect(onBoundary(pts[pts.length - 1], box(result.positions, e.target)), `${e.target} end on its box`).toBe(true)
      for (const n of nodes) {
        if (n.id === e.source || n.id === e.target) continue
        const b = box(result.positions, n.id)
        for (let k = 1; k < pts.length; k++) {
          const l = Math.min(pts[k - 1].x, pts[k].x), r = Math.max(pts[k - 1].x, pts[k].x)
          const t = Math.min(pts[k - 1].y, pts[k].y), bt = Math.max(pts[k - 1].y, pts[k].y)
          const crosses = r > b.l + 0.5 && l < b.r - 0.5 && bt > b.t + 0.5 && t < b.b - 0.5
          expect(crosses, `${e.source} -> ${e.target} crosses ${n.id}`).toBe(false)
        }
      }
    })
  })

  it('is deterministic', () => {
    const again = new PageMapLayout().layout(nodes, edges)
    expect([...again.positions]).toEqual([...result.positions])
    expect(again.routes).toEqual(result.routes)
  })
})
