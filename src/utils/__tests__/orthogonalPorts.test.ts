import { describe, it, expect } from 'vitest'
import { comparePortLeads, planAndRoute, planPorts, portLines, type PortPlan, type PortPlanInput } from '../orthogonalPorts'
import { orthogonalLayout } from '../orthogonalLayout'
import type { Point } from '../graph'

// Cells at a 230 x 114 pitch (a 138 x 30 card's lattice cell), boxes centred on them.
function grid(cells: Array<[number, number]>, size: [number, number] = [138, 30]) {
  const col = cells.map(c => c[0]), row = cells.map(c => c[1])
  const boxes = cells.map(([c, r]) => ({ x: c * 230, y: r * 114, hw: size[0] / 2, hh: size[1] / 2 }))
  return { col, row, boxes }
}
function plan(cells: Array<[number, number]>, edges: Array<[number, number]>, extra: Partial<PortPlanInput> = {}, size?: [number, number]) {
  return planPorts({ ...grid(cells, size), edgeEnds: edges, slotClass: edges.map(() => 2), ...extra })
}
const RIGHT = 0, BOTTOM = 1, LEFT = 2, TOP = 3

describe('planPorts (#587) sides', () => {
  it('puts a same-row edge on the facing sides, one offset at both ends, so it stays straight', () => {
    const p = plan([[0, 0], [1, 0]], [[0, 1]])
    expect(p.ports[0]![0].side).toBe(RIGHT)
    expect(p.ports[0]![1].side).toBe(LEFT)
    expect(p.ports[0]![0].offset).toBe(p.ports[0]![1].offset)
  })

  it('takes a same-row edge over the row when a node stands between (a U), and a same-column one beside it', () => {
    const row = plan([[0, 0], [1, 0], [2, 0]], [[0, 2]])
    expect(row.ports[0]!.map(q => q.side)).toEqual([TOP, TOP])
    const col = plan([[0, 0], [0, 1], [0, 2]], [[0, 2]])
    expect(col.ports[0]!.map(q => q.side)).toEqual([LEFT, LEFT])
  })

  it('takes the other L when rule B\'s would cross a planned leg and it would not (rule B amended)', () => {
    // 0 (1, 0) -> 1 (3, 2): rule B's L runs down column 1, across the straight edge 2 (0, 1) - 3 (2, 1).
    const p = plan([[1, 0], [3, 2], [0, 1], [2, 1]], [[0, 1], [2, 3]])
    expect(p.ports[0]!.map(q => q.side)).toEqual([RIGHT, TOP])
    // Without that edge, rule B's L.
    const q = plan([[1, 0], [3, 2], [0, 1], [2, 1]], [[0, 1]])
    expect(q.ports[0]!.map(r => r.side)).toEqual([BOTTOM, LEFT])
  })

  it('sends a U under its row when over it would cross a lead', () => {
    // A straight edge from above into the middle node: a U over the row would cross it.
    const p = plan([[0, 1], [1, 1], [2, 1], [1, 0]], [[0, 2], [3, 1]])
    expect(p.ports[0]!.map(q => q.side)).toEqual([BOTTOM, BOTTOM])
    // The gap it chose goes to the router with the ports (#587): the U runs along it.
    expect(p.gaps[0]).toEqual({ row: true, at: 1.5 })
    expect(p.gaps[1]).toBeUndefined() // a straight edge is no detour
  })

  it('nests two Us over a row instead of crossing them, or puts one under', () => {
    // 0-2 and 1-3 interleave over the row: one goes over, the other under.
    const p = plan([[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 2], [1, 3]])
    expect(new Set([p.ports[0]![0].side, p.ports[1]![0].side])).toEqual(new Set([TOP, BOTTOM]))
  })

  it('nests two Us to one node in one gap instead of crossing them (#641)', () => {
    // 0 and 2 joined both ways over 1 (test-page's Dashboard and Settings over Help & Support): both Us run in
    // one gap and tie on their turn. The one whose port at the other node is farther along goes outside at both
    // ends, so one span holds the other; interleaved, they must cross. A straight edge from below into 1 keeps
    // both over the row (under it they would cross that lead).
    const cells: Array<[number, number]> = [[0, 0], [1, 0], [2, 0], [1, 1]]
    const p = plan(cells, [[0, 2], [2, 0], [3, 1]])
    expect(p.ports[0]!.map(q => q.side)).toEqual([TOP, TOP])
    expect(p.ports[1]!.map(q => q.side)).toEqual([TOP, TOP])
    const x = (e: number, k: number) => cells[k === 0 ? (e === 0 ? 0 : 2) : (e === 0 ? 2 : 0)][0] * 230 + p.ports[e]![k].offset
    const span = (e: number) => [Math.min(x(e, 0), x(e, 1)), Math.max(x(e, 0), x(e, 1))]
    const [a, b] = [span(0), span(1)]
    const nested = (a[0] < b[0] && b[1] < a[1]) || (b[0] < a[0] && a[1] < b[1])
    expect(nested, `spans ${a} and ${b}`).toBe(true)
    // The same pair listed in the other order nests the same way: the order is dealt after the sort, not
    // left to how the sort meets the units.
    const q = plan(cells, [[2, 0], [0, 2], [3, 1]])
    expect(q.ports[0]!.map(r => r.offset).sort()).toEqual(p.ports[1]!.map(r => r.offset).sort())
  })

  it('draws a detour through a gap its legs reach without passing a node', () => {
    // Both Ls of 0 -> 1 are blocked, by the nodes at their corners, (0, 2) and (2, 0); the node at (1, 1)
    // sits in the middle. The edge is drawn as a Z (or U) through a gap instead: its two ends leave and
    // enter on parallel sides, never as either L.
    const p = plan([[0, 0], [2, 2], [0, 2], [2, 0], [1, 1]], [[0, 1]])
    const [a, b] = p.ports[0]!
    expect([a.side, b.side]).not.toEqual([BOTTOM, LEFT])
    expect([a.side, b.side]).not.toEqual([RIGHT, TOP])
    expect(a.side === b.side || (a.side + 2) % 4 === b.side).toBe(true)
  })

  it('draws a diagonal edge as an L: out of the source toward the target row, into the target side facing it', () => {
    const down = plan([[0, 0], [2, 2]], [[0, 1]])
    expect(down.ports[0]!.map(q => q.side)).toEqual([BOTTOM, LEFT])
    const up = plan([[2, 2], [0, 0]], [[0, 1]])
    expect(up.ports[0]!.map(q => q.side)).toEqual([TOP, RIGHT])
  })

  it('takes the other L when a node stands on the first, and a Z when nodes stand on both', () => {
    // A node at the first L's corner (source column, target row).
    const other = plan([[0, 0], [2, 2], [0, 2]], [[0, 1]])
    expect(other.ports[0]!.map(q => q.side)).toEqual([RIGHT, TOP])
    // And one at the second L's corner (target column, source row).
    const z = plan([[0, 0], [2, 2], [0, 2], [2, 0]], [[0, 1]])
    expect(z.ports[0]!.map(q => q.side)).toEqual([BOTTOM, TOP])
  })

  it("runs a tree edge as the same L: the parent's bottom, the child's side facing it", () => {
    const p = plan([[1, 0], [0, 1], [2, 1]], [[0, 1], [0, 2]], { slotClass: [0, 0] })
    expect(p.ports[0]!.map(q => q.side)).toEqual([BOTTOM, RIGHT])
    expect(p.ports[1]!.map(q => q.side)).toEqual([BOTTOM, LEFT])
  })

  it('skips an edge not drawn (null ends)', () => {
    const p = planPorts({ ...grid([[0, 0]]), edgeEnds: [null], slotClass: [2] })
    expect(p.ports[0]).toBeNull()
  })
})

