import { describe, it, expect } from 'vitest'
import { OrthogonalLayout, lastPlacement, type OrthogonalLayoutEdge } from '../orthogonalLayout'
import { routeChannels, type ChannelRouteInput } from '../orthogonalChannelRouter'
import { planPorts } from '../orthogonalPorts'
import type { LayoutNode } from '../graphLayout'
import type { Point } from '../graph'

// How the orthogonal engine places a page map (#559): within each page tree, rows by page-tree depth
// alone, each page over its last child page; the trees packed onto shelves; and navigation routes
// priced like every other edge. That is the layered placement (refine: false here); on a map the
// lattice router takes, the grid refinement may then move views beside or below their page (Austin,
// 2026-12-15: "B, amend vision and test"; large maps: "shelves + follow-up").

type PageNode = LayoutNode & { page: boolean }
type PageEdge = OrthogonalLayoutEdge & { label: 'contains' | 'navigatesTo' }

class PageMapLayout extends OrthogonalLayout<PageNode, PageEdge> {
  protected isPageNode(n: PageNode) { return n.page }
  protected isStructural(e: PageEdge) { return e.label === 'contains' }
  protected isNavigationRoute(e: PageEdge) { return e.label === 'navigatesTo' }
}

const W = 138, H = 30

function build(spec: { pages: Array<[string, string | null]>; views: Array<[string, string]>; routes: Array<[string, string]> }) {
  const nodes: PageNode[] = []
  const edges: PageEdge[] = []
  for (const [id, parent] of spec.pages) {
    nodes.push({ id, x: NaN, y: NaN, width: W, height: H, page: true })
    if (parent) edges.push({ source: parent, target: id, label: 'contains' })
  }
  for (const [id, parent] of spec.views) {
    nodes.push({ id, x: NaN, y: NaN, width: W, height: H, page: false })
    edges.push({ source: parent, target: id, label: 'contains' })
  }
  for (const [source, target] of spec.routes) edges.push({ source, target, label: 'navigatesTo' })
  return { nodes, edges }
}

