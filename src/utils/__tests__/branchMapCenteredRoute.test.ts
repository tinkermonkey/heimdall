import { describe, expect, it } from 'vitest'
import {
  CENTERED_BRANCH_MAP_ROUTE,
  layoutCenteredBranchMap,
  routeCenteredBranchMap,
  type BranchMapData,
  type BranchMapLine,
  type BranchMapLineItem,
  type BranchMapStation,
  type CenteredBranchMapLayout,
  type CenteredBranchMapScene,
} from '../branchMap'
import { branchMapCenteredFold, branchMapCenteredSample, branchMapCenteredSubSample } from '../../test-pages/fixtures/branchMapCenteredSample'

// ---- small builders --------------------------------------------------------------------------

const station = (id: string, extra: Partial<BranchMapStation> = {}): BranchMapStation => ({ id, group: 'g', label: id, kind: 'stop', status: 'planned', ...extra })
const task = (id: string, extra: Partial<Extract<BranchMapLineItem, { kind: 'task' }>> = {}): BranchMapLineItem => ({ kind: 'task', id, label: id, status: 'open', ...extra })
const head = (id: string): BranchMapLineItem => ({ kind: 'head', id, label: id, status: 'active' })
const line = (id: string, from: string | null, to: string | null, items: BranchMapLineItem[], extra: Partial<BranchMapLine> = {}): BranchMapLine => ({
  id,
  group: 'g',
  label: id,
  from,
  to,
  status: 'active',
  items,
  side: 'right',
  ...extra,
})
const data = (parts: Partial<BranchMapData>): BranchMapData => ({ groups: [{ id: 'g', label: 'G' }], stations: [], lines: [], ...parts })

/** A done station above Now, Now, and a planned release below it. */
const spine = (): Pick<BranchMapData, 'stations' | 'now'> => ({
  stations: [station('landed', { status: 'done', date: '2026-01-01' }), station('release', { after: ['landed'] })],
  now: { id: 'now' },
})

const scene = (d: BranchMapData, options = {}): CenteredBranchMapScene => routeCenteredBranchMap(layoutCenteredBranchMap(d, options))
const node = (s: CenteredBranchMapLayout, id: string) => s.nodes.find((n) => n.id === id)!
const route = (s: CenteredBranchMapScene, id: string) => s.routes.find((r) => r.id === id)!

/** Every piece of every route runs along an axis. */
const orthogonal = (points: readonly { x: number; y: number }[]) =>
  points.every((p, i) => i === 0 || Math.abs(p.x - points[i - 1].x) < 1e-9 || Math.abs(p.y - points[i - 1].y) < 1e-9)

