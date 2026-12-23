import { describe, it, expect } from 'vitest'
import { routeChannels, type ChannelRouteInput, type PlannedEnd } from '../orthogonalChannelRouter'
import { planPorts, type PortPlanInput } from '../orthogonalPorts'

// routeChannels routes from a port plan only (#630): the plan orthogonalLayout makes, for cells on its base pitch
// (`pitch`: the largest node plus clearance and `lanes` lanes), every edge a relational one.
const planned = (col: ArrayLike<number>, row: ArrayLike<number>, edgeEnds: Array<[number, number]>, hw: number, hh: number, pitch: { w: number; h: number }, over: Partial<PortPlanInput> = {}) => {
  const plan = planPorts({
    boxes: Array.from(col, (c, i) => ({ x: c * pitch.w, y: row[i] * pitch.h, hw, hh })),
    col, row, edgeEnds, slotClass: edgeEnds.map(() => 2), lanes: 4, ...over,
  })
  return { ports: plan.ports, groups: plan.groups, gaps: plan.gaps }
}

describe('routeChannels deferred line refinement (#563)', () => {
  // 36 nodes on a 6 x 6 grid with 90 seeded random edges: enough crossings for the refinement to move lines.
  const input = (): ChannelRouteInput => {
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
    return {
      col, row,
      hw: Array(n).fill(69), hh: Array(n).fill(15), edgeEnds, order: edgeEnds.map((_, i) => i),
      edgeClass: edgeEnds.map(() => 0), ...planned(col, row, edgeEnds, 69, 15, { w: 222, h: 114 }),
      maxW: 138, maxH: 30, clearance: 10, laneSpacing: 16, lanes: 4, portX: ports(69), portY: ports(15),
      bendPenalty: 158, crossingPenalty: 474,
    }
  }
  const tileX = Array.from({ length: 13 }, (_, t) => t * 200), tileY = Array.from({ length: 13 }, (_, t) => t * 120)

  it('refines a routing made with refine: false to exactly the routing refined at once', () => {
    const now = routeChannels(input())
    const later = routeChannels({ ...input(), refine: false })
    const unrefined = later.geometry(tileX, tileY)
    expect(unrefined).not.toEqual(now.geometry(tileX, tileY)) // the refinement has work to do here
    expect(later.failed).toEqual(now.failed)
    expect(later.channelTracksV).toEqual(now.channelTracksV)
    expect(later.channelTracksH).toEqual(now.channelTracksH)
    later.refine()
    expect(later.geometry(tileX, tileY)).toEqual(now.geometry(tileX, tileY))
    expect(later.lineReachX).toEqual(now.lineReachX)
    expect(later.lineReachY).toEqual(now.lineReachY)
    later.refine() // runs once
    expect(later.geometry(tileX, tileY)).toEqual(now.geometry(tileX, tileY))
  })

  it('refines to the same drawing as before #618 sped up its crossing counts', () => {
    // FNV-1a of the refined geometry of this planned input (re-baselined in #630, which made the plan
    // required: the same test on the code before #630 gives the same hash; the hash it had on the old no-plan input was 6bc53f94).
    // Re-baselined in #641 (was ecdf854f): the plan nests two U leads to one node in one gap, which reorders some ports
    // of this input; its crossings (576), bends (282) and failures (0) are unchanged.
    // A change here means the refinement keeps different moves, not just that it runs faster.
    const s = JSON.stringify(routeChannels(input()).geometry(tileX, tileY))
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    expect(h.toString(16).padStart(8, '0')).toBe('c6d43943')
  })
})

