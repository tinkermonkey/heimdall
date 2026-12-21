import { describe, it, expect } from 'vitest'
import { busBranches, busLeads, busBandHeads, BUS_LEAD_GAP, BUS_LEAD_MIN_GAP } from '../orthogonalBus'
import { orthogonalLayout } from '../orthogonalLayout'
import { onBusBranch, polylineToRoutedEdge } from '../channelRouter'
import { edgeLabelRequest } from '../graph'
import type { LayoutEdge } from '../graphLayout'
import type { Point } from '../graph'

const P = (x: number, y: number): Point => ({ x, y })

/** Length of a's runs that lie along any of `others` (collinear overlap), axis-parallel polylines. */
function sharedLength(a: readonly Point[], others: readonly (readonly Point[])[]): number {
  let n = 0
  for (let i = 1; i < a.length; i++) {
    const p = a[i - 1], q = a[i]
    const h = Math.abs(p.y - q.y) < 0.5
    for (const o of others) for (let j = 1; j < o.length; j++) {
      const c = o[j - 1], d = o[j]
      if (h ? Math.abs(c.y - d.y) >= 0.5 || Math.abs(c.y - p.y) >= 0.5 : Math.abs(c.x - d.x) >= 0.5 || Math.abs(c.x - p.x) >= 0.5) continue
      const lo = Math.max(h ? Math.min(p.x, q.x) : Math.min(p.y, q.y), h ? Math.min(c.x, d.x) : Math.min(c.y, d.y))
      const hi = Math.min(h ? Math.max(p.x, q.x) : Math.max(p.y, q.y), h ? Math.max(c.x, d.x) : Math.max(c.y, d.y))
      if (hi - lo > 0.5) n += hi - lo
    }
  }
  return n
}

describe('busBranches (#398)', () => {
  // Three members into a hub port at (0, 0) from the right: a trunk (100,0)->(0,0) they all share,
  // one joining it straight, two from above and below through a vertical at x = 100.
  const routes: Point[][] = [
    [P(200, 0), P(0, 0)],                       // straight in along the trunk
    [P(300, -80), P(100, -80), P(100, 0), P(0, 0)], // from above
    [P(300, 80), P(100, 80), P(100, 0), P(0, 0)],   // from below
    [P(0, 200), P(0, 300)],                     // in no group
  ]
  const groups = [0, 0, 0, undefined]

  it('cuts each member where it first runs along a sibling, from its far end', () => {
    const b = busBranches(routes, groups)
    expect(b[0]).toEqual([P(200, 0), P(100, 0)])
    expect(b[1]).toEqual([P(300, -80), P(100, -80), P(100, 0)])
    expect(b[2]).toEqual([P(300, 80), P(100, 80), P(100, 0)])
    expect(b[3]).toBeUndefined()
  })

  it('finds the far end when the hub is the source', () => {
    const out = routes.slice(0, 3).map(r => [...r].reverse())
    const b = busBranches(out, [1, 1, 1])
    expect(b[0]).toEqual([P(200, 0), P(100, 0)])
    expect(b[1]).toEqual([P(300, -80), P(100, -80), P(100, 0)])
  })

  it('walks a member that leaves its hub alone, on a side of its own, from its far end when given the ends (#563)', () => {
    // Hub h as source: three members share the right-hand port at (0, 0); the fourth leaves by the
    // bottom side on a port of its own, so no sibling marks which of its ends is the hub's.
    const out = [...routes.slice(0, 3).map(r => [...r].reverse()), [P(0, 20), P(0, 200)]]
    const ends = [['h', 'a'], ['h', 'b'], ['h', 'c'], ['h', 'd']] as const
    const b = busBranches(out, [1, 1, 1, 1], undefined, ends)
    expect(b[3]).toEqual([P(0, 200), P(0, 20)])
    expect(b[0]).toEqual([P(200, 0), P(100, 0)])
    expect(b[1]).toEqual([P(300, -80), P(100, -80), P(100, 0)])
    // Without the ends the lone member is walked from its hub end, as before.
    expect(busBranches(out, [1, 1, 1, 1])[3]![0]).toEqual(P(0, 20))
  })

  it('guesses as before when the ends are short or missing for a group', () => {
    const out = [...routes.slice(0, 3).map(r => [...r].reverse()), [P(0, 20), P(0, 200)]]
    const guessed = busBranches(out, [1, 1, 1, 1])
    expect(busBranches(out, [1, 1, 1, 1], undefined, [['h', 'a'], ['h', 'b']])).toEqual(guessed)
    expect(busBranches(out, [1, 1, 1, 1], undefined, [['h', 'a'], null, ['h', 'c'], ['h', 'd']])).toEqual(guessed)
  })

  it('cuts at a shared vertical run (two members down one column into the trunk)', () => {
    const r: Point[][] = [
      [P(50, -100), P(100, -100), P(100, 0), P(0, 0)],
      [P(200, -100), P(100, -100), P(100, 0), P(0, 0)],
      [P(200, 50), P(100, 50), P(100, 0), P(0, 0)],
    ]
    const b = busBranches(r, [2, 2, 2])
    expect(b[0]).toEqual([P(50, -100), P(100, -100)])
    expect(b[1]).toEqual([P(200, -100), P(100, -100)])
    expect(b[2]).toEqual([P(200, 50), P(100, 50), P(100, 0)])
  })

  it('does not cut members that share their far end too (two edges between one pair)', () => {
    const r: Point[][] = [
      [P(200, 0), P(0, 0)],
      [P(200, 0), P(0, 0)],
      [P(300, 80), P(100, 80), P(100, 0), P(0, 0)],
    ]
    const b = busBranches(r, [0, 0, 0])
    expect(b[0]).toEqual([P(200, 0), P(100, 0)])
    expect(b[1]).toEqual([P(200, 0), P(100, 0)])
  })

  it('ignores a group of one', () => {
    expect(busBranches([[P(0, 0), P(10, 0)]], [3])).toEqual([undefined])
  })

  it('gives every member of a real hub bus a branch off its siblings', () => {
    // A 48 x 20 hub that cannot hold 20 ends, so they bus (#587: a side buses only when its node is full).
    const leaves = Array.from({ length: 20 }, (_, i) => `s${i}`)
    const nodes = ['hub', ...leaves].map(id => ({ id, x: 0, y: 0, width: 48, height: 20 }))
    const edges: LayoutEdge[] = leaves.map(l => ({ source: l, target: 'hub' }))
    const r = orthogonalLayout(nodes, edges)
    const b = busBranches(r.routes, r.groups)
    const members = r.groups.flatMap((g, i) => (g === undefined ? [] : [i]))
    expect(members.length).toBeGreaterThan(4)
    for (const i of members) {
      const branch = b[i]!
      expect(branch.length).toBeGreaterThanOrEqual(2)
      const siblings = members.filter(j => j !== i && r.groups[j] === r.groups[i]).map(j => r.routes[j])
      expect(sharedLength(branch, siblings)).toBe(0)
      // It starts at the member's far end, not at the shared port.
      expect(branch[0]).toEqual(r.routes[i][0])
    }
  })
})

