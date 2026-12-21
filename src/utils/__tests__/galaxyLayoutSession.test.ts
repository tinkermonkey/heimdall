import { describe, expect, it } from 'vitest'
import {
  galaxyLastSeparationWork,
  galaxyLayout,
  galaxySimulationSettling,
  galaxySimulationStep,
  GalaxyLayoutSession,
  type GalaxyLayoutEdge,
  type GalaxyLayoutNode,
} from '../galaxyLayout'

type Point = { x: number; y: number }

/** A hub with `count` satellites, every body 15 px in radius. `prefix` keeps two canvases' ids apart. */
function star(prefix: string, count: number): { nodes: GalaxyLayoutNode[]; edges: GalaxyLayoutEdge[] } {
  const ids = [`${prefix}hub`, ...Array.from({ length: count }, (_, i) => `${prefix}s${i}`)]
  const nodes = ids.map(id => ({ id, width: 30, height: 30, radius: 15, weight: 1 }))
  const edges = ids.slice(1).map(id => ({ source: ids[0], target: id, structural: true }))
  return { nodes, edges }
}

/** `nodes` with `id` pinned at `at`, the way a drag feeds galaxySimulationStep. */
function pinned(nodes: GalaxyLayoutNode[], id: string, at: Point): GalaxyLayoutNode[] {
  return nodes.map(n => (n.id === id ? { ...n, x: at.x, y: at.y, pinned: true } : n))
}

describe('GalaxyLayoutSession (#571)', () => {
  // Big enough that one live tick's separation budget runs out with work left over.
  const a = star('a', 1200)
  const b = star('b', 60)

  /** A drag frame on canvas A: its first satellite dropped onto another one. */
  function dragA(session?: GalaxyLayoutSession, prev?: Map<string, Point>) {
    const start = prev ?? galaxyLayout(a.nodes, a.edges, {}, session)
    const onto = start.get('as7')!
    return galaxySimulationStep(pinned(a.nodes, 'as5', { x: onto.x + 4, y: onto.y }), a.edges, start, {}, session)
  }

  it('each canvas keeps its own settling state while the other steps in between', () => {
    const sessionA = new GalaxyLayoutSession()
    const sessionB = new GalaxyLayoutSession()
    const startB = galaxyLayout(b.nodes, b.edges, {}, sessionB)

    dragA(sessionA)
    expect(sessionA.settling).toBe(true)

    // B's tick has nothing pinned. With one module-wide flag it would report A as settled.
    galaxySimulationStep(b.nodes, b.edges, startB, {}, sessionB)
    expect(sessionB.settling).toBe(false)
    expect(sessionA.settling).toBe(true)
    expect(galaxySimulationSettling(sessionA)).toBe(true)
    expect(galaxySimulationSettling(sessionB)).toBe(false)
    expect(sessionA.lastSeparationWork().pairChecks).toBeGreaterThan(0)
    expect(sessionB.lastSeparationWork().pairChecks).toBe(0)
  })

  it('each canvas keeps its own cache while the other lays out in between', () => {
    const sessionA = new GalaxyLayoutSession()
    const sessionB = new GalaxyLayoutSession()
    const startA = galaxyLayout(a.nodes, a.edges, {}, sessionA)
    const onto = startA.get('as7')!
    const dragNodes = pinned(a.nodes, 'as5', { x: onto.x + 4, y: onto.y })

    // Run A's pinned separation to the end, so its target is cached whole.
    let guard = 0
    do galaxySimulationStep(dragNodes, a.edges, startA, {}, sessionA)
    while (sessionA.settling && ++guard < 500)
    expect(sessionA.settling).toBe(false)

    // B pins and lays out in between, with its own structure and its own pin.
    const startB = galaxyLayout(b.nodes, b.edges, {}, sessionB)
    const bOnto = startB.get('bs3')!
    galaxyLayout(pinned(b.nodes, 'bs1', { x: bOnto.x + 2, y: bOnto.y }), b.edges, {}, sessionB)
    expect(sessionB.lastSeparationWork().pairChecks).toBeGreaterThan(0)

    // A's repeat of the same pins finds its target where it left it: no separation work.
    galaxySimulationStep(dragNodes, a.edges, startA, {}, sessionA)
    expect(sessionA.lastSeparationWork().pairChecks).toBe(0)
    expect(sessionA.settling).toBe(false)
  })

  it('canvases that share one session evict each other, as the module-wide cache did', () => {
    const shared = new GalaxyLayoutSession()
    const startA = galaxyLayout(a.nodes, a.edges, {}, shared)
    const onto = startA.get('as7')!
    const dragNodes = pinned(a.nodes, 'as5', { x: onto.x + 4, y: onto.y })
    let guard = 0
    do galaxySimulationStep(dragNodes, a.edges, startA, {}, shared)
    while (shared.settling && ++guard < 500)

    galaxyLayout(b.nodes, b.edges, {}, shared)
    galaxySimulationStep(dragNodes, a.edges, startA, {}, shared)
    expect(shared.lastSeparationWork().pairChecks).toBeGreaterThan(0)
  })

  it('a call with no session uses one shared default, so existing callers behave as before', () => {
    dragA()
    expect(galaxySimulationSettling()).toBe(true)
    expect(galaxyLastSeparationWork().pairChecks).toBeGreaterThan(0)
    // A session of its own never touches the default's flag.
    const own = new GalaxyLayoutSession()
    galaxySimulationStep(b.nodes, b.edges, undefined, {}, own)
    expect(galaxySimulationSettling()).toBe(true)
    expect(own.settling).toBe(false)
  })

  it('the layout does not depend on which session it runs in or what ran before', () => {
    const fresh = galaxyLayout(a.nodes, a.edges, {}, new GalaxyLayoutSession())
    const used = new GalaxyLayoutSession()
    galaxyLayout(b.nodes, b.edges, {}, used)
    dragA(used)
    const again = galaxyLayout(a.nodes, a.edges, {}, used)
    expect(again.size).toBe(fresh.size)
    for (const [id, p] of fresh) {
      const q = again.get(id)!
      expect(Object.is(p.x, q.x) && Object.is(p.y, q.y), id).toBe(true)
    }
  })
})
