import { describe, it, expect } from 'vitest'
import type { Point } from '../graph'
import {
  boxOverlaps, heldPinOf, pinAt, pinnedDragOf, pinnedDragViolations, pinnedGapGrowth, pinsMoved, stillMoved,
  type Placement,
} from './helpers/pinnedMeasures'
import { coldRun, scenarioOf } from './helpers/pinnedScenarios'

/**
 * The pinned measures (helpers/pinnedMeasures.ts) on geometry built by hand, so each reads what it says it reads. The
 * scenarios that run them on the loop's fixtures are in orthogonalPinnedMeasures.test.ts.
 */
const place = (cell: { w: number; h: number }, entries: Record<string, [number, number]>): Placement =>
  ({ cell, positions: new Map(Object.entries(entries).map(([id, [x, y]]) => [id, { x, y } as Point])) })

const CELL = { w: 222, h: 114 }
/** Three rows of two nodes, a node dragged off to the side. */
const GRID = { a: [0, 0], b: [222, 0], c: [0, 114], d: [222, 114], e: [0, 228], f: [222, 228], z: [600, 600] } satisfies Record<string, [number, number]>
const before = place(CELL, GRID)
/** `before` with the bottom row pushed down by `dy`, the dragged node dropped at (700, 700). */
const pushed = (dy: number) => place(CELL, { ...GRID, e: [0, 228 + dy], f: [222, 228 + dy], z: [700, 700] })

describe('pinnedGapGrowth (pinned-drag-gap)', () => {
  it('reads a row pushed 88 px on a 114 px pitch as 88 / 114 of a row', () => {
    const g = pinnedGapGrowth(before, pushed(88), 'z', 'a')
    expect(g.px).toBe(88)
    expect(g.axis).toBe('y')
    expect(g.ratio).toBeCloseTo(88 / 114, 10)
  })

  it('reads a drag that opens nothing as 0', () => {
    const g = pinnedGapGrowth(before, pushed(0), 'z', 'a')
    expect(g).toEqual({ ratio: 0, px: 0, axis: null })
  })

  it('reads a gap wider than the bar (one pitch) as more than 1', () => {
    expect(pinnedGapGrowth(before, pushed(240), 'z', 'a').ratio).toBeGreaterThan(1)
  })

  it('measures columns against the column pitch, not the row pitch', () => {
    const wide = place(CELL, { ...GRID, b: [222 + 111, 0], d: [222 + 111, 114], f: [222 + 111, 228], z: [700, 700] })
    const g = pinnedGapGrowth(before, wide, 'z', 'a')
    expect(g.axis).toBe('x')
    expect(g.ratio).toBeCloseTo(111 / 222, 10)
  })

  it('does not count a gap that opened between lines a node left (that node changed cell, not the gap)', () => {
    // f jumps to the first row's line: row three keeps only e, so the gaps beside it are not clean.
    const g = pinnedGapGrowth(before, place(CELL, { ...GRID, e: [0, 600], f: [222, 0], z: [700, 700] }), 'z', 'a')
    expect(g.ratio).toBe(0)
  })
})

describe('pinnedDragViolations (pinned-drag-held)', () => {
  it('passes a drag that moved only the dragged node and pushed a row away from the held pin', () => {
    const v = pinnedDragViolations(before, pushed(88), 'z', 'a')
    expect(v).toMatchObject({ violations: 0, lost: 0, changedCells: 0, toward: 0 })
  })

  it('counts a dropped node as lost', () => {
    const after = place(CELL, { a: [0, 0], b: [222, 0], c: [0, 114], d: [222, 114], e: [0, 228], z: [700, 700] })
    expect(pinnedDragViolations(before, after, 'z', 'a')).toMatchObject({ lost: 1, violations: 1 })
  })

  it('counts the pins of a column pulled back toward the held pin, though the column kept its cell', () => {
    const v = pinnedDragViolations(before, place(CELL, { ...GRID, b: [200, 0], d: [200, 114], f: [200, 228], z: [700, 700] }), 'z', 'a')
    expect(v).toMatchObject({ toward: 3, changedCells: 0, violations: 3 })
  })

  it('allows one node to change cell (the one the drop landed on) and counts the second', () => {
    // b lands on d's row and d on b's: two nodes swapped rows.
    const one = pinnedDragViolations(before, place(CELL, { ...GRID, b: [222, 114], d: [222, 0], z: [700, 700] }), 'z', 'a')
    expect(one.changedCells).toBeGreaterThanOrEqual(1)
    const two = pinnedDragViolations(before, place(CELL, { ...GRID, b: [444, 0], c: [0, 342], z: [700, 700] }), 'z', 'a')
    expect(two.changedCells).toBeGreaterThanOrEqual(2)
    expect(two.violations).toBeGreaterThanOrEqual(1)
  })

  it('counts every node that moved when the held pin itself moved (the drawing slid)', () => {
    const slid = place(CELL, Object.fromEntries(Object.entries(GRID).map(([id, [x, y]]) => [id, [x + 300, y]])) as Record<string, [number, number]>)
    const v = pinnedDragViolations(before, slid, 'z', 'a')
    expect(v.heldPinMoved).toBe(true)
    expect(v.violations).toBe(6)
  })
})

describe('heldPinOf', () => {
  it('is the smallest id other than the dragged node, whatever the order of the nodes', () => {
    expect(heldPinOf(['c', 'a', 'b'], 'x')).toBe('a')
    expect(heldPinOf(['c', 'a', 'b'], 'a')).toBe('b')
    expect(heldPinOf(['a'], 'a')).toBeUndefined()
  })
})