describe('planPorts (#587) buses', () => {
  // A hub at (2, 0) with leaves in the row below, all entering its bottom side (columns 2 straight, the
  // rest through the L's other branch would differ: the leaves sit in its column band via tree edges).
  const leaves = (k: number): Array<[number, number]> => Array.from({ length: k }, (_, i) => [i, 1])

  it('reports the groups it declares, numbered from 0 with a hub each, and takes none in (#783)', () => {
    // The plan alone declares buses: ids run 0, 1, 2 ... in the order declared, every group has its hub in hubOf, and
    // every member of a group has that hub for an end. A 48 x 20 hub with 12 children down a diagonal fills its bottom.
    const cells: Array<[number, number]> = Array.from({ length: 13 }, (_, i) => [i, i])
    const edges: Array<[number, number]> = Array.from({ length: 12 }, (_, i) => [0, i + 1])
    const p = plan(cells, edges, { slotClass: edges.map(() => 0) }, [48, 20])
    const ids = [...new Set(p.groups.filter((g): g is number => g !== undefined))].sort((a, b) => a - b)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids).toEqual(ids.map((_, i) => i))
    expect([...p.hubOf.keys()].sort((a, b) => a - b)).toEqual(ids)
    p.groups.forEach((g, ei) => { if (g !== undefined) expect(edges[ei]).toContain(p.hubOf.get(g)) })
    // Re-planned from the same input: the same groups.
    const again = plan(cells, edges, { slotClass: edges.map(() => 0) }, [48, 20])
    expect(again.groups).toEqual(p.groups)
    expect([...again.hubOf]).toEqual([...p.hubOf])
  })

  it('buses a side only when its node cannot hold its ends: one port per side, direction and class', () => {
    // Austin, 2026-12-14: no bus while the ends fit (#443's trigger of more than 4 ends is gone). A 48 x 20 hub
    // with children down a diagonal: every L leaves its bottom, which has 5 lines, its left and right 1 each.
    const diag = (k: number) => {
      const cells: Array<[number, number]> = Array.from({ length: k + 1 }, (_, i) => [i, i])
      const edges: Array<[number, number]> = Array.from({ length: k }, (_, i) => [0, i + 1])
      return plan(cells, edges, { slotClass: edges.map(() => 0) }, [48, 20])
    }
    expect(diag(5).groups.every(g => g === undefined)).toBe(true)
    const p = diag(12)
    const bused = p.groups.flatMap((g, ei) => (g === undefined ? [] : [ei]))
    expect(bused.length).toBeGreaterThan(0)
    for (const ei of bused) expect(p.hubOf.get(p.groups[ei]!)).toBe(0)
    // One port per side, direction and class: every member of a group leaves the hub at one point, and no two
    // groups share a side.
    const portOf = new Map<number, string>()
    for (const ei of bused) {
      const at = `${p.ports[ei]![0].side}:${p.ports[ei]![0].offset}`
      expect(portOf.get(p.groups[ei]!) ?? at).toBe(at)
      portOf.set(p.groups[ei]!, at)
    }
    const sidesOf = [...portOf.values()].map(v => v.split(':')[0])
    expect(new Set(sidesOf).size).toBe(sidesOf.length)
    // Members keep their own sides at their other ends.
    for (const ei of bused) expect(p.ports[ei]![1].side).not.toBe(BOTTOM)
  })

  it('declares no bus on a side that holds its ends (#554 classes kept apart)', () => {
    const cells: Array<[number, number]> = [[2, 0], ...leaves(6)]
    const edges: Array<[number, number]> = leaves(6).map((_, i) => [0, i + 1])
    const p = plan(cells, edges, { slotClass: [0, 0, 0, 2, 2, 2] })
    expect(p.groups.every(g => g === undefined)).toBe(true)
    expect(new Set(p.ports.map(pp => `${pp![0].side}:${pp![0].offset}`)).size).toBe(6)
  })

  it('buses the sides holding ends the router could not reach (busEnds), one port per direction and class', () => {
    // Six relational leaves under a hub that holds them all: no bus, until the router reports two of its
    // ends unreached; then that side's ends of one direction and class share one port.
    const cells: Array<[number, number]> = [[2, 0], ...leaves(6)]
    const edges: Array<[number, number]> = leaves(6).map((_, i) => [0, i + 1])
    const slotClass = edges.map(() => 2)
    expect(plan(cells, edges, { slotClass }).groups.every(g => g === undefined)).toBe(true)
    const p = plan(cells, edges, { slotClass, busEnds: new Set([1 * 2 + 1, 4 * 2 + 1]) })
    const hubSide = p.ports[1]![0].side
    const bused = p.ports.flatMap((pp, ei) => (pp![0].side === hubSide ? [ei] : []))
    expect(bused.length).toBeGreaterThan(1)
    expect(new Set(bused.map(ei => p.groups[ei])).size).toBe(1)
    expect(p.groups[bused[0]]).not.toBeUndefined()
    expect(new Set(bused.map(ei => p.ports[ei]![0].offset)).size).toBe(1)
    // With buses: false the plan is left as it was.
    expect(plan(cells, edges, { slotClass, buses: false, busEnds: new Set([3]) }).groups.every(g => g === undefined)).toBe(true)
  })

  it('declares no bus with buses: false, counting what the full hub cannot hold instead', () => {
    const cells: Array<[number, number]> = Array.from({ length: 13 }, (_, i) => [i, i])
    const edges: Array<[number, number]> = Array.from({ length: 12 }, (_, i) => [0, i + 1])
    const p = plan(cells, edges, { slotClass: edges.map(() => 0), buses: false }, [48, 20])
    expect(p.groups.every(g => g === undefined)).toBe(true)
    expect(p.stacked).toBeGreaterThan(0)
  })
})