describe('page map placement (#559)', () => {
  // Two page trees; a route from the first tree's deepest page to the second tree's root.
  const tierSpec = {
    pages: [['home', null], ['a', 'home'], ['a1', 'a'], ['a2', 'a'], ['b', 'home'], ['settings', null], ['s1', 'settings']],
    views: [['home_v', 'home'], ['a1_v', 'a1'], ['s1_v', 's1']],
    routes: [['a1', 'settings'], ['a2', 's1']],
  } satisfies Parameters<typeof build>[0]
  const tiers = build(tierSpec)
  // docs-app-pages, from the layout loop's fixtures (#638, #641).
  const docsApp = build({
    pages: [['dashboard', null], ['analytics', 'dashboard'], ['reports', 'dashboard'], ['settings', null], ['profile', 'settings'], ['security', 'settings']],
    views: [
      ['metrics', 'dashboard'], ['charts', 'dashboard'], ['export', 'dashboard'], ['help', 'dashboard'], ['trends', 'analytics'], ['comparison', 'analytics'],
      ['pdf', 'reports'], ['csv', 'reports'], ['account', 'settings'], ['preferences', 'settings'], ['help', 'settings'], ['twofa', 'profile'], ['sessions', 'profile'],
    ],
    routes: [['dashboard', 'settings'], ['metrics', 'settings'], ['charts', 'profile'], ['analytics', 'security'], ['trends', 'settings'], ['reports', 'profile'], ['settings', 'dashboard'], ['account', 'analytics']],
  })

  it('puts each tree\'s pages on the rows of their depth in that tree, whatever the routes join', () => {
    const { positions } = new PageMapLayout({ refine: false }).layout(tiers.nodes, tiers.edges)
    const y = (id: string) => positions.get(id)!.y
    for (const depth of [{ home: 0, a: 1, b: 1, a1: 2, a2: 2 }, { settings: 0, s1: 1 }] as Record<string, number>[]) {
      const rowY = [...new Set(Object.keys(depth).map(y))].sort((p, q) => p - q)
      expect(rowY).toHaveLength(Math.max(...Object.values(depth)) + 1)
      for (const [id, d] of Object.entries(depth)) expect(y(id), id).toBe(rowY[d])
    }
    // Views stay on their page's row.
    for (const [v, p] of tierSpec.views) expect(y(v), v).toBe(y(p))
  })

  it('packs many page trees onto shelves instead of one long row', () => {
    // Routes chain the trees into one component, as on a site map (separate components are packed
    // by the component packing anyway).
    const pages: Array<[string, string | null]> = [], views: Array<[string, string]> = [], routes: Array<[string, string]> = []
    for (let t = 0; t < 16; t++) {
      pages.push([`r${t}`, null], [`r${t}a`, `r${t}`], [`r${t}b`, `r${t}`])
      views.push([`r${t}_v`, `r${t}`])
      if (t) routes.push([`r${t - 1}b`, `r${t}`])
    }
    const forest = build({ pages, views, routes })
    const { positions } = new PageMapLayout({ refine: false }).layout(forest.nodes, forest.edges)
    const xs = [...positions.values()].map(p => p.x), ys = [...positions.values()].map(p => p.y)
    const w = Math.max(...xs) - Math.min(...xs) + W, h = Math.max(...ys) - Math.min(...ys) + H
    // One row of 16 trees would be about 48 cards wide and 2 tall.
    expect(w / h).toBeLessThan(4)
    for (let t = 0; t < 16; t++) {
      const y = (id: string) => positions.get(id)!.y
      expect(y(`r${t}a`)).toBeGreaterThan(y(`r${t}`))
      expect(y(`r${t}b`)).toBe(y(`r${t}a`))
      expect(y(`r${t}_v`)).toBe(y(`r${t}`))
    }
  })

  it('puts pages with no page parent and no child in a block of their own after the trees', () => {
    const map = build({
      pages: [['home', null], ['a', 'home'], ['lone1', null], ['lone2', null]],
      views: [['home_v', 'home']],
      routes: [['a', 'lone1'], ['lone2', 'home']],
    })
    const { positions } = new PageMapLayout({ refine: false }).layout(map.nodes, map.edges)
    const y = (id: string) => positions.get(id)!.y
    for (const lone of ['lone1', 'lone2']) expect(y(lone), lone).toBeGreaterThan(y('a'))
  })

  it('puts each page over its last child page, the others to its left', () => {
    const tree = build({
      pages: [['root', null], ['c1', 'root'], ['c2', 'root'], ['c3', 'root'], ['g1', 'c2'], ['g2', 'c2']],
      views: [['root_v', 'root']],
      routes: [],
    })
    const { positions } = new PageMapLayout({ refine: false }).layout(tree.nodes, tree.edges)
    const x = (id: string) => positions.get(id)!.x
    const kids = ['c1', 'c2', 'c3'].sort((p, q) => x(p) - x(q))
    expect(x('root')).toBe(x(kids[2]))
    expect(x(kids[0])).toBeLessThan(x(kids[1]))
    const grand = ['g1', 'g2'].sort((p, q) => x(p) - x(q))
    expect(x('c2')).toBe(x(grand[1]))
    // A subtree keeps columns of its own: no other child page sits in c2's subtree's columns.
    for (const c of ['c1', 'c3']) expect(x(c) < x(grand[0]) || x(c) > x(grand[1])).toBe(true)
  })

  it('refines a small page map, views included, and keeps every view beside or below its page', () => {
    const layered = new PageMapLayout({ refine: false }).layout(tiers.nodes, tiers.edges)
    const refined = new PageMapLayout().layout(tiers.nodes, tiers.edges)
    expect(lastPlacement()).not.toBe('layered')
    expect(refined.positions).not.toEqual(layered.positions)
    const y = (id: string) => refined.positions.get(id)!.y
    for (const [v, p] of tierSpec.views) expect(y(v), v).toBeGreaterThanOrEqual(y(p))
    for (const [c, p] of tierSpec.pages) if (p) expect(y(c), c).toBeGreaterThan(y(p))
  })

  it('keeps a view with two page parents beside its first parent through the refinement', () => {
    // Austin, 2026-12-15, #559 iteration 2: moved freely, storefront's shared Add to Cart Drawer
    // dropped to the bottom with both parents' edges looping into it.
    const map = build({
      pages: [['home', null], ['list', 'home'], ['detail', 'home'], ['grid', 'list'], ['cart', 'home']],
      views: [['drawer', 'list'], ['drawer', 'detail'], ['home_v', 'home'], ['grid_v', 'grid'], ['detail_v', 'detail']],
      routes: [['detail', 'cart'], ['drawer', 'cart'], ['grid', 'detail']],
    })
    const { positions } = new PageMapLayout().layout(map.nodes.filter((nd, i, all) => all.findIndex(o => o.id === nd.id) === i), map.edges)
    const at = (id: string) => positions.get(id)!
    expect(at('drawer').y).toBe(at('list').y)
    expect(at('drawer').x).toBeGreaterThan(at('list').x)
    // Nothing sits between them on that row.
    for (const [id, p] of positions) if (id !== 'drawer' && id !== 'list' && p.y === at('list').y) expect(p.x < at('list').x || p.x > at('drawer').x, id).toBe(true)
  })

  it('keeps each root page clear of the other trees it is joined to through the refinement', () => {
    // #638: a stress seed put a root straight under a page of another tree it routes to (storefront's
    // Storefront under Admin Dashboard), so the route read as a contains line. Austin's ruling: such a
    // root only has to leave that page's column. docs-app-pages is from the layout loop's fixtures.
    for (const [name, map] of [['tiers', tiers], ['docs-app', docsApp]] as const) {
      const nodes = map.nodes.filter((nd, i, all) => all.findIndex(o => o.id === nd.id) === i)
      const { positions } = new PageMapLayout().layout(nodes, map.edges)
      const parent = new Map<string, string>()
      for (const e of map.edges) if (e.label === 'contains' && !parent.has(e.target)) parent.set(e.target, e.source)
      const page = new Set(nodes.filter(nd => nd.page).map(nd => nd.id))
      const rootOf = (id: string): string => (parent.has(id) ? rootOf(parent.get(id)!) : id)
      const at = (id: string) => positions.get(id)!
      let joined = 0
      for (const e of map.edges) {
        for (const [r, u] of [[e.source, e.target], [e.target, e.source]]) {
          if (!page.has(r) || parent.has(r) || rootOf(u) === r) continue
          joined++
          if (at(r).y <= at(u).y) continue
          // Below u: never in u's column, where the route would run down u's line like a contains edge.
          expect(at(r).x, `${name}: ${r} below ${u}, in its column`).not.toBe(at(u).x)
        }
      }
      expect(joined, name).toBeGreaterThan(0)
    }
  })

  it('lifts a root out of the rows of a tree joined to it above, level with the joined node', () => {
    // #641: out of the joined node's column, docs-app's Dashboard still sat one row under Settings, inside
    // Settings' tree, and read as one of its children. After the moves such a root goes up level with it.
    for (const [name, map] of [['tiers', tiers], ['docs-app', docsApp]] as const) {
      const nodes = map.nodes.filter((nd, i, all) => all.findIndex(o => o.id === nd.id) === i)
      const { positions } = new PageMapLayout().layout(nodes, map.edges)
      const parent = new Map<string, string>()
      for (const e of map.edges) if (e.label === 'contains' && !parent.has(e.target)) parent.set(e.target, e.source)
      const page = new Set(nodes.filter(nd => nd.page).map(nd => nd.id))
      const rootOf = (id: string): string => (parent.has(id) ? rootOf(parent.get(id)!) : id)
      const at = (id: string) => positions.get(id)!
      for (const e of map.edges) {
        for (const [r, u] of [[e.source, e.target], [e.target, e.source]]) {
          if (!page.has(r) || parent.has(r) || rootOf(u) === r || at(r).y <= at(u).y) continue
          const lowest = Math.max(...nodes.filter(nd => rootOf(nd.id) === rootOf(u)).map(nd => at(nd.id).y))
          expect(at(r).y, `${name}: ${r} below ${u}, inside ${rootOf(u)}'s rows`).toBeGreaterThan(lowest)
        }
      }
    }
  })

  it('leaves a graph whose nodes are all pages to the general placement', () => {
    const tree = build({ pages: [['r', null], ['p', 'r'], ['q', 'r'], ['s', 'q']], views: [], routes: [['p', 's']] })
    const pageMap = new PageMapLayout().layout(tree.nodes, tree.edges)
    const plain = new OrthogonalLayout<PageNode, PageEdge>().layout(
      tree.nodes, tree.edges.map(e => ({ ...e, structural: e.label === 'contains', navigationRoute: e.label === 'navigatesTo' })),
    )
    expect(pageMap.positions).toEqual(plain.positions)
  })
})

