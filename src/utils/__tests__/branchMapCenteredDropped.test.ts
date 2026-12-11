// Dropped work (#530): counting it, leaving it out, and the centered layout of what is left.
import { describe, expect, it } from 'vitest'
import {
  countDroppedWork,
  layoutCenteredBranchMap,
  routeCenteredBranchMap,
  withoutDroppedWork,
  type BranchMapData,
  type BranchMapLine,
  type BranchMapLineItem,
  type BranchMapStation,
} from '../branchMap'

const station = (id: string, extra: Partial<BranchMapStation> = {}): BranchMapStation => ({ id, group: 'g', label: id, kind: 'stop', status: 'planned', ...extra })
const task = (id: string, extra: Partial<Extract<BranchMapLineItem, { kind: 'task' }>> = {}): BranchMapLineItem => ({ kind: 'task', id, label: id, status: 'open', ...extra })
const head = (id: string): BranchMapLineItem => ({ kind: 'head', id, label: id, status: 'active' })
const line = (id: string, from: string | null, to: string | null, items: BranchMapLineItem[], extra: Partial<BranchMapLine> = {}): BranchMapLine => ({
  id, group: 'g', label: id, from, to, status: 'active', items, side: 'right', ...extra,
})

const DATA: BranchMapData = {
  groups: [{ id: 'g', label: 'G' }],
  stations: [
    station('landed', { status: 'done', date: '2026-01-01' }),
    station('next', { after: ['gone', 'landed'] }),
    station('gone', { status: 'dropped' }),
    station('later', { after: ['gone'] }),
  ],
  lines: [
    line('live', 'now', 'next', [head('live#h'), task('live#1', { after: ['dead#1', 'gone'] }), task('live#2')]),
    line('dead', 'now', 'gone', [head('dead#h'), task('dead#1'), task('dead#2')], { status: 'dropped' }),
    line('fromGone', 'gone', 'gone', [head('fromGone#h'), task('fromGone#1')]),
    line('fromDeadHead', 'dead#h', 'dead', [head('fromDeadHead#h'), task('fromDeadHead#1')]),
  ],
  links: [
    { id: 'l1', kind: 'dependency', from: 'gone', to: 'later' },
    { id: 'l2', kind: 'dependency', from: 'landed', to: 'next' },
  ],
  now: { id: 'now' },
}

describe('countDroppedWork', () => {
  it('counts dropped lines and dropped stations', () => {
    expect(countDroppedWork(DATA)).toBe(2)
  })
  it('counts the stations a dropped line carries', () => {
    const d: BranchMapData = { ...DATA, stations: [...DATA.stations, station('carried')], lines: [line('dead', 'now', null, [head('h'), { kind: 'station', id: 'carried' }], { status: 'dropped' })] }
    expect(countDroppedWork(d)).toBe(3)
  })
  it('is 0 with none, and reads only the drawn group', () => {
    expect(countDroppedWork({ groups: [{ id: 'g', label: 'G' }], stations: [station('a')], lines: [] })).toBe(0)
    const two: BranchMapData = { ...DATA, groups: [{ id: 'h', label: 'H' }, ...DATA.groups] }
    expect(countDroppedWork(two)).toBe(0)
    expect(countDroppedWork(two, { group: 'g' })).toBe(2)
  })
})

describe('withoutDroppedWork', () => {
  const out = withoutDroppedWork(DATA)

  it('returns data with nothing dropped as it is', () => {
    const d = { groups: DATA.groups, stations: [station('a')], lines: [] }
    expect(withoutDroppedWork(d)).toBe(d)
  })

  it('leaves out dropped lines and stations, and the items of those lines', () => {
    expect(out.stations.map((s) => s.id)).toEqual(['landed', 'next', 'later'])
    expect(out.lines.map((l) => l.id)).toEqual(['live', 'fromGone', 'fromDeadHead'])
  })

  it('removes waits on what is gone, and the key when none is left', () => {
    expect(out.stations.find((s) => s.id === 'next')!.after).toEqual(['landed'])
    expect('after' in out.stations.find((s) => s.id === 'later')!).toBe(false)
    const t = out.lines[0].items!.find((i) => i.id === 'live#1') as Extract<BranchMapLineItem, { kind: 'task' }>
    expect('after' in t).toBe(false)
    expect(out.links!.map((l) => l.id)).toEqual(['l2'])
  })

  it('forks a line that started on hidden work from Now, and leaves open one that ended there', () => {
    const byId = Object.fromEntries(out.lines.map((l) => [l.id, l]))
    expect(byId.fromGone).toMatchObject({ from: 'now', to: null })
    expect(byId.fromDeadHead).toMatchObject({ from: 'now', to: null })
    expect(byId.live).toMatchObject({ from: 'now', to: 'next' })
  })

  it('forks from the start of the trunk when there is no Now', () => {
    const { now: _now, ...noNow } = DATA
    expect(withoutDroppedWork(noNow).lines.find((l) => l.id === 'fromGone')!.from).toBeNull()
  })

  it('drops a fold that starts at a hidden station, and keeps one that does not', () => {
    expect(withoutDroppedWork({ ...DATA, fold: { label: 'H', from: 'gone' } }).fold).toBeUndefined()
    expect(withoutDroppedWork({ ...DATA, fold: { label: 'H', from: 'landed' } }).fold).toEqual({ label: 'H', from: 'landed' })
  })

  it('lays out with no issues, where the full data reports none either, and without the dropped nodes', () => {
    const shown = layoutCenteredBranchMap(out)
    expect(shown.issues).toEqual([])
    const ids = shown.nodes.map((n) => n.id)
    for (const gone of ['gone', 'dead#h', 'dead#1', 'dead#2']) expect(ids).not.toContain(gone)
    expect(shown.lanes.map((l) => l.id).sort()).toEqual(['fromDeadHead', 'fromGone', 'live'])
    expect(layoutCenteredBranchMap(DATA).nodes.map((n) => n.id)).toContain('dead#1')
  })

  it('leaves the dropped lines’ tasks out of the weights', () => {
    const heavy: BranchMapData = {
      groups: DATA.groups,
      stations: [station('landed', { status: 'done', date: '2026-01-01' }), station('next')],
      lines: [
        line('live', 'now', 'next', [head('live#h'), task('live#1')]),
        line('dead', 'now', null, [head('dead#h'), ...[1, 2, 3, 4, 5, 6].map((i) => task(`dead#${i}`))], { status: 'dropped' }),
      ],
      now: { id: 'now' },
    }
    const weights = (d: BranchMapData) => routeCenteredBranchMap(layoutCenteredBranchMap(d), { width: 'tasks' }).weights
    expect(weights(heavy).maxWeight).toBe(6)
    expect(weights(withoutDroppedWork(heavy)).maxWeight).toBe(1)
  })
})
