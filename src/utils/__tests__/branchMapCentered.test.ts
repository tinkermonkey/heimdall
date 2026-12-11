import { describe, expect, it } from 'vitest'
import {
  CENTERED_BRANCH_MAP_DEFAULTS,
  layoutBranchMap,
  layoutCenteredBranchMap,
  type BranchMapData,
  type BranchMapLine,
  type BranchMapLineItem,
  type BranchMapStation,
  type CenteredBranchMapLayout,
} from '../branchMap'
import { assignCenteredColumns } from '../branchMap/centeredColumns'
import { placeCenteredRows } from '../branchMap/centeredRows'
import { branchMapCenteredFold, branchMapCenteredSample, branchMapCenteredSubSample } from '../../test-pages/fixtures/branchMapCenteredSample'
import { branchMapSample } from '../../test-pages/fixtures/branchMapSample'

type Box = { x: number; y: number; width: number; height: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Deterministic shuffle (a small LCG), so the test itself is reproducible. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items]
  let s = seed
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648
    const j = s % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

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
  ...extra,
})
const data = (parts: Partial<BranchMapData>): BranchMapData => ({ groups: [{ id: 'g', label: 'G' }], stations: [], lines: [], ...parts })

/** A done station above Now, Now, and a planned station below it. */
const spine = (): Pick<BranchMapData, 'stations' | 'now'> => ({
  stations: [station('landed', { status: 'done', date: '2026-01-01' }), station('release')],
  now: { id: 'now' },
})

const node = (layout: CenteredBranchMapLayout, id: string) => layout.nodes.find((n) => n.id === id)!
const lane = (layout: CenteredBranchMapLayout, id: string) => layout.lanes.find((l) => l.id === id)!

// ---- rows ------------------------------------------------------------------------------------

describe('placeCenteredRows', () => {
  it('puts a node one row below everything it follows, and unrelated chains side by side', () => {
    const { rows, cyclic } = placeCenteredRows(['a', 'b', 'c', 'd', 'e'], [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'a', to: 'd' },
      { from: 'd', to: 'e' },
      { from: 'b', to: 'e' },
    ])
    expect(cyclic).toEqual([])
    expect(Object.fromEntries(rows)).toEqual({ a: 0, b: 1, c: 2, d: 1, e: 2 })
  })

  it('ignores unknown nodes and self edges', () => {
    const { rows } = placeCenteredRows(['a', 'b'], [
      { from: 'a', to: 'a' },
      { from: 'x', to: 'a' },
      { from: 'a', to: 'b' },
    ])
    expect(Object.fromEntries(rows)).toEqual({ a: 0, b: 1 })
  })

  it('reports a cycle, breaks it and still places every node', () => {
    const { rows, cyclic } = placeCenteredRows(['a', 'b', 'c'], [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'b' },
    ])
    expect(cyclic).toEqual(['b'])
    expect(rows.size).toBe(3)
    expect(rows.get('c')!).toBeGreaterThan(rows.get('b')!)
  })
})

// ---- columns ---------------------------------------------------------------------------------

