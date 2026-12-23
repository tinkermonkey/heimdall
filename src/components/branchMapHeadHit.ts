/** Half the width of a line's hit stroke (`.branch-map__line-hit`, 12px): the least of a line's reach. */
export const LINE_HIT_HALF = 6

interface Span {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The rect that takes a workstream head's click and hover in the centered branch map: the head's mark
 * (`half` from its centre `x`, `y`) and its label's layout box (`box`), joined, and kept inside the head's
 * own column. Lanes run `columnWidth` apart, so the next column's line is `columnWidth` from this one; the
 * rect stops `lineReach` short of it, on either side, so a point on a neighbouring line still picks that
 * line. `lineReach` is how far a line takes the pointer from its centre: its hit stroke's half-width, or
 * half its casing when lines are drawn heavier than that (`width="tasks"`). A label box wider than that (a column narrower than the label's minimum width) is cut
 * to the column. In a column as wide as the layout makes it when it has room, the whole box fits and
 * nothing is cut.
 */
export function headHitRect(head: { x: number; y: number; half: number }, box: Span, columnWidth: number, lineReach = LINE_HIT_HALF): Span {
  const reach = Math.max(0, columnWidth - lineReach)
  const x0 = Math.max(Math.min(head.x - head.half, box.x), head.x - reach)
  const x1 = Math.max(x0, Math.min(Math.max(head.x + head.half, box.x + box.width), head.x + reach))
  const y0 = Math.min(head.y - head.half, box.y)
  const y1 = Math.max(head.y + head.half, box.y + box.height)
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}