describe('stillMoved (pinned-still-held)', () => {
  const at = (x: number, y = 0) => new Map<string, Point>([['n', { x, y }]])
  it('reads half a pixel as still and anything beyond as moved', () => {
    expect(stillMoved(at(0), at(0.5))).toEqual([])
    expect(stillMoved(at(0), at(0, -0.5))).toEqual([])
    expect(stillMoved(at(0), at(0.6))).toEqual(['n'])
    expect(stillMoved(at(0), at(0, 0.6))).toEqual(['n'])
  })
  it('counts a node the re-run dropped as moved', () => {
    expect(stillMoved(at(0), new Map())).toEqual(['n'])
  })
})

describe('pinsMoved', () => {
  const node = (id: string, x: number, y: number, pinned = true) => ({ id, x, y, width: 10, height: 10, pinned })
  it('counts the pinned nodes the result placed more than half a pixel away, and ones it dropped', () => {
    const positions = new Map<string, Point>([['a', { x: 0, y: 0 }], ['b', { x: 10.4, y: 0 }], ['c', { x: 0, y: 3 }]])
    expect(pinsMoved([node('a', 0, 0), node('b', 10, 0), node('c', 0, 0), node('d', 0, 0)], positions)).toBe(2)
  })
  it('does not count an unpinned node, wherever it landed', () => {
    expect(pinsMoved([node('a', 0, 0, false)], new Map([['a', { x: 99, y: 99 }]]))).toBe(0)
  })
})

describe('boxOverlaps', () => {
  const nodes = [{ id: 'a', width: 100, height: 20 }, { id: 'b', width: 100, height: 20 }]
  const at = (bx: number, by: number) => new Map<string, Point>([['a', { x: 0, y: 0 }], ['b', { x: bx, y: by }]])
  it('counts boxes that share area, not boxes that touch', () => {
    expect(boxOverlaps(nodes, at(99, 0))).toBe(1)
    expect(boxOverlaps(nodes, at(100, 0))).toBe(0)
    expect(boxOverlaps(nodes, at(0, 20))).toBe(0)
  })
})

describe('pinnedDragOf', () => {
  // A hub with three leaves in a row below it.
  const ids = ['hub', 'l1', 'l2', 'l3']
  const edges = ids.slice(1).map(id => ({ source: 'hub', target: id }))
  const star = place({ w: 200, h: 100 }, { hub: [0, 0], l1: [0, 100], l2: [200, 100], l3: [400, 100] })

  it('drops the hub into the bottom row, half a column right of the lowest, leftmost leaf', () => {
    expect(pinnedDragOf(ids, edges, 'hub-drop', star)).toEqual({ kind: 'hub-drop', dragged: 'hub', to: { x: 100, y: 100 } })
  })
  it('drops the hub\'s lowest-degree neighbour half a column right of the hub, between the hub and its row', () => {
    expect(pinnedDragOf(ids, edges, 'leaf-drop', star)).toEqual({ kind: 'leaf-drop', dragged: 'l1', to: { x: 100, y: 50 } })
  })
  it('finds no drag in a graph without a hub', () => {
    const pair = place({ w: 200, h: 100 }, { a: [0, 0], b: [200, 0] })
    expect(pinnedDragOf(['a', 'b'], [{ source: 'a', target: 'b' }], 'hub-drop', pair)).toBeNull()
    expect(pinnedDragOf(['a', 'b'], [{ source: 'a', target: 'b' }], 'leaf-drop', pair)).toBeNull()
  })
})

describe('pinAt', () => {
  it('pins every placed node at its position and moves the dragged one to the drop', () => {
    const nodes = [{ id: 'a', x: 0, y: 0, width: 1, height: 1 }, { id: 'b', x: 0, y: 0, width: 1, height: 1 }, { id: 'c', x: 5, y: 5, width: 1, height: 1 }]
    const positions = new Map<string, Point>([['a', { x: 10, y: 20 }], ['b', { x: 30, y: 40 }]])
    const pinned = pinAt(nodes, positions, { dragged: 'b', to: { x: 99, y: 98 } })
    expect(pinned[0]).toMatchObject({ x: 10, y: 20, pinned: true })
    expect(pinned[1]).toMatchObject({ x: 99, y: 98, pinned: true })
    expect(pinned[2]).toEqual(nodes[2])
  })
})

describe('the gap measure on a real layout', () => {
  it('reads the star at the narrow cards (the #607 graph) with its bottom row pushed five rows down as 5 pitches', { timeout: 60_000 }, () => {
    const s = scenarioOf('star', 'narrow')
    const cold = coldRun(s)
    const ys = [...new Set([...cold.positions.values()].map(p => p.y))].sort((a, b) => a - b)
    const last = ys[ys.length - 1]
    const dragged = s.ids[1]
    const after: Placement = {
      cell: cold.cell,
      positions: new Map([...cold.positions].map(([id, p]) => [id, p.y === last && id !== dragged ? { x: p.x, y: p.y + 5 * cold.cell.h } : p])),
    }
    const g = pinnedGapGrowth(cold, after, dragged, heldPinOf(s.ids, dragged)!)
    expect(g.axis).toBe('y')
    expect(g.ratio).toBeCloseTo(5, 10)
  })
})
