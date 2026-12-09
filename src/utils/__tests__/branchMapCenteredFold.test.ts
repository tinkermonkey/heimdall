import { describe, expect, it } from 'vitest'
import {
  chooseCenteredFold,
  foldCenteredHistory,
  layoutCenteredBranchMap,
  type BranchMapData,
  type BranchMapLine,
  type BranchMapLineItem,
  type BranchMapStation,
} from '../branchMap'
import { branchMapCenteredSample } from '../../test-pages/fixtures/branchMapCenteredSample'

const station = (id: string, extra: Partial<BranchMapStation> = {}): BranchMapStation => ({ id, group: 'g', label: id, kind: 'stop', status: 'planned', ...extra })
const landed = (id: string, date: string, extra: Partial<BranchMapStation> = {}) => station(id, { status: 'done', date, ...extra })
const task = (id: string): BranchMapLineItem => ({ kind: 'task', id, label: id, status: 'done' })
const line = (id: string, from: string | null, to: string | null, items: BranchMapLineItem[], extra: Partial<BranchMapLine> = {}): BranchMapLine => ({
  id,
  group: 'g',
  label: id,
  from,
  to,
  status: 'done',
  items,
  ...extra,
})
const data = (parts: Partial<BranchMapData>): BranchMapData => ({ groups: [{ id: 'g', label: 'G' }], stations: [], lines: [], now: { id: 'now' }, ...parts })

/** Three landed stations, a line inside the history, a line that rejoins at the last one, a running one. */
const history = (): BranchMapData =>
  data({
    stations: [
      landed('a', '2026-01-01', { kind: 'decision' }),
      landed('b', '2026-01-09'),
      landed('c', '2026-02-03'),
      station('next', { after: ['c'] }),
      landed('inner', '2026-01-05', { kind: 'decision' }),
    ],
    lines: [
      line('inside', 'a', 'b', [{ kind: 'station', id: 'inner' }, task('t1'), task('t2')]),
      line('across', 'b', 'c', [task('t3')]),
      line('running', 'a', null, [task('t4'), task('t5')], { status: 'active' }),
      line('dropped', 'b', null, [task('t6')], { status: 'dropped' }),
    ],
  })

describe('chooseCenteredFold', () => {
  it('folds everything before the last landed station, and keeps that station', () => {
    const fold = chooseCenteredFold(history())!
    expect(fold.from).toBe('c')
    expect(fold.label).toBe('History, 01-01 to 01-09')
  })

  it('counts what the plate hides: trunk and lane stations, the lines left out, their tasks', () => {
    // folded: trunk a (decision), b (stop); on a folded lane: inner (decision).
    // hidden lines: inside (ends in b), dropped (dropped from b). `across` rejoins at c, `running` is open.
    expect(chooseCenteredFold(history())!.summary).toEqual({ stops: 1, decisions: 2, lines: 2, tasks: 3 })
  })

  it('answers the same for the same data in any order', () => {
    const d = history()
    const shuffled = { ...d, stations: [...d.stations].reverse(), lines: [...d.lines].reverse() }
    expect(chooseCenteredFold(shuffled)).toEqual(chooseCenteredFold(d))
  })

  it('picks the last station in trunk order, which honours what a station follows, not only dates', () => {
    const d = data({ stations: [landed('x', '2026-03-01', { after: ['y'] }), landed('y', '2026-03-01', { after: ['z'] }), landed('z', '2026-03-01')] })
    expect(chooseCenteredFold(d)!.from).toBe('x')
    // same dates, so ids would give z last without `after`
    expect(chooseCenteredFold({ ...d, stations: d.stations.map((s) => ({ ...s, after: undefined })) })!.from).toBe('z')
  })

  it('has nothing to fold with fewer than two landed trunk stations above Now', () => {
    expect(chooseCenteredFold(data({ stations: [landed('a', '2026-01-01'), station('b')] }))).toBeUndefined()
    expect(chooseCenteredFold(data({ stations: [station('b')] }))).toBeUndefined()
    // a landed station a line carries is not on the trunk
    const carried = data({
      stations: [landed('a', '2026-01-01'), landed('b', '2026-01-02')],
      lines: [line('l', null, null, [{ kind: 'station', id: 'b' }], { status: 'active' })],
    })
    expect(chooseCenteredFold(carried)).toBeUndefined()
    expect(chooseCenteredFold({ groups: [], stations: [], lines: [] })).toBeUndefined()
  })

  it('writes the date range for one date, dates in one year and dates across years', () => {
    const base = (a: string, b: string) => data({ stations: [landed('a', a), landed('b', b), landed('c', '2027-06-01')] })
    expect(chooseCenteredFold(base('2026-01-01', '2026-01-01'))!.label).toBe('History, 01-01')
    expect(chooseCenteredFold(base('2026-12-30', '2027-01-02'))!.label).toBe('History, 2026-12-30 to 2027-01-02')
    expect(chooseCenteredFold(data({ stations: [landed('a', '2026-01-01', { date: undefined }), landed('b', '2026-02-01'), landed('c', '2026-03-01')] }))!.label).toBe('History, 02-01')
    expect(chooseCenteredFold(data({ stations: [{ ...landed('a', ''), date: undefined }, landed('b', '2026-02-01')] }))!.label).toBe('History')
  })

  it('folds the group asked for, and names the plate when asked', () => {
    const d: BranchMapData = {
      ...history(),
      groups: [{ id: 'other', label: 'O' }, { id: 'g', label: 'G' }],
      stations: [...history().stations, { ...landed('o1', '2026-01-01'), group: 'other' }],
    }
    expect(chooseCenteredFold(d)).toBeUndefined() // the first group has one station
    expect(chooseCenteredFold(d, { group: 'g', id: 'history' })).toMatchObject({ id: 'history', from: 'c' })
  })

  it('on Heimdall\'s own project folds before the last landed release', () => {
    const fold = chooseCenteredFold(branchMapCenteredSample)!
    expect(fold).toMatchObject({ from: 'r-0191', label: 'History, 11-25 to 12-04' })
    // 25 workstreams and 49 tasks: what is not folded is 2 lines and 17 + 2 tasks.
    expect(fold.summary).toEqual({ stops: 9, decisions: 5, lines: 21, tasks: 30 })
  })
})

