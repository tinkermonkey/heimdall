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
