import { describe, expect, it } from 'vitest'
import { louvainCluster, type ClusterTreeNode } from '../graphClustering'
import { packClusters } from '../graphPacking'
import { starGraph } from './fixtures/forceGraphs'

const finite = (c: { x: number; y: number; r: number }): boolean => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.r)

describe('packClusters', () => {
  const { nodes, edges } = starGraph(400)
  const tree = louvainCluster(nodes.map(n => n.id), edges)
  const radiusOf = (id: string): number => (id === 'hub' ? 40 : 24)

  it('packs the star cluster without overlap', () => {
    const circles = packClusters(tree, { radiusOf })
    for (const c of circles.values()) expect(finite(c)).toBe(true)
    // One circle per node and cluster, the root included.
    expect(circles.size).toBe(nodes.length + 1 + (tree.children?.length ?? 0))
    for (const n of nodes) expect(circles.get(n.id)!.r).toBe(radiusOf(n.id))
    // No two leaves overlap (a tolerance for the packing's rounding).
    const leaves = nodes.map(n => circles.get(n.id)!)
    for (let i = 0; i < leaves.length; i++) {
      for (let j = i + 1; j < leaves.length; j++) {
        expect(Math.hypot(leaves[i].x - leaves[j].x, leaves[i].y - leaves[j].y)).toBeGreaterThanOrEqual(leaves[i].r + leaves[j].r - 1e-6)
      }
    }
    // The cluster's circle contains its leaves.
    const cluster = circles.get(tree.children![0].id)!
    for (const leaf of leaves) expect(Math.hypot(leaf.x - cluster.x, leaf.y - cluster.y) + leaf.r).toBeLessThanOrEqual(cluster.r + 1e-6)
  })

  it('packs a radius that is not a finite size as zero', () => {
    const circles = packClusters(tree, { radiusOf: id => (id === 'hub' ? Number.NaN : id.endsWith('1') ? -5 : 24) })
    for (const c of circles.values()) expect(finite(c)).toBe(true)
    expect(circles.get('hub')!.r).toBe(0)
  })

  it('takes padding as a number or a function of depth, and a wider gap packs larger', () => {
    const small = packClusters(tree, { radiusOf, padding: 0 }).get('cluster-root')!.r
    const wide = packClusters(tree, { radiusOf, padding: 20 }).get('cluster-root')!.r
    const byDepth = packClusters(tree, { radiusOf, padding: depth => (depth === 0 ? 0 : 20) }).get('cluster-root')!
    expect(wide).toBeGreaterThan(small)
    expect(finite(byDepth)).toBe(true)
  })

  it('packs a one-leaf tree and nested clusters', () => {
    const single: ClusterTreeNode = { id: 'root', children: [{ id: 'only' }] }
    expect(finite(packClusters(single, { radiusOf: () => 10 }).get('only')!)).toBe(true)
    const nested: ClusterTreeNode = {
      id: 'root',
      children: [{ id: 'c1', children: [{ id: 'a' }, { id: 'b' }] }, { id: 'c2', children: [{ id: 'c' }] }],
    }
    const circles = packClusters(nested, { radiusOf: () => 10 })
    expect([...circles.keys()].sort()).toEqual(['a', 'b', 'c', 'c1', 'c2', 'root'])
    const [a, b] = [circles.get('a')!, circles.get('b')!]
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r - 1e-6)
  })
})