describe('assignCenteredColumns', () => {
  const budget = { sideWidth: 560, maxColumnWidth: 300 }
  const at = (slots: ReturnType<typeof assignCenteredColumns>, id: string) => slots.find((s) => s.id === id)!

  it('alternates sides, and gives a lone lane the capped column width', () => {
    const slots = assignCenteredColumns([{ id: 'a', fromRow: 0, toRow: 4 }, { id: 'b', fromRow: 0, toRow: 4 }], budget)
    expect(at(slots, 'a')).toMatchObject({ side: 'right', column: 0, columnWidth: 300 })
    expect(at(slots, 'b')).toMatchObject({ side: 'left', column: 0, columnWidth: 300 })
    expect(assignCenteredColumns([{ id: 'a', fromRow: 0, toRow: 1 }], { sideWidth: 200, maxColumnWidth: 300 })[0].columnWidth).toBe(200)
  })

  it('narrows a crowded width group and leaves a quiet one wide', () => {
    const crowded = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, fromRow: 0, toRow: 5, side: 'right' as const }))
    const slots = assignCenteredColumns([...crowded, { id: 'quiet', fromRow: 8, toRow: 9 }], budget)
    expect(slots.filter((s) => s.id !== 'quiet').map((s) => s.column).sort()).toEqual([0, 1, 2, 3, 4, 5])
    expect(at(slots, 'a').columnWidth).toBe(Math.floor(560 / 6))
    expect(at(slots, 'quiet').columnWidth).toBe(300)
    expect(at(slots, 'quiet').widthGroup).not.toBe(at(slots, 'a').widthGroup)
  })

  it('reuses a column once a lane has ended, and puts the lane that ends first innermost', () => {
    const slots = assignCenteredColumns(
      [
        { id: 'long', fromRow: 0, toRow: 9, side: 'right' },
        { id: 'short', fromRow: 0, toRow: 3, side: 'right' },
        { id: 'later', fromRow: 3, toRow: 6, side: 'right' },
      ],
      budget,
    )
    expect(at(slots, 'short').column).toBe(0)
    expect(at(slots, 'later').column).toBe(0)
    expect(at(slots, 'long').column).toBe(1)
  })

  it('honours a column hint when it is free and falls back to the lowest free column when not', () => {
    const slots = assignCenteredColumns(
      [
        { id: 'a', fromRow: 0, toRow: 5, side: 'right', column: 1 },
        { id: 'b', fromRow: 0, toRow: 5, side: 'right', column: 1 },
        { id: 'c', fromRow: 7, toRow: 9, side: 'right', column: 3 },
      ],
      budget,
    )
    expect(at(slots, 'a').column).toBe(1)
    expect(at(slots, 'b').column).toBe(0)
    expect(at(slots, 'c').column).toBe(3)
  })

  it('takes its parent lane’s side and sits outside it', () => {
    const slots = assignCenteredColumns(
      [
        { id: 'parent', fromRow: 0, toRow: 8, side: 'left' },
        { id: 'child', fromRow: 2, toRow: 5, parent: 'parent' },
      ],
      budget,
    )
    expect(at(slots, 'child')).toMatchObject({ side: 'left', column: 1 })
  })

  it('does not depend on the order lanes are given in', () => {
    const lanes = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, fromRow: i % 2, toRow: 4 + (i % 3) }))
    const expected = assignCenteredColumns(lanes, budget)
    for (const seed of [1, 2, 3]) expect(assignCenteredColumns(shuffled(lanes, seed), budget)).toEqual(expected)
  })
})

// ---- the whole layout -------------------------------------------------------------------------

