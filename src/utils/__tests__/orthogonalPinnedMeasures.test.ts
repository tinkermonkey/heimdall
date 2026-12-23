import { describe, it, expect } from 'vitest'
import { node11Drag, pinnedDragOf, pinsMoved } from './helpers/pinnedMeasures'
import {
  addNodes, coldRun, dragChain, hubDropRun, measureDrag, removeNode, scenarioOf, stillRerun,
  type DragMeasures, type FixtureName, type Scenario,
} from './helpers/pinnedScenarios'

/**
 * How far a pinned drag opens the orthogonal layout, and how many pins move (tinkermonkey/heimdall #786): the layout loop's
 * Stage 3 measures (pinned-drag-gap, pinned-drag-gap@hub-drop, pinned-drag-held, pinned-still-held) and #623's pins-moved
 * count, on the loop's own fixtures (fixtures/pinned-measures/README.md). Deterministic arithmetic, no judges. The
 * scenarios are the ones #607, #622 and #623 were filed on.
 *
 * Nothing here is a defect on main except the one it names: those issues' numbers (README, "The issues' numbers and
 * main's") were measured before channel-path routing (#629) and are 0 or near it now. A test holds the bar where main
 * meets it, so a regression fails CI; the one that does not (spec/all, three nodes added) is `it.fails` beside a ceiling
 * at today's number, so the fix flips the first and tightens the second.
 *
 * Each test builds its layouts itself (cached per fixture in helpers/pinnedScenarios.ts); the heaviest, spec/all, takes
 * a few seconds a layout, so the timeout is generous.
 */
const TIMEOUT = 120_000
const GAP_BAR = 1 // pinned-drag-gap: a drag opens no gap wider than a row or column of its own (Austin, 2026-12-14)

/** `pinned-drag-held` as the loop reads it: the violations and the box overlaps; a drag that leaves an edge unrouted is not measurable and fails it. */
const held = (m: DragMeasures) => (m.routed ? m.violations.violations + m.overlaps : NaN)

describe('pinned drag measures: #607, a leaf dragged on the star at the narrow cards', () => {
  // The scenario of the loop's #607 run: the third of four drags on star@narrow, each fed at the last run's output with
  // every node pinned (the fourth, n27 by (222, 236), is left out: the issue's number is the third's).
  const steps = [['n10', 140, 60], ['n144', -414, -193], ['n361', 132, -32]] as const
  const s = scenarioOf('star', 'narrow')
  let chain: DragMeasures[]
  const run = () => (chain ??= dragChain(s, steps))

  // On main's layout n361 lands out along the fan, not between the hub and its fan where #607's drop was; the leaf drop
  // below puts a leaf between them at these cards, which is the geometry #607 is about.
  it('pinned-drag-gap: n361 dragged by (132, -32) opens no gap beyond a row (main 0.00; #607 saw 29.3 pitches, 59.2 on 2026-12-12 main)', { timeout: TIMEOUT }, () => {
    const m = run()[2]
    expect(m.drag.dragged).toBe('n361')
    expect(m.gap.ratio).toBeLessThanOrEqual(GAP_BAR)
  })

  it('pinned-drag-gap: each of the three drags opens no gap beyond a row', { timeout: TIMEOUT }, () => {
    expect(run().map(m => m.gap.ratio <= GAP_BAR)).toEqual([true, true, true])
  })

  it('pinned-drag-held: every pin holds through the three drags, no boxes overlap', { timeout: TIMEOUT }, () => {
    expect(run().map(held)).toEqual([0, 0, 0])
  })

  it('pins moved: no pin but the dragged one moves in n361\'s drag (#607 saw 397 move)', { timeout: TIMEOUT }, () => {
    expect(run()[2].pinsMoved).toBe(0)
  })

  it('pinned-still-held: a still re-run of the last drag moves nothing', { timeout: TIMEOUT }, () => {
    expect(stillRerun(s, run()[2].run)).toEqual([])
  })

  it('pinned-drag-gap: a leaf dropped between the hub and its fan opens no gap beyond a row, holds every pin', { timeout: TIMEOUT }, () => {
    const drag = pinnedDragOf(s.ids, s.edges, 'leaf-drop', coldRun(s))
    expect(drag).not.toBeNull()
    const m = measureDrag(s, drag!)
    expect(m.gap.ratio).toBeLessThanOrEqual(GAP_BAR)
    expect(held(m)).toBe(0)
    expect(stillRerun(s, m.run)).toEqual([])
  })
})