describe('onBusBranch (#398)', () => {
  it('keeps the drawn route and confines label anchors and sampling to the branch', () => {
    const route = polylineToRoutedEdge([P(300, -80), P(100, -80), P(100, 0), P(0, 0)])!
    onBusBranch(route, [P(300, -80), P(100, -80), P(100, 0)])
    expect(route.points).toHaveLength(4)
    expect(route.labelAnchors![0]).toEqual(P(200, -80))
    expect(route.labelAnchors!.every(p => p.x >= 100)).toBe(true)
    const req = edgeLabelRequest('e', 'fulfills', route)
    for (const p of [...req.candidates, ...(req.alternatives ?? []), req.fallback]) expect(p.x).toBeGreaterThanOrEqual(100)
    expect(req.path).toEqual(route.labelPath)
  })

  it('leaves a member with no run of its own only its far end', () => {
    const route = polylineToRoutedEdge([P(100, 0), P(0, 0)])!
    onBusBranch(route, [P(100, 0)])
    expect(route.labelAnchors!.every(p => p.x === 100 && p.y === 0)).toBe(true)
  })
})

/** Proper crossings between two axis-parallel polylines (interiors cross; touching ends do not). */
function crossings(a: readonly Point[], b: readonly Point[]): number {
  let n = 0
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const [p, q, c, d] = [a[i - 1], a[i], b[j - 1], b[j]]
    const ah = Math.abs(p.y - q.y) < 1e-9, bh = Math.abs(c.y - d.y) < 1e-9
    if (ah === bh) continue
    const [h0, h1, v0, v1] = ah ? [p, q, c, d] : [c, d, p, q]
    const x = v0.x, y = h0.y
    if (x > Math.min(h0.x, h1.x) + 1e-6 && x < Math.max(h0.x, h1.x) - 1e-6 && y > Math.min(v0.y, v1.y) + 1e-6 && y < Math.max(v0.y, v1.y) - 1e-6) n++
  }
  return n
}

