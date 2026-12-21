import { describe, expect, it } from 'vitest'
import {
  clearOverlaps,
  clusteredForceLayout,
  finitePositions,
  forceLayout,
  settleOverlaps,
  type LayoutEdge,
  type LayoutNode,
} from '../graphLayout'
import football from './fixtures/football.json'
import { circleSeed, mixedRandomGraph, seededRandom, starGraph } from './fixtures/forceGraphs'

type Positions = Map<string, { x: number; y: number }>

// A 400-leaf star runs the whole simulation over 401 nodes (about 6 s each way), so it gets room.
const STAR_TIMEOUT = 60_000
const STAR_LEAVES = 400

function nonFinite(positions: Positions): string[] {
  return [...positions].filter(([, p]) => !Number.isFinite(p.x) || !Number.isFinite(p.y)).map(([id]) => id)
}

/** Pairs of boxes that overlap, as "a|b", leaving out pairs of pinned nodes (nothing can move those). */
function overlappingPairs(nodes: readonly LayoutNode[], positions: Positions): string[] {
  const pairs: string[] = []
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]
      const b = nodes[j]
      if (a.pinned && b.pinned) continue
      const pa = positions.get(a.id)!
      const pb = positions.get(b.id)!
      if ((a.width + b.width) / 2 - Math.abs(pb.x - pa.x) > 0 && (a.height + b.height) / 2 - Math.abs(pb.y - pa.y) > 0) {
        pairs.push(`${a.id}|${b.id}`)
      }
    }
  }
  return pairs
}

const footballGraph = () => ({
  nodes: circleSeed(football.nodes, 138, 30),
  edges: (football.edges as string[][]).map(([source, target]): LayoutEdge => ({ source, target })),
})

function clique(prefix: string, size: number): { ids: string[]; edges: LayoutEdge[] } {
  const ids = Array.from({ length: size }, (_, i) => `${prefix}${i}`)
  const edges: LayoutEdge[] = []
  for (let i = 0; i < size; i++) for (let j = i + 1; j < size; j++) edges.push({ source: ids[i], target: ids[j] })
  return { ids, edges }
}

const star = (() => {
  let cached: { graph: ReturnType<typeof starGraph>; force?: Positions; clustered?: ReturnType<typeof clusteredForceLayout> } | undefined
  return {
    graph: () => (cached ??= { graph: starGraph(STAR_LEAVES) }).graph,
    force: () => {
      const c = (cached ??= { graph: starGraph(STAR_LEAVES) })
      return (c.force ??= forceLayout(c.graph.nodes, c.graph.edges))
    },
    clustered: () => {
      const c = (cached ??= { graph: starGraph(STAR_LEAVES) })
      return (c.clustered ??= clusteredForceLayout(c.graph.nodes, c.graph.edges))
    },
  }
})()