describe('planPorts (#587) order and spacing', () => {
  it('spaces a side 16 px apart around its middle, the lead that turns nearest outermost', () => {
    // Three leads leave the bottom and turn right, at rows 1, 2 and 3: the nearest turn sits furthest right.
    const p = plan([[0, 0], [1, 1], [2, 2], [3, 3]], [[0, 1], [0, 2], [0, 3]])
    expect(p.ports.map(pp => pp![0].offset)).toEqual([16, 0, -16])
  })

  it('orders leads turning both ways: those turning left first, then those turning right', () => {
    const p = plan([[2, 0], [1, 1], [3, 1], [0, 2], [4, 2]], [[0, 1], [0, 2], [0, 3], [0, 4]])
    const off = p.ports.map(pp => pp![0].offset)
    // Left turns, the nearer (row 1, edge 0) outermost; then right turns, the nearer (edge 1) outermost.
    expect(off[0]).toBeLessThan(off[2])
    expect(off[2]).toBeLessThan(off[3])
    expect(off[3]).toBeLessThan(off[1])
  })

  it('steps down to 8 px when 16 does not fit, on the side’s 8 px lines, ends distinct', () => {
    // A 48 px card: lines at 0, ±8, ±16; four ends do not fit at 16.
    const p = plan([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]], [[0, 1], [0, 2], [0, 3], [0, 4]], { slotClass: [0, 0, 0, 0] }, [48, 20])
    const offs = p.ports.map(pp => pp![0].offset).sort((a, b) => a - b)
    expect(new Set(offs).size).toBe(4)
    for (let i = 1; i < offs.length; i++) expect(offs[i] - offs[i - 1]).toBe(8)
    for (const o of offs) expect(portLines(24)).toContain(o)
  })

  it('sends the outermost unit round the corner when a side has more units than lines', () => {
    // A 20 px tall card has one line on its left side; two ends of different classes arrive there.
    const cells: Array<[number, number]> = [[2, 2], [0, 0], [0, 4]]
    const edges: Array<[number, number]> = [[1, 0], [2, 0]]
    const p = plan(cells, edges, { slotClass: [2, 3] }, [48, 20])
    expect(p.turned).toBe(1)
    const ends = p.ports.map(pp => pp![1])
    expect(ends[0].side === ends[1].side && ends[0].offset === ends[1].offset).toBe(false)
  })

  it('is deterministic', () => {
    const cells: Array<[number, number]> = [[0, 0], [1, 0], [2, 1], [0, 2], [3, 2]]
    const edges: Array<[number, number]> = [[0, 1], [0, 2], [1, 2], [2, 3], [4, 0], [3, 1]]
    expect(JSON.stringify(plan(cells, edges))).toBe(JSON.stringify(plan(cells, edges)))
  })
})

