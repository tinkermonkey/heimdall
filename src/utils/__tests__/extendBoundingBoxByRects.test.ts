import { describe, expect, it } from 'vitest'
import { extendBoundingBoxByRects } from '../graph'

describe('extendBoundingBoxByRects', () => {
  const bbox = { minX: 0, maxX: 100, minY: 0, maxY: 100 }
  it('grows to take in a centre-anchored rect past the box', () => {
    expect(extendBoundingBoxByRects(bbox, [{ x: 50, y: 50, width: 300, height: 20 }])).toEqual({
      minX: -100, maxX: 200, minY: 0, maxY: 100,
    })
  })
  it('returns the same box for rects inside it or none', () => {
    expect(extendBoundingBoxByRects(bbox, [{ x: 50, y: 50, width: 10, height: 10 }])).toEqual(bbox)
    expect(extendBoundingBoxByRects(bbox, [])).toBe(bbox)
  })
  it('skips non-finite rects', () => {
    expect(extendBoundingBoxByRects(bbox, [{ x: NaN, y: 0, width: 5, height: 5 }])).toBe(bbox)
  })
})
