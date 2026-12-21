import { describe, it, expect } from 'vitest'
import { cleanLayoutGraph, compareText, perInputEdge } from '../layoutInput'
import { forceLayout, clusteredForceLayout, type LayoutNode } from '../graphLayout'
import { organicLayout } from '../organicLayout'
import { orthogonalLayout } from '../orthogonalLayout'
import { galaxyLayout, galaxySimulationStep, GalaxyLayoutSession } from '../galaxyLayout'
import { radialTreeLayout } from '../radialTreeLayout'
import { compoundLayout } from '../compoundLayout'
import { buildStructuralForest } from '../graphHierarchy'
import { louvainCluster, clusterIdPrefix, type ClusterTreeNode } from '../graphClustering'
import { buildLayeredIndex, layoutLayers } from '../layered'
import { layoutLanes } from '../laneLayout'

type Pos = Map<string, { x: number; y: number }>

describe('cleanLayoutGraph', () => {
  const node = (id: string, extra: Partial<LayoutNode> = {}): LayoutNode => ({ id, x: 0, y: 0, width: 10, height: 10, ...extra })

  it('keeps the first copy of a duplicate id, in input order', () => {
    const first = node('a', { width: 1 })
    const { nodes, changed } = cleanLayoutGraph([first, node('b'), node('a', { width: 2 })], [])
    expect(nodes.map(n => n.id)).toEqual(['a', 'b'])
    expect(nodes[0]).toBe(first)
    expect(changed).toBe(true)
  })

  it('drops self-loops and unknown ends, merges a repeated pair, keeps the reverse edge, and maps every input edge', () => {
    const edges = [
      { source: 'a', target: 'b' }, { source: 'a', target: 'a' }, { source: 'a', target: 'b' },
      { source: 'b', target: 'a' }, { source: 'b', target: 'ghost' },
    ]
    const merged = cleanLayoutGraph([node('a'), node('b')], edges)
    expect(merged.edges).toEqual([edges[0], edges[3]])
    expect(merged.edges[0]).toBe(edges[0])
    expect(merged.edgeIndex).toEqual([0, -1, 0, 1, -1])
    const kept = cleanLayoutGraph([node('a'), node('b')], edges, { parallelEdges: 'keep' })
    expect(kept.edges).toEqual([edges[0], edges[2], edges[3]])
    expect(kept.edgeIndex).toEqual([0, -1, 1, 2, -1])
    expect(perInputEdge(['r0', 'r1', 'r2'], kept.edgeIndex, r => r, () => '')).toEqual(['r0', '', 'r1', 'r2', ''])
  })

  it('unpins a node without finite coordinates, and leaves an unplaced unpinned node alone', () => {
    const loose = node('c', { x: NaN, y: NaN })
    const { nodes } = cleanLayoutGraph([node('a', { pinned: true }), node('b', { x: NaN, pinned: true }), loose], [])
    expect(nodes.map(n => Boolean(n.pinned))).toEqual([true, false, false])
    expect(nodes[2]).toBe(loose)
  })

  it('returns the input arrays when there is nothing to clean', () => {
    const nodes = [node('a'), node('b')]
    const edges = [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }]
    const out = cleanLayoutGraph(nodes, edges)
    expect(out.nodes).toBe(nodes)
    expect(out.edges).toBe(edges)
    expect(out.changed).toBe(false)
  })
})

describe('compareText', () => {
  it('orders with a fixed English collation (case-insensitive first, unlike a code-point compare)', () => {
    expect(['b', 'B', 'a', 'A', 'é', 'e'].sort(compareText)).toEqual(['a', 'A', 'b', 'B', 'e', 'é'])
    expect(compareText('x', 'x')).toBe(0)
  })
})