describe('routeChannels hub buses and overflow routes (#563)', () => {
  // A hub in the middle of a 5 x 5 grid of 48 x 20 cards (5 ports a side across, 1 down), every other node an edge into it:
  // 24 ends for 12 ports.
  const k = 5, n = k * k, hub = 12
  const ports = (half: number) => { const o: number[] = []; for (let x = -Math.floor((half - 3) / 8) * 8; x <= half - 3; x += 8) o.push(x); return o }
  const edgeEnds: Array<[number, number]> = [...Array(n).keys()].filter(i => i !== hub).map(i => [i, hub])
  const col = Int32Array.from({ length: n }, (_, i) => i % k), row = Int32Array.from({ length: n }, (_, i) => Math.floor(i / k))
  const input = (plan: Partial<PortPlanInput> = {}, over: Partial<ChannelRouteInput> = {}): ChannelRouteInput => ({
    col, row,
    hw: Array(n).fill(24), hh: Array(n).fill(10), edgeEnds, order: edgeEnds.map((_, i) => i),
    edgeClass: edgeEnds.map(() => 0), ...planned(col, row, edgeEnds, 24, 10, { w: 132, h: 104 }, plan),
    maxW: 48, maxH: 20, clearance: 10, laneSpacing: 16, lanes: 4, portX: ports(24), portY: ports(10),
    bendPenalty: 158, crossingPenalty: 474, ...over,
  })

  it('draws every edge into a hub whose sides cannot hold its ends (planned stacked, no buses), never in both lists', () => {
    // buses: false: the plan puts what the hub's sides cannot hold on lines another end already holds.
    const r = routeChannels(input({ buses: false }, { overflow: true }))
    expect(r.failed).toEqual([])
    expect(r.overflow.length).toBeGreaterThan(0)
    expect(r.portClashes).toBeGreaterThan(0) // stacked ends put facing stubs on one line (#630: reported as stats.portClashes)
    const failed = new Set(r.failed)
    expect(r.overflow.some(ei => failed.has(ei))).toBe(false)
    r.geometry(Array.from({ length: 11 }, (_, t) => t * 100), Array.from({ length: 11 }, (_, t) => t * 80)).forEach(pl => expect(pl.length).toBeGreaterThanOrEqual(2))
  })

  it('routes every edge into a hub the plan declares one bus on', () => {
    const planOut = input()
    expect(planOut.groups!.some(g => g !== undefined)).toBe(true) // the hub's sides are full: the plan buses their ends itself
    const r = routeChannels(planOut)
    expect(r.failed).toEqual([])
    expect(r.overflow).toEqual([])
  })
})

