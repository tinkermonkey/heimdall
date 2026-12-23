// Headless placement for MasonryGrid (#614): which column each tile goes in and where it sits, from the
// tiles' aspect ratios alone. No DOM, no measuring, so the same input always gives the same layout.

/**
 * How many columns at which width: a number for a fixed count, or a map of min-width (px) to count.
 * `{ 0: 2, 768: 3, 1100: 4, 1400: 5 }` is 2 columns below 768px, 3 from 768px, 4 from 1100px, 5 from
 * 1400px. The widest entry at or below the width applies; a map with no entry at 0 uses its narrowest
 * entry below that.
 */
export type MasonryColumns = number | Readonly<Record<number, number>>

/** The default breakpoint map: 2 below 768px, 3, 4 from 1100px, 5 from 1400px. */
export const DEFAULT_MASONRY_COLUMNS: Readonly<Record<number, number>> = { 0: 2, 768: 3, 1100: 4, 1400: 5 }

/** The aspect ratio (width / height) a tile gets when its own is missing or not a positive number. */
export const DEFAULT_MASONRY_ASPECT_RATIO = 4 / 3

/** A column count as a whole number of at least 1; anything that is not a finite number is 1. */
function wholeColumns(n: number): number {
  return Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1
}

/** The column count for a grid `width` px wide, never less than 1. */
export function resolveMasonryColumns(columns: MasonryColumns, width: number): number {
  if (typeof columns === 'number') return wholeColumns(columns)
  const breakpoints = Object.keys(columns)
    .map(Number)
    .filter((min) => Number.isFinite(min))
    .sort((a, b) => a - b)
  if (breakpoints.length === 0) return 1
  let chosen = breakpoints[0]!
  for (const min of breakpoints) if (min <= width) chosen = min
  return wholeColumns(columns[chosen]!)
}

/**
 * How far past a breakpoint, in px, the grid's width must move before the column count follows it. A
 * classic scrollbar is up to about 17px wide and shows or hides with the grid's own height, which a
 * column change moves: without a margin wider than it, a count that makes the page taller (or shorter)
 * narrows (or widens) the grid back across the breakpoint, and the count flickers between the two.
 */
export const MASONRY_COLUMN_HYSTERESIS = 24

/**
 * The column count for a grid `width` px wide that already shows `previous` columns (null before the
 * first measure). Far from a breakpoint it is `resolveMasonryColumns`; within `margin` px of one it keeps
 * `previous`, so a width that wobbles by a scrollbar across the edge does not change the count. Pure: the
 * same width and previous count always give the same answer.
 */
export function stickyMasonryColumns(
  columns: MasonryColumns,
  width: number,
  previous: number | null,
  margin: number = MASONRY_COLUMN_HYSTERESIS
): number {
  const exact = resolveMasonryColumns(columns, width)
  if (previous === null || previous === exact) return exact
  const m = Number.isFinite(margin) ? Math.max(0, margin) : 0
  // The counts a width within `m` px of this one could have: at both ends of that span and at every
  // breakpoint inside it (just below and at it), so breakpoints closer than 2 * m are all seen. The low end
  // is a hair lower, so the count follows only once the width is *more than* `m` px past a breakpoint.
  const low = width - m - 1e-6
  const high = width + m
  const near = [resolveMasonryColumns(columns, low), resolveMasonryColumns(columns, high)]
  if (typeof columns !== 'number') {
    for (const key of Object.keys(columns)) {
      const edge = Number(key)
      if (edge > low && edge <= high) near.push(resolveMasonryColumns(columns, edge), resolveMasonryColumns(columns, edge - 1e-6))
    }
  }
  return near.includes(previous) ? previous : exact
}

/** A tile's ratio, or the default when it is missing, zero, negative or not finite. */
export function masonryRatio(ratio: number | null | undefined, fallback: number = DEFAULT_MASONRY_ASPECT_RATIO): number {
  if (typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0) return ratio
  return Number.isFinite(fallback) && fallback > 0 ? fallback : DEFAULT_MASONRY_ASPECT_RATIO
}

export interface MasonryLayoutInput {
  /** One aspect ratio (width / height) per tile, in tile order. Missing or invalid ones use `defaultRatio`. */
  ratios: ReadonlyArray<number | null | undefined>
  columns: number
  /** The grid's width in px. */
  width: number
  /** Px between tiles, across and down. */
  gap?: number
  /** Px added to every tile below its image (a caption). */
  extraHeight?: number
  defaultRatio?: number
}

export interface MasonryPlacement {
  /** Zero-based column, counted from the left. */
  column: number
  /** Zero-based position within the column, counted from the top. */
  row: number
  left: number
  top: number
  width: number
  height: number
}

export interface MasonryLayout {
  placements: MasonryPlacement[]
  /** The column count used. */
  columns: number
  columnWidth: number
  /** The height of the tallest column: set it as the grid's own height. */
  height: number
  /** Each column's height in px, left to right. */
  columnHeights: number[]
  /** The tile indices in each column, top to bottom. */
  columnItems: number[][]
}

// Two column heights this close are the same height: float sums must not decide a tie.
const EPSILON = 1e-6