describe('pinned drag measures: #622, the hub dropped (and #607, a leaf dropped) on the loop fixtures', () => {
  // main (c032ece6), px in brackets: spec/all 0.49 (56 px, y), spec/structural/all 0.00, sitemap-500 0.00, star 0.00.
  // #622 saw spec/all 1.40 (160 px) and sitemap-500 1.47 (168 px) at 55aedba.
  const fixtures: FixtureName[] = ['spec-all', 'sitemap-500', 'spec-structural-all', 'star']

  describe.each(fixtures)('%s at the default cards (138 x 30)', name => {
    const s = scenarioOf(name, 'default')

    it('pinned-drag-gap: the 11th node moved by (140, 60) opens no gap beyond a row, holds every pin', { timeout: TIMEOUT }, () => {
      const m = measureDrag(s, node11Drag(s.ids, coldRun(s)))
      expect(m.drag.kind).toBe('node-11')
      expect(m.gap.ratio).toBeLessThanOrEqual(GAP_BAR)
      expect(held(m)).toBe(0)
    })

    it('pinned-drag-gap@hub-drop: dropping the hub opens no gap beyond a row (#622)', { timeout: TIMEOUT }, () => {
      const m = hubDropRun(s)
      expect(m.gap.ratio).toBeLessThanOrEqual(GAP_BAR)
    })

    it('pinned-drag-held: the hub drop holds every pin, no boxes overlap', { timeout: TIMEOUT }, () => {
      const m = hubDropRun(s)
      expect(m.drag.kind).toBe('hub-drop')
      expect(held(m)).toBe(0)
    })

    it('pinned-drag-gap: dropping a leaf between the hub and its fan opens no gap beyond a row, holds every pin (#607)', { timeout: TIMEOUT }, () => {
      const drag = pinnedDragOf(s.ids, s.edges, 'leaf-drop', coldRun(s))
      expect(drag).not.toBeNull()
      const m = measureDrag(s, drag!)
      expect(m.gap.ratio).toBeLessThanOrEqual(GAP_BAR)
      expect(held(m)).toBe(0)
    })

    it('pinned-still-held: a still re-run of the hub drop moves nothing', { timeout: TIMEOUT }, () => {
      expect(stillRerun(s, hubDropRun(s).run)).toEqual([])
    })
  })

  it('the hub is the node #622 drops: spec/all drops api.operation, sitemap-500 drops p141', { timeout: TIMEOUT }, () => {
    expect(hubDropRun(scenarioOf('spec-all', 'default')).drag).toMatchObject({ kind: 'hub-drop', dragged: 'api.operation' })
    expect(hubDropRun(scenarioOf('sitemap-500', 'default')).drag).toMatchObject({ kind: 'hub-drop', dragged: 'p141' })
  })
})

describe('pinned drag measures: #623, pins that move when the node set changes', () => {
  // After the hub drop at the default cards (pinned at its output), one node removed or three added. The count is of the
  // pinned nodes placed more than half a pixel from their pin. main: 0 everywhere but spec/all with three added (10);
  // #623 saw star +3 400, sitemap-500 +3 464, spec/structural/all -1 24, spec/all -1 55.
  const memo = new Map<string, number>()
  const movedBy = (s: Scenario, change: 'remove-1' | 'add-3'): number => {
    const key = `${s.name}@${s.cards}:${change}`
    let n = memo.get(key)
    if (n === undefined) {
      const base = hubDropRun(s).run
      if (change === 'remove-1') {
        const r = removeNode(s, base)
        n = pinsMoved(r.fed, r.run.positions)
      } else {
        const r = addNodes(s, base, 3)
        n = pinsMoved(r.fed, r.run.positions)
      }
      memo.set(key, n)
    }
    return n
  }

  const fixtures: FixtureName[] = ['star', 'sitemap-500', 'spec-structural-all', 'spec-all']
  describe.each(fixtures)('%s', name => {
    const s = scenarioOf(name, 'default')

    it('pins moved: removing one node moves no pin', { timeout: TIMEOUT }, () => {
      expect(movedBy(s, 'remove-1')).toBe(0)
    })

    if (name === 'spec-all') return
    it('pins moved: adding three nodes moves no pin', { timeout: TIMEOUT }, () => {
      expect(movedBy(s, 'add-3')).toBe(0)
    })
  })

  describe('spec-all, three nodes added (known bad: 10 pins move)', () => {
    const s = scenarioOf('spec-all', 'default')

    // The bar is 0 (a pinned re-layout keeps every pin's cell, #444). This fails today; when a fix makes it pass, vitest
    // reports the `it.fails` as failed: delete it, and the ceiling below becomes the 0 bar.
    it.fails('pins moved: adding three nodes moves no pin', { timeout: TIMEOUT }, () => {
      expect(movedBy(s, 'add-3')).toBe(0)
    })

    it('pins moved: adding three nodes moves no more pins than it does today (10)', { timeout: TIMEOUT }, () => {
      expect(movedBy(s, 'add-3')).toBeLessThanOrEqual(10)
    })
  })
})