describe('orthogonalLayout routes from the planned ports (#587)', () => {
  // Side of a box an end lies on, or -1.
  const sideOf = (p: Point, b: { x: number; y: number; width: number; height: number }) => {
    if (Math.abs(p.x - (b.x + b.width / 2)) < 0.5) return RIGHT
    if (Math.abs(p.y - (b.y + b.height / 2)) < 0.5) return BOTTOM
    if (Math.abs(p.x - (b.x - b.width / 2)) < 0.5) return LEFT
    if (Math.abs(p.y - (b.y - b.height / 2)) < 0.5) return TOP
    return -1
  }
  const graphs: Array<{ name: string; nodes: number; edges: Array<[number, number]>; size: [number, number] }> = [
    { name: 'hub with 9 leaves', nodes: 10, edges: Array.from({ length: 9 }, (_, i) => [0, i + 1] as [number, number]), size: [138, 30] },
    { name: 'ring of 8', nodes: 8, edges: Array.from({ length: 8 }, (_, i) => [i, (i + 1) % 8] as [number, number]), size: [138, 30] },
    { name: 'mixed, narrow cards', nodes: 12, edges: [[0, 1], [0, 2], [0, 3], [1, 4], [2, 5], [3, 6], [4, 7], [5, 8], [6, 9], [7, 10], [8, 11], [0, 11], [1, 9], [2, 10]], size: [48, 20] },
  ]
  for (const g of graphs) {
    it(`ends every lattice route on its node's side, no two ends of different buses closer than 8 px (${g.name})`, () => {
      const nodes = Array.from({ length: g.nodes }, (_, i) => ({ id: `n${i}`, x: 0, y: 0, width: g.size[0], height: g.size[1] }))
      const edges = g.edges.map(([s, t]) => ({ source: `n${s}`, target: `n${t}` }))
      const r = orthogonalLayout(nodes, edges)
      expect(r.stats.router).toBe('lattice')
      expect(r.stats.portExceptions).toBe(0)
      expect(r.stats.stackedEnds).toBe(0)
      const ends = new Map<string, Array<{ at: number; group: number | undefined; edge: number }>>()
      r.routes.forEach((pts, i) => {
        for (const [p, id] of [[pts[0], edges[i].source], [pts[pts.length - 1], edges[i].target]] as const) {
          const c = r.positions.get(id)!
          const side = sideOf(p, { ...c, width: g.size[0], height: g.size[1] })
          expect(side).toBeGreaterThanOrEqual(0)
          const k = `${id}:${side}`
          const list = ends.get(k) ?? ends.set(k, []).get(k)!
          list.push({ at: side === BOTTOM || side === TOP ? p.x : p.y, group: r.groups[i], edge: i })
        }
      })
      for (const list of ends.values()) {
        list.sort((a, b) => a.at - b.at)
        for (let i = 1; i < list.length; i++) {
          const a = list[i - 1], b = list[i]
          if (a.group !== undefined && a.group === b.group) continue
          if (a.edge === b.edge) continue
          expect(b.at - a.at).toBeGreaterThanOrEqual(7.5)
        }
      }
    })
  }
})