describe('forceLayout', () => {
  it('keeps a 400-leaf star finite and compact', () => {
    const { nodes } = star.graph()
    const positions = star.force()
    expect(positions.size).toBe(nodes.length)
    // Every position was NaN before a hub's springs scaled with its degree.
    expect(nonFinite(positions)).toEqual([])
    // 400 cards of 138 px need rings round the hub; they sit within a few thousand px of it, not flung off.
    const hub = positions.get('hub')!
    const farthest = Math.max(...nodes.slice(1).map(n => Math.hypot(positions.get(n.id)!.x - hub.x, positions.get(n.id)!.y - hub.y)))
    expect(farthest).toBeLessThan(4000)
    expect(overlappingPairs(nodes, positions)).toEqual([])
  }, STAR_TIMEOUT)

  it('keeps a hub finite whatever its degree, repeated edges included', () => {
    for (const leaves of [20, 150]) {
      const { nodes, edges } = starGraph(leaves)
      const doubled = [...edges, ...edges]
      expect(nonFinite(forceLayout(nodes, edges))).toEqual([])
      expect(nonFinite(forceLayout(nodes, doubled))).toEqual([])
    }
  }, STAR_TIMEOUT)

  it('keeps a node with no finite coordinates finite, and free even if pinned', () => {
    const nodes: LayoutNode[] = [
      { id: 'a', x: Number.NaN, y: 0, width: 138, height: 30, pinned: true },
      { id: 'b', x: 0, y: Number.POSITIVE_INFINITY, width: 138, height: 30 },
      { id: 'c', x: 10, y: 10, width: 138, height: 30 },
    ]
    const positions = forceLayout(nodes, [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }])
    expect(nonFinite(positions)).toEqual([])
    expect(overlappingPairs(nodes.map(n => ({ ...n, pinned: false })), positions)).toEqual([])
  })

  it('ignores edges to unknown ids and self-loops', () => {
    const nodes = circleSeed(['a', 'b', 'c'], 138, 30)
    const edges: LayoutEdge[] = [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'ghost' },
      { source: 'c', target: 'c' },
    ]
    const positions = forceLayout(nodes, edges)
    expect(nonFinite(positions)).toEqual([])
    expect(positions.size).toBe(3)
  })

  it('is the same on every run', () => {
    const { nodes, edges } = mixedRandomGraph(3, 40)
    expect([...forceLayout(nodes, edges)]).toEqual([...forceLayout(nodes, edges)])
  })

  it('leaves no overlapping pair on football', () => {
    const { nodes, edges } = footballGraph()
    const positions = forceLayout(nodes, edges)
    expect(nonFinite(positions)).toEqual([])
    // 81 pairs, up to 16 px deep, were left after the 400 capped passes.
    expect(overlappingPairs(nodes, positions)).toEqual([])
  }, STAR_TIMEOUT)

  it('leaves no overlapping pair on a mixed-size random graph', () => {
    // Stands in for the layout loop's medium/mixed-random (115 pairs, up to 15 px, before).
    for (const seed of [7, 11, 23]) {
      const { nodes, edges } = mixedRandomGraph(seed)
      expect(overlappingPairs(nodes, forceLayout(nodes, edges))).toEqual([])
    }
  }, STAR_TIMEOUT)

  it('holds pinned nodes exactly while clearing the overlaps round them', () => {
    const { nodes, edges } = mixedRandomGraph(5, 60)
    const pinned = nodes.map((n, i) => (i % 7 === 0 ? { ...n, x: (i % 5) * 40, y: (i % 3) * 20, pinned: true } : n))
    const positions = forceLayout(pinned, edges)
    for (const n of pinned.filter(p => p.pinned)) expect(positions.get(n.id)).toEqual({ x: n.x, y: n.y })
    expect(overlappingPairs(pinned, positions)).toEqual([])
  }, STAR_TIMEOUT)
})

describe('settleOverlaps', () => {
  const at = (...points: Array<[string, number, number, boolean?]>) => {
    const nodes: LayoutNode[] = points.map(([id, x, y, pinned]) => ({ id, x, y, width: 100, height: 40, pinned }))
    const positions: Positions = new Map(points.map(([id, x, y]) => [id, { x, y }]))
    return { nodes, positions }
  }

  it('separates boxes stacked on one point', () => {
    const { nodes, positions } = at(['a', 0, 0], ['b', 0, 0], ['c', 0, 0], ['d', 0, 0])
    expect(settleOverlaps(nodes, positions)).toBe(true)
    expect(overlappingPairs(nodes, positions)).toEqual([])
  })

  it('moves a free node out from between two pins that are too close for it', () => {
    // 150 px apart, a 100 px box between them overlaps at least one whichever axis it is pushed along.
    const { nodes, positions } = at(['left', -75, 0, true], ['right', 75, 0, true], ['free', 0, 0])
    expect(settleOverlaps(nodes, positions)).toBe(true)
    expect(overlappingPairs(nodes, positions)).toEqual([])
    expect(positions.get('left')).toEqual({ x: -75, y: 0 })
    expect(positions.get('right')).toEqual({ x: 75, y: 0 })
  })

  it('reports two pinned nodes that overlap, and leaves them where they are', () => {
    const { nodes, positions } = at(['a', 0, 0, true], ['b', 10, 0, true])
    expect(settleOverlaps(nodes, positions)).toBe(false)
    expect(positions.get('a')).toEqual({ x: 0, y: 0 })
    expect(positions.get('b')).toEqual({ x: 10, y: 0 })
  })

  it('clears a dense random scatter without moving a pin', () => {
    const rand = seededRandom(9)
    const nodes: LayoutNode[] = Array.from({ length: 120 }, (_, i) => ({
      id: `n${i}`,
      x: (rand() - 0.5) * 400,
      y: (rand() - 0.5) * 400,
      width: 60 + Math.round(rand() * 100),
      height: 20 + Math.round(rand() * 40),
      pinned: i % 10 === 0,
    }))
    const positions: Positions = new Map(nodes.map(n => [n.id, { x: n.x, y: n.y }]))
    clearOverlaps(nodes, positions)
    expect(overlappingPairs(nodes, positions)).toEqual([])
    for (const n of nodes.filter(p => p.pinned)) expect(positions.get(n.id)).toEqual({ x: n.x, y: n.y })
  })
})