describe('busLeads (#546)', () => {
  // A hub left of the origin with its port at (0, 0); three members leave it east along one trunk:
  // one straight on, one turning up (left of travel) and one down (right) at x = 100.
  const hub = { x: -50, y: 0, hw: 50, hh: 20 }
  const far = [{ x: 230, y: 0, hw: 30, hh: 10 }, { x: 330, y: -80, hw: 30, hh: 10 }, { x: 330, y: 80, hw: 30, hh: 10 }]
  const boxes = [hub, ...far]
  const trunk: Point[][] = [
    [P(0, 0), P(200, 0)],
    [P(0, 0), P(100, 0), P(100, -80), P(300, -80)],
    [P(0, 0), P(100, 0), P(100, 80), P(300, 80)],
  ]
  const ends: Array<[number, number]> = [[0, 1], [0, 2], [0, 3]]
  const hubOf = new Map([[0, 0]])

  const g = BUS_LEAD_GAP
  // orthogonalLayout's default clearance.
  const CLEARANCE = 10
  const bendsOf = (r: Point[]) => Math.max(0, r.length - 2)

  it('packs the members side by side, one line width apart, each meeting the hub on its own lane', () => {
    const out = busLeads(trunk, [0, 0, 0], hubOf, boxes, ends, CLEARANCE)
    // The member that runs straight on stays on the routed line; the others run beside it, on the
    // side they turn off to, and peel off where they leave.
    expect(out[0]).toEqual([P(0, 0), P(200, 0)])
    expect(out[1]).toEqual([P(0, -g), P(100, -g), P(100, -80), P(300, -80)])
    expect(out[2]).toEqual([P(0, g), P(100, g), P(100, 80), P(300, 80)])
    // No lead gains a bend.
    out.forEach((r, i) => expect(bendsOf(r)).toBe(bendsOf(trunk[i])))
  })

  it('draws an incoming bus the same way, each lead ending on the hub', () => {
    const rev = trunk.map(r => [...r].reverse())
    const out = busLeads(rev, [0, 0, 0], hubOf, boxes, ends.map(([a, b]) => [b, a] as [number, number]), CLEARANCE)
    expect(out.map(r => r[r.length - 1])).toEqual([P(0, 0), P(0, -g), P(0, g)])
    expect(out[1]).toEqual([P(300, -80), P(100, -80), P(100, -g), P(0, -g)])
  })

  it('orders the lanes so leads that peel off the same way never cross', () => {
    // Two more members turn up, at 60 and 140: the earliest to leave runs outermost.
    const more: Point[][] = [...trunk, [P(0, 0), P(60, 0), P(60, -120), P(300, -120)], [P(0, 0), P(140, 0), P(140, -40), P(300, -40)]]
    const bx = [...boxes, { x: 330, y: -120, hw: 30, hh: 10 }, { x: 330, y: -40, hw: 30, hh: 10 }]
    const out = busLeads(more, [0, 0, 0, 0, 0], hubOf, bx, [...ends, [0, 4], [0, 5]], CLEARANCE)
    expect(out[3][0]).toEqual(P(0, -3 * g))
    expect(out[1][0]).toEqual(P(0, -2 * g))
    expect(out[4][0]).toEqual(P(0, -g))
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(crossings(out[i], out[j])).toBe(0)
  })

  it('packs tighter under pressure before keeping the trunk', () => {
    // A hub only 16 px tall: three leads turning up need 3 * 3 = 9 px above the spine, more than
    // its side allows (6 px: 2 px inside each corner); 2 px apart they need 6 and fit.
    const short = { x: -50, y: 0, hw: 50, hh: 8 }
    const ups: Point[][] = [[P(0, 0), P(200, 0)], ...[60, 100, 140].map(x => [P(0, 0), P(x, 0), P(x, -80)])]
    const bx = [short, { x: 230, y: 0, hw: 30, hh: 10 }, ...[60, 100, 140].map(x => ({ x, y: -90, hw: 15, hh: 10 }))]
    const out = busLeads(ups, [0, 0, 0, 0], hubOf, bx, [[0, 1], [0, 2], [0, 3], [0, 4]], CLEARANCE)
    // The earliest to turn off runs outermost.
    expect(out.slice(1).map(r => r[0].y)).toEqual([-3 * BUS_LEAD_MIN_GAP, -2 * BUS_LEAD_MIN_GAP, -BUS_LEAD_MIN_GAP])
  })

  it('keeps the trunk when a lead would run along an edge outside the bus', () => {
    const blocked = busLeads([...trunk, [P(20, g + 1), P(90, g + 1)]], [0, 0, 0, undefined], hubOf, boxes, [...ends, [1, 2]], CLEARANCE)
    expect(blocked.slice(0, 3)).toEqual(trunk)
  })

  it('keeps the trunk when a lead would come within the clearance of a node it does not end on (#589)', () => {
    // A node above the trunk, 11.5 px clear of it: the routed line keeps the 10 px clearance, but the
    // lead turning up would run 3 px (or, packed, 2 px) nearer, inside it.
    const near = { x: 50, y: -16.5, hw: 20, hh: 5 }
    expect(busLeads(trunk, [0, 0, 0], hubOf, [...boxes, near], ends, CLEARANCE)).toEqual(trunk)
    // With no clearance to keep, only the 2 px guard applies and the leads are drawn.
    expect(busLeads(trunk, [0, 0, 0], hubOf, [...boxes, near], ends, 0)[1][0]).toEqual(P(0, -g))
  })

  it('leaves routes in no hub bus alone', () => {
    expect(busLeads(trunk, [0, 0, 0], new Map(), boxes, ends, CLEARANCE)).toEqual(trunk)
  })

  it('draws a real hub bus as packed, non-crossing leads that each end on the hub', () => {
    // A 48 x 20 hub that cannot hold 20 ends, so they bus (#587: a side buses only when its node is full).
    const leaves = Array.from({ length: 20 }, (_, i) => `s${i}`)
    const nodes = ['hub', ...leaves].map(id => ({ id, x: 0, y: 0, width: 48, height: 20 }))
    const edges: LayoutEdge[] = leaves.map(l => ({ source: l, target: 'hub' }))
    const r = orthogonalLayout(nodes, edges)
    const members = r.groups.flatMap((g, i) => (g === undefined ? [] : [i]))
    expect(members.length).toBeGreaterThan(4)
    for (const i of members) {
      const lead = r.routes[i]
      const siblings = members.filter(j => j !== i && r.groups[j] === r.groups[i]).map(j => r.routes[j])
      // Leads run beside each other, never on top of each other.
      expect(sharedLength(lead, siblings)).toBe(0)
      for (const s of siblings) expect(crossings(lead, s)).toBe(0)
      // Each lead is orthogonal.
      for (let k = 1; k < lead.length; k++) expect(lead[k].x === lead[k - 1].x || lead[k].y === lead[k - 1].y).toBe(true)
    }
    expect(r.stats.fallbackRoutes).toBe(0)
  })
})

