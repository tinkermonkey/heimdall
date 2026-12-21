import { describe, expect, it } from 'vitest'
import { buildStructuralForest, galaxyGroupMap, structuralDescendants, type HierarchyEdge } from './graphHierarchy'
import { radialTreeLayout } from './radialTreeLayout'
import { galaxyLayout, type GalaxyLayoutEdge, type GalaxyLayoutNode } from './galaxyLayout'
import { compoundLayout, type CompoundEdge, type CompoundNode } from './compoundLayout'
import type { LayoutNode } from './graphLayout'

// heimdall #569: deep trees overflowed the call stack in radial-tree (build), buildStructuralForest
// (visit; feeds galaxy, radial-tree and orthogonal) and compound (layerItems DFS, Math.max(...layer)).

const chainIds = (n: number): string[] => Array.from({ length: n }, (_, i) => `n${i}`)
const chainEdges = (ids: readonly string[]): HierarchyEdge[] =>
  ids.slice(1).map((target, i) => ({ source: ids[i], target, structural: true }))

const finite = (p: { x: number; y: number } | undefined): boolean =>
  p !== undefined && Number.isFinite(p.x) && Number.isFinite(p.y)

// Galaxy and compound are quadratic in a chain's length (galaxy re-places each subtree in its
// parent's frame; compound routes each edge over a grid of the whole graph's box lines): a
// 10,000-node chain takes seconds, not milliseconds.
const SLOW = 180_000
// Every other test here takes a second or two at most on an idle machine (10,000-node radial tree and
// nested groups: about 1.3 s), but a loaded runner (a full run beside other work, CI shards) can
// stretch that past Vitest's 5 s default (#708): a budget for a loaded machine, not a claim about
// the engines' speed.
const LOADED = 60_000

describe.each([3_000, 10_000])('a %i-node chain', (n) => {
  const ids = chainIds(n)
  const edges = chainEdges(ids)

  it('builds the structural forest and its descendant closure', () => {
    const forest = buildStructuralForest(ids, edges)
    expect(forest.roots).toEqual(['n0'])
    expect(forest.parentOf.size).toBe(n - 1)
    expect(structuralDescendants('n0', forest.childrenOf).size).toBe(n - 1)
    const { leafToGroup } = galaxyGroupMap(forest.roots, forest.childrenOf)
    expect(leafToGroup.size).toBe(n)
  }, LOADED)

  it('breaks a structural cycle as long as the chain', () => {
    const closed = [...edges, { source: ids[n - 1], target: ids[0], structural: true }]
    const forest = buildStructuralForest(ids, closed)
    expect(forest.roots).toHaveLength(1)
    expect(structuralDescendants(forest.roots[0], forest.childrenOf).size).toBe(n - 1)
  }, LOADED)

  it('lays out in radial-tree with finite positions', () => {
    const nodes: LayoutNode[] = ids.map((id) => ({ id, x: 0, y: 0, width: 40, height: 24 }))
    const dims = new Map(nodes.map((nd) => [nd.id, { width: nd.width, height: nd.height }]))
    const forest = buildStructuralForest(ids, edges)
    const out = radialTreeLayout(nodes, edges, dims, forest)
    expect(out.positions.size).toBe(n)
    for (const id of ids) expect(finite(out.positions.get(id))).toBe(true)
    expect(out.ringGeometry).toHaveLength(n - 1)
    for (const t of out.trunkBoundaries.values()) expect(Number.isFinite(t.r)).toBe(true)
  }, LOADED)

  it('lays out in galaxy with finite positions', () => {
    const nodes: GalaxyLayoutNode[] = ids.map((id) => ({ id, width: 40, height: 24 }))
    const gEdges: GalaxyLayoutEdge[] = edges
    const out = galaxyLayout(nodes, gEdges)
    expect(out.size).toBe(n)
    for (const id of ids) expect(finite(out.get(id))).toBe(true)
  }, SLOW)

  it('lays out in compound with finite positions and a route per edge', () => {
    const nodes: CompoundNode[] = ids.map((id) => ({ id, width: 80, height: 30 }))
    const cEdges: CompoundEdge[] = edges.map((e) => ({ source: e.source, target: e.target }))
    const out = compoundLayout(nodes, cEdges)
    expect(out.positions.size).toBe(n)
    for (const id of ids) expect(finite(out.positions.get(id))).toBe(true)
    expect(out.routes).toHaveLength(n - 1)
    for (const route of out.routes) for (const p of route) expect(finite(p)).toBe(true)
  }, SLOW)

  it('lays out a chain of nested groups in compound', () => {
    const nodes: CompoundNode[] = ids.map((id, i) =>
      i < n - 1 ? { id, parentId: i === 0 ? undefined : ids[i - 1], width: 0, height: 0 } : { id, parentId: ids[i - 1], width: 80, height: 30 })
    const out = compoundLayout(nodes, [])
    expect(out.groups.size).toBe(n - 1)
    expect(finite(out.positions.get(ids[n - 1]))).toBe(true)
    expect(out.groups.get(ids[n - 2])!.depth).toBe(n - 2)
    for (const g of out.groups.values()) {
      expect(Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.width) && Number.isFinite(g.height)).toBe(true)
    }
  }, LOADED)
})

