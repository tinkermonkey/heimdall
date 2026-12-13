import { describe, it, expect } from 'vitest'
import { sidePorts, SIDE_PORT_PITCH, SIDE_PORT_MIN_PITCH } from '../orthogonalPorts'
import { orthogonalLayout } from '../orthogonalLayout'
import type { LayoutEdge, LayoutNode } from '../graphLayout'
import type { Point } from '../graph'

const P = (x: number, y: number): Point => ({ x, y })
const card = (x: number, y: number, w = 138, h = 30) => ({ x, y, hw: w / 2, hh: h / 2 })

/** Proper crossings between distinct routes (axis-parallel segments; touching is not crossing). */
function crossings(routes: readonly (readonly Point[])[]): number {
  let n = 0
  for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
    for (let a = 1; a < routes[i].length; a++) for (let b = 1; b < routes[j].length; b++) {
      const s = [routes[i][a - 1], routes[i][a]], t = [routes[j][b - 1], routes[j][b]]
      const sh = Math.abs(s[0].y - s[1].y) < 1e-9, th = Math.abs(t[0].y - t[1].y) < 1e-9
      if (sh === th) continue
      const [h, v] = sh ? [s, t] : [t, s]
      if (v[0].x > Math.min(h[0].x, h[1].x) && v[0].x < Math.max(h[0].x, h[1].x) && h[0].y > Math.min(v[0].y, v[1].y) && h[0].y < Math.max(v[0].y, v[1].y)) n++
    }
  }
  return n
}
const bends = (r: readonly Point[]) => r.length - 2