describe('Louvain cluster ids', () => {
  const ids = (t: ClusterTreeNode): string[] => [t.id, ...(t.children ?? []).flatMap(ids)]

  it('never names a cluster with a real node id, even when the ids look like cluster ids', () => {
    // Two triangles joined by one edge: Louvain finds two clusters, whose default ids would be
    // cluster-L0-cluster-L0-a and cluster-root; the inputs take those names first.
    const nodeIds = ['cluster-L0-a', 'cluster-root', 'c', 'x', 'y', 'z', 'cluster-L1-c']
    const edges = [['cluster-L0-a', 'cluster-root'], ['cluster-root', 'c'], ['c', 'cluster-L0-a'], ['x', 'y'], ['y', 'z'], ['z', 'x'], ['c', 'x'], ['cluster-L1-c', 'x']]
      .map(([source, target]) => ({ source, target }))
    const tree = louvainCluster(nodeIds, edges)
    const leaves = (t: ClusterTreeNode): string[] => (t.children ? t.children.flatMap(leaves) : [t.id])
    expect(leaves(tree).sort()).toEqual([...nodeIds].sort())
    // The root and every cluster: none is named like a node, and no two share a name.
    const internal = (t: ClusterTreeNode): string[] => (t.children ? [t.id, ...t.children.flatMap(internal)] : [])
    expect(internal(tree).length).toBeGreaterThan(1)
    for (const id of internal(tree)) expect(nodeIds).not.toContain(id)
    expect(new Set(ids(tree)).size).toBe(ids(tree).length)
    expect(clusterIdPrefix(nodeIds)).toBe('_cluster-')
  })

  it('keeps the plain prefix when no id starts with it', () => {
    expect(clusterIdPrefix(['a', 'cluster', '_cluster-x'])).toBe('cluster-')
    expect(louvainCluster(['a'], []).id).toBe('cluster-root')
  })
})

// ─── Cross-engine: every engine on one dirty graph ───────────────────────────
//
// A hub with 40 leaves, a short chain, a duplicate node id (a second, larger copy of `l3`), the
// same edge three times, a reverse edge, two self-loops, an edge to an unknown id, a pinned node,
// a node marked pinned without coordinates, and unplaced (NaN) nodes everywhere else.

const LEAVES = 40
const ids = ['hub', ...Array.from({ length: LEAVES }, (_, i) => `l${i}`), 'c0', 'c1', 'c2', 'pin', 'ghostpin']
const uniqueIds = [...new Set(ids)]
const nodes: LayoutNode[] = [
  ...ids.map(id => ({
    id,
    x: id === 'pin' ? 300 : NaN,
    y: id === 'pin' ? -200 : NaN,
    width: 80 + (id.length % 3) * 20,
    height: 30,
    pinned: id === 'pin' || id === 'ghostpin',
  })),
  { id: 'l3', x: 5, y: 5, width: 400, height: 200, pinned: true },
]
const edges = [
  ...Array.from({ length: LEAVES }, (_, i) => ({ source: 'hub', target: `l${i}`, structural: true })),
  { source: 'hub', target: 'l0', structural: true },
  { source: 'hub', target: 'l0', structural: false },
  { source: 'l0', target: 'hub', structural: false },
  { source: 'hub', target: 'hub', structural: true },
  { source: 'c0', target: 'c0', structural: false },
  { source: 'hub', target: 'c0', structural: true },
  { source: 'c0', target: 'c1', structural: true },
  { source: 'c1', target: 'c2', structural: true },
  { source: 'c2', target: 'nobody', structural: true },
  { source: 'c2', target: 'pin', structural: false },
  { source: 'pin', target: 'ghostpin', structural: false },
]
const dims = new Map(uniqueIds.map(id => [id, { width: 80, height: 30 }]))

