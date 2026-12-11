// `BranchMapStation.rank` (#531): the order of stations nothing else orders.
import { describe, expect, it } from 'vitest'
import { chooseCenteredFold, layoutCenteredBranchMap, type BranchMapData, type BranchMapStation } from '../branchMap'

const station = (id: string, extra: Partial<BranchMapStation> = {}): BranchMapStation => ({ id, group: 'g', label: id, kind: 'stop', status: 'planned', ...extra })
const data = (stations: BranchMapStation[]): BranchMapData => ({ groups: [{ id: 'g', label: 'G' }], stations, lines: [], now: { id: 'now' } })
const trunk = (d: BranchMapData) => {
  const l = layoutCenteredBranchMap(d)
  expect(l.issues).toEqual([])
  return l.trunk
}

describe('station rank, below Now', () => {
  it('orders open stations by rank, lower first, before id', () => {
    expect(trunk(data([station('a', { rank: 2 }), station('b', { rank: 0 }), station('c', { rank: 1 })]))).toEqual(['now', 'b', 'c', 'a'])
  })

  it('puts unranked stations after the ranked ones, by id, and breaks equal ranks by id', () => {
    const d = data([station('a'), station('z', { rank: 5 }), station('c', { rank: 5 }), station('b')])
    expect(trunk(d)).toEqual(['now', 'c', 'z', 'a', 'b'])
  })

  it('is the id order when nothing has a rank, as before', () => {
    expect(trunk(data([station('b'), station('a'), station('c')]))).toEqual(['now', 'a', 'b', 'c'])
  })

  it('does not depend on the input order', () => {
    const stations = [station('a', { rank: 2 }), station('b', { rank: 0 }), station('c', { rank: 1 }), station('d')]
    expect(trunk(data([...stations].reverse()))).toEqual(trunk(data(stations)))
  })

  it('lets a dependency win over rank', () => {
    const d = data([station('a', { rank: 0, after: ['b'] }), station('b', { rank: 9 })])
    expect(trunk(d)).toEqual(['now', 'b', 'a'])
  })

  it('ranks a station among the ones a dependency leaves free', () => {
    const d = data([station('a', { rank: 3 }), station('b', { rank: 1 }), station('c', { rank: 0, after: ['a'] })])
    expect(trunk(d)).toEqual(['now', 'b', 'a', 'c'])
  })

  it('treats a NaN rank as none', () => {
    expect(trunk(data([station('a', { rank: NaN }), station('b', { rank: 1 })]))).toEqual(['now', 'b', 'a'])
  })
})

describe('station rank, above Now', () => {
  const done = (id: string, extra: Partial<BranchMapStation> = {}) => station(id, { status: 'done', ...extra })

  it('breaks a tie between landed stations of one date by rank, then id; the date still comes first', () => {
    const d = data([done('a', { date: '2026-02-01', rank: 1 }), done('b', { date: '2026-02-01', rank: 0 }), done('c', { date: '2026-01-01', rank: 9 }), done('d', { date: '2026-02-01' })])
    expect(trunk(d)).toEqual(['c', 'b', 'a', 'd', 'now'])
  })

  it('keeps the fold pass in step with the layout', () => {
    const d = data([done('a', { date: '2026-02-01', rank: 1 }), done('b', { date: '2026-02-01', rank: 0 })])
    // the last landed station, in layout order, stays visible
    expect(chooseCenteredFold(d)?.from).toBe('a')
    expect(trunk(d)).toEqual(['b', 'a', 'now'])
  })
})