describe('layoutCenteredBranchMap', () => {
  it('lays Heimdall’s own project out with no issues, in about forty rows', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample)
    expect(layout.issues).toEqual([])
    expect(layout.options).toEqual({ group: 'heimdall', ...CENTERED_BRANCH_MAP_DEFAULTS })
    expect(layout.rows).toHaveLength(43)
    expect(layout.nodes.filter((n) => n.kind === 'task')).toHaveLength(49)
    expect(layout.lanes).toHaveLength(28)
    // the dense period squeezes columns, but they stay readable
    const widths = layout.lanes.map((l) => l.columnWidth)
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(130)
    expect(Math.min(...widths)).toBeLessThan(150)
    expect(Math.max(...widths)).toBeLessThanOrEqual(CENTERED_BRANCH_MAP_DEFAULTS.maxColumnWidth)
    expect(layout.bounds).toMatchObject({ x: 0, y: 0, width: 1440 })
  })

  it('runs the trunk down the middle: done above Now in date order, the rest below', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample)
    const nowAt = layout.trunk.indexOf('now')
    expect(layout.trunk.slice(0, 3)).toEqual(['g-engine', 'g-layered', 'm-layered'])
    expect(layout.trunk.slice(nowAt - 2, nowAt + 3)).toEqual(['m-compound', 'r-0191', 'now', 'r-0190', 'r-0200'])
    for (const id of layout.trunk) {
      const n = node(layout, id)
      expect(n.onTrunk).toBe(true)
      expect(n.x).toBe(720)
      expect(n.box.x + n.box.width / 2).toBe(720)
    }
    const rows = layout.trunk.map((id) => node(layout, id).row)
    expect(rows).toEqual([...rows].sort((a, b) => a - b))
    expect(new Set(rows).size).toBe(rows.length)
  })

  it('shares rows across lanes: every edge points down, and parallel work sits side by side', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample)
    for (const e of layout.edges) expect(node(layout, e.to).row, `${e.kind} ${e.from} -> ${e.to}`).toBeGreaterThan(node(layout, e.from).row)
    // the four workstreams off the branch map direction start on the same row
    const first = ['lane-00', 'lane-01', 'lane-02', 'lane-03'].map((id) => node(layout, lane(layout, id).nodes[0]).row)
    expect(new Set(first).size).toBe(1)
    // a task that waits sits below what it waits for, across lanes
    expect(node(layout, 'ortho-t6').row).toBeGreaterThan(node(layout, 'ortho-t5').row)
    // the waiting station below the two it waits on
    expect(node(layout, 'g-elk').row).toBeGreaterThan(node(layout, 'm-ortho').row)
    expect(node(layout, 'g-elk').row).toBeGreaterThan(node(layout, 'm-organic').row)
  })

  it('gives each lane its span, side and column', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample)
    for (const l of layout.lanes) {
      const rows = l.nodes.map((id) => node(layout, id).row)
      expect(l.fromRow).toBeLessThan(rows[0])
      expect(l.toRow).toBeGreaterThan(rows[rows.length - 1] - (l.line.status === 'dropped' ? 1 : 0))
      expect(l.line.side === undefined || l.line.side === l.side).toBe(true)
    }
    expect(lane(layout, 'ortho')).toMatchObject({ side: 'right', column: 0, from: 'now', to: 'r-0200' })
    expect(lane(layout, 'organic')).toMatchObject({ side: 'right', column: 1, from: 'now', to: null })
    expect(lane(layout, 'loop')).toMatchObject({ side: 'left', column: 1 })
    expect(lane(layout, 'loose')).toMatchObject({ side: 'left', column: 2 })
  })

  it('puts labels beside their dot on the side away from the trunk, in their column', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample)
    for (const n of layout.nodes.filter((x) => !x.onTrunk)) {
      const l = lane(layout, n.lane!)
      expect(n.x).toBe(l.x)
      expect(n.y).toBeCloseTo(n.box.y + n.box.height / 2, 6)
      if (l.side === 'right') {
        expect(n.box.x).toBeGreaterThan(n.x)
        expect(n.anchor).toBe('start')
      } else {
        expect(n.box.x + n.box.width).toBeLessThan(n.x)
        expect(n.anchor).toBe('end')
      }
    }
  })

  it('never overlaps two boxes, and every row is as tall as its tallest label', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample, { measureText: (t) => t.length * 7 })
    for (let i = 0; i < layout.nodes.length; i++) {
      const a = layout.nodes[i]
      const row = layout.rows[a.row]
      expect(a.box.height).toBeLessThanOrEqual(row.height)
      expect(a.y).toBeCloseTo(row.y + row.height / 2, 6)
      for (let j = i + 1; j < layout.nodes.length; j++) expect(overlaps(a.box, layout.nodes[j].box), `${a.id} / ${layout.nodes[j].id}`).toBe(false)
    }
    for (let r = 1; r < layout.rows.length; r++) expect(layout.rows[r].y).toBeGreaterThanOrEqual(layout.rows[r - 1].y + layout.rows[r - 1].height)
    expect(layout.bounds.height).toBeGreaterThanOrEqual(layout.rows[layout.rows.length - 1].y + layout.rows[layout.rows.length - 1].height)
  })

  it('takes text widths from measureText, and wraps wider text onto more lines', () => {
    const wide = layoutCenteredBranchMap(branchMapCenteredSample, { measureText: (t) => t.length * 14 })
    const est = layoutCenteredBranchMap(branchMapCenteredSample)
    expect(wide.bounds.height).toBeGreaterThan(est.bounds.height)
    const narrow = layoutCenteredBranchMap(branchMapCenteredSample, { measureText: () => 1 })
    expect(narrow.bounds.height).toBeLessThan(est.bounds.height)
  })

  it('gives the same layout for the same input and for shuffled input', () => {
    const a = layoutCenteredBranchMap(branchMapCenteredSample)
    expect(layoutCenteredBranchMap(branchMapCenteredSample)).toEqual(a)
    for (const seed of [1, 7, 42]) {
      const shuffledData: BranchMapData = {
        ...branchMapCenteredSample,
        stations: shuffled(branchMapCenteredSample.stations, seed),
        lines: shuffled(branchMapCenteredSample.lines, seed + 1),
        links: shuffled(branchMapCenteredSample.links ?? [], seed + 2),
      }
      const b = layoutCenteredBranchMap(shuffledData)
      expect(b.trunk).toEqual(a.trunk)
      expect(b.lanes.map((l) => [l.id, l.side, l.column, l.columnWidth, l.fromRow, l.toRow])).toEqual(a.lanes.map((l) => [l.id, l.side, l.column, l.columnWidth, l.fromRow, l.toRow]))
      expect(b.rows).toEqual(a.rows)
      expect(Object.fromEntries(b.nodes.map((n) => [n.id, [n.x, n.y, n.box]]))).toEqual(Object.fromEntries(a.nodes.map((n) => [n.id, [n.x, n.y, n.box]])))
    }
  })

  it('does no DOM work and does not change its input', () => {
    const before = JSON.stringify(branchMapCenteredSample)
    layoutCenteredBranchMap(branchMapCenteredSample, { width: 900, margin: 20, plateWidth: 200, maxColumnWidth: 200, top: 100 })
    expect(JSON.stringify(branchMapCenteredSample)).toBe(before)
  })

  it('honours width, margin and top', () => {
    const layout = layoutCenteredBranchMap(branchMapCenteredSample, { width: 900, top: 100 })
    expect(layout.rows[0].y).toBe(100)
    expect(layout.bounds.width).toBe(900)
    for (const l of layout.lanes) {
      expect(l.x).toBeGreaterThan(0)
      expect(l.x).toBeLessThan(900)
    }
    for (const n of layout.nodes) expect(n.box.x).toBeGreaterThanOrEqual(0)
  })

  describe('small maps', () => {
    it('forks a lane from Now, runs it to a station and joins the trunk', () => {
      const layout = layoutCenteredBranchMap(
        data({ ...spine(), lines: [line('l', 'now', 'release', [{ kind: 'head', id: 'h', label: 'Work', status: 'active' }, task('t1'), task('t2')])] }),
      )
      expect(layout.issues).toEqual([])
      expect(layout.trunk).toEqual(['landed', 'now', 'release'])
      expect(layout.edges.filter((e) => e.kind !== 'trunk').map((e) => [e.kind, e.from, e.to])).toEqual([
        ['fork', 'now', 'h'],
        ['lane', 'h', 't1'],
        ['lane', 't1', 't2'],
        ['join', 't2', 'release'],
      ])
      expect(['now', 'h', 't1', 't2', 'release'].map((id) => node(layout, id).row)).toEqual([1, 2, 3, 4, 5])
      expect(lane(layout, 'l')).toMatchObject({ fromRow: 1, toRow: 5, from: 'now', to: 'release', side: 'right', column: 0 })
    })

    it('ends an open lane one row below its last node, and a dropped lane at it', () => {
      const layout = layoutCenteredBranchMap(
        data({ ...spine(), lines: [line('open', 'now', null, [task('a')]), line('dead', 'now', null, [task('b')], { status: 'dropped' })] }),
      )
      expect(lane(layout, 'open').toRow).toBe(node(layout, 'a').row + 1)
      expect(lane(layout, 'dead').toRow).toBe(node(layout, 'b').row)
    })

    it('does not let a dropped lane deliver: no join edge, no destination, and the station does not wait on it', () => {
      const layout = layoutCenteredBranchMap(
        data({ ...spine(), lines: [line('dead', 'now', 'release', [task('b1'), task('b2')], { status: 'dropped' })] }),
      )
      expect(layout.edges.filter((e) => e.kind === 'join')).toEqual([])
      expect(lane(layout, 'dead')).toMatchObject({ to: null, toRow: node(layout, 'b2').row })
    })

    it('starts a lane on another lane, outside its parent and on its side', () => {
      const layout = layoutCenteredBranchMap(
        data({
          ...spine(),
          lines: [
            line('parent', 'now', 'release', [task('p1'), task('p2'), task('p3')], { side: 'left' }),
            line('child', 'p1', 'p3', [task('c1')]),
          ],
        }),
      )
      expect(layout.issues).toEqual([])
      expect(lane(layout, 'child')).toMatchObject({ side: 'left', column: 1, from: 'p1', to: 'p3' })
      expect(lane(layout, 'child').columnWidth).toBeLessThanOrEqual(lane(layout, 'parent').columnWidth)
      // a line id names its first item when a lane starts there, its last when one ends there
      const byLine = layoutCenteredBranchMap(data({ ...spine(), lines: [line('parent', 'now', 'release', [task('p1'), task('p2')]), line('child', 'parent', 'parent', [task('c1')])] }))
      expect(lane(byLine, 'child')).toMatchObject({ from: 'p1', to: 'p2' })
    })

    describe('sub-workstreams', () => {
      const subs = () =>
        layoutCenteredBranchMap(
          data({
            ...spine(),
            lines: [
              line('parent', 'now', 'release', [head('ph'), task('p1', { status: 'done' }), task('p2'), head('ph2'), task('p3')], { side: 'right' }),
              line('sub', 'ph2', 'release', [head('sh'), task('s1', { status: 'done' }), task('s2')]),
              line('deep', 'sh', 'sub', [head('dh'), task('d1')]),
              line('plain', 'p1', 'p2', [task('q1')]),
            ],
          }),
        )

      it('is a lane that forks from a head on another lane, one column out on its parent’s side', () => {
        const layout = subs()
        expect(layout.issues).toEqual([])
        expect(lane(layout, 'sub')).toMatchObject({ parent: 'ph2', side: 'right', column: 1 })
        expect(lane(layout, 'deep')).toMatchObject({ parent: 'sh', side: 'right', column: 2 })
      })

      it('is not one when the lane forks from a task, Now or the trunk', () => {
        const layout = subs()
        expect(lane(layout, 'parent').parent).toBeNull()
        expect(lane(layout, 'plain').parent).toBeNull()
      })

      it('puts the sub-workstream below its parent’s head, and what it delivers into below it', () => {
        const layout = subs()
        expect(node(layout, 'sh').row).toBeGreaterThan(node(layout, 'ph2').row)
        expect(node(layout, 'dh').row).toBeGreaterThan(node(layout, 'sh').row)
      })

      it('gives each head its own done and total, up to the lane’s next head, and the lanes that fork from it', () => {
        const layout = subs()
        expect(node(layout, 'ph').head).toEqual({ tasks: [1, 2], subs: [] })
        expect(node(layout, 'ph2').head).toEqual({ tasks: [0, 1], subs: ['sub'] })
        expect(node(layout, 'sh').head).toEqual({ tasks: [1, 2], subs: ['deep'] })
        expect(node(layout, 'dh').head?.subs).toEqual([])
        expect(node(layout, 'p1').head).toBeUndefined()
      })

      it('lays the sample with a sub-workstream out with no issues, next to its parent', () => {
        const layout = layoutCenteredBranchMap(branchMapCenteredSubSample)
        expect(layout.issues).toEqual([])
        expect(lane(layout, 'bus')).toMatchObject({ parent: 'ortho-h3', from: 'ortho-h3', to: 'm-grid' })
        expect(lane(layout, 'bus').side).toBe(lane(layout, 'ortho').side)
        expect(lane(layout, 'bus').column).toBe(lane(layout, 'ortho').column + 1)
        expect(node(layout, 'ortho-h3').head).toEqual({ tasks: [0, 1], subs: ['bus'] })
        expect(node(layout, 'bus-h0').head).toEqual({ tasks: [0, 2], subs: [] })
      })
    })

    it('puts what waits below what it waits for, on another lane or the trunk', () => {
      const layout = layoutCenteredBranchMap(
        data({
          ...spine(),
          lines: [line('a', 'now', null, [task('a1'), task('a2'), task('a3')]), line('b', 'now', null, [task('b1', { after: ['a3'], waits: 'a3' })])],
        }),
      )
      expect(node(layout, 'b1').row).toBeGreaterThan(node(layout, 'a3').row)
      expect(layout.edges).toContainEqual({ from: 'a3', to: 'b1', kind: 'wait' })
      expect(node(layout, 'b1').text).toBe('b1  waits for a3')
    })

    it('reads a dependency link as a wait, and ignores a provides link', () => {
      const layout = layoutCenteredBranchMap(
        data({
          ...spine(),
          lines: [line('a', 'now', null, [task('a1'), task('a2')])],
          links: [
            { id: 'd', kind: 'dependency', from: 'a2', to: 'release' },
            { id: 'p', kind: 'provides', from: 'a1', to: 'g' },
          ],
        }),
      )
      expect(layout.edges.filter((e) => e.kind === 'wait')).toEqual([{ from: 'a2', to: 'release', kind: 'wait' }])
      expect(node(layout, 'release').row).toBeGreaterThan(node(layout, 'a2').row)
    })

    it('carries stations on a lane, and keeps the rest on the trunk', () => {
      const layout = layoutCenteredBranchMap(
        data({
          stations: [station('landed', { status: 'done' }), station('on-lane', { kind: 'decision' }), station('release')],
          now: { id: 'now', label: 'Today' },
          lines: [line('l', 'now', 'release', [task('t'), { kind: 'station', id: 'on-lane' }])],
        }),
      )
      expect(layout.trunk).toEqual(['landed', 'now', 'release'])
      expect(node(layout, 'on-lane')).toMatchObject({ kind: 'station', onTrunk: false, lane: 'l' })
      expect(node(layout, 'on-lane').station?.kind).toBe('decision')
      expect(node(layout, 'now').text).toBe('Today')
    })

    it('draws a map with no Now, no lines and no stations', () => {
      expect(layoutCenteredBranchMap(data({ stations: [station('a'), station('b', { after: ['a'] })] })).trunk).toEqual(['a', 'b'])
      const empty = layoutCenteredBranchMap(data({}))
      expect(empty).toMatchObject({ trunk: [], nodes: [], lanes: [], rows: [], issues: [] })
      expect(layoutCenteredBranchMap({ groups: [], stations: [], lines: [] }).group).toBe('')
    })

    it('draws the group asked for, and only its stations and lines', () => {
      const two: BranchMapData = {
        groups: [{ id: 'g', label: 'G' }, { id: 'h', label: 'H' }],
        stations: [station('a'), station('b', { group: 'h' })],
        lines: [line('la', 'a', null, [task('ta')]), line('lb', 'b', null, [task('tb')], { group: 'h' })],
      }
      expect(layoutCenteredBranchMap(two).trunk).toEqual(['a'])
      const h = layoutCenteredBranchMap(two, { group: 'h' })
      expect(h.trunk).toEqual(['b'])
      expect(h.lanes.map((l) => l.id)).toEqual(['lb'])
      expect(layoutCenteredBranchMap(two, { group: 'nope' }).issues.map((i) => i.kind)).toEqual(['dangling-reference'])
    })
  })

  describe('issues, never thrown', () => {
    it('reports duplicate ids and ignores the later one', () => {
      const layout = layoutCenteredBranchMap(
        data({ stations: [station('a'), station('a')], lines: [line('l', null, null, [task('t'), task('t')]), line('l', null, null, [task('x')])] }),
      )
      expect(layout.issues.filter((i) => i.kind === 'duplicate-id').map((i) => i.ids[0]).sort()).toEqual(['a', 'l', 't'])
      expect(layout.nodes.filter((n) => n.kind === 'task')).toHaveLength(1)
    })

    it('reports a dangling from, to and after, and falls back', () => {
      const layout = layoutCenteredBranchMap(
        data({ ...spine(), lines: [line('l', 'nowhere', 'nothing', [task('t', { after: ['ghost'] })])] }),
      )
      expect(layout.issues.map((i) => i.kind)).toEqual(['dangling-reference', 'dangling-reference', 'dangling-reference'])
      expect(lane(layout, 'l')).toMatchObject({ from: 'landed', to: null })
      expect(layout.nodes).toHaveLength(4)
    })

    it('reports a station item that is not a station of the group, and a line that carries nothing', () => {
      const layout = layoutCenteredBranchMap(data({ ...spine(), lines: [line('l', 'now', null, [{ kind: 'station', id: 'ghost' }]), line('m', 'now', null, [])] }))
      expect(layout.issues.map((i) => i.kind)).toEqual(['dangling-reference', 'empty-line', 'empty-line'])
      expect(layout.lanes).toEqual([])
    })

    it('reports a lane that starts or ends on its own item', () => {
      const layout = layoutCenteredBranchMap(data({ ...spine(), lines: [line('l', 't', 't', [task('t')])] }))
      expect(layout.issues.map((i) => i.kind)).toEqual(['cycle', 'cycle'])
      expect(lane(layout, 'l')).toMatchObject({ from: 'landed', to: null })
    })

    it('reports waits that form a cycle, and still places everything', () => {
      const layout = layoutCenteredBranchMap(
        data({ ...spine(), lines: [line('a', 'now', null, [task('x', { after: ['y'] })]), line('b', 'now', null, [task('y', { after: ['x'] })])] }),
      )
      expect(layout.issues.map((i) => i.kind)).toEqual(['cycle'])
      expect(layout.nodes).toHaveLength(5)
    })

    it('reports stations that follow each other, and places them in id order', () => {
      const layout = layoutCenteredBranchMap(data({ stations: [station('b', { after: ['a'] }), station('a', { after: ['b'] })] }))
      expect(layout.issues.map((i) => i.kind)).toEqual(['cycle'])
      expect(layout.trunk).toEqual(['a', 'b'])
    })
  })

  describe('folded history', () => {
    const folded = { ...branchMapCenteredSample, fold: branchMapCenteredFold }
    const layout = layoutCenteredBranchMap(folded)

    it('starts the trunk with a plate, then the first station that stays', () => {
      expect(layout.issues).toEqual([])
      expect(layout.trunk).toEqual(['fold', 'r-0191', 'now', 'r-0190', 'r-0200'])
      expect(node(layout, 'fold')).toMatchObject({ kind: 'fold', onTrunk: true, text: 'History, 11-25 to 12-04', row: 0 })
      expect(layout.fold).toMatchObject({ id: 'fold', label: 'History, 11-25 to 12-04', summary: branchMapCenteredFold.summary })
    })

    it('leaves out the lines that end in the folded part, and forks the rest from the plate', () => {
      expect(layout.fold!.lines).toContain('lane-00')
      expect(layout.fold!.lines).toContain('lane-16') // dropped, forked from the folded part
      expect(layout.lanes.map((l) => l.id)).not.toContain('lane-00')
      expect(layout.lanes.map((l) => l.id)).toEqual(expect.arrayContaining(['lane-21', 'lane-22', 'ortho']))
      const fromPlate = layout.lanes.filter((l) => l.from === 'fold')
      expect(fromPlate.length).toBeGreaterThan(0)
      expect(fromPlate.map((l) => l.id)).toEqual(['lane-21', 'lane-22'])
    })

    it('is much shorter than the whole history, and every edge still points down', () => {
      const whole = layoutCenteredBranchMap(branchMapCenteredSample)
      expect(layout.rows.length).toBeLessThan(whole.rows.length / 2)
      expect(layout.bounds.height).toBeLessThan(whole.bounds.height / 2)
      for (const e of layout.edges) expect(node(layout, e.to).row).toBeGreaterThan(node(layout, e.from).row)
    })

    it('answers a fold that starts below Now, or nowhere, with an issue and the whole history', () => {
      for (const from of ['r-0200', 'nowhere', 'now']) {
        const l = layoutCenteredBranchMap({ ...branchMapCenteredSample, fold: { ...branchMapCenteredFold, from } })
        expect(l.issues.map((i) => i.kind)).toEqual(['dangling-reference'])
        expect(l.fold).toBeUndefined()
        expect(l.trunk).toHaveLength(18)
      }
    })

    it('gives the plate its own id when asked', () => {
      const l = layoutCenteredBranchMap({ ...branchMapCenteredSample, fold: { ...branchMapCenteredFold, id: 'history' } })
      expect(l.trunk[0]).toBe('history')
      expect(l.edges[0]).toEqual({ from: 'history', to: branchMapCenteredFold.from, kind: 'trunk' })
    })
  })
})

describe('the columns layout', () => {
  it('ignores the centered fields: items, side, column, now and fold change nothing', () => {
    const plain = layoutBranchMap(branchMapSample)
    const decorated: BranchMapData = {
      ...branchMapSample,
      lines: branchMapSample.lines.map((l) => ({ ...l, items: [task(`${l.id}-t`)], side: 'left', column: 2 })),
      now: { id: 'now' },
      fold: { label: 'History', from: branchMapSample.stations[0].id },
    }
    // the placed lines echo their input line, which now carries the extra fields; everything else is the same
    const bare = (l: ReturnType<typeof layoutBranchMap>) => ({ ...l, lines: l.lines.map((x) => ({ ...x, line: undefined })) })
    expect(bare(layoutBranchMap(decorated))).toEqual(bare(plain))
  })
})