describe('foldCenteredHistory', () => {
  it('sets the fold, and leaves the rest of the data alone', () => {
    const d = history()
    const folded = foldCenteredHistory(d)
    expect(folded.fold).toEqual(chooseCenteredFold(d))
    expect({ ...folded, fold: undefined }).toEqual({ ...d, fold: undefined })
    expect(d.fold).toBeUndefined()
  })

  it('returns data as it is when a fold was chosen already or there is nothing to fold', () => {
    const chosen = { ...history(), fold: { label: 'Mine', from: 'b' } }
    expect(foldCenteredHistory(chosen)).toBe(chosen)
    const small = data({ stations: [station('b')] })
    expect(foldCenteredHistory(small)).toBe(small)
  })

  it('makes a layout the layout accepts: the trunk starts at the plate, then the last landed station', () => {
    const layout = layoutCenteredBranchMap(foldCenteredHistory(history()))
    expect(layout.issues).toEqual([])
    expect(layout.trunk).toEqual(['fold', 'c', 'now', 'next'])
    expect(layout.fold).toMatchObject({ label: 'History, 01-01 to 01-09', lines: ['dropped', 'inside'] })
    expect(layout.fold!.lines).toHaveLength(chooseCenteredFold(history())!.summary!.lines!)
  })

  it('redraws a running line that began in the history as starting from the plate, and drops the lines inside it', () => {
    const layout = layoutCenteredBranchMap(foldCenteredHistory(history()))
    const ids = layout.lanes.map((l) => l.id).sort()
    expect(ids).toEqual(['across', 'running'])
    expect(layout.lanes.find((l) => l.id === 'running')!.from).toBe('fold')
    expect(layout.lanes.find((l) => l.id === 'across')!.from).toBe('fold')
    expect(layout.nodes.some((n) => ['t1', 't2', 'inner', 't6'].includes(n.id))).toBe(false)
  })

  it('forks a line from the plate when it forked from something on a line the fold left out', () => {
    const d = history()
    d.lines = [...d.lines, line('child', 't1', null, [task('t7')], { status: 'active' }), line('onhead', 'inside', null, [task('t8')], { status: 'active' })]
    const layout = layoutCenteredBranchMap(foldCenteredHistory(d))
    expect(layout.issues).toEqual([])
    expect(layout.lanes.find((l) => l.id === 'child')!.from).toBe('fold')
    expect(layout.lanes.find((l) => l.id === 'onhead')!.from).toBe('fold')
  })

  it('shows all history when the pass is left out', () => {
    const layout = layoutCenteredBranchMap(history())
    expect(layout.fold).toBeUndefined()
    expect(layout.trunk).toEqual(['a', 'b', 'c', 'now', 'next'])
    expect(layout.lanes).toHaveLength(4)
  })
})
