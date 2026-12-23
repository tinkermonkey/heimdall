// Placement for MasonryGrid (#614): order, the shortest column, ties to the left, and the column count per width.
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MASONRY_COLUMNS,
  placeMasonry,
  masonryRatio,
  resolveMasonryColumns,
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
