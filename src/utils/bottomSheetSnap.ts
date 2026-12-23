/**
 * The snap-point arithmetic under BottomSheet, with no DOM in it.
 *
 * A snap point is a height: a number is px, a string such as `'62%'` is a percent of the container's
 * height. The container is the sheet's nearest positioned ancestor, which the sheet is pinned to.
 */
export type BottomSheetSnapPoint = number | `${number}%`

/** A swipe that ends at least this fast, in px per ms, is a fling: it goes on to the next snap point. */
export const FLING_VELOCITY = 0.5

/** How far a pointer must travel up or down, in px, before a press on the handle or header is a swipe and not a tap. */
export const SWIPE_START = 6

/** A snap point's height in px for a container `containerHeight` px tall, never below 0 or above the container. */
export function resolveSnapHeight(point: BottomSheetSnapPoint, containerHeight: number): number {
  let px = 0
  if (typeof point === 'number') px = point
  else {
    const percent = /^\s*(\d+(?:\.\d+)?)\s*%\s*$/.exec(point)
    if (percent) px = (parseFloat(percent[1]) / 100) * containerHeight
  }
  if (!Number.isFinite(px)) return 0
  return Math.min(Math.max(px, 0), Math.max(containerHeight, 0))
}

/** The CSS `height` of a snap point: px, or the percent the container resolves it against. */
export function snapPointCss(point: BottomSheetSnapPoint | undefined): string {
  if (point === undefined) return '0px'
  if (typeof point === 'number') return `${Math.max(point, 0)}px`
  return /^\s*\d+(?:\.\d+)?\s*%\s*$/.test(point) ? point.trim() : '0px'
}

/** `snap` held to a position in `snapPoints` (0 for none). */
export function clampSnap(snap: number, count: number): number {
  if (count <= 0 || !Number.isFinite(snap)) return 0
  return Math.min(Math.max(Math.round(snap), 0), count - 1)
}

/** The snap point a click or Enter on the handle moves to: the next one, and from the last one back to the first. */
export function nextSnap(snap: number, count: number): number {
  if (count <= 1) return 0
  return (clampSnap(snap, count) + 1) % count
}

/** The snap point Arrow Up (`direction` 1) or Arrow Down (-1) moves to. It stops at either end. */
export function stepSnap(snap: number, count: number, direction: 1 | -1): number {
  return clampSnap(clampSnap(snap, count) + direction, count)
}

/**
 * The snap point a swipe settles on, as an index into `heights` (each snap point resolved to px).
 * `height` is where the sheet was when the pointer lifted; `velocity` is the pointer's speed in px per ms,
 * positive when it was moving up (the sheet growing).
 * - A fling (`FLING_VELOCITY` or faster) goes to the next snap point beyond `height` in that direction, or to
 *   the end of the range when there is none.
 * - Anything slower goes to the snap point nearest `height`; between two equally near, the lower one.
 */
export function snapAfterSwipe(heights: readonly number[], height: number, velocity: number): number {
  if (heights.length === 0) return 0
  const EPSILON = 0.5
  const indexOfHeight = (target: number) => heights.findIndex((h) => h === target)

  if (Math.abs(velocity) >= FLING_VELOCITY) {
    const beyond = velocity > 0 ? heights.filter((h) => h > height + EPSILON) : heights.filter((h) => h < height - EPSILON)
    const target = beyond.length === 0 ? (velocity > 0 ? Math.max(...heights) : Math.min(...heights)) : velocity > 0 ? Math.min(...beyond) : Math.max(...beyond)
    return indexOfHeight(target)
  }

  let best = 0
  for (let i = 1; i < heights.length; i++) {
    const distance = Math.abs(heights[i] - height)
    const bestDistance = Math.abs(heights[best] - height)
    if (distance < bestDistance || (distance === bestDistance && heights[i] < heights[best])) best = i
  }
  return best
}

/**
 * The pointer's speed in px per ms, positive when it moved up, from samples of `{ y, t }` (a client y and a
 * time in ms). It reads the last `windowMs` of the gesture, so a pointer that slowed down before it lifted is
 * not a fling. 0 with fewer than two samples in the window.
 */
export function swipeVelocity(samples: readonly { y: number; t: number }[], windowMs = 100): number {
  if (samples.length < 2) return 0
  const last = samples[samples.length - 1]
  const recent = samples.filter((s) => last.t - s.t <= windowMs)
  const first = recent[0]
  if (!first || last.t === first.t) return 0
  return (first.y - last.y) / (last.t - first.t)
}
