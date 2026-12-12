import { describe, it, expect } from 'vitest'
import { busBranches, busLeads, BUS_LEAD_GAP } from '../orthogonalBus'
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
    const leaves = Array.from({ length: 14 }, (_, i) => `s${i}`)
    const nodes = ['hub', ...leaves].map(id => ({ id, x: 0, y: 0, width: 120, height: 32 }))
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

  it('gives each member its own lane, in the order they leave, off one shared stub', () => {
    const out = busLeads(trunk, [0, 0, 0], hubOf, boxes, ends, 10)
    expect(out[1]).toEqual([P(0, 0), P(10, 0), P(10, -15), P(100, -15), P(100, -80), P(300, -80)])
    expect(out[0]).toEqual([P(0, 0), P(200, 0)])
    expect(out[2]).toEqual([P(0, 0), P(10, 0), P(10, 15), P(100, 15), P(100, 80), P(300, 80)])
  })

  it('draws an incoming bus the same way, ending on the one port', () => {
    const rev = trunk.map(r => [...r].reverse())
    const out = busLeads(rev, [0, 0, 0], hubOf, boxes, ends.map(([a, b]) => [b, a] as [number, number]), 10)
    for (const r of out) expect(r[r.length - 1]).toEqual(P(0, 0))
    expect(out[1]).toEqual([P(300, -80), P(100, -80), P(100, -15), P(10, -15), P(10, 0), P(0, 0)])
  })

  it('steps the leads off past a member that turns off near the port, so none crosses it', () => {
    // A fourth member turns down 20 px from the port (inside the first two gaps): it leaves from
    // the shared line as routed, and the other leads step aside only past it.
    const early: Point[] = [P(0, 0), P(20, 0), P(20, 120), P(200, 120)]
    const boxes4 = [...boxes, { x: 230, y: 120, hw: 30, hh: 10 }]
    const out = busLeads([...trunk, early], [0, 0, 0, 0], hubOf, boxes4, [...ends, [0, 4]], 10)
    expect(out[3]).toEqual(early)
    expect(out[2][1]).toEqual(P(35, 0))
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(crossings(out[i], out[j])).toBe(0)
  })

  it('narrows the ribbon to clear an edge outside it, and keeps the trunk when no gap clears it', () => {
    // An edge 2 px off the 15 px lane: the ribbon falls back to 8 px leads.
    const near = busLeads([...trunk, [P(20, 13), P(90, 13)]], [0, 0, 0, undefined], hubOf, boxes, [...ends, [1, 2]], 10)
    expect(near[2]).toEqual([P(0, 0), P(10, 0), P(10, 8), P(100, 8), P(100, 80), P(300, 80)])
    // Edges near every gap's lane (15, 11.25 and 8 px): the bus stays one trunk.
    const blocked = busLeads([...trunk, [P(20, 13), P(90, 13)], [P(20, 9), P(90, 9)]], [0, 0, 0, undefined, undefined], hubOf, boxes, [...ends, [1, 2], [1, 2]], 10)
    expect(blocked.slice(0, 3)).toEqual(trunk)
  })

  it('puts a lead with no bends to spare on the spine, and keeps the trunk when two have none', () => {
    // Off a straight stub every lead but the spine steps aside with two bends.
    const hub2 = { x: -50, y: 0, hw: 50, hh: 20 }
    const zig = (y: number): Point[] => [P(0, 0), P(100, 0), P(100, y), P(150, y), P(150, y * 2), P(200, y * 2), P(200, y * 3)]
    const ends2 = (n: number) => Array.from({ length: n }, (_, i) => [0, i + 1] as [number, number])
    const tight = zig(-40) // four bends already
    const easy = [P(0, 0), P(60, 0), P(60, 60), P(300, 60)]
    const bx = [hub2, { x: 200, y: -130, hw: 30, hh: 10 }, { x: 330, y: 60, hw: 30, hh: 10 }]
    const one = busLeads([tight, easy], [0, 0], new Map([[0, 0]]), bx, ends2(2), 10)
    expect(one[0]).toEqual(tight)
    expect(one[1]).not.toEqual(easy)
    const two = [tight, zig(40)]
    const bx2 = [hub2, { x: 200, y: -130, hw: 30, hh: 10 }, { x: 200, y: 130, hw: 30, hh: 10 }]
    expect(busLeads(two, [0, 0], new Map([[0, 0]]), bx2, ends2(2), 10)).toEqual(two)
  })

  it('leaves routes in no hub bus alone', () => {
    expect(busLeads(trunk, [0, 0, 0], new Map(), boxes, ends, 10)).toEqual(trunk)
  })

  it('draws a real hub bus as non-crossing leads that share only the stub', () => {
    const leaves = Array.from({ length: 14 }, (_, i) => `s${i}`)
    const nodes = ['hub', ...leaves].map(id => ({ id, x: 0, y: 0, width: 120, height: 32 }))
    const edges: LayoutEdge[] = leaves.map(l => ({ source: l, target: 'hub' }))
    const r = orthogonalLayout(nodes, edges)
    const members = r.groups.flatMap((g, i) => (g === undefined ? [] : [i]))
    expect(members.length).toBeGreaterThan(4)
    const port = r.routes[members[0]][r.routes[members[0]].length - 1]
    for (const i of members) {
      const lead = r.routes[i]
      expect(lead[lead.length - 1]).toEqual(port)
      const siblings = members.filter(j => j !== i && r.groups[j] === r.groups[i]).map(j => r.routes[j])
      // Overlap with siblings is the stub only (plus the crossbar where the leads part).
      expect(sharedLength(lead, siblings)).toBeLessThanOrEqual(siblings.length * (10 + 4 * BUS_LEAD_GAP))
      for (const s of siblings) expect(crossings(lead, s)).toBe(0)
      // Each lead is orthogonal.
      for (let k = 1; k < lead.length; k++) expect(lead[k].x === lead[k - 1].x || lead[k].y === lead[k - 1].y).toBe(true)
    }
    expect(r.stats.fallbackRoutes).toBe(0)
  })
})