const engines: Record<string, () => Pos> = {
  force: () => forceLayout(nodes, edges),
  'force-clustered': () => clusteredForceLayout(nodes, edges).positions,
  organic: () => organicLayout(nodes, edges).positions,
  orthogonal: () => {
    const r = orthogonalLayout(nodes, edges)
    // One route per input edge; the self-loops and the unknown end get none.
    expect(r.routes).toHaveLength(edges.length)
    edges.forEach((e, i) => { if (e.source === e.target || e.target === 'nobody') expect(r.routes[i]).toEqual([]) })
    return r.positions
  },
  galaxy: () => galaxyLayout(nodes, edges, {}, new GalaxyLayoutSession()),
  'galaxy (live step)': () => galaxySimulationStep(nodes, edges, undefined, {}, new GalaxyLayoutSession()),
  'radial-tree': () => radialTreeLayout(nodes, edges, dims, buildStructuralForest(ids, edges)).positions,
  compound: () => {
    const compoundNodes = nodes.map(n => ({ id: n.id, width: n.width, height: n.height, parentId: n.id.startsWith('c') && n.id !== 'c0' ? 'c0' : undefined }))
    const r = compoundLayout(compoundNodes, edges)
    expect(r.routes).toHaveLength(edges.length)
    // Positions are leaves and collapsed groups; an open group (c0) is a rect.
    const all: Pos = new Map(r.positions)
    for (const [id, g] of r.groups) all.set(id, { x: g.x, y: g.y })
    return all
  },
  'layer-lanes': () => {
    const graphNodes = [...ids, 'l3'].map((id, i) => ({ id, label: id, attributes: { layer: `L${i % 3}` } }))
    const graphEdges = edges.map((e, i) => ({ id: `e${i}`, sourceId: e.source, targetId: e.target }))
    const index = buildLayeredIndex(graphNodes, graphEdges, { layerBy: 'layer' })
    const layout = layoutLayers(index)
    return layoutLanes(index, layout, { sizeOf: () => ({ width: 80, height: 30 }) }).positions
  },
}

describe('every layout engine on a graph with duplicate ids, duplicate edges, self-loops and a hub (#573)', () => {
  for (const [name, run] of Object.entries(engines)) {
    it(`${name}: a finite position for every input node, the same on a second run`, () => {
      const first = run()
      for (const id of uniqueIds) {
        const p = first.get(id)
        expect(p, `${name}: ${id} has no position`).toBeDefined()
        expect(Number.isFinite(p!.x) && Number.isFinite(p!.y), `${name}: ${id} at ${JSON.stringify(p)}`).toBe(true)
      }
      const second = run()
      expect([...second]).toEqual([...first])
    })
  }

  it('holds the pinned node where it was put, in the engines that take pins', () => {
    for (const name of ['force', 'force-clustered', 'organic', 'galaxy']) {
      const p = engines[name]().get('pin')!
      expect([Math.round(p.x), Math.round(p.y)], name).toEqual([300, -200])
    }
  })

  it('lays out a duplicate id by its first copy: the later pinned, larger copy of l3 is ignored', () => {
    const p = forceLayout(nodes, edges).get('l3')!
    expect([p.x, p.y]).not.toEqual([5, 5])
    const withoutCopy = nodes.slice(0, -1)
    expect([...forceLayout(withoutCopy, edges)]).toEqual([...forceLayout(nodes, edges)])
    expect([...organicLayout(withoutCopy, edges).positions]).toEqual([...organicLayout(nodes, edges).positions])
  })

  it('places a graph with a repeated edge exactly as the graph without the repeat (merge engines)', () => {
    const once = edges.filter((_, i) => i !== LEAVES && i !== LEAVES + 1)
    expect([...forceLayout(nodes, edges)]).toEqual([...forceLayout(nodes, once)])
    expect([...clusteredForceLayout(nodes, edges).positions]).toEqual([...clusteredForceLayout(nodes, once).positions])
    expect([...organicLayout(nodes, edges).positions]).toEqual([...organicLayout(nodes, once).positions])
  })

  it('keeps force-clustered\'s own repeated macro edges: a clean graph with five edges between two clusters draws as before', () => {
    // clusteredForceLayout repeats a macro edge once per real cross-cluster edge, so clusters joined
    // by more edges pull harder; cleaning its internal passes would merge them. Golden from origin/main
    // (1d9e2d7), before #573.
    const ns: LayoutNode[] = []
    const es: { source: string; target: string }[] = []
    for (const c of ['a', 'b', 'c']) for (let i = 0; i < 6; i++) ns.push({ id: `${c}${i}`, x: NaN, y: NaN, width: 80, height: 30 })
    for (const c of ['a', 'b', 'c']) for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) es.push({ source: `${c}${i}`, target: `${c}${j}` })
    for (let i = 0; i < 5; i++) es.push({ source: `a${i}`, target: `b${i}` })
    es.push({ source: 'a5', target: 'c0' })
    const r = clusteredForceLayout(ns, es).positions
    expect(['a0', 'a1', 'a2', 'a3'].map(id => [Math.round(r.get(id)!.x), Math.round(r.get(id)!.y)])).toEqual([[-280, 60], [-161, 95], [-203, -33], [-385, 102]])
  })
})
