import { describe, it, expect } from 'vitest'
import { polylineToRoutedEdge } from './channelRouter'

describe('polylineToRoutedEdge', () => {
  it('anchors the label on the longest straight segment, never on a bend corner', () => {
    // An L: a short 20 px stub, then a 200 px run.
    const r = polylineToRoutedEdge([{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 200, y: 20 }])!
    expect(r.labelAnchors![0]).toEqual({ x: 100, y: 20 })
    expect(r.mid).toEqual({ x: 100, y: 20 })
    expect(r.labelAnchors!.slice(1, 3)).toEqual([{ x: 60, y: 20 }, { x: 140, y: 20 }])
    expect(r.labelAnchors).toHaveLength(6)
    expect(r.d.startsWith('M')).toBe(true)
    expect(polylineToRoutedEdge([{ x: 0, y: 0 }])).toBeNull()
  })

  it('makes no path for a missing or degenerate route, so GraphCanvas draws none (#570)', () => {
    expect(polylineToRoutedEdge([])).toBeNull()
    // The route the orthogonal engine used to give a dropped edge: two points at the origin.
    expect(polylineToRoutedEdge([{ x: 0, y: 0 }, { x: 0, y: 0 }])).toBeNull()
    expect(polylineToRoutedEdge([{ x: 40, y: 12 }, { x: 40, y: 12 }, { x: 40, y: 12 }])).toBeNull()
  })
})