describe('routeChannels with a port plan (#587)', () => {
  // 48 x 20 cards on a 3 x 3 grid of cells; tiles 100 px apart across, 80 down (cells on odd tiles).
  const ports = (half: number) => { const o: number[] = []; for (let x = -Math.floor((half - 3) / 8) * 8; x <= half - 3; x += 8) o.push(x); return o }
  const tileX = Array.from({ length: 7 }, (_, t) => t * 100), tileY = Array.from({ length: 7 }, (_, t) => t * 80)
  const base = (cells: Array<[number, number]>, edgeEnds: Array<[number, number]>, over: Pick<ChannelRouteInput, 'ports'> & Partial<ChannelRouteInput>): ChannelRouteInput => ({
    col: Int32Array.from(cells, ([c]) => c), row: Int32Array.from(cells, ([, r]) => r),
    hw: cells.map(() => 24), hh: cells.map(() => 10), edgeEnds, order: edgeEnds.map((_, i) => i),
    edgeClass: edgeEnds.map(() => 0), groups: edgeEnds.map(() => undefined),
    maxW: 48, maxH: 20, clearance: 10, laneSpacing: 16, lanes: 4, portX: ports(24), portY: ports(10),
    bendPenalty: 158, crossingPenalty: 474, overflow: true, ...over,
  })
  // Where a planned end sits on its node's border, for the tiles above.
  const portPoint = (cell: [number, number], end: PlannedEnd) => {
    const x = tileX[2 * cell[0] + 1], y = tileY[2 * cell[1] + 1]
    return end.side === 0 ? { x: x + 24, y: y + end.offset } : end.side === 1 ? { x: x + end.offset, y: y + 10 }
      : end.side === 2 ? { x: x - 24, y: y + end.offset } : { x: x + end.offset, y: y - 10 }
  }

  it('leaves and enters every cell by its planned side, on its planned line, and refine() keeps the ends', () => {
    const cells: Array<[number, number]> = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 2], [1, 2]]
    const edgeEnds: Array<[number, number]> = [[0, 2], [3, 4], [5, 1], [0, 4]]
    const plan: Array<[PlannedEnd, PlannedEnd]> = [
      [{ side: 3, offset: -8 }, { side: 3, offset: 8 }], // a U over the middle card
      [{ side: 0, offset: 0 }, { side: 3, offset: -8 }], // an L, out right and in at the top
      [{ side: 3, offset: 16 }, { side: 1, offset: -16 }], // straight up, off the middle line
      [{ side: 1, offset: 8 }, { side: 2, offset: 0 }], // the other L
    ]
    const r = routeChannels(base(cells, edgeEnds, { ports: plan, refine: false }))
    expect(r.failed).toEqual([])
    const check = () => r.geometry(tileX, tileY).forEach((pl, ei) => {
      const [s, t] = edgeEnds[ei]
      expect(pl[0]).toEqual(portPoint(cells[s], plan[ei][0]))
      expect(pl[pl.length - 1]).toEqual(portPoint(cells[t], plan[ei][1]))
      // The first and last segments leave and enter square to their sides.
      const out = plan[ei][0].side % 2 === 0, inn = plan[ei][1].side % 2 === 0
      expect(out ? pl[1].y === pl[0].y : pl[1].x === pl[0].x).toBe(true)
      const a = pl[pl.length - 2], b = pl[pl.length - 1]
      expect(inn ? a.y === b.y : a.x === b.x).toBe(true)
    })
    check()
    r.refine()
    check()
  })

  it('deals a side\'s planned lines among its ends by where their paths turn, never off the side or its lines', () => {
    // A hub with two children below it, left and right, both planned out of the hub's bottom, in the order
    // that crosses their leads: the edge to the left child on the right line.
    const cells: Array<[number, number]> = [[1, 0], [0, 1], [2, 1]]
    const edgeEnds: Array<[number, number]> = [[0, 1], [0, 2]]
    const plan: Array<[PlannedEnd, PlannedEnd]> = [
      [{ side: 1, offset: 8 }, { side: 3, offset: 0 }],
      [{ side: 1, offset: -8 }, { side: 3, offset: 0 }],
    ]
    const r = routeChannels(base(cells, edgeEnds, { ports: plan }))
    expect(r.failed).toEqual([])
    const g = r.geometry(tileX, tileY)
    const hubX = tileX[3], hubBottom = tileY[1] + 10
    for (const pl of g) {
      // Out of the hub's bottom, square to it.
      expect(pl[0].y).toBe(hubBottom)
      expect(pl[1].x).toBe(pl[0].x)
    }
    // The side keeps the plan's two lines, dealt so the lead to the left child takes the left one.
    expect(g.map(pl => pl[0].x - hubX).sort((a, b) => a - b)).toEqual([-8, 8])
    expect(g[0][0].x).toBeLessThan(g[1][0].x)
  })

  it('runs a planned detour along the gap the plan chose (PortPlan.gaps)', () => {
    // (0, 0) to (2, 2), out of the bottom and into the top: a Z through the gap between rows 0 and 1, or 1 and 2.
    const cells: Array<[number, number]> = [[0, 0], [2, 2]]
    const plan: Array<[PlannedEnd, PlannedEnd]> = [[{ side: 1, offset: 0 }, { side: 3, offset: 0 }]]
    for (const at of [0.5, 1.5]) {
      const r = routeChannels(base(cells, [[0, 1]], { ports: plan, gaps: [{ row: true, at }] }))
      const pl = r.geometry(tileX, tileY)[0]
      const across = pl.slice(1).map((p, i) => [pl[i], p]).filter(([p, q]) => p.y === q.y && Math.abs(q.x - p.x) > 100)
      expect(across).toHaveLength(1)
      // The gap between rows k and k + 1 is the channel tile 2k + 2.
      const gapY = tileY[2 * (at + 0.5)]
      expect(Math.abs(across[0][0].y - gapY)).toBeLessThan(40)
    }
  })

  it('draws every edge when a side\'s ends are stacked on its one line, and lists none both failed and overflow', () => {
    // Five ends stacked on a card's one right-hand line, to five cards beyond it. (The line sweep's last resort,
    // a run with no free line sharing one as overflow, is reached by no fixture and no fuzzed input so far.)
    const cells: Array<[number, number]> = [[0, 1], [2, 0], [2, 1], [2, 2], [1, 0], [1, 2]]
    const edgeEnds: Array<[number, number]> = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5]]
    const plan = edgeEnds.map((): [PlannedEnd, PlannedEnd] => [{ side: 0, offset: 0 }, { side: 2, offset: 0 }])
    const r = routeChannels(base(cells, edgeEnds, { ports: plan }))
    expect(r.failed).toEqual([])
    const failed = new Set(r.failed)
    expect(r.overflow.some(ei => failed.has(ei))).toBe(false)
    const geo = r.geometry(tileX, tileY)
    geo.forEach(pl => expect(pl.length).toBeGreaterThanOrEqual(2))
  })
})