describe('sidePorts (#550)', () => {
  it('spaces every end on a node side on one pitch, centred, in an order that keeps them apart', () => {
    // A hub's bottom with three ends bunched off centre: one turning left, one straight down, one turning right.
    const boxes = [card(0, 0), card(-300, 100), card(16, 300), card(300, 100)]
    const routes = [
      [P(-48, 15), P(-48, 100), P(-231, 100)],
      [P(16, 15), P(16, 285)],
      [P(48, 15), P(48, 100), P(231, 100)],
    ]
    const ends: Array<[number, number]> = [[0, 1], [0, 2], [0, 3]]
    const out = sidePorts(routes, ends, boxes, [undefined, undefined, undefined])
    expect(out.map(r => r[0].x)).toEqual([-SIDE_PORT_PITCH, 0, SIDE_PORT_PITCH])
    // The straight edge slides whole, so its far end moves along its own side with it.
    expect(out[1]).toEqual([P(0, 15), P(0, 285)])
    // No bend added, and each route still ends where it did on its far box.
    expect(out.map(bends)).toEqual(routes.map(bends))
    expect(out[0].at(-1)).toEqual(P(-231, 100))
    expect(out[2].at(-1)).toEqual(P(231, 100))
  })

  it('treats inbound and outbound ends alike', () => {
    const boxes = [card(0, 0), card(-300, 100), card(300, 100)]
    // One edge leaves the hub's bottom, one arrives on it (drawn source to target).
    const routes = [
      [P(-48, 15), P(-48, 100), P(-231, 100)],
      [P(231, 100), P(32, 100), P(32, 15)],
    ]
    const out = sidePorts(routes, [[0, 1], [2, 0]], boxes, [undefined, undefined])
    expect([out[0][0].x, out[1].at(-1)!.x]).toEqual([-8, 8])
  })

  it('steps the pitch down to 8 px on a side too short for 16', () => {
    // A 30 px side holds two ends 16 px apart (3 px inside each corner) but not three.
    const two = sidePorts(
      [[P(69, 0), P(150, 0), P(150, -200), P(231, -200)], [P(69, 8), P(120, 8), P(120, 200), P(231, 200)]],
      [[0, 1], [0, 2]], [card(0, 0), card(300, -200), card(300, 200)], [undefined, undefined])
    expect(two.map(r => r[0].y)).toEqual([-8, 8])
    const three = sidePorts(
      [[P(69, -8), P(150, -8), P(150, -200), P(231, -200)], [P(69, 0), P(231, 0)], [P(69, 12), P(120, 12), P(120, 200), P(231, 200)]],
      [[0, 1], [0, 2], [0, 3]], [card(0, 0), card(300, -200), card(300, 0), card(300, 200)], [undefined, undefined, undefined])
    expect(three.map(r => r[0].y)).toEqual([-SIDE_PORT_MIN_PITCH, 0, SIDE_PORT_MIN_PITCH])
  })

  it('orders a side\'s ends so none cross near the side', () => {
    // The right-hand end turns left first and the left-hand one turns right later: as routed they cross.
    const boxes = [card(0, 0), card(-300, 35), card(300, 55)]
    const routes = [
      [P(40, 15), P(40, 35), P(-231, 35)],
      [P(-40, 15), P(-40, 55), P(231, 55)],
    ]
    expect(crossings(routes)).toBe(1)
    const out = sidePorts(routes, [[0, 1], [0, 2]], boxes, [undefined, undefined])
    expect(out.map(r => r[0].x)).toEqual([-8, 8])
    expect(crossings(out)).toBe(0)
  })

  it('keeps a bus band packed as one unit of the side\'s set', () => {
    // A band of three leads 3 px apart (one group) and an outbound end 45 px away from it.
    const boxes = [card(0, 0), card(-400, 60), card(-400, 120), card(-400, 180), card(400, 45)]
    const routes = [
      [P(-331, 60), P(-3, 60), P(-3, 15)],
      [P(-331, 120), P(0, 120), P(0, 15)],
      [P(-331, 180), P(3, 180), P(3, 15)],
      [P(48, 15), P(48, 45), P(331, 45)],
    ]
    const out = sidePorts(routes, [[1, 0], [2, 0], [3, 0], [0, 4]], boxes, [7, 7, 7, undefined])
    const xs = [out[0].at(-1)!.x, out[1].at(-1)!.x, out[2].at(-1)!.x, out[3][0].x]
    // The band keeps its 3 px packing; the other end sits one pitch beyond it; the set is centred.
    expect([xs[1] - xs[0], xs[2] - xs[1], xs[3] - xs[2]]).toEqual([3, 3, SIDE_PORT_PITCH])
    expect(Math.abs((xs[0] + xs[3]) / 2)).toBeLessThanOrEqual(0.5)
    expect(crossings(out)).toBe(0)
  })

  it('tries the set off centre, nearest first, when the centred port would touch a node', () => {
    // Centring this end would run its long first run through the node below the hub (x -30..30,
    // 10 px clearance): -40 is the nearest clear placement, tried before +40.
    const boxes = [card(0, 0), card(300, 300), card(0, 150, 60, 30)]
    const routes = [[P(48, 15), P(48, 300), P(231, 300)]]
    const out = sidePorts(routes, [[0, 1]], boxes, [undefined])
    expect(out[0]).toEqual([P(-40, 15), P(-40, 300), P(231, 300)])
  })

  it('tries the set off centre when the centred port would add a crossing', () => {
    // Another edge runs along y = 40 to x = 10, then down: centred at 0 the end would cross it twice,
    // and within 8 px of its vertical it would run too close. +20 is the nearest clear placement.
    const boxes = [card(0, 0), card(300, 100), card(-300, 40), card(-300, 200)]
    const routes = [
      [P(48, 15), P(48, 100), P(231, 100)],
      [P(-231, 40), P(10, 40), P(10, 200), P(-231, 200)],
    ]
    const before = crossings(routes)
    const out = sidePorts(routes, [[0, 1], [2, 3]], boxes, [undefined, undefined])
    expect(crossings(out)).toBe(before)
    expect(out[0]).toEqual([P(20, 15), P(20, 100), P(231, 100)])
  })

  it('keeps a side as routed when no placement is acceptable', () => {
    // Two nodes below the hub leave only x 49..51 clear of their 10 px clearance; the placements
    // tried (whole 4 px steps from the centre) all touch one of them, so the end stays at 50.
    const boxes = [card(0, 0), card(300, 300), card(-13.5, 150, 105, 30), card(65, 150, 8, 30)]
    const routes = [[P(50, 15), P(50, 300), P(231, 300)]]
    const out = sidePorts(routes, [[0, 1]], boxes, [undefined])
    expect(out[0]).toEqual(routes[0])
  })

  it('spaces a side around where a busier side has just slid a shared straight edge', () => {
    // Hub 0's bottom (two ends) is laid out first and slides the straight edge to hub 1 from x 40 to 8.
    // Hub 1's top (the straight edge and one more end) must be spaced from the edge's new end, 8,
    // not from where it was routed, 40.
    const boxes = [card(0, 0), card(0, 300), card(-300, 100), card(-300, 250)]
    const routes = [
      [P(40, 15), P(40, 285)],                       // straight, hub 0 bottom -> hub 1 top
      [P(-40, 15), P(-40, 100), P(-231, 100)],       // hub 0 bottom, turns left
      [P(-231, 250), P(-56, 250), P(-56, 285)],      // into hub 1's top from the left
    ]
    const out = sidePorts(routes, [[0, 1], [0, 2], [3, 1]], boxes, [undefined, undefined, undefined])
    expect(out[0]).toEqual([P(8, 15), P(8, 285)])
    expect(out[1][0]).toEqual(P(-8, 15))
    // Hub 1's top: the edge from the left sits one pitch left of the fixed straight end.
    expect(out[2][out[2].length - 1]).toEqual(P(-8, 285))
  })

  it('centres a bidirectional pair of straight edges, which move together', () => {
    // Two straight edges between the same two sides, routed at -16 and 0: centring moves both by +8,
    // so neither crowds the other at the far side, and the pair sits at -8 and +8 on both cards.
    const boxes = [card(0, 0), card(0, 200)]
    const routes = [
      [P(-16, 15), P(-16, 185)],
      [P(0, 185), P(0, 15)],
    ]
    const out = sidePorts(routes, [[0, 1], [1, 0]], boxes, [undefined, undefined])
    expect(out[0]).toEqual([P(-8, 15), P(-8, 185)])
    expect(out[1]).toEqual([P(8, 185), P(8, 15)])
  })

  it('does not move an end into line with an end on the opposite side of its node', () => {
    // The top end sits at the centre; centring the bottom end there too would draw the two edges as
    // one line through the card, so the bottom end takes the nearest placement 8 px clear: -8.
    const boxes = [card(0, 0), card(-300, -100), card(300, 100)]
    const routes = [
      [P(0, -15), P(0, -100), P(-231, -100)],
      [P(-40, 15), P(-40, 100), P(231, 100)],
    ]
    const out = sidePorts(routes, [[0, 1], [0, 2]], boxes, [undefined, undefined])
    expect(out[0]).toEqual(routes[0])
    expect(out[1]).toEqual([P(-8, 15), P(-8, 100), P(231, 100)])
  })

  it('lays out the busiest side first, sliding a straight edge whole', () => {
    // A straight edge between two hubs moves with the busier side's set; its far end, alone on hub 1's
    // top, follows it (placing a set around such a fixed end is the test above).
    const boxes = [card(0, 0), card(32, 300), card(-300, 100), card(300, 400)]
    const routes = [
      [P(32, 15), P(32, 285)],                        // straight, hub 0 bottom -> hub 1 top
      [P(-16, 15), P(-16, 100), P(-231, 100)],         // hub 0 bottom, turns left
      [P(48, 315), P(48, 400), P(231, 400)],           // hub 1 bottom: a side of its own
    ]
    const out = sidePorts(routes, [[0, 1], [0, 2], [1, 3]], boxes, [undefined, undefined, undefined])
    // Hub 0's bottom (two ends, the busiest side) is laid out first and centred: the straight edge moves whole.
    expect(out[1][0].x).toBe(-8)
    expect(out[0]).toEqual([P(8, 15), P(8, 285)])
  })
})

