import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ENGINES, FIXTURES, budgetFor, entryOf, isOver, median, pinnedBudgetFor, selectSuite, timeRuns } from './suite.mjs'

describe('budgets (the loop\'s Stage 3)', () => {
  it('gives 1 s up to 250 nodes and 3 s above', () => {
    expect(budgetFor(1)).toBe(1000)
    expect(budgetFor(250)).toBe(1000)
    expect(budgetFor(251)).toBe(3000)
  })
  it('lets a pinned re-layout cost 1.25 x the cold median plus 25 ms', () => {
    expect(pinnedBudgetFor(1000)).toBe(1275)
    expect(pinnedBudgetFor(0)).toBe(25)
  })
  it('is over for a median past the budget or not a number, and not at it', () => {
    expect(isOver(1000, 1000)).toBe(false)
    expect(isOver(1000.1, 1000)).toBe(true)
    expect(isOver(NaN, 1000)).toBe(true)
  })
})

describe('median', () => {
  it('is the middle of three, and the lower of two', () => {
    expect(median([5, 1, 3])).toBe(3)
    expect(median([4, 2])).toBe(2)
    expect(median([7])).toBe(7)
  })
})

describe('timeRuns', () => {
  const run = (...ms) => {
    let i = 0
    return () => ({ ms: ms[i++], result: `run ${i}` })
  }
  it('takes the median of three runs and keeps the first run\'s result', () => {
    const t = timeRuns(run(30, 10, 20), 100)
    expect(t.runsMs).toEqual([30, 10, 20])
    expect(t.medianMs).toBe(20)
    expect(t.first).toBe('run 1')
    expect(t.early).toBe(false)
  })
  it('stops after one run that is past 3x the budget, since the verdict cannot change', () => {
    const t = timeRuns(run(301, 1, 1), 100)
    expect(t.runsMs).toEqual([301])
    expect(t.early).toBe(true)
  })
  it('keeps timing a run just under 3x the budget', () => {
    expect(timeRuns(run(299, 1, 1), 100).runsMs).toHaveLength(3)
  })
  it('takes fewer runs when asked', () => {
    expect(timeRuns(run(5, 6, 7), 100, 1)).toMatchObject({ runsMs: [5], early: false })
  })
})

describe('selectSuite', () => {
  it('lists every engine\'s fixtures in order, with galaxy\'s own budgets', () => {
    const all = selectSuite()
    expect(new Set(all.map(j => j.engine))).toEqual(new Set(Object.keys(ENGINES)))
    expect(all.find(j => j.engine === 'galaxy' && j.fixture === 'galaxy-scaling/long-chain-3000').budgetMs).toBe(2000)
    expect(all.find(j => j.engine === 'orthogonal' && j.fixture === 'spec/all').budgetMs).toBeUndefined()
  })
  it('narrows by engine and by part of a fixture name', () => {
    expect(selectSuite({ engines: ['orthogonal'], fixtures: ['sitemap'] }).map(j => j.fixture)).toEqual(['page-map-scaling/sitemap-150', 'page-map-scaling/sitemap-500'])
  })
  it('refuses an unknown engine and a filter that leaves nothing', () => {
    expect(() => selectSuite({ engines: ['nope'] })).toThrow(/unknown engine "nope"/)
    expect(() => selectSuite({ engines: ['galaxy'], fixtures: ['sitemap'] })).toThrow(/no fixture matches/)
  })
})

describe('the fixtures', () => {
  const named = Object.entries(ENGINES).flatMap(([engine, def]) => def.fixtures.map(f => [engine, entryOf(f).fixture]))
  it.each(named)('%s: %s is a fixture', (_engine, name) => {
    expect(FIXTURES[name], `${name} has no path`).toBeTruthy()
  })
  it.each(Object.entries(FIXTURES))('%s is a graph whose edges join its nodes', (_name, file) => {
    const f = JSON.parse(fs.readFileSync(file, 'utf8'))
    const ids = new Set(f.nodes)
    expect(ids.size).toBe(f.nodes.length)
    for (const [source, target] of f.edges) {
      expect(ids.has(source), `${source} is not a node`).toBe(true)
      expect(ids.has(target), `${target} is not a node`).toBe(true)
    }
    for (const p of f.pages ?? []) expect(ids.has(p)).toBe(true)
  })
})
