import { describe, expect, it } from 'vitest'
import {
  CENTERED_BRANCH_MAP_ROUTE,
  CENTERED_BRANCH_MAP_WIDTH,
  centeredLineWidth,
  foldCenteredHistory,
  layoutCenteredBranchMap,
  routeCenteredBranchMap,
  type BranchMapData,
  type BranchMapLine,
  type BranchMapLineItem,
  type BranchMapStation,
  type CenteredBranchMapScene,
} from '../branchMap'
import { branchMapCenteredSample, branchMapCenteredSubSample } from '../../test-pages/fixtures/branchMapCenteredSample'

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
const spine = (): Pick<BranchMapData, 'stations' | 'now'> => ({
  stations: [station('landed', { status: 'done', date: '2026-01-01' }), station('release', { after: ['landed'] })],
  now: { id: 'now' },
})
const tasks = (options = {}) => (d: BranchMapData): CenteredBranchMapScene => routeCenteredBranchMap(layoutCenteredBranchMap(d), { width: 'tasks', ...options })
const route = (s: CenteredBranchMapScene, id: string) => s.routes.find((r) => r.id === id)!
const trunk = (s: CenteredBranchMapScene, from: string, to: string) => s.trunks.find((t) => t.from === from && t.to === to)!

describe('centeredLineWidth', () => {
  it('runs from the minimum at no tasks to the maximum at the heaviest line, linearly', () => {
    expect(centeredLineWidth(0, 37)).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
    expect(centeredLineWidth(37, 37)).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    expect(centeredLineWidth(18.5, 37)).toBe(10)
    expect(centeredLineWidth(5, 10, { min: 1, max: 5 })).toBe(3)
  })

  it('draws everything at the minimum when no line carries a task, and never leaves the range', () => {
    expect(centeredLineWidth(0, 0)).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
    expect(centeredLineWidth(9, 4)).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    expect(centeredLineWidth(-3, 4)).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
  })

  it('runs the range from the lightest lane to the heaviest line when given a minimum weight', () => {
    expect(centeredLineWidth(1, 10, CENTERED_BRANCH_MAP_WIDTH, 1)).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
    expect(centeredLineWidth(10, 10, CENTERED_BRANCH_MAP_WIDTH, 1)).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    expect(centeredLineWidth(5.5, 10, { min: 2, max: 30 }, 1)).toBe(16)
    // Lighter than the lightest lane: the minimum, not below it.
    expect(centeredLineWidth(0, 10, CENTERED_BRANCH_MAP_WIDTH, 1)).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
  })

  it('draws every line at the maximum when they all weigh the same', () => {
    expect(centeredLineWidth(4, 4, CENTERED_BRANCH_MAP_WIDTH, 4)).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
  })
})

