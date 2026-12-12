import { describe, it, expect } from 'vitest'
import { busBranches } from '../orthogonalBus'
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