describe('a node with very many children', () => {
  it('builds the forest and its descendant closure (no spread of the child list into push)', () => {
    const n = 200_000
    const ids = ['root', 'hub', ...Array.from({ length: n }, (_, i) => `c${i}`)]
    const edges: HierarchyEdge[] = ids.slice(2).map((target) => ({ source: 'hub', target, structural: true }))
    edges.unshift({ source: 'root', target: 'hub', structural: true })
    const forest = buildStructuralForest(ids, edges)
    expect(structuralDescendants('root', forest.childrenOf).size).toBe(n + 1)
    expect(structuralDescendants('c0', forest.childrenOf).size).toBe(0)
  }, LOADED)
})

describe('compound with very many layers or very wide layers', () => {
  it('lays out one wide layer (no spread into Math.max)', () => {
    const n = 150_000
    const nodes: CompoundNode[] = Array.from({ length: n }, (_, i) => ({ id: `w${i}`, width: 20, height: 10 }))
    const out = compoundLayout(nodes, [], { maxPerLayer: n })
    expect(out.positions.size).toBe(n)
    expect(finite(out.positions.get(`w${n - 1}`))).toBe(true)
  }, LOADED)
})

// The same inputs must draw the same pictures after the traversals went iterative: these goldens
// were captured from the recursive code (heimdall main at 0.25.0).
describe('output on existing small inputs is unchanged', () => {
  const r3 = (v: number): number => Math.round(v * 1000) / 1000
  const pts = (m: ReadonlyMap<string, { x: number; y: number }>): string =>
    [...m].map(([id, p]) => `${id}:${r3(p.x)},${r3(p.y)}`).join(' ')

  // Two trees (one bushy and deep, one small), a two-node structural cycle, a node with two
  // parents (the first edge wins) and a lone node.
  const treeIds = ['r', 'a', 'b', 'c', 'a1', 'a2', 'b1', 'a1x', 'a1y', 'a1xx', 's', 's1', 'x', 'y', 't', 'u', 'leaf', 'lone']
  const treeEdges: HierarchyEdge[] = [
    ['r', 'a'], ['r', 'b'], ['r', 'c'], ['a', 'a1'], ['a', 'a2'], ['b', 'b1'], ['a1', 'a1x'], ['a1', 'a1y'], ['a1x', 'a1xx'],
    ['s', 's1'], ['x', 'y'], ['y', 'x'], ['t', 'leaf'], ['u', 'leaf'], ['t', 'u'],
  ].map(([source, target]) => ({ source, target, structural: true }))
    .concat([{ source: 'r', target: 's', structural: false }])

  it('buildStructuralForest, structuralDescendants and galaxyGroupMap', () => {
    const forest = buildStructuralForest(treeIds, treeEdges)
    const parents = [...forest.parentOf].map(([k, v]) => `${k}<${v}`).join(' ')
    const children = [...forest.childrenOf].map(([k, v]) => `${k}>${v.join('|')}`).join(' ')
    const map = galaxyGroupMap(forest.roots, forest.childrenOf)
    const closure = [...structuralDescendants('a', forest.childrenOf)].join(' ')
    expect({
      roots: forest.roots.join(' '),
      parents,
      children,
      closure,
      heads: map.groupHeads.join(' '),
      groups: [...map.leafToGroup].map(([k, v]) => `${k}=${v}`).join(' '),
    }).toMatchInlineSnapshot(`
      {
        "children": "r>a|b|c a>a1|a2 b>b1 a1>a1x|a1y a1x>a1xx s>s1 x>y y> t>leaf|u",
        "closure": "a1 a2 a1x a1y a1xx",
        "groups": "a=a a1=a a2=a a1x=a a1y=a a1xx=a b=b b1=b c=c s=s s1=s leaf=leaf u=u lone=lone x=x y=x r=a t=leaf",
        "heads": "a b c s leaf u lone x",
        "parents": "a<r b<r c<r a1<a a2<a b1<b a1x<a1 a1y<a1 a1xx<a1x s1<s y<x leaf<t u<t",
        "roots": "r s t lone x",
      }
    `)
  }, LOADED)

  it('radialTreeLayout', () => {
    const nodes: LayoutNode[] = treeIds.map((id, i) => ({ id, x: 0, y: 0, width: 60 + (i % 3) * 10, height: 28 }))
    const dims = new Map(nodes.map((nd) => [nd.id, { width: nd.width, height: nd.height }]))
    const forest = buildStructuralForest(treeIds, treeEdges)
    const out = radialTreeLayout(nodes, treeEdges, dims, forest)
    expect({
      positions: pts(out.positions),
      trunks: [...out.trunkBoundaries].map(([id, b]) => `${id}:${r3(b.x)},${r3(b.y)},${r3(b.r)}`).join(' '),
      rings: out.ringGeometry.map((g) => `${g.trunkId}/${g.depth}:${r3(g.cx)},${r3(g.cy)},${r3(g.r)}`).join(' '),
    }).toMatchInlineSnapshot(`
      {
        "positions": "r:-216.753,-7.573 a:-195.031,146.387 b:-350.777,-86.398 c:-80.021,-81.599 a1:-10.247,237.194 a2:-347.479,284.774 b1:-492.794,-169.924 a1x:209.754,223.335 a1y:-60.947,451.721 a1xx:346.487,297.361 s:671.294,-7.573 s1:511.219,-7.573 t:570.947,392.253 leaf:570.947,552.328 u:570.947,232.178 lone:493.812,-206.822 x:533.177,-456.617 y:382.375,-456.617",
        "rings": "r/1:-216.753,-7.573,155.485 r/2:-216.753,-7.573,320.244 r/3:-216.753,-7.573,485.002 r/4:-216.753,-7.573,640.487 s/1:671.294,-7.573,160.075 t/1:570.947,392.253,160.075 x/1:533.177,-456.617,150.802",
        "trunks": "r:-216.753,-7.573,673.593 s:671.294,-7.573,202.455 t:570.947,392.253,197.772 lone:493.812,-206.822,52.379 x:533.177,-456.617,188.498",
      }
    `)
  }, LOADED)

  it('galaxyLayout', () => {
    const nodes: GalaxyLayoutNode[] = treeIds.map((id, i) => ({ id, width: 60 + (i % 3) * 10, height: 28 }))
    expect(pts(galaxyLayout(nodes, treeEdges))).toMatchInlineSnapshot(`"r:-182.036,-28.959 a:-350.923,-28.959 a1:-475.02,95.137 a1x:-591.878,95.137 a1xx:-675.99,24.291 a1y:-351.137,95.137 a2:-263.325,-116.558 b:-78.726,-88.605 b1:34.151,-68.485 c:-129.345,62.305 t:529.741,-28.959 leaf:408.2,-28.959 u:644.397,-28.959 s:451.671,310.291 s1:327.789,310.291 x:443.183,-349.29 y:330.916,-349.29 lone:239.28,-510.924"`)
  }, LOADED)

  it('compoundLayout (groups, a cycle, a wrapped layer, routes)', () => {
    const leaf = (id: string, parentId?: string): CompoundNode => ({ id, parentId, width: 90, height: 34 })
    const group = (id: string, parentId?: string): CompoundNode => ({ id, parentId, width: 0, height: 0 })
    const nodes: CompoundNode[] = [
      leaf('user'), group('sys'), group('web', 'sys'), leaf('ui', 'web'), leaf('api', 'web'), group('deep', 'web'),
      leaf('cache', 'deep'), leaf('queue', 'deep'), leaf('db', 'sys'), leaf('mail'),
      leaf('m1'), leaf('m2'), leaf('m3'), leaf('m4'), leaf('m5'), leaf('m6'), leaf('m7'),
    ]
    const edges: CompoundEdge[] = [
      ['user', 'ui'], ['ui', 'api'], ['api', 'cache'], ['cache', 'queue'], ['queue', 'api'], ['api', 'db'], ['db', 'mail'],
      ['mail', 'user'], ['user', 'm1'], ['user', 'm2'], ['user', 'm3'], ['user', 'm4'], ['user', 'm5'], ['user', 'm6'],
      ['user', 'm7'], ['m3', 'db'], ['api', 'api'], ['ui', 'ghost'],
    ].map(([source, target]) => ({ source, target }))
    const run = (opts?: Parameters<typeof compoundLayout>[2]) => {
      const out = compoundLayout(nodes, edges, opts)
      return {
        positions: pts(out.positions),
        groups: [...out.groups.values()].map((g) => `${g.id}@${g.depth}:${r3(g.x)},${r3(g.y)},${r3(g.width)},${r3(g.height)}`).join(' '),
        routes: out.routes.map((r) => r.map((p) => `${r3(p.x)},${r3(p.y)}`).join(' ')).join(' / '),
      }
    }
    expect(run()).toMatchInlineSnapshot(`
      {
        "groups": "sys@0:228,609,210,630 web@1:228,574,170,464 deep@2:228,686,130,200",
        "positions": "user:228,17 m1:45,115 m3:167,115 m2:289,115 m4:411,115 m5:106,213 m6:228,213 m7:350,213 ui:228,407 api:228,505 cache:228,651 queue:228,749 db:228,887 mail:228,1005",
        "routes": "228,34 228,186 153,186 153,240 112,240 112,407 183,407 / 228,424 228,488 / 228,522 228,634 / 228,668 228,732 / 183,749 173,749 173,505 183,505 / 183,505 161,505 161,887 183,887 / 228,904 228,988 / 183,1005 113,1005 113,240 173,240 173,142 228,142 228,34 / 183,17 45,17 45,98 / 228,34 228,115 244,115 / 183,17 167,17 167,98 / 273,17 411,17 411,98 / 183,17 106,17 106,196 / 228,34 228,196 / 273,17 350,17 350,196 / 167,132 167,332 133,332 133,887 183,887 /  / ",
      }
    `)
    expect(run({ direction: 'right', maxPerLayer: 3 })).toMatchInlineSnapshot(`
      {
        "groups": "sys@0:1029,119,826,238 web@1:952,133,632,170 deep@2:1106,147,284,102",
        "positions": "user:45,119 m1:199,53 m3:199,119 m2:199,185 m4:353,53 m5:353,119 m6:353,185 m7:507,119 ui:701,147 api:855,147 cache:1029,161 queue:1183,161 db:1377,133 mail:1551,119",
        "routes": "45,136 45,147 656,147 / 746,147 810,147 / 900,161 984,161 / 1074,161 1138,161 / 1183,144 1183,134 900,134 / 855,130 855,92 1377,92 1377,116 / 1422,119 1506,119 / 1551,102 1551,-10 45,-10 45,102 / 45,102 45,53 154,53 / 45,136 45,185 154,185 / 90,119 154,119 / 45,102 45,80 353,80 353,70 / 45,102 45,92 353,92 353,102 / 45,136 45,160 353,160 353,168 / 45,102 45,92 507,92 507,102 / 244,119 298,119 298,228 1377,228 1377,150 /  / ",
      }
    `)
    expect(run({ collapsed: new Set(['web']) })).toMatchInlineSnapshot(`
      {
        "groups": "sys@0:228,377.5,130,167",
        "positions": "user:228,17 m1:45,115 m3:167,115 m2:289,115 m4:411,115 m5:106,213 m6:228,213 m7:350,213 web:228,342.5 db:228,424 mail:228,542",
        "routes": "228,34 228,186 173,186 173,342.5 227.5,342.5 /  /  /  /  / 228,343 228,407 / 228,441 228,525 / 183,542 161,542 161,142 228,142 228,34 / 183,17 45,17 45,98 / 228,34 228,115 244,115 / 183,17 167,17 167,98 / 273,17 411,17 411,98 / 183,17 106,17 106,196 / 228,34 228,196 / 273,17 350,17 350,196 / 167,132 167,424 183,424 /  / ",
      }
    `)
  }, LOADED)
})