describe('busBandHeads (#546, spacing pressure)', () => {
  // A hub 170 x 20 at the origin: leads arriving at its bottom side (wide) or its right side (short).
  const hub = { x: 0, y: 0, w: 170, h: 20 }
  const up = (x: number): Point[] => [P(x, 200), P(x, 10)]
  const left = (y: number): Point[] => [P(300, y), P(85, y)]

  it('keeps one arrowhead per lead where the band has room on the side', () => {
    const routes = [-6, -3, 0, 3, 6, 9].map(up)
    expect(busBandHeads(routes, routes.map(() => 0), [hub]).every(h => h === undefined)).toBe(true)
  })

  it('ends a band crowding a short side in one arrowhead as wide as the band', () => {
    const routes = [-6, -3, 0, 3, 6].map(left)
    const heads = busBandHeads(routes, routes.map(() => 0), [hub], 8)
    expect(heads.every(h => h === heads[0])).toBe(true)
    // Tip on the right side at the band's middle, base 8 px back, spanning the band plus half a head each way.
    expect(heads[0]).toEqual([P(85, 0), P(93, -10), P(93, 10)])
  })

  it('leaves edges outside a group, and a lone member, with their own arrowheads', () => {
    const routes = [left(-3), left(0), left(3)]
    expect(busBandHeads(routes, [undefined, undefined, 1], [hub])).toEqual([undefined, undefined, undefined])
  })

  it('treats each side of the hub as its own band', () => {
    const routes = [...[-3, 0, 3].map(left), ...[-3, 0].map(up)]
    const heads = busBandHeads(routes, routes.map(() => 0), [hub])
    expect(heads.slice(0, 3).every(h => h !== undefined)).toBe(true)
    expect(heads.slice(3)).toEqual([undefined, undefined])
  })
})
