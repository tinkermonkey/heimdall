// Placement for MasonryGrid (#614): order, the shortest column, ties to the left, and the column count per width.
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MASONRY_COLUMNS,
  MASONRY_COLUMN_HYSTERESIS,
  masonryLengthCss,
  placeMasonry,
  placeMasonryFallback,
  masonryRatio,
  resolveMasonryColumns,
  stickyMasonryColumns,
} from '../masonryLayout'

/** Column of each tile, in tile order. */
const columnsOf = (ratios: number[], columns: number, extra: Partial<Parameters<typeof placeMasonry>[0]> = {}) =>
  placeMasonry({ ratios, columns, width: 300, ...extra }).placements.map((p) => p.column)

describe('placeMasonry', () => {
  it('puts the first tiles in the top row, left to right, whatever their heights', () => {
    // Three columns, a tall tile first: the next two still start their own columns.
    expect(columnsOf([0.5, 2, 1], 3).slice(0, 3)).toEqual([0, 1, 2])
  })

  it('places each tile in the shortest column, in item order', () => {
    // 3 columns of 100px: the first row is 200, 100 and 50 tall.
    const ratios = [0.5, 1, 2, 1, 1, 1]
    const { placements } = placeMasonry({ ratios, columns: 3, width: 300 })
    // Tile 3 goes under the 50px one (column 2, now 150), tile 4 under the 100px one (column 1, now
    // 200), tile 5 under column 2 again (150 against 200).
    expect(placements.map((p) => p.column)).toEqual([0, 1, 2, 2, 1, 2])
  })

  it('does not move a tile for a later one', () => {
    const short = placeMasonry({ ratios: [1, 1, 3], columns: 2, width: 200 })
    const long = placeMasonry({ ratios: [1, 1, 3, 1, 1, 1, 1], columns: 2, width: 200 })
    expect(long.placements.slice(0, 3)).toEqual(short.placements)
  })

  it('breaks a tie toward the leftmost column', () => {
    // Four equal squares in two columns: 0, 1, then both are 100 tall, so tile 2 goes left, tile 3 right.
    expect(columnsOf([1, 1, 1, 1], 2, { width: 200 })).toEqual([0, 1, 0, 1])
    // Float sums that differ by rounding are still a tie: three tiles of 100/3 against one of 100.
    expect(columnsOf([1, 3, 3, 3, 1], 2, { width: 200 })).toEqual([0, 1, 1, 1, 0])
  })

  it('gives each tile the column width and a height from its ratio, stacked with the gap', () => {
    const { placements, columnWidth, height, columnHeights } = placeMasonry({
      ratios: [2, 1, 1],
      columns: 2,
      width: 212,
      gap: 12,
    })
    expect(columnWidth).toBe(100)
    expect(placements[0]).toEqual({ column: 0, row: 0, left: 0, top: 0, width: 100, height: 50 })
    expect(placements[1]).toEqual({ column: 1, row: 0, left: 112, top: 0, width: 100, height: 100 })
    // Tile 2 joins column 0 (50 tall), below the first tile and the gap.
    expect(placements[2]).toEqual({ column: 0, row: 1, left: 0, top: 62, width: 100, height: 100 })
    expect(columnHeights).toEqual([162, 100])
    expect(height).toBe(162)
  })

  it('counts the gap when it picks the shortest column', () => {
    // Column 0: one 100px tile. Column 1: two 49px tiles and a 12px gap = 110. Column 0 is shorter.
    const { placements } = placeMasonry({ ratios: [1, 100 / 49, 100 / 49, 1], columns: 2, width: 212, gap: 12 })
    expect(placements.map((p) => p.column)).toEqual([0, 1, 1, 0])
  })

  it('adds extraHeight under every tile', () => {
    const { placements, height } = placeMasonry({ ratios: [1, 1], columns: 1, width: 100, extraHeight: 20 })
    expect(placements.map((p) => p.height)).toEqual([120, 120])
    expect(placements[1]!.top).toBe(120)
    expect(height).toBe(240)
  })

  it('uses the default ratio for a missing or invalid one', () => {
    const { placements } = placeMasonry({ ratios: [null, undefined, 0, -1, NaN], columns: 1, width: 400, defaultRatio: 2 })
    expect(placements.every((p) => p.height === 200)).toBe(true)
    expect(masonryRatio(undefined)).toBeCloseTo(4 / 3)
    expect(masonryRatio(Infinity)).toBeCloseTo(4 / 3)
    expect(masonryRatio(1.5)).toBe(1.5)
  })

  it('lists each column\'s tiles top to bottom and gives an empty grid no height', () => {
    const { columnItems } = placeMasonry({ ratios: [1, 1, 1, 1, 1], columns: 2, width: 200 })
    expect(columnItems).toEqual([[0, 2, 4], [1, 3]])
    const empty = placeMasonry({ ratios: [], columns: 3, width: 300 })
    expect(empty.placements).toEqual([])
    expect(empty.height).toBe(0)
    expect(empty.columnItems).toEqual([[], [], []])
  })

  it('survives input that is not a finite number', () => {
    expect(columnsOf([1, 1], Infinity)).toEqual([0, 0])
    expect(resolveMasonryColumns(NaN, 800)).toBe(1)
    const bad = placeMasonry({ ratios: [1], columns: 2, width: 200, gap: NaN, extraHeight: NaN })
    expect(bad.placements[0]).toEqual({ column: 0, row: 0, left: 0, top: 0, width: 100, height: 100 })
  })

  it('treats a column count under 1 as 1 and survives a zero width', () => {
    expect(columnsOf([1, 1], 0)).toEqual([0, 0])
    const zero = placeMasonry({ ratios: [1], columns: 3, width: 0, gap: 12 })
    expect(zero.columnWidth).toBe(0)
    expect(zero.placements[0]!.height).toBe(0)
  })
})