describe('planPorts (#587) invariants', () => {
  // Seeded random graphs on a 4 x 4 grid: no two units of a side share a port, no end sits past its side's
  // corner margin, and a side only stacks when the plan reports it (`stacked`, a node too full).
  for (const [w, h, trials] of [[138, 30, 600], [48, 20, 600]] as const) {
    it(`holds on ${trials} random graphs at ${w} x ${h}`, () => {
      let seed = 7
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
      let unreported = 0, past = 0, stackedAtFull = 0
      for (let k = 0; k < trials; k++) {
        const n = 4 + Math.floor(rnd() * 10), used = new Set<string>(), cells: Array<[number, number]> = []
        while (cells.length < n) { const c = Math.floor(rnd() * 4), r = Math.floor(rnd() * 4); if (!used.has(`${c},${r}`)) { used.add(`${c},${r}`); cells.push([c, r]) } }
        const m = Math.floor(rnd() * n * 3), edges: Array<[number, number]> = [], cls: number[] = []
        for (let i = 0; i < m; i++) { const s = Math.floor(rnd() * n); let d = Math.floor(rnd() * n); if (d === s) d = (d + 1) % n; edges.push([s, d]); cls.push(Math.floor(rnd() * 4)) }
        const boxes = cells.map(([c, r]) => ({ x: c * 200, y: r * 120, hw: w / 2, hh: h / 2 }))
        const p = planPorts({ boxes, col: cells.map(c => c[0]), row: cells.map(c => c[1]), edgeEnds: edges, slotClass: cls })
        const units = new Map<number, Map<string, number>>()
        p.ports.forEach((pp, ei) => pp!.forEach((q, end) => {
          const node = edges[ei][end], b = boxes[node]
          if (Math.abs(q.offset) > (q.side === 1 || q.side === 3 ? b.hw : b.hh) - 3 + 1e-9) past++
          const g = p.groups[ei], shared = g !== undefined && p.hubOf.get(g) === node
          const key = node * 4 + q.side
          ;(units.get(key) ?? units.set(key, new Map()).get(key)!).set(shared ? `g${g}` : `e${ei}:${end}`, q.offset)
        }))
        let shared = 0
        for (const u of units.values()) shared += u.size - new Set(u.values()).size
        if (shared && !p.stacked) unreported++
        if (shared) stackedAtFull++
      }
      expect(past).toBe(0)
      expect(unreported).toBe(0)
      if (w === 138) expect(stackedAtFull).toBe(0)
    })
  }
})