/**
 * Place each tile, in order, in the shortest column; a tie goes to the leftmost. The tile is the column's
 * width wide and `columnWidth / ratio + extraHeight` tall, and `gap` sits between tiles in both
 * directions. The grid reads across: the first `columns` tiles are the top row, and a tile is never
 * moved for a later one.
 */
export function placeMasonry(input: MasonryLayoutInput): MasonryLayout {
  const columns = wholeColumns(input.columns)
  const nonNegative = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0)
  const gap = nonNegative(input.gap)
  const extraHeight = nonNegative(input.extraHeight)
  const width = nonNegative(input.width)
  const columnWidth = Math.max(0, (width - gap * (columns - 1)) / columns)
  // A column's running height, with the gap that follows its last tile left out until another tile joins.
  const heights: number[] = new Array<number>(columns).fill(0)
  const counts: number[] = new Array<number>(columns).fill(0)
  const columnItems: number[][] = Array.from({ length: columns }, () => [])
  const placements: MasonryPlacement[] = []

  input.ratios.forEach((raw, index) => {
    let column = 0
    for (let c = 1; c < columns; c++) if (heights[c]! < heights[column]! - EPSILON) column = c
    const height = columnWidth / masonryRatio(raw, input.defaultRatio) + extraHeight
    const top = counts[column]! === 0 ? 0 : heights[column]! + gap
    placements.push({
      column,
      row: counts[column]!,
      left: column * (columnWidth + gap),
      top,
      width: columnWidth,
      height,
    })
    heights[column] = top + height
    counts[column] = counts[column]! + 1
    columnItems[column]!.push(index)
  })

  return {
    placements,
    columns,
    columnWidth,
    height: Math.max(0, ...heights),
    columnHeights: heights,
    columnItems,
  }
}

/**
 * A length that scales with the column width: `columns` column widths plus `px`. The layout before the
 * grid has been measured is written in these, because the width is not known then.
 */
export interface MasonryLength {
  columns: number
  px: number
}

export interface MasonryFallbackPlacement {
  column: number
  row: number
  left: MasonryLength
  top: MasonryLength
  width: MasonryLength
  height: MasonryLength
}

export interface MasonryFallbackLayout {
  /** The column count used. */
  columns: number
  placements: MasonryFallbackPlacement[]
  /** Each column's height, left to right: the grid is as tall as the largest, at whatever width it has. */
  columnHeights: MasonryLength[]
}

export interface MasonryFallbackInput {
  ratios: ReadonlyArray<number | null | undefined>
  columns: number
  gap?: number
  extraHeight?: number
  defaultRatio?: number
}

// The width the tiles are assigned to columns at, when the real one is not known. Column choice depends
// on the width only through `gap` and `extraHeight`, so any plausible width gives the same layout for the
// usual case (no caption, a small gap).
const FALLBACK_NOMINAL_WIDTH = 480

/**
 * The layout of `placeMasonry` without a width: the same column choice at a nominal width, and every
 * left, top, width and height as a length in column widths plus px (`columnWidth = (width - gap *
 * (columns - 1)) / columns`), so CSS can place the tiles at whatever width the grid turns out to have.
 */
export function placeMasonryFallback(input: MasonryFallbackInput): MasonryFallbackLayout {
  const nonNegative = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0)
  const gap = nonNegative(input.gap)
  const extraHeight = nonNegative(input.extraHeight)
  const nominal = placeMasonry({ ...input, width: FALLBACK_NOMINAL_WIDTH, gap, extraHeight })
  const inverse = input.ratios.map((raw) => 1 / masonryRatio(raw, input.defaultRatio))
  // Each column's running sum of 1 / ratio, for the tiles above the one being placed.
  const above: number[] = new Array<number>(nominal.columns).fill(0)
  const placements = nominal.placements.map((p, index): MasonryFallbackPlacement => {
    const top = { columns: above[p.column]!, px: p.row * (extraHeight + gap) }
    above[p.column] = above[p.column]! + inverse[index]!
    return {
      column: p.column,
      row: p.row,
      left: { columns: p.column, px: p.column * gap },
      top,
      width: { columns: 1, px: 0 },
      height: { columns: inverse[index]!, px: extraHeight },
    }
  })
  const columnHeights = nominal.columnItems.map((items): MasonryLength => ({
    columns: items.reduce((sum, i) => sum + inverse[i]!, 0),
    px: items.length === 0 ? 0 : items.length * extraHeight + (items.length - 1) * gap,
  }))
  return { columns: nominal.columns, placements, columnHeights }
}

/**
 * A `MasonryLength` as a CSS length, for a grid of `columns` columns and `gap` px between them, in the
 * container query width unit: the grid has to be a size container (`container-type: inline-size`) and
 * the length has to sit on one of its descendants.
 */
export function masonryLengthCss(length: MasonryLength, columns: number, gap: number): string {
  const n = wholeColumns(columns)
  const between = typeof gap === 'number' && Number.isFinite(gap) ? Math.max(0, gap) : 0
  return `calc(${length.columns / n} * (100cqw - ${between * (n - 1)}px) + ${length.px}px)`
}