describe('resolveMasonryColumns', () => {
  const map = DEFAULT_MASONRY_COLUMNS

  it('counts 2 below 768, 3 from 768, 4 from 1100 and 5 from 1400', () => {
    const at = (w: number) => resolveMasonryColumns(map, w)
    expect([0, 320, 767, 767.9].map(at)).toEqual([2, 2, 2, 2])
    expect([768, 1099].map(at)).toEqual([3, 3])
    expect([1100, 1399].map(at)).toEqual([4, 4])
    expect([1400, 2400].map(at)).toEqual([5, 5])
  })

  it('takes a fixed number as it is, at least 1', () => {
    expect(resolveMasonryColumns(3, 100)).toBe(3)
    expect(resolveMasonryColumns(3, 4000)).toBe(3)
    expect(resolveMasonryColumns(0, 100)).toBe(1)
    expect(resolveMasonryColumns(2.9, 100)).toBe(2)
  })

  it('uses the narrowest entry below a map that starts above 0', () => {
    expect(resolveMasonryColumns({ 600: 2, 1000: 4 }, 300)).toBe(2)
    expect(resolveMasonryColumns({ 600: 2, 1000: 4 }, 999)).toBe(2)
    expect(resolveMasonryColumns({ 600: 2, 1000: 4 }, 1000)).toBe(4)
  })

  it('does not depend on the order the entries were written in', () => {
    expect(resolveMasonryColumns({ 1400: 5, 0: 2, 768: 3 }, 800)).toBe(3)
  })

  it('answers 1 for an empty map', () => {
    expect(resolveMasonryColumns({}, 800)).toBe(1)
  })
})

// A classic scrollbar is about 15px wide: the width of a grid at a breakpoint wobbles by that much as the
// scrollbar shows and hides with the grid's height (#811).
describe('stickyMasonryColumns', () => {
  const SCROLLBAR = 15

  it('is resolveMasonryColumns before the first measure, and away from every breakpoint', () => {
    for (const w of [0, 320, 500, 700, 800, 1000, 1200, 1300, 1500, 2400]) {
      const exact = resolveMasonryColumns(DEFAULT_MASONRY_COLUMNS, w)
      expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, w, null)).toBe(exact)
      // Whatever count it had, a width well clear of a breakpoint takes the exact count.
      if ([w - MASONRY_COLUMN_HYSTERESIS, w + MASONRY_COLUMN_HYSTERESIS].every((x) => resolveMasonryColumns(DEFAULT_MASONRY_COLUMNS, x) === exact)) {
        for (const previous of [1, 2, 3, 4, 5, 6]) {
          expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, w, previous)).toBe(exact)
        }
      }
    }
  })

  it('keeps the count a scrollbar-wide wobble across a breakpoint would flip', () => {
    // Reproduces the loop: 3 columns from 768. The grid is 775px wide without the scrollbar and 760px with
    // it. Resolving each width alone gives 3, 2, 3, 2, ...
    const wobble = [775, 760, 775, 760, 775, 760, 775, 760]
    const plain = wobble.map((w) => resolveMasonryColumns(DEFAULT_MASONRY_COLUMNS, w))
    expect(plain).toEqual([3, 2, 3, 2, 3, 2, 3, 2])
    // With the previous count fed back, it settles on the first one and stays.
    let count: number | null = null
    const sticky = wobble.map((w) => (count = stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, w, count)))
    expect(sticky).toEqual([3, 3, 3, 3, 3, 3, 3, 3])
    // The same from the narrow side.
    count = null
    const narrow = [760, 775, 760, 775].map((w) => (count = stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, w, count)))
    expect(narrow).toEqual([2, 2, 2, 2])
  })

  it('wobbles of a scrollbar at every default breakpoint keep one count', () => {
    for (const edge of [768, 1100, 1400]) {
      for (const start of [edge - 40, edge + 40]) {
        let count: number | null = null
        const seen = new Set<number>()
        for (const w of [start, edge + 3, edge - 12, edge + 3, edge - 12, edge + SCROLLBAR - 12, edge - 12]) {
          count = stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, w, count)
          seen.add(count)
        }
        // The wobble never leaves the 24px band around the edge, so the count never changes.
        expect([...seen]).toHaveLength(1)
      }
    }
  })

  it('follows the width once it is more than the margin past a breakpoint, both ways', () => {
    const m = MASONRY_COLUMN_HYSTERESIS
    // Exactly the margin is still inside it, on both sides.
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 768 + m, 2)).toBe(2)
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 768 - m, 3)).toBe(3)
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 768 + m - 1, 2)).toBe(2)
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 768 + m + 1, 2)).toBe(3)
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 768 - m + 1, 3)).toBe(3)
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 768 - m - 1, 3)).toBe(2)
  })

  it('holds a count across breakpoints closer together than the margin', () => {
    // 400, 420 and 440 are all within 24px of 420: the count 2 (from 400) is still near.
    const close = { 0: 1, 400: 2, 420: 3, 440: 4 }
    expect(stickyMasonryColumns(close, 420, 2)).toBe(2)
    expect(stickyMasonryColumns(close, 420, 3)).toBe(3)
    expect(stickyMasonryColumns(close, 420, 4)).toBe(4)
    expect(stickyMasonryColumns(close, 420, 1)).toBe(1)
    expect(stickyMasonryColumns(close, 600, 1)).toBe(4)
  })

  it('is a function of the width and the previous count alone, and ignores a fixed count', () => {
    expect(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 770, 2)).toBe(stickyMasonryColumns(DEFAULT_MASONRY_COLUMNS, 770, 2))
    expect(stickyMasonryColumns(4, 770, 2)).toBe(4)
    expect(stickyMasonryColumns({ 0: 1 }, 5000, 7)).toBe(1)
  })
})

