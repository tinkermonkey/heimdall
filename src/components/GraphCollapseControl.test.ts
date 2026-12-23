import { describe, expect, it } from 'vitest'
import { collapseControlCorridor, pointInCollapseControlCorridor } from './GraphCollapseControl'

// tinkermonkey/heimdall#798: the corridor GraphCanvas keeps a node's collapse control open over is geometry only.
describe('collapseControlCorridor', () => {
  const node = { x: 100, y: 50, width: 80, height: 72 }

  it('holds the node\'s full height from its right edge to the control\'s far edge', () => {
    const c = collapseControlCorridor(node)
    // The right edge is at 140; the control sits 4 past it and is 24 wide, so its far edge is at 168.
    expect(c).toEqual({ left: 140, right: 168, top: 14, bottom: 86 })
    expect(pointInCollapseControlCorridor(c, 140, 14)).toBe(true)
    expect(pointInCollapseControlCorridor(c, 168, 86)).toBe(true)
    expect(pointInCollapseControlCorridor(c, 154, 50)).toBe(true)
  })

  it('is outside past either end and above or below the node', () => {
    const c = collapseControlCorridor(node)
    expect(pointInCollapseControlCorridor(c, 139, 50)).toBe(false)
    expect(pointInCollapseControlCorridor(c, 169, 50)).toBe(false)
    expect(pointInCollapseControlCorridor(c, 154, 13)).toBe(false)
    expect(pointInCollapseControlCorridor(c, 154, 87)).toBe(false)
  })

  it('is never shorter than the control itself', () => {
    const c = collapseControlCorridor({ x: 0, y: 0, width: 40, height: 10 })
    expect(c.bottom - c.top).toBe(24)
  })
})