describe('orthogonalLayout side port rule (#550)', () => {
  const nodesOf = (ids: string[]): LayoutNode[] => ids.map(id => ({ id, x: NaN, y: NaN, width: 138, height: 30 }))
  // A hub with leaves and cross links: several crowded sides, straight edges and a declared bus.
  const graph = () => {
    const top = Array.from({ length: 9 }, (_, i) => `t${i}`), bot = Array.from({ length: 7 }, (_, i) => `b${i}`)
    const links = [[0, 6], [0, 5], [1, 3], [2, 0], [3, 6], [4, 2], [5, 4], [6, 1], [7, 1], [8, 0], [8, 3]]
    const edges: LayoutEdge[] = [...top.map(t => ({ source: 'hub', target: t })), ...links.map(([a, b]) => ({ source: top[a], target: bot[b] })), { source: 'b0', target: 'hub' }, { source: 'b1', target: 'hub' }]
    return { nodes: nodesOf(['hub', ...top, ...bot]), edges }
  }
  const sideSets = (r: ReturnType<typeof orthogonalLayout>, nodes: LayoutNode[], edges: LayoutEdge[]) => {
    const sides = new Map<string, Array<{ along: number; g: number | undefined }>>()
    r.routes.forEach((pts, i) => {
      for (const [id, p, q] of [[edges[i].source, pts[0], pts[1]], [edges[i].target, pts.at(-1)!, pts.at(-2)!]] as const) {
        const c = r.positions.get(id)!
        const side = Math.abs(p.x - q.x) > Math.abs(p.y - q.y) ? (q.x > p.x ? 'R' : 'L') : (q.y > p.y ? 'B' : 'T')
        const k = id + side
        ;(sides.get(k) ?? sides.set(k, []).get(k)!).push({ along: side === 'R' || side === 'L' ? p.y - c.y : p.x - c.x, g: r.groups[i] })
      }
    })
    void nodes
    return sides
  }

  it('never adds a bend or a crossing, and is deterministic', () => {
    const { nodes, edges } = graph()
    const on = orthogonalLayout(nodes, edges)
    const off = orthogonalLayout(nodes, edges, { sidePorts: false })
    expect(on.routes.map(bends)).toEqual(off.routes.map(bends))
    expect(crossings(on.routes)).toBeLessThanOrEqual(crossings(off.routes))
    expect(orthogonalLayout(nodes, edges).routes).toEqual(on.routes)
  })

  it('spaces the ends of every side it lays out on one pitch', () => {
    const { nodes, edges } = graph()
    const r = orthogonalLayout(nodes, edges)
    const off = sideSets(orthogonalLayout(nodes, edges, { sidePorts: false }), nodes, edges)
    let laidOut = 0
    for (const [k, ends] of sideSets(r, nodes, edges)) {
      const units: number[][] = []
      const byGroup = new Map<number, number[]>()
      for (const e of [...ends].sort((a, b) => a.along - b.along)) {
        const u = e.g !== undefined ? byGroup.get(e.g) : undefined
        if (u) u.push(e.along); else { const n = [e.along]; units.push(n); if (e.g !== undefined) byGroup.set(e.g, n) }
      }
      if (units.length < 2) continue
      const gaps = units.slice(1).map((u, i) => Math.round(u[0] - units[i].at(-1)!))
      if (JSON.stringify(ends) === JSON.stringify(off.get(k))) continue // kept as routed by the guard
      laidOut++
      expect(new Set(gaps).size, k).toBe(1)
      expect([SIDE_PORT_PITCH, SIDE_PORT_MIN_PITCH]).toContain(gaps[0])
    }
    expect(laidOut).toBeGreaterThan(0)
  })

  it('leaves the drawing as routed with sidePorts: false', () => {
    const { nodes, edges } = graph()
    expect(orthogonalLayout(nodes, edges, { sidePorts: false }).routes).not.toEqual(orthogonalLayout(nodes, edges).routes)
  })
})