// The layout before the grid has a width (server render): the same column choice, as lengths in column
// widths plus px that CSS resolves against the grid's real width (#811).
describe('placeMasonryFallback', () => {
  const ratios = [1, 0.5, 2, 1, undefined, 1.5]
  const at = (len: { columns: number; px: number }, columns: number, gap: number, width: number) =>
    (len.columns * (width - gap * (columns - 1))) / columns + len.px

  it('gives each tile a height and a position that match placeMasonry at any width', () => {
    // No gap and no caption: the column choice does not depend on the width, so the fallback and the
    // measured layout agree at every width.
    for (const width of [200, 480, 913]) {
      const fallback = placeMasonryFallback({ ratios, columns: 3 })
      const exact = placeMasonry({ ratios, columns: 3, width })
      fallback.placements.forEach((f, i) => {
        const e = exact.placements[i]!
        expect(f.column).toBe(e.column)
        expect(at(f.left, 3, 0, width)).toBeCloseTo(e.left)
        expect(at(f.top, 3, 0, width)).toBeCloseTo(e.top)
        expect(at(f.width, 3, 0, width)).toBeCloseTo(e.width)
        expect(at(f.height, 3, 0, width)).toBeCloseTo(e.height)
      })
      expect(Math.max(...fallback.columnHeights.map((h) => at(h, 3, 0, width)))).toBeCloseTo(exact.height)
    }
  })

  it('counts the gap and the caption in the lengths, and matches placeMasonry at the width it chose columns at', () => {
    const fallback = placeMasonryFallback({ ratios, columns: 3, gap: 12, extraHeight: 30 })
    const exact = placeMasonry({ ratios, columns: 3, width: 480, gap: 12, extraHeight: 30 })
    fallback.placements.forEach((f, i) => {
      const e = exact.placements[i]!
      expect(f.column).toBe(e.column)
      expect(at(f.left, 3, 12, 480)).toBeCloseTo(e.left)
      expect(at(f.top, 3, 12, 480)).toBeCloseTo(e.top)
      expect(at(f.height, 3, 12, 480)).toBeCloseTo(e.height)
    })
    expect(Math.max(...fallback.columnHeights.map((h) => at(h, 3, 12, 480)))).toBeCloseTo(exact.height)
    // Heights are positive at any width: never zero before the measure.
    expect(fallback.placements.every((f) => at(f.height, 3, 12, 300) > 0)).toBe(true)
  })

  it('has no height for no items, and survives bad input', () => {
    expect(placeMasonryFallback({ ratios: [], columns: 2 }).columnHeights).toEqual([{ columns: 0, px: 0 }, { columns: 0, px: 0 }])
    const bad = placeMasonryFallback({ ratios: [0, NaN, -1], columns: 0, gap: NaN, extraHeight: -5 })
    expect(bad.columns).toBe(1)
    expect(bad.placements.every((p) => Number.isFinite(p.height.columns) && p.height.columns > 0)).toBe(true)
  })

  it('writes a length as a calc() in container query units', () => {
    expect(masonryLengthCss({ columns: 1, px: 0 }, 2, 12)).toBe('calc(0.5 * (100cqw - 12px) + 0px)')
    expect(masonryLengthCss({ columns: 3, px: 40 }, 3, 10)).toBe('calc(1 * (100cqw - 20px) + 40px)')
    // A gap that is not a usable number is 0, as in placeMasonry: never NaN or a negative in the CSS.
    expect(masonryLengthCss({ columns: 1, px: 0 }, 2, NaN)).toBe('calc(0.5 * (100cqw - 0px) + 0px)')
    expect(masonryLengthCss({ columns: 1, px: 0 }, 2, -5)).toBe('calc(0.5 * (100cqw - 0px) + 0px)')
  })
})