describe('finitePositions', () => {
  it('returns the same map when every position is finite', () => {
    const positions: Positions = new Map([['a', { x: 1, y: 2 }]])
    expect(finitePositions(positions, [{ id: 'a', x: 0, y: 0 }])).toBe(positions)
  })

  it('puts a node without a finite position back where it started', () => {
    const positions: Positions = new Map([
      ['a', { x: Number.NaN, y: 2 }],
      ['b', { x: 3, y: 4 }],
      ['c', { x: 1, y: Number.POSITIVE_INFINITY }],
    ])
    const repaired = finitePositions(positions, [
      { id: 'a', x: 7, y: 8 },
      { id: 'b', x: 0, y: 0 },
      { id: 'c', x: Number.NaN, y: 5 },
    ])
    expect(repaired.get('a')).toEqual({ x: 7, y: 8 })
    expect(repaired.get('b')).toEqual({ x: 3, y: 4 })
    expect(repaired.get('c')).toEqual({ x: 0, y: 5 })
    // The input is not changed.
    expect(positions.get('a')!.x).toBeNaN()
  })
})

describe('clusteredForceLayout', () => {
  it('keeps a 400-leaf star finite', () => {
    const { nodes } = star.graph()
    const { positions, clusterBoundaries } = star.clustered()
    expect(positions.size).toBe(nodes.length)
    expect(nonFinite(positions)).toEqual([])
    // Louvain puts the star in one cluster, whose boundary circle holds every node.
    expect(clusterBoundaries.size).toBe(1)
    for (const b of clusterBoundaries.values()) {
      expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.r)).toBe(true)
    }
    expect(overlappingPairs(nodes, positions)).toEqual([])
  }, STAR_TIMEOUT)

  it('leaves no overlapping pair on football', () => {
    const { nodes, edges } = footballGraph()
    expect(overlappingPairs(nodes, clusteredForceLayout(nodes, edges).positions)).toEqual([])
  }, STAR_TIMEOUT)

  const a = clique('a', 6)
  const b = clique('b', 6)
  const edges: LayoutEdge[] = [...a.edges, ...b.edges, { source: 'a0', target: 'b0' }]
  const ids = [...a.ids, ...b.ids]
  const pinnedAt = (x: number, y: number): LayoutNode[] =>
    circleSeed(ids, 138, 30).map(n => (n.id === 'a0' ? { ...n, x, y, pinned: true } : n))

  it('keeps a pinned node exactly where it was put, wherever that is', () => {
    for (const [x, y] of [[900, 600], [0, 0], [-1500, 200]]) {
      const { positions } = clusteredForceLayout(pinnedAt(x, y), edges)
      expect(positions.get('a0')).toEqual({ x, y })
    }
  })

  it('holds every pin, leaves no overlapping pair and stays finite, wherever the pin is', () => {
    // Members sitting near their pin (within 400 px, #567) is not asserted: undoing the pin pull
    // that did it (#698) puts them back where they were before #680 (650 to 1,700 px away).
    for (const [x, y] of [[900, 600], [0, 0], [-1500, 200]]) {
      const nodes = pinnedAt(x, y)
      const { positions } = clusteredForceLayout(nodes, edges)
      expect(positions.get('a0')).toEqual({ x, y })
      expect(overlappingPairs(nodes, positions)).toEqual([])
      expect(nonFinite(positions)).toEqual([])
    }
  })

  it('places the other cluster clear of the pinned one', () => {
    const nodes = pinnedAt(900, 600)
    const { positions, clusterBoundaries } = clusteredForceLayout(nodes, edges)
    const boundaries = [...clusterBoundaries.values()]
    expect(boundaries).toHaveLength(2)
    const [first, second] = boundaries
    // The two bubbles don't contain each other's centres.
    expect(Math.hypot(first.x - second.x, first.y - second.y)).toBeGreaterThan(Math.min(first.r, second.r))
    expect(positions.get('a0')).toEqual({ x: 900, y: 600 })
  })

  it('holds every node of a fully pinned graph where it is', () => {
    const nodes = circleSeed(ids, 138, 30).map((n, i) => ({ ...n, x: i * 200, y: (i % 2) * 90, pinned: true }))
    const { positions } = clusteredForceLayout(nodes, edges)
    for (const n of nodes) expect(positions.get(n.id)).toEqual({ x: n.x, y: n.y })
  })

  it('treats a pin without finite coordinates as a free node', () => {
    const nodes = pinnedAt(Number.NaN, 0)
    const { positions } = clusteredForceLayout(nodes, edges)
    expect(nonFinite(positions)).toEqual([])
  })
})

