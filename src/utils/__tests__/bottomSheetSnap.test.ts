// @vitest-environment node
// bottomSheetSnap (#612): snap points in px and percent, the handle's next and step moves, and where a swipe settles.
import { describe, expect, it } from 'vitest'
import { clampSnap, FLING_VELOCITY, nextSnap, resolveSnapHeight, snapAfterSwipe, snapPointCss, stepSnap, swipeVelocity } from '../bottomSheetSnap'

describe('resolveSnapHeight', () => {
  it('reads a number as px and a percent string as a share of the container', () => {
    expect(resolveSnapHeight(56, 800)).toBe(56)
    expect(resolveSnapHeight('62%', 800)).toBeCloseTo(496)
    expect(resolveSnapHeight('100%', 800)).toBe(800)
    expect(resolveSnapHeight('12.5%', 400)).toBe(50)
  })
  it('holds a height inside the container: never below 0 or above it', () => {
    expect(resolveSnapHeight(-10, 800)).toBe(0)
    expect(resolveSnapHeight(1200, 800)).toBe(800)
    expect(resolveSnapHeight('150%', 800)).toBe(800)
  })
  it('reads anything it cannot parse as 0', () => {
    expect(resolveSnapHeight('tall' as never, 800)).toBe(0)
    expect(resolveSnapHeight(NaN, 800)).toBe(0)
  })
})

describe('snapPointCss', () => {
  it('gives px for a number and the percent for a percent string, which the container resolves', () => {
    expect(snapPointCss(56)).toBe('56px')
    expect(snapPointCss('62%')).toBe('62%')
    expect(snapPointCss(undefined)).toBe('0px')
    expect(snapPointCss('tall' as never)).toBe('0px')
  })
})

describe('clampSnap, nextSnap, stepSnap', () => {
  it('holds an index inside the snap points', () => {
    expect(clampSnap(5, 3)).toBe(2)
    expect(clampSnap(-1, 3)).toBe(0)
    expect(clampSnap(1, 0)).toBe(0)
  })
  it('moves to the next snap point and wraps from the last to the first', () => {
    expect(nextSnap(0, 3)).toBe(1)
    expect(nextSnap(1, 3)).toBe(2)
    expect(nextSnap(2, 3)).toBe(0)
    expect(nextSnap(0, 2)).toBe(1)
    expect(nextSnap(1, 2)).toBe(0)
    expect(nextSnap(0, 1)).toBe(0)
  })
  it('steps up and down and stops at the ends', () => {
    expect(stepSnap(0, 3, 1)).toBe(1)
    expect(stepSnap(2, 3, 1)).toBe(2)
    expect(stepSnap(2, 3, -1)).toBe(1)
    expect(stepSnap(0, 3, -1)).toBe(0)
  })
})

describe('snapAfterSwipe', () => {
  const heights = [56, 496, 800]
  it('settles on the snap point nearest where the pointer lifted', () => {
    expect(snapAfterSwipe(heights, 100, 0)).toBe(0)
    expect(snapAfterSwipe(heights, 300, 0)).toBe(1)
    expect(snapAfterSwipe(heights, 700, 0.1)).toBe(2)
    expect(snapAfterSwipe(heights, 280, -0.1)).toBe(1)
  })
  it('takes the lower of two equally near snap points', () => {
    expect(snapAfterSwipe([100, 300], 200, 0)).toBe(0)
  })
  it('goes on to the next snap point up for a fast upward fling, even from a short drag', () => {
    expect(snapAfterSwipe(heights, 90, FLING_VELOCITY)).toBe(1)
    expect(snapAfterSwipe(heights, 500, 1)).toBe(2)
  })
  it('goes on to the next snap point down for a fast downward fling', () => {
    expect(snapAfterSwipe(heights, 700, -1)).toBe(1)
    expect(snapAfterSwipe(heights, 450, -0.8)).toBe(0)
  })
  it('goes to the end of the range when a fling has nowhere further to go', () => {
    expect(snapAfterSwipe(heights, 800, 2)).toBe(2)
    expect(snapAfterSwipe(heights, 56, -2)).toBe(0)
  })
  it('treats a fling a hair slower than the threshold as a drag', () => {
    expect(snapAfterSwipe(heights, 90, FLING_VELOCITY - 0.01)).toBe(0)
  })
  it('has index 0 for no snap points', () => {
    expect(snapAfterSwipe([], 100, 1)).toBe(0)
  })
})

describe('swipeVelocity', () => {
  it('is px per ms, positive for a pointer moving up', () => {
    expect(swipeVelocity([{ y: 500, t: 0 }, { y: 400, t: 100 }])).toBe(1)
    expect(swipeVelocity([{ y: 400, t: 0 }, { y: 500, t: 100 }])).toBe(-1)
  })
  it('reads only the last 100ms, so a pointer that slowed before it lifted is not a fling', () => {
    expect(
      swipeVelocity([
        { y: 700, t: 0 },
        { y: 400, t: 50 },
        { y: 398, t: 200 },
        { y: 397, t: 250 },
      ]),
    ).toBeCloseTo(0.02, 2)
  })
  it('is 0 with fewer than two samples or no time between them', () => {
    expect(swipeVelocity([])).toBe(0)
    expect(swipeVelocity([{ y: 1, t: 1 }])).toBe(0)
    expect(swipeVelocity([{ y: 1, t: 5 }, { y: 9, t: 5 }])).toBe(0)
  })
})