// 36 nodes on a 6 x 6 grid with seeded random edges, as the channel router's own tests use.
const randomInput = (cls: number, pageMap = false): ChannelRouteInput => {
  let seed = 7
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const k = 6, n = k * k
  const edgeEnds: Array<[number, number]> = []
  for (let e = 0; e < 90; e++) {
    const a = Math.floor(rnd() * n), b = Math.floor(rnd() * n)
    if (a !== b) edgeEnds.push([a, b])
  }
  const ports = (half: number) => { const o: number[] = []; for (let x = -Math.floor((half - 3) / 8) * 8; x <= half - 3; x += 8) o.push(x); return o }
  const col = Int32Array.from({ length: n }, (_, i) => i % k), row = Int32Array.from({ length: n }, (_, i) => Math.floor(i / k))
  // One plan for both classes (the router takes its ends from it, #630): only the edges' class differs.
  const plan = planPorts({
    boxes: Array.from(col, (c, i) => ({ x: c * 222, y: row[i] * 114, hw: 69, hh: 15 })),
    col, row, edgeEnds, slotClass: edgeEnds.map(() => 2), lanes: 4,
  })
  return {
    col, row,
    hw: Array(n).fill(69), hh: Array(n).fill(15), edgeEnds, order: edgeEnds.map((_, i) => i),
    edgeClass: edgeEnds.map(() => cls), groups: plan.groups, ports: plan.ports, gaps: plan.gaps,
    maxW: 138, maxH: 30, clearance: 10, laneSpacing: 16, lanes: 4, portX: ports(69), portY: ports(15),
    bendPenalty: 158, crossingPenalty: 474, pageMap,
  }
}
const tileX = Array.from({ length: 13 }, (_, t) => t * 200), tileY = Array.from({ length: 13 }, (_, t) => t * 120)

