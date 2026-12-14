import { describe, it, expect } from 'vitest'
import { drawnGridFor, recordDrawnGrid } from '../orthogonalDrawnGrid'
import type { OrthogonalLayoutResult } from '../orthogonalLayout'

// GraphCanvas passes the last grid back only on a re-run of that run's own output (#606 review).
describe('drawnGridFor', () => {
  const grid = { x: [0, 200], y: [0, 100] }
  const result = {
    positions: new Map([['a', { x: 0, y: 0 }], ['b', { x: 200, y: 100 }]]),
    grid,
  } as unknown as OrthogonalLayoutResult
  const input = [{ id: 'a', x: NaN, y: NaN, width: 48, height: 20 }, { id: 'b', x: NaN, y: NaN, width: 48, height: 20 }]
  const engine = {}
  const record = recordDrawnGrid(engine, input, result)
  const pinned = (over: Partial<Record<'width' | 'height' | 'x', number>> = {}) => [
    { id: 'a', x: over.x ?? 0, y: 0, width: over.width ?? 48, height: over.height ?? 20, pinned: true },
    { id: 'b', x: 200, y: 100, width: 48, height: 20, pinned: true },
  ]

  it('passes the grid back when every node is pinned where the run put it, at the same sizes', () => {
    expect(drawnGridFor(record, engine, pinned())).toBe(grid)
    expect(drawnGridFor(record, engine, pinned({ x: 0.4 }))).toBe(grid)
  })

  it('passes none after a resize: the grid is another cell size\'s', () => {
    expect(drawnGridFor(record, engine, pinned({ width: 62 }))).toBeUndefined()
    expect(drawnGridFor(record, engine, pinned({ height: 24 }))).toBeUndefined()
  })

  it('passes none for a drag, a node added or removed, an unpinned node, another engine or no record', () => {
    expect(drawnGridFor(record, engine, pinned({ x: 140 }))).toBeUndefined()
    expect(drawnGridFor(record, engine, [...pinned(), { id: 'c', x: NaN, y: NaN, width: 48, height: 20, pinned: false }])).toBeUndefined()
    expect(drawnGridFor(record, engine, pinned().slice(0, 1))).toBeUndefined()
    expect(drawnGridFor(record, engine, pinned().map(n => ({ ...n, pinned: n.id !== 'b' })))).toBeUndefined()
    expect(drawnGridFor(record, {}, pinned())).toBeUndefined()
    expect(drawnGridFor(null, engine, pinned())).toBeUndefined()
  })
})
