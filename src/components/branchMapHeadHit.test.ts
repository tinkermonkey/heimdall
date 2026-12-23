import { describe, expect, it } from 'vitest'
import { headHitRect, LINE_HIT_HALF } from './branchMapHeadHit'

const head = { x: 100, y: 50, half: 5 }
// A right-hand lane: the label starts 14 past the line and is `width` wide, a row 20 high.
const label = (width: number) => ({ x: head.x + 14, y: 40, width, height: 20 })

describe('headHitRect', () => {
  it('spans the mark and the label box in a column with room', () => {
    // A 200px column: the line's next neighbour is 200 away, the label ends 160 + 14 past the line.
    expect(headHitRect(head, label(160), 200)).toEqual({ x: 95, y: 40, width: 179, height: 20 })
  })

  it('takes the label to the left of the line the same way', () => {
    const left = { x: head.x - 14 - 160, y: 40, width: 160, height: 20 }
    expect(headHitRect(head, left, 200)).toEqual({ x: 100 - 14 - 160, y: 40, width: 14 + 160 + 5, height: 20 })
  })

  it('stops a line hit half-width short of the next column, on the label side', () => {
    // The label's minimum width (40) reaches 54 past the line; a 30px column ends the rect at 30 - 6.
    const rect = headHitRect(head, label(40), 30)
    expect(rect.x + rect.width).toBe(head.x + 30 - LINE_HIT_HALF)
  })

  it('stops short of the previous column on the mark side too', () => {
    const left = { x: head.x - 14 - 40, y: 40, width: 40, height: 20 }
    const rect = headHitRect(head, left, 30)
    expect(rect.x).toBe(head.x - (30 - LINE_HIT_HALF))
    expect(rect.x + rect.width).toBe(head.x + 5)
  })

  it('leaves the rect whole at the narrowest column that still holds the label', () => {
    // 54 past the line, plus the hit half-width: a 60px column just fits it.
    expect(headHitRect(head, label(40), 54 + LINE_HIT_HALF)).toEqual(headHitRect(head, label(40), 1000))
  })

  it('never reaches the next column, whatever the width', () => {
    for (let columnWidth = 0; columnWidth <= 120; columnWidth++) {
      const rect = headHitRect(head, label(40), columnWidth)
      expect(rect.x, `column ${columnWidth}`).toBeGreaterThanOrEqual(head.x - Math.max(0, columnWidth - LINE_HIT_HALF) - 1e-9)
      expect(rect.x + rect.width, `column ${columnWidth}`).toBeLessThanOrEqual(head.x + Math.max(columnWidth - LINE_HIT_HALF, 0) + 1e-9)
      expect(rect.width).toBeGreaterThanOrEqual(0)
    }
  })

  it('collapses to nothing in a column no wider than the hit half-width', () => {
    expect(headHitRect(head, label(40), LINE_HIT_HALF).width).toBe(0)
    expect(headHitRect(head, label(40), 0).width).toBe(0)
  })

  it('stops short by the line reach when lines are drawn heavier than their hit stroke', () => {
    const rect = headHitRect(head, label(40), 40, 11)
    expect(rect.x + rect.width).toBe(head.x + 40 - 11)
    // The mark side keeps to the same reach: a 12px column leaves 1px.
    expect(headHitRect(head, label(40), 12, 11).x).toBe(head.x - 1)
  })

  it('keeps the vertical extent whatever the column', () => {
    expect(headHitRect(head, label(40), 5)).toMatchObject({ y: 40, height: 20 })
  })
})
