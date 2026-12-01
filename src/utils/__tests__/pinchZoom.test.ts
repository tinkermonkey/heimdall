import { describe, expect, it } from 'vitest'
import { distance, midpoint, pinchViewport, type PinchStart } from '../pinchZoom'

const start: PinchStart = { centre: { x: 200, y: 100 }, distance: 100, zoom: 1, pan: { x: 0, y: 0 } }

describe('pinchViewport', () => {
  it('leaves the view alone when the fingers have not moved', () => {
    expect(pinchViewport(start, start.centre, 100, 0.25, 4)).toEqual({ zoom: 1, pan: { x: 0, y: 0 } })
  })

  it('scales by the finger spread and keeps the centre point fixed', () => {
    const { zoom, pan } = pinchViewport(start, start.centre, 200, 0.25, 4)
    expect(zoom).toBe(2)
    // The world point at (200, 100) is still at (200, 100): 200 * 2 + pan.x = 200.
    expect(pan).toEqual({ x: -200, y: -100 })
  })

  it('keeps the world point under a moved centre, so a pinch also pans', () => {
    const { zoom, pan } = pinchViewport(start, { x: 230, y: 90 }, 200, 0.25, 4)
    const world = { x: (200 - 0) / 1, y: (100 - 0) / 1 }
    expect(world.x * zoom + pan.x).toBeCloseTo(230)
    expect(world.y * zoom + pan.y).toBeCloseTo(90)
  })

  it('is relative to a start that already has a zoom and pan', () => {
    const s: PinchStart = { centre: { x: 150, y: 150 }, distance: 80, zoom: 2, pan: { x: -40, y: 20 } }
    const { zoom, pan } = pinchViewport(s, { x: 150, y: 150 }, 40, 0.25, 4)
    expect(zoom).toBe(1)
    const world = { x: (150 + 40) / 2, y: (150 - 20) / 2 }
    expect(world.x * zoom + pan.x).toBeCloseTo(150)
    expect(world.y * zoom + pan.y).toBeCloseTo(150)
  })

  it('clamps to the zoom limits and anchors with the clamped ratio', () => {
    const max = pinchViewport(start, start.centre, 1000, 0.25, 4)
    expect(max.zoom).toBe(4)
    expect(200 * 4 + max.pan.x).toBeCloseTo(200)
    expect(pinchViewport(start, start.centre, 1, 0.25, 4).zoom).toBe(0.25)
  })

  it('does not scale when the fingers started on the same spot', () => {
    expect(pinchViewport({ ...start, distance: 0 }, start.centre, 50, 0.25, 4).zoom).toBe(1)
  })
})

describe('midpoint and distance', () => {
  it('measures a pair of fingers', () => {
    expect(midpoint({ x: 0, y: 0 }, { x: 10, y: 20 })).toEqual({ x: 5, y: 10 })
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
  })
})