describe('routeCenteredBranchMap', () => {
  describe('trunk', () => {
    it('runs down the middle, centre to centre, one piece between each pair of neighbours', () => {
      const s = scene(data({ ...spine() }))
      expect(s.trunk).toEqual(['landed', 'now', 'release'])
      expect(s.trunks.map((t) => [t.from, t.to])).toEqual([['landed', 'now'], ['now', 'release']])
      const cx = s.options.width / 2
      for (const t of s.trunks) {
        expect(t.points.map((p) => p.x)).toEqual([cx, cx])
        expect(t.points[0].y).toBe(node(s, t.from).y)
        expect(t.points[1].y).toBe(node(s, t.to).y)
        expect(t.width).toBe(CENTERED_BRANCH_MAP_ROUTE.trunk)
      }
    })

    it('is empty with a single node', () => {
      expect(scene(data({ stations: [station('only')] })).trunks).toEqual([])
    })
  })

  describe('forks and joins on a plate', () => {
    // Two lanes fork from `landed`, two join `release`, and one forks from `release`, all on the right.
    const d = data({
      ...spine(),
      lines: [
        line('inner', 'landed', 'release', [task('i1')], { column: 0 }),
        line('outer', 'landed', 'release', [task('o1'), task('o2')], { column: 1 }),
        line('after', 'release', null, [task('t1')], { column: 0 }),
      ],
    })
    const s = scene(d)
    const plate = (id: string) => {
      const n = node(s, id)
      return { n, edge: n.x + n.box.width / 2, top: n.box.y, bottom: n.box.y + n.box.height }
    }

    it('leaves a plate from the lower half of its side and rejoins on the upper half', () => {
      const landed = plate('landed')
      const release = plate('release')
      for (const id of ['inner', 'outer']) {
        const fork = route(s, id).points[0]
        expect(fork.x).toBe(landed.edge)
        expect(fork.y).toBeGreaterThan(landed.n.y)
        expect(fork.y).toBeLessThan(landed.bottom)
        const join = route(s, id).points.at(-1)!
        expect(join.x).toBe(release.edge)
        expect(join.y).toBeLessThan(release.n.y)
        expect(join.y).toBeGreaterThan(release.top)
      }
    })

    it('never gives a fork and a join at one plate the same point', () => {
      const release = plate('release').n
      const fork = route(s, 'after').points[0]
      expect(fork.y).toBeGreaterThan(release.y)
      for (const id of ['inner', 'outer']) expect(route(s, id).points.at(-1)).not.toEqual(fork)
    })

    it('forks outer lanes higher and joins inner lanes higher, so routes never cross on the way out', () => {
      const [inner, outer] = [route(s, 'inner'), route(s, 'outer')]
      expect(outer.points[0].y).toBeLessThan(inner.points[0].y)
      expect(inner.points.at(-1)!.y).toBeLessThan(outer.points.at(-1)!.y)
      // The outer fork runs out above the inner lane's own start; the inner join comes in above the outer one.
      expect(outer.points[1].x).toBeGreaterThan(inner.points[1].x)
      expect(outer.points[0].y).toBeLessThan(inner.points[1].y)
    })

    it('mirrors on the left: forks and joins at the plate\'s left edge', () => {
      const left = scene(data({ ...spine(), lines: [line('l', 'landed', 'release', [task('l1')], { side: 'left' })] }))
      const n = node(left, 'landed')
      expect(route(left, 'l').points[0].x).toBe(n.x - n.box.width / 2)
      expect(route(left, 'l').points[1].x).toBeLessThan(n.x)
    })

    it('keeps every fork and join on the plate, however many share a side', () => {
      const lines = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => line(id, 'landed', 'release', [task(`${id}1`)], { column: i }))
      const many = scene(data({ ...spine(), lines }))
      const landed = node(many, 'landed')
      const release = node(many, 'release')
      const forks = lines.map((l) => route(many, l.id).points[0].y)
      const joins = lines.map((l) => route(many, l.id).points.at(-1)!.y)
      expect(new Set(forks).size).toBe(6)
      expect(new Set(joins).size).toBe(6)
      for (const y of forks) expect(y).toBeLessThan(landed.box.y + landed.box.height)
      for (const y of joins) expect(y).toBeGreaterThan(release.box.y)
    })
  })

  describe('forks from now', () => {
    const d = data({
      ...spine(),
      lines: [
        line('a', 'now', 'release', [task('a1')], { column: 0 }),
        line('b', 'now', null, [task('b1')], { column: 1 }),
        line('c', 'now', null, [task('c1')], { column: 0, side: 'left' }),
      ],
    })
    const s = scene(d)
    const now = node(s, 'now')

    it('leaves the trunk just below the now marker, off the now rule', () => {
      for (const id of ['a', 'b', 'c']) {
        const fork = route(s, id).points[0]
        expect(fork.x).toBe(now.x)
        expect(fork.y).toBeGreaterThan(now.y + 8)
        expect(fork.y).toBeLessThan(now.y + now.box.height / 2 + 12)
      }
    })

    it('staggers lanes on one side a few pixels apart, the outer one higher', () => {
      const [a, b] = [route(s, 'a').points[0].y, route(s, 'b').points[0].y]
      expect(b).toBeLessThan(a)
      expect(a - b).toBeGreaterThan(0)
      expect(a - b).toBeLessThanOrEqual(8)
    })

    it('does not stagger lanes on different sides', () => {
      expect(route(s, 'c').points[0].y).toBe(route(s, 'b').points[0].y)
    })
  })

  describe('runs', () => {
    const s = scene(data({ ...spine(), lines: [line('a', 'now', 'release', [head('h'), task('a1'), task('a2')])] }))
    const a = route(s, 'a')
    const lane = s.lanes.find((l) => l.id === 'a')!

    it('goes straight down the lane\'s column through every dot, in order', () => {
      const dots = lane.nodes.map((id) => node(s, id))
      for (const n of dots) expect(a.points.some((p) => p.x === lane.x && p.y === n.y)).toBe(true)
      const ys = dots.map((n) => n.y)
      expect([...ys].sort((p, q) => p - q)).toEqual(ys)
      // Between the first and the last dot there is no turn.
      const inside = a.points.filter((p) => p.y >= ys[0] && p.y <= ys.at(-1)!)
      expect(new Set(inside.map((p) => p.x))).toEqual(new Set([lane.x]))
    })

    it('has orthogonal pieces and an SVG path with rounded corners', () => {
      expect(orthogonal(a.points)).toBe(true)
      expect(a.path).toMatch(/^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+ Q/)
      expect(a.path).not.toContain('NaN')
    })

    it('has one width and a white casing wider than it by a fixed amount', () => {
      expect(a.width).toBe(CENTERED_BRANCH_MAP_ROUTE.lane)
      expect(a.casing).toBe(a.width + CENTERED_BRANCH_MAP_ROUTE.casing)
    })
  })

  describe('ends', () => {
    const d = data({
      ...spine(),
      lines: [
        line('delivered', 'now', 'release', [task('d1')], { column: 0 }),
        line('open', 'now', null, [task('o1'), task('o2')], { column: 1 }),
        line('dropped', 'now', null, [task('x1')], { column: 2, status: 'dropped' }),
      ],
    })
    const s = scene(d)

    it('has a lane that delivers rejoin its station, coming in across the lane from above', () => {
      const r = route(s, 'delivered')
      const release = node(s, 'release')
      expect(r.end).toBe('join')
      expect(r.to).toBe('release')
      expect(r.tail).toBeUndefined()
      expect(r.bar).toBeUndefined()
      const [turn, join] = r.points.slice(-2)
      expect(join.x).toBe(release.x + release.box.width / 2)
      expect(turn.x).toBe(s.lanes.find((l) => l.id === 'delivered')!.x)
      expect(turn.y).toBe(join.y)
      expect(join.y).toBeGreaterThan(node(s, 'd1').y)
    })

    it('ends an open lane in a short tail past its last dot', () => {
      const r = route(s, 'open')
      const last = node(s, 'o2')
      expect(r.end).toBe('open')
      expect(r.to).toBeNull()
      expect(r.points.at(-1)).toEqual({ x: last.x, y: last.y })
      expect(r.tail!.points).toEqual([{ x: last.x, y: last.y }, { x: last.x, y: last.y + CENTERED_BRANCH_MAP_ROUTE.tail }])
      expect(r.tail!.path).toMatch(/^M/)
      expect(r.bar).toBeUndefined()
    })

    it('ends a dropped lane in a bar across its end', () => {
      const r = route(s, 'dropped')
      const last = node(s, 'x1')
      expect(r.end).toBe('dropped')
      expect(r.tail).toBeUndefined()
      expect(r.points.at(-1)).toEqual({ x: last.x, y: last.y + CENTERED_BRANCH_MAP_ROUTE.stub })
      expect(r.bar).toEqual({ x1: last.x - CENTERED_BRANCH_MAP_ROUTE.barHalf, x2: last.x + CENTERED_BRANCH_MAP_ROUTE.barHalf, y: last.y + CENTERED_BRANCH_MAP_ROUTE.stub })
    })

    it('ends a dropped lane in its bar even when it names a destination: it never delivers', () => {
      const r = route(scene(data({ ...spine(), lines: [line('l', 'now', 'release', [task('l1')], { status: 'dropped' })] })), 'l')
      expect(r.end).toBe('dropped')
      expect(r.to).toBeNull()
      expect(r.bar).toBeDefined()
      expect(r.tail).toBeUndefined()
    })
  })

  describe('done work that crosses now', () => {
    it('is marked, and a lane that stays on one side of now is not', () => {
      const s = scene(
        data({
          stations: [station('landed', { status: 'done', date: '2026-01-01' }), station('before', { status: 'done', date: '2026-02-01' }), station('release', { after: ['landed'] })],
          now: { id: 'now' },
          lines: [
            // Work done above Now, delivering a release not yet cut below it.
            line('crossing', 'landed', 'release', [task('c1', { status: 'done' })], { column: 0 }),
            line('settled', 'landed', 'before', [task('s1', { status: 'done' })], { column: 1 }),
            line('playing', 'now', null, [task('p1')], { column: 2 }),
          ],
        }),
      )
      expect(route(s, 'crossing').crossesNow).toBe(true)
      expect(route(s, 'settled').crossesNow).toBe(false)
      expect(route(s, 'playing').crossesNow).toBe(false)
    })

    it('is false when the map has no now marker', () => {
      const s = scene(data({ stations: [station('a'), station('b')], lines: [line('l', 'a', 'b', [task('t')])] }))
      expect(route(s, 'l').crossesNow).toBe(false)
    })
  })

  describe('lanes that start or end on another lane', () => {
    const d = data({
      ...spine(),
      lines: [
        line('parent', 'now', 'release', [head('ph'), task('p1'), task('p2')], { column: 0 }),
        // A sub-workstream: forks below the parent's head and rejoins above the parent's second task.
        line('sub', 'ph', 'p2', [head('sh'), task('s1')], { column: 1 }),
      ],
    })
    const s = scene(d)
    const sub = route(s, 'sub')
    const gap = s.options.rowGap

    it('forks from the row gap just below the node it starts on', () => {
      const ph = node(s, 'ph')
      const row = s.rows[ph.row]
      expect(sub.points[0]).toEqual({ x: ph.x, y: row.y + row.height + gap / 2 })
      expect(sub.points[1].y).toBe(sub.points[0].y)
      expect(sub.points[1].x).toBe(s.lanes.find((l) => l.id === 'sub')!.x)
    })

    it('rejoins in the row gap just above the node it ends on', () => {
      const p2 = node(s, 'p2')
      const row = s.rows[p2.row]
      expect(sub.points.at(-1)).toEqual({ x: p2.x, y: row.y - gap / 2 })
      expect(sub.end).toBe('join')
      expect(sub.to).toBe('p2')
      expect(orthogonal(sub.points)).toBe(true)
    })
  })

  describe('sub-workstreams', () => {
    const s = scene(branchMapCenteredSubSample)
    const bus = route(s, 'bus')
    const gap = s.options.rowGap

    it('forks in the row gap below the parent’s head, one column out from the parent', () => {
      const h = node(s, 'ortho-h3')
      const row = s.rows[h.row]
      expect(bus.points[0]).toEqual({ x: h.x, y: row.y + row.height + gap / 2 })
      expect(bus.points[1].x).toBe(s.lanes.find((l) => l.id === 'bus')!.x)
      expect(bus.points[1].x).toBeGreaterThan(h.x)
    })

    it('rejoins in the row gap above the parent station it delivers into, and keeps clear of the lane’s dots', () => {
      const grid = node(s, 'm-grid')
      const row = s.rows[grid.row]
      expect(bus.end).toBe('join')
      expect(bus.to).toBe('m-grid')
      expect(bus.points.at(-1)).toEqual({ x: grid.x, y: row.y - gap / 2 })
      expect(orthogonal(bus.points)).toBe(true)
    })

    it('draws a sub-workstream nested deeper the same way', () => {
      const d = data({
        ...spine(),
        lines: [
          line('a', 'now', 'release', [head('ah'), task('a1'), task('a2')]),
          line('b', 'ah', 'a2', [head('bh'), task('b1'), task('b2')]),
          line('c', 'bh', 'b2', [head('ch'), task('c1')]),
        ],
      })
      const t = scene(d)
      expect(orthogonal(route(t, 'c').points)).toBe(true)
      const col = (id: string) => t.lanes.find((l) => l.id === id)!.column
      expect([col('a'), col('b'), col('c')]).toEqual([0, 1, 2])
      expect(route(t, 'c').points[0].y).toBeGreaterThan(node(t, 'bh').y)
      expect(route(t, 'c').points.at(-1)!.y).toBeLessThan(node(t, 'b2').y)
    })
  })

  describe('waits', () => {
    // `b2` waits on `a1`, which is on another lane, so it sits a row lower and gets a dashed route.
    const d = data({
      ...spine(),
      lines: [
        line('a', 'now', null, [task('a1')], { column: 0 }),
        line('b', 'now', null, [task('b1'), task('b2', { after: ['a1'] })], { column: 0, side: 'left' }),
        line('c', 'now', null, [task('c1'), task('c2'), task('c3', { after: ['a1'] })], { column: 1 }),
      ],
    })
    const s = scene(d)
    const cx = s.options.width / 2
    const wait = (from: string, to: string) => s.waits.find((w) => w.from === from && w.to === to)!

    it('draws one dashed route per wait between lanes', () => {
      expect(s.waits.map((w) => `${w.from}>${w.to}`).sort()).toEqual(['a1>b2', 'a1>c3'])
      for (const w of s.waits) {
        expect(w.width).toBe(CENTERED_BRANCH_MAP_ROUTE.wait)
        expect(orthogonal(w.points)).toBe(true)
        expect(w.path).not.toContain('NaN')
      }
    })

    it('leaves from just below the item waited on and crosses in the row gap under it', () => {
      const a1 = node(s, 'a1')
      const row = s.rows[a1.row]
      const w = wait('a1', 'b2')
      expect(w.points[0]).toEqual({ x: a1.x, y: a1.y + 10 })
      const across = w.points[2]
      expect(across.y).toBe(row.y + row.height + s.options.rowGap / 2)
      expect(w.points[1].y).toBe(across.y)
      expect(across.y).toBeGreaterThan(a1.y + 10)
    })

    it('comes down beside the waiting item, from the side nearer the trunk, and into it with an arrowhead', () => {
      for (const [to, side] of [['b2', -1], ['c3', 1]] as const) {
        const w = wait('a1', to)
        const target = node(s, to)
        const tip = w.points.at(-1)!
        expect(tip.y).toBe(target.y)
        // Nearer the trunk than the dot, so it arrives from the trunk's side of it.
        expect(Math.sign(cx - target.x)).toBe(-side)
        expect(Math.sign(tip.x - target.x)).toBe(-side)
        expect(Math.abs(tip.x - target.x)).toBeLessThan(Math.abs(w.points[3].x - target.x))
        expect(w.arrow).toHaveLength(3)
        expect(w.arrow[1]).toEqual(tip)
        // The chevron opens back toward where the route came from.
        expect(Math.sign(w.arrow[0].x - tip.x)).toBe(Math.sign(w.points[3].x - tip.x))
        expect(w.arrowPath).toMatch(/^M[\d.-]+,[\d.-]+ L[\d.-]+,[\d.-]+ L[\d.-]+,[\d.-]+$/)
      }
    })

    it('arrives at a trunk plate from the side the wait comes from', () => {
      const plated = scene(
        data({
          ...spine(),
          stations: [...spine().stations, station('gate', { after: ['release'] })],
          lines: [line('a', 'now', null, [task('a1')], { column: 0 })],
          links: [{ id: 'dep', kind: 'dependency', from: 'a1', to: 'gate' }],
        }),
      )
      const w = plated.waits.find((x) => x.from === 'a1' && x.to === 'gate')!
      const gate = node(plated, 'gate')
      const tip = w.points.at(-1)!
      expect(tip.y).toBe(gate.y)
      expect(tip.x).toBeGreaterThan(gate.x + gate.box.width / 2)
      expect(orthogonal(w.points)).toBe(true)
    })

    it('leaves from the bottom of a plate waited on', () => {
      const fromPlate = scene(
        data({
          ...spine(),
          lines: [line('a', 'now', null, [task('a1', { after: ['release'] })], { column: 0 })],
        }),
      )
      const w = fromPlate.waits.find((x) => x.from === 'release' && x.to === 'a1')!
      const release = node(fromPlate, 'release')
      expect(w.points[0]).toEqual({ x: release.x, y: release.box.y + release.box.height })
    })

    it('does not draw a wait inside one lane, or one that a fork, join or lane edge already draws', () => {
      const quiet = scene(
        data({
          ...spine(),
          lines: [
            line('a', 'now', 'release', [task('a1'), task('a2', { after: ['a1'] })], { column: 0 }),
            // Follows the station its own line forks from: a wait edge the fork already draws.
            line('b', 'landed', null, [task('b1', { after: ['landed'] })], { column: 1 }),
          ],
        }),
      )
      expect(quiet.edges.some((e) => e.kind === 'wait')).toBe(true)
      expect(quiet.waits).toEqual([])
    })

    it('does not draw a wait the layout ignored because of a cycle', () => {
      const cyclic = scene(
        data({
          ...spine(),
          lines: [
            line('a', 'now', null, [task('a1', { after: ['b1'] })], { column: 0 }),
            line('b', 'now', null, [task('b1', { after: ['a1'] })], { column: 1 }),
          ],
        }),
      )
      expect(cyclic.issues.some((i) => i.kind === 'cycle')).toBe(true)
      expect(cyclic.waits).toHaveLength(1)
      const w = cyclic.waits[0]
      expect(node(cyclic, w.to).row).toBeGreaterThan(node(cyclic, w.from).row)
      expect(orthogonal(w.points)).toBe(true)
    })
  })

  describe('whole maps', () => {
    const sample = branchMapCenteredSample
    const check = (s: CenteredBranchMapScene) => {
      expect(s.routes.map((r) => r.id)).toEqual(s.lanes.map((l) => l.id))
      for (const r of s.routes) {
        expect(orthogonal(r.points)).toBe(true)
        expect(r.path).not.toContain('NaN')
        for (const p of r.points) {
          expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
          expect(p.x).toBeGreaterThanOrEqual(0)
          expect(p.x).toBeLessThanOrEqual(s.bounds.width)
          expect(p.y).toBeGreaterThanOrEqual(s.bounds.y)
          expect(p.y).toBeLessThanOrEqual(s.bounds.y + s.bounds.height)
        }
        // Reading top to bottom: no route turns back up.
        expect(r.points.every((p, i) => i === 0 || p.y >= r.points[i - 1].y - 1e-9)).toBe(true)
      }
      for (const w of s.waits) {
        expect(orthogonal(w.points)).toBe(true)
        expect(w.path).not.toContain('NaN')
      }
    }

    it('routes Heimdall\'s own project: every lane, orthogonal, finite, in bounds and heading down', () => {
      const s = scene(sample)
      expect(s.routes.length).toBeGreaterThan(20)
      expect(s.waits.length).toBeGreaterThan(0)
      check(s)
      expect(s.routes.some((r) => r.crossesNow)).toBe(true)
      expect(new Set(s.routes.map((r) => r.end))).toEqual(new Set(['join', 'open', 'dropped']))
    })

    it('routes the folded history, forking from the fold plate', () => {
      const s = scene({ ...sample, fold: branchMapCenteredFold })
      check(s)
      const fold = s.nodes.find((n) => n.kind === 'fold')!
      const fromFold = s.routes.filter((r) => r.from === fold.id)
      for (const r of fromFold) expect(r.points[0].x).toBe(fold.x + (r.side === 'right' ? 1 : -1) * (fold.box.width / 2))
    })

    it('reads the layout alone: a serialized layout routes the same', () => {
      const layout = layoutCenteredBranchMap(sample)
      expect(routeCenteredBranchMap(JSON.parse(JSON.stringify(layout)))).toEqual(routeCenteredBranchMap(layout))
    })

    it('is deterministic under shuffled input', () => {
      const flip = <T,>(items: readonly T[]) => [...items].reverse()
      const shuffled = { ...sample, stations: flip(sample.stations), lines: flip(sample.lines) }
      expect(scene(shuffled)).toEqual(scene(sample))
    })

    it('keeps the layout in the scene untouched', () => {
      const layout = layoutCenteredBranchMap(sample)
      const { trunks, routes, waits, weights, ...rest } = routeCenteredBranchMap(layout)
      expect(trunks.length).toBe(layout.trunk.length - 1)
      expect(routes.length).toBe(layout.lanes.length)
      expect(waits.length).toBeGreaterThan(0)
      expect(weights.mode).toBe('off')
      expect(rest).toEqual(layout)
    })

    it('routes an empty map', () => {
      const s = scene(data({}))
      expect(s.trunks).toEqual([])
      expect(s.routes).toEqual([])
      expect(s.waits).toEqual([])
    })
  })
})
