import { describe, expect, it } from 'vitest'
import { louvainCluster, type ClusterTreeNode } from '../graphClustering'
import { seededRandom, starGraph } from './fixtures/forceGraphs'

const leavesOf = (node: ClusterTreeNode): string[] =>
  node.children ? node.children.flatMap(leavesOf) : [node.id]

const clique = (prefix: string, size: number) => {
  const ids = Array.from({ length: size }, (_, i) => `${prefix}${i}`)
  const edges = ids.flatMap((source, i) => ids.slice(i + 1).map(target => ({ source, target })))
  return { ids, edges }
}

describe('louvainCluster', () => {
  it('puts a hub and its leaves in one cluster', () => {
    const { nodes, edges } = starGraph(400)
    const ids = nodes.map(n => n.id)
    const tree = louvainCluster(ids, edges)
    expect(tree.children).toHaveLength(1)
    // Every node is a leaf exactly once.
    expect(leavesOf(tree).sort()).toEqual([...ids].sort())
    expect(louvainCluster(ids, edges)).toEqual(tree)
  })

  it('splits two cliques joined by one edge into two clusters, each whole', () => {
    const a = clique('a', 6)
    const b = clique('b', 6)
    const tree = louvainCluster([...a.ids, ...b.ids], [...a.edges, ...b.edges, { source: 'a0', target: 'b0' }])
    const groups = (tree.children ?? []).map(c => leavesOf(c).sort())
    expect(groups.sort()).toEqual([a.ids, b.ids].sort())
  })

  it('returns an empty tree for no nodes and a flat one for no edges', () => {
    expect(louvainCluster([], [])).toEqual({ id: 'cluster-root', children: [] })
    expect(louvainCluster(['x', 'y'], [])).toEqual({ id: 'cluster-root', children: [{ id: 'x' }, { id: 'y' }] })
  })

  it('ignores edges to unknown ids, self-loops and repeated edges', () => {
    const a = clique('a', 4)
    const clean = louvainCluster(a.ids, a.edges)
    const noisy = louvainCluster(a.ids, [...a.edges, ...a.edges, { source: 'a0', target: 'ghost' }, { source: 'a1', target: 'a1' }])
    expect(leavesOf(noisy).sort()).toEqual([...a.ids].sort())
    expect((noisy.children ?? []).map(c => leavesOf(c).sort())).toEqual((clean.children ?? []).map(c => leavesOf(c).sort()))
  })

  it('holds every node once on a random graph', () => {
    const rand = seededRandom(5)
    const ids = Array.from({ length: 120 }, (_, i) => `n${i}`)
    const edges = Array.from({ length: 300 }, () => ({ source: ids[Math.floor(rand() * 120)], target: ids[Math.floor(rand() * 120)] }))
    const tree = louvainCluster(ids, edges)
    expect(leavesOf(tree).sort()).toEqual([...ids].sort())
  })
})