describe('navigation routes pay the normal crossing price (#559)', () => {

  it('routes the same edges the same way whether they are navigation routes or relational edges', () => {
    const routes = routeChannels(randomInput(2)).geometry(tileX, tileY)
    const relational = routeChannels(randomInput(1)).geometry(tileX, tileY)
    expect(routes).toEqual(relational)
  })
})

describe('a page map routes with fewer bends and inside the drawing (#636)', () => {
  // On sitemap-500 the rip-up's re-routes traded one bend for three to skip a crossing, and a route from p92 ran round
  // the left of the drawing. With `pageMap` a re-route searches only paths that bend no more than the one it
  // replaces, and a run round the outside of the cells costs more.
  const bendsOf = (g: Point[][]) => {
    let b = 0
    for (const p of g) for (let i = 1; i < p.length - 1; i++) if (!((p[i - 1].x === p[i].x && p[i].x === p[i + 1].x) || (p[i - 1].y === p[i].y && p[i].y === p[i + 1].y))) b++
    return b
  }
  // Routes with a point outside the cells' extent: columns at x 200..2200, rows at y 120..1320, cards 138 x 30.
  const outside = (g: Point[][]) => g.filter(p => p.some(q => q.x < 200 - 69 || q.x > 2200 + 69 || q.y < 120 - 15 || q.y > 1320 + 15)).length

  it('draws the same edges with fewer bends, all routed', () => {
    const plain = routeChannels(randomInput(1)), page = routeChannels(randomInput(1, true))
    expect(page.failed).toEqual([])
    expect(page.overflow).toEqual([])
    expect(bendsOf(plain.geometry(tileX, tileY))).toBe(282)
    expect(bendsOf(page.geometry(tileX, tileY))).toBe(264)
  })

  it('sends fewer routes round the outside of the drawing', () => {
    expect(outside(routeChannels(randomInput(1)).geometry(tileX, tileY))).toBe(16)
    expect(outside(routeChannels(randomInput(1, true)).geometry(tileX, tileY))).toBe(5)
  })
})