describe('clusteredForceLayout with pins from different clusters close together (#698)', () => {
  /** One pin per clique, cliques joined in a ring through `${prefix}0 -> ${next}1`, as in the report. */
  function pinnedCliques(size: number, pins: Record<string, { x: number; y: number }>) {
    const prefixes = Object.keys(pins).map(id => id[0])
    const cliques = prefixes.map(prefix => clique(prefix, size))
    const edges: LayoutEdge[] = cliques.flatMap(c => c.edges)
    prefixes.forEach((prefix, i) => edges.push({ source: `${prefix}0`, target: `${prefixes[(i + 1) % prefixes.length]}1` }))
    const nodes = circleSeed(cliques.flatMap(c => c.ids), 138, 30).map(n =>
      pins[n.id] ? { ...n, ...pins[n.id], pinned: true } : n
    )
    return { nodes, edges }
  }

  /** Nodes whose nearest other node belongs to another clique (a node's clique is the first letter of its id). */
  function nodesNextToAnotherCluster(nodes: readonly LayoutNode[], positions: Positions): number {
    let count = 0
    for (const a of nodes) {
      const pa = positions.get(a.id)!
      let nearest = ''
      let nearestDistance = Infinity
      for (const b of nodes) {
        if (a === b) continue
        const pb = positions.get(b.id)!
        const d = Math.hypot(pa.x - pb.x, pa.y - pb.y)
        if (d < nearestDistance) {
          nearestDistance = d
          nearest = b.id
        }
      }
      if (nearest[0] !== a.id[0]) count++
    }
    return count
  }

  /** The deepest overlap between two cluster boundary circles, 0 if none overlap. */
  function deepestCircleOverlap(boundaries: Map<string, { x: number; y: number; r: number }>): number {
    const circles = [...boundaries.values()]
    let deepest = 0
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        deepest = Math.max(deepest, circles[i].r + circles[j].r - Math.hypot(circles[i].x - circles[j].x, circles[i].y - circles[j].y))
      }
    }
    return deepest
  }

  // Measured: before #680 2 of 12 nodes and a deepest circle overlap of 83 px; with the pin pull
  // (#680) 12 of 12 and 472 px, the clusters piled on top of one another.
  it('keeps two cliques with pins 60 px apart from blending', () => {
    const pins = { a0: { x: 0, y: 0 }, b0: { x: 60, y: 40 } }
    const { nodes, edges } = pinnedCliques(6, pins)
    const { positions, clusterBoundaries } = clusteredForceLayout(nodes, edges)
    for (const [id, p] of Object.entries(pins)) expect(positions.get(id)).toEqual(p)
    expect(nodesNextToAnotherCluster(nodes, positions)).toBeLessThanOrEqual(4)
    expect(deepestCircleOverlap(clusterBoundaries)).toBeLessThan(200)
    expect(overlappingPairs(nodes, positions)).toEqual([])
  })

  // Measured: before #680 4 of 40 nodes; with the pin pull 40 of 40. The boundary circles of four
  // cliques of 10 overlap about as deeply either way (545 and 536 px), so only the nodes count here.
  it('keeps four cliques of 10 with pins within 170 px from blending', () => {
    const pins = { a0: { x: 0, y: 0 }, b0: { x: 150, y: 10 }, c0: { x: 20, y: 50 }, d0: { x: 170, y: 60 } }
    const { nodes, edges } = pinnedCliques(10, pins)
    const { positions } = clusteredForceLayout(nodes, edges)
    for (const [id, p] of Object.entries(pins)) expect(positions.get(id)).toEqual(p)
    expect(nodesNextToAnotherCluster(nodes, positions)).toBeLessThanOrEqual(8)
    expect(overlappingPairs(nodes, positions)).toEqual([])
    expect(nonFinite(positions)).toEqual([])
  })
})