describe('comparePortLeads (#630) step 4 of the port rule', () => {
  const lead = (sign: number, dist: number, at: number, edge: number) => ({ sign, dist, at, edge })
  const order = (ls: ReturnType<typeof lead>[]) => [...ls].sort(comparePortLeads).map(l => l.edge)
  it('puts leads turning toward the start first (nearest turn outermost), straight ones next, then those turning toward the end (nearest turn innermost)', () => {
    expect(order([lead(1, 2, 0, 0), lead(0, 0, 0, 1), lead(-1, 3, 0, 2), lead(-1, 1, 0, 3), lead(1, 5, 0, 4)])).toEqual([3, 2, 1, 4, 0])
  })
  it('breaks a tie of one kind by where the leads leave, then by edge', () => {
    expect(order([lead(0, 0, 8, 2), lead(0, 0, -8, 5), lead(0, 0, 8, 1)])).toEqual([5, 1, 2])
    expect(order([lead(-1, 2, 8, 4), lead(-1, 2, -8, 9)])).toEqual([9, 4])
  })
})

describe('planAndRoute (#630) the shared plan, route and re-plan loop', () => {
  // A plan is its groups here; a routing is the edges it leaves unreached, and its cost is their count.
  const run = (opts: { enabled?: boolean; unreachedBy: (plan: PortPlan, busEnds?: ReadonlySet<number>) => number[]; groupsFor?: (busEnds?: ReadonlySet<number>) => Array<number | undefined> }) => {
    const calls: Array<ReadonlySet<number> | undefined> = []
    const result = planAndRoute<{ plan: PortPlan; left: number[] }>({
      plan: busEnds => { calls.push(busEnds ? new Set(busEnds) : undefined); return { groups: opts.groupsFor?.(busEnds) ?? [undefined, undefined] } as PortPlan },
      route: plan => ({ plan, left: opts.unreachedBy(plan, calls[calls.length - 1]) }),
      unreached: r => r.left,
      cost: r => r.left.length,
      enabled: opts.enabled ?? true,
    })
    return { calls, ...result }
  }
  it('plans and routes once when it is switched off, or when every edge is reached', () => {
    expect(run({ enabled: false, unreachedBy: () => [0] }).calls).toHaveLength(1)
    expect(run({ unreachedBy: () => [] }).calls).toHaveLength(1)
  })
  it('plans again with the unreached edges\' ends bused, and keeps the new routing when it leaves fewer', () => {
    const r = run({ unreachedBy: (_p, busEnds) => (busEnds ? [] : [1]), groupsFor: busEnds => (busEnds ? [0, 0] : [undefined, undefined]) })
    expect(r.calls).toHaveLength(2)
    expect([...(r.calls[1] ?? [])].sort()).toEqual([2, 3])
    expect(r.routed.left).toEqual([])
    expect(r.plan.groups).toEqual([0, 0])
  })
  it('keeps the first plan when the second routes no better, and stops when the new plan buses nothing', () => {
    const worse = run({ unreachedBy: (_p, busEnds) => (busEnds ? [0, 1] : [1]), groupsFor: busEnds => (busEnds ? [0, 0] : [undefined, undefined]) })
    expect(worse.calls).toHaveLength(2)
    expect(worse.plan.groups).toEqual([undefined, undefined])
    expect(run({ unreachedBy: () => [1] }).calls).toHaveLength(2) // the second plan's groups are the first's: no third round
  })
  it('makes at most two re-plans', () => {
    let k = 0
    const r = run({ unreachedBy: () => [++k], groupsFor: busEnds => [busEnds ? busEnds.size : 0, 0] })
    expect(r.calls.length).toBeLessThanOrEqual(3)
  })
})