describe('routeCenteredBranchMap with width: tasks', () => {
  it('leaves every width as it was with weights off, and says so on the scene', () => {
    const d = data({ ...spine(), lines: [line('a', 'landed', 'release', [head('h'), task('t1'), task('t2')])] })
    const off = routeCenteredBranchMap(layoutCenteredBranchMap(d))
    expect(off.weights).toEqual({ mode: 'off', minWidth: CENTERED_BRANCH_MAP_WIDTH.min, maxWidth: CENTERED_BRANCH_MAP_WIDTH.max, minWeight: 0, maxWeight: 0 })
    expect(off.routes[0].width).toBe(CENTERED_BRANCH_MAP_ROUTE.lane)
    expect(off.routes[0].segments).toHaveLength(1)
    expect(off.routes[0].segments[0].path).toBe(off.routes[0].path)
    expect(off.trunks.every((t) => t.width === CENTERED_BRANCH_MAP_ROUTE.trunk)).toBe(true)
    // `weight` (the columns layout's mode) is not this layout's: it draws as off.
    expect(routeCenteredBranchMap(layoutCenteredBranchMap(d), { width: 'weight' })).toEqual(off)
  })

  it('weighs a workstream by its tasks, done and open, and the trunk by what lands on it', () => {
    const s = tasks()(data({ ...spine(), lines: [line('a', 'landed', 'release', [head('h'), task('t1', { status: 'done' }), task('t2'), task('t3')])] }))
    expect(route(s, 'a').weight).toBe(3)
    expect(s.weights).toMatchObject({ mode: 'tasks', maxWeight: 3 })
    // The trunk carries nothing until the lane lands; heading into the release it carries what will land.
    expect(trunk(s, 'landed', 'now').weight).toBe(0)
    expect(trunk(s, 'now', 'release').weight).toBe(3)
  })

  it('draws the heaviest line at the maximum and a line with no tasks at the minimum', () => {
    const s = tasks()(
      data({
        ...spine(),
        lines: [line('heavy', 'landed', 'release', [head('h'), task('t1'), task('t2'), task('t3'), task('t4')]), line('empty', 'landed', 'release', [head('e')], { column: 1 })],
      }),
    )
    expect(route(s, 'heavy').width).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    expect(route(s, 'empty').width).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
    expect(trunk(s, 'now', 'release').width).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    expect(trunk(s, 'landed', 'now').width).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
  })

  it('scales each map from its lightest lane to its heaviest line, so a 1-task and a 10-task workstream differ', () => {
    const lanes = (n: number) =>
      tasks()(
        data({
          ...spine(),
          lines: [
            line('big', 'landed', 'release', [head('b'), ...Array.from({ length: n }, (_, i) => task(`b${i}`))], { status: 'done' }),
            line('small', 'landed', 'release', [head('s'), task('s0')], { column: 1, status: 'done' }),
          ],
        }),
      )
    const s = lanes(10)
    expect(s.weights).toMatchObject({ minWeight: 1, maxWeight: 11 })
    // The lightest lane at the minimum; the trunk (11 landed) at the maximum.
    expect(route(s, 'small').width).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
    expect(route(s, 'big').width).toBeCloseTo(CENTERED_BRANCH_MAP_WIDTH.min + (CENTERED_BRANCH_MAP_WIDTH.max - CENTERED_BRANCH_MAP_WIDTH.min) * (9 / 10), 9)
    expect(s.trunks.at(-1)!.width).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    // A map of two small workstreams also spans the range, so the trunk and the lightest lane look the same on both.
    const two = lanes(2)
    expect(route(two, 'small').width).toBe(CENTERED_BRANCH_MAP_WIDTH.min)
    expect(two.trunks.at(-1)!.width).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
    expect(route(two, 'big').width).toBeCloseTo(CENTERED_BRANCH_MAP_WIDTH.min + (CENTERED_BRANCH_MAP_WIDTH.max - CENTERED_BRANCH_MAP_WIDTH.min) * (1 / 2), 9)
  })

  it('draws the trunk at the maximum and the lightest branch at the minimum with a custom range', () => {
    const s = tasks({ minWidth: 4, maxWidth: 30 })(
      data({
        ...spine(),
        lines: [
          line('a', 'landed', 'release', [head('a'), task('a1'), task('a2'), task('a3')], { status: 'done' }),
          line('b', 'landed', 'release', [head('b'), task('b1')], { column: 1, status: 'done' }),
        ],
      }),
    )
    expect(route(s, 'b').width).toBe(4)
    expect(route(s, 'a').width).toBeCloseTo(4 + 26 * (2 / 3), 9)
    expect(s.trunks.at(-1)!.width).toBe(30)
    expect(s.weights).toMatchObject({ minWidth: 4, maxWidth: 30, minWeight: 1, maxWeight: 4 })
  })

  it('takes the range from the options', () => {
    const s = tasks({ minWidth: 1, maxWidth: 9 })(data({ ...spine(), lines: [line('a', 'landed', 'release', [head('h'), task('t')])] }))
    expect(route(s, 'a').width).toBe(9)
    expect(s.weights).toMatchObject({ minWidth: 1, maxWidth: 9 })
  })

  it('is one width from the head to the end, and a thin dependency stroke stays thin', () => {
    const s = tasks()(
      data({
        ...spine(),
        lines: [line('a', 'landed', 'release', [head('h'), task('t1', { status: 'done' }), task('t2'), task('t3', { waits: 't1', after: ['t1'] })])],
      }),
    )
    const r = route(s, 'a')
    expect(r.segments).toHaveLength(1)
    expect(Object.values(r.nodeWidths)).toEqual([r.width, r.width, r.width, r.width])
    for (const w of s.waits) expect(w.width).toBe(CENTERED_BRANCH_MAP_ROUTE.wait)
  })

  it('steps a lane up when a later workstream on it starts, and never back down', () => {
    const s = tasks()(
      data({
        ...spine(),
        lines: [line('a', 'landed', 'release', [head('h1'), task('t1'), task('t2'), head('h2'), task('t3'), task('t4'), task('t5')])],
      }),
    )
    const r = route(s, 'a')
    expect(r.segments.map((g) => g.weight)).toEqual([2, 5])
    expect(r.segments[0].width).toBeLessThan(r.segments[1].width)
    expect(r.weight).toBe(5)
    // Each piece starts where the last ended, and the second begins at the second head.
    expect(r.segments[1].points[0]).toEqual(r.segments[0].points.at(-1))
    expect(r.segments[1].points[0].y).toBe(s.nodes.find((n) => n.id === 'h2')!.y)
    // Dots and head squares are given the width of the line under them.
    expect(r.nodeWidths.t2).toBe(r.segments[0].width)
    expect(r.nodeWidths.h2).toBe(r.segments[1].width)
    expect(r.nodeWidths.t5).toBe(r.segments[1].width)
  })

  it('steps a lane up by a sub-workstream that rejoins it, and counts open sub-workstreams as nothing', () => {
    const d = data({
      ...spine(),
      lines: [
        line('a', 'landed', 'release', [head('a1'), task('a-t1'), head('a2'), task('a-t2'), task('a-t3')], { column: 0 }),
        line('sub', 'a2', 'release', [head('s1'), task('s-t1'), task('s-t2')], { column: 1 }),
        line('open', 'a2', null, [head('o1'), task('o-t1'), task('o-t2'), task('o-t3')], { column: 2 }),
      ],
    })
    const s = tasks()(d)
    expect(route(s, 'sub').weight).toBe(2)
    expect(route(s, 'open').weight).toBe(3)
    const a = route(s, 'a')
    // a carries 1, then 3 from its second head, then the sub-workstream's 2 on top where it lands.
    expect(a.segments.map((g) => g.weight)).toEqual([1, 3, 5])
    expect(a.weight).toBe(5)
    expect(a.segments.map((g) => g.weight).at(-1)).toBe(5)
    expect(a.segments.map((g) => g.weight)).toEqual([...a.segments.map((g) => g.weight)].sort((x, y) => x - y))
    // The trunk gets the parent's whole weight once, not the sub-workstream's on top of it.
    expect(trunk(s, 'now', 'release').weight).toBe(5)
  })

  it('steps the trunk up at each station where a lane lands, and open lanes add nothing', () => {
    const d = data({
      stations: [
        station('a', { status: 'done', date: '2026-01-01' }),
        station('b', { status: 'done', date: '2026-01-02', after: ['a'] }),
        station('c', { after: ['b'] }),
      ],
      now: { id: 'now' },
      lines: [
        line('one', 'a', 'b', [head('o'), task('o1', { status: 'done' }), task('o2', { status: 'done' })], { status: 'done' }),
        line('two', 'b', 'c', [head('w'), task('w1'), task('w2'), task('w3')]),
        line('loose', 'b', null, [head('l'), task('l1'), task('l2'), task('l3'), task('l4')], { column: 1 }),
      ],
    })
    const s = tasks()(d)
    expect(trunk(s, 'a', 'b').weight).toBe(0)
    expect(trunk(s, 'b', 'now').weight).toBe(2)
    expect(trunk(s, 'now', 'c').weight).toBe(5)
    // The open lane is the heaviest line, and the trunk never carries it.
    expect(s.weights.maxWeight).toBe(5)
    expect(route(s, 'loose').weight).toBe(4)
  })

  it('leaves the fold plate already carrying the folded tasks', () => {
    const folded = foldCenteredHistory(branchMapCenteredSample)
    const s = tasks()(folded)
    const first = s.trunks[0]
    expect(first.from).toBe(s.trunk[0])
    expect(first.weight).toBe(folded.fold!.summary!.tasks)
    expect(first.width).toBeGreaterThan(CENTERED_BRANCH_MAP_WIDTH.min)
  })

  it('draws a trunk piece into a planned station as planned, at the width it will carry', () => {
    const s = tasks()(foldCenteredHistory(branchMapCenteredSample))
    const planned = s.trunks.filter((t) => t.planned)
    expect(planned.length).toBeGreaterThan(0)
    expect(s.trunks.filter((t) => !t.planned).every((t) => s.nodes.find((n) => n.id === t.to)!.station?.status === 'done' || s.nodes.find((n) => n.id === t.to)!.kind === 'now')).toBe(true)
    // The last piece is the heaviest line anywhere on the map, so it draws at the maximum.
    expect(planned.at(-1)!.weight).toBe(s.weights.maxWeight)
    expect(planned.at(-1)!.width).toBe(CENTERED_BRANCH_MAP_WIDTH.max)
  })

  it('keeps routes orthogonal and joined end to end when cut into pieces', () => {
    const s = tasks()(foldCenteredHistory(branchMapCenteredSubSample))
    for (const r of s.routes) {
      r.segments.forEach((g, i) => {
        if (i > 0) expect(g.points[0]).toEqual(r.segments[i - 1].points.at(-1))
        expect(g.points.length).toBeGreaterThan(1)
      })
      expect(r.segments.flatMap((g, i) => (i === 0 ? g.points : g.points.slice(1)))).toEqual(expect.arrayContaining([r.points[0], r.points.at(-1)!]))
    }
  })

  describe("the issue's worked example (Heimdall, 2026-12-09)", () => {
    const s = tasks()(foldCenteredHistory(branchMapCenteredSubSample))

    it('puts maxWeight at the trunk into 0.20.0', () => {
      expect(s.weights.maxWeight).toBe(37)
      expect(s.trunks.at(-1)!.weight).toBe(37)
    })

    it('carries 2 on the orthogonal lane, 3 once the grid workstream starts, and 5 once the bus groups sub-workstream rejoins', () => {
      const ortho = route(s, 'ortho')
      const bus = route(s, 'bus')
      expect(bus.weight).toBe(2)
      expect(ortho.segments.map((g) => g.weight)).toEqual([2, 3, 5])
      expect(ortho.weight).toBe(5)
      // The sub-workstream is drawn thinner than the lane it rejoins.
      expect(bus.width).toBeLessThan(ortho.width)
      expect(ortho.width).toBeCloseTo(centeredLineWidth(5, 37), 9)
    })

    it('without the sub-workstream the lane carries the same 5 from its grid workstream', () => {
      const plain = tasks()(foldCenteredHistory(branchMapCenteredSample))
      expect(route(plain, 'ortho').segments.map((g) => g.weight)).toEqual([2, 5])
    })
  })
})
