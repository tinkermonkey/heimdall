import { describe, expect, it } from 'vitest'
import { fmtMs, formatRow, formatTable, summarize } from './report.mjs'

const row = (over = {}) => ({ engine: 'orthogonal', fixture: 'spec/all', nodes: 192, edges: 1393, measure: 'cold', medianMs: 2310.4, runsMs: [2300, 2310, 2400], budgetMs: 1000, over: true, ...over })

describe('fmtMs', () => {
  it('reads milliseconds under a second and seconds above', () => {
    expect(fmtMs(13.94)).toBe('13.9 ms')
    expect(fmtMs(922.4)).toBe('922 ms')
    expect(fmtMs(2310.4)).toBe('2.31 s')
    expect(fmtMs(NaN)).toBe('n/a')
  })
})

describe('formatRow', () => {
  it('says the run count and marks a median past its budget OVER', () => {
    expect(formatRow(row())).toEqual(['orthogonal', 'spec/all', '192', '1393', 'cold', '2.31 s', '3', '1.00 s', 'OVER'])
  })
  it('says when a run stood alone for being past 3x its budget', () => {
    expect(formatRow(row({ runsMs: [19000], early: true }))[6]).toBe('1 (> 3x budget)')
  })
  it('shows a stopped measurement as at least its time, and a pinned budget as a ceiling', () => {
    expect(formatRow(row({ lowerBound: true, medianMs: 2000 }))[5]).toBe('>= 2.00 s')
    expect(formatRow(row({ measure: 'pinned hub-drop', budgetMs: 1300, over: false }))).toEqual(expect.arrayContaining(['<= 1.30 s', 'ok']))
  })
})

describe('formatTable and summarize', () => {
  const rows = [row(), row({ fixture: 'star', measure: 'cold @narrow', over: false }), row({ engine: 'organic', over: true })]
  it('is a markdown table with a row each', () => {
    const lines = formatTable(rows).split('\n')
    expect(lines).toHaveLength(2 + rows.length)
    expect(lines[0]).toMatch(/^\| Engine \| Fixture \|/)
  })
  it('counts the measurements over budget and names their fixtures once', () => {
    expect(summarize(rows)).toEqual({ total: 3, over: 2, overFixtures: ['orthogonal spec/all', 'organic spec/all'] })
  })
})
