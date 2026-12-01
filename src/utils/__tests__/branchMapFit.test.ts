import { describe, expect, it } from 'vitest'
import { BRANCH_MAP_TOOLBAR_BAND, fitBranchMapView, fitBranchMapWidth } from '../branchMap/fit'

const opts = { minZoom: 0.05, maxZoom: 4 }
// screen = (point - frame) * zoom + pan, so a frame corner lands at pan.
const project = (v: { x: number; y: number; zoom: number }, w: number, h: number) => ({ right: v.x + w * v.zoom, bottom: v.y + h * v.zoom })

describe('fitBranchMapView', () => {
  it('scales a wide frame to the width and centres it vertically', () => {
    const v = fitBranchMapView({ x: -50, y: -200, w: 1600, h: 400 }, 400, 600, opts)!
    expect(v.zoom).toBeCloseTo(0.25)
    expect(v.x).toBeCloseTo(0)
    expect(v.y).toBeCloseTo(250)
    expect(project(v, 1600, 400).right).toBeCloseTo(400)
  })

  it('scales a tall frame to the height and centres it horizontally', () => {
    const v = fitBranchMapView({ x: 0, y: 0, w: 300, h: 2000 }, 600, 500, opts)!
    expect(v.zoom).toBeCloseTo(0.25)
    expect(v.x).toBeCloseTo(262.5)
    expect(v.y).toBeCloseTo(0)
  })

  it('keeps the whole frame inside the container', () => {
    const v = fitBranchMapView({ x: 10, y: -80, w: 1234, h: 987 }, 390, 640, opts)!
    const { right, bottom } = project(v, 1234, 987)
    expect(v.x).toBeGreaterThanOrEqual(-1e-9)
    expect(v.y).toBeGreaterThanOrEqual(-1e-9)
    expect(right).toBeLessThanOrEqual(390 + 1e-9)
    expect(bottom).toBeLessThanOrEqual(640 + 1e-9)
  })

  it('does not magnify a small frame; it centres it at zoom 1', () => {
    const v = fitBranchMapView({ x: 0, y: 0, w: 200, h: 100 }, 800, 600, opts)!
    expect(v).toEqual({ zoom: 1, x: 300, y: 250 })
  })

  it('respects the zoom floor', () => {
    const v = fitBranchMapView({ x: 0, y: 0, w: 100000, h: 100 }, 400, 400, opts)!
    expect(v.zoom).toBe(0.05)
  })

  it('is null for an empty frame or an unmeasured container', () => {
    expect(fitBranchMapView({ x: 0, y: 0, w: 0, h: 0 }, 400, 400, opts)).toBeNull()
    expect(fitBranchMapView({ x: 0, y: 0, w: 100, h: 100 }, 0, 400, opts)).toBeNull()
  })
})

describe('fitBranchMapWidth', () => {
  it('fits a wide frame to the width and takes its height at that zoom', () => {
    const f = fitBranchMapWidth({ x: -50, y: -200, w: 1600, h: 1000 }, 400, opts)!
    expect(f.view.zoom).toBeCloseTo(0.25)
    expect(f.height).toBe(250)
    expect(f.view.x).toBeCloseTo(0)
    expect(f.view.y).toBe(0)
  })

  it('never magnifies: a narrow frame keeps 1:1 and is centred across', () => {
    const f = fitBranchMapWidth({ x: 0, y: 0, w: 300, h: 800 }, 900, opts)!
    expect(f.view.zoom).toBe(1)
    expect(f.view.x).toBeCloseTo(300)
    expect(f.height).toBe(800)
  })

  it('rounds the height up so the last pixel row is not clipped', () => {
    expect(fitBranchMapWidth({ x: 0, y: 0, w: 1000, h: 1001 }, 333, opts)!.height).toBe(334)
  })

  it('floors the zoom, so a very wide frame overflows rather than vanishing', () => {
    const f = fitBranchMapWidth({ x: 0, y: 0, w: 100000, h: 2000 }, 400, opts)!
    expect(f.view.zoom).toBe(0.05)
    expect(f.height).toBe(100)
  })

  it('adds the reserved band to the height and leaves the view alone', () => {
    const f = fitBranchMapWidth({ x: 0, y: 0, w: 1600, h: 1000 }, 400, opts, BRANCH_MAP_TOOLBAR_BAND)!
    expect(f.height).toBe(250 + BRANCH_MAP_TOOLBAR_BAND)
    expect(f.view.y).toBe(0)
    expect(f.view.zoom).toBeCloseTo(0.25)
  })

  it('is null while the frame or the width is empty', () => {
    expect(fitBranchMapWidth({ x: 0, y: 0, w: 0, h: 0 }, 400, opts)).toBeNull()
    expect(fitBranchMapWidth({ x: 0, y: 0, w: 400, h: 400 }, 0, opts)).toBeNull()
  })
})
