import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// MasonryGrid (#614): tiles at their own aspect ratio, each placed in the shortest column in item order.
// Screenshots on the light and the dark canvas at three widths (the default map gives 2, 3 and 4 columns);
// the order, the columns, the gap and the Tab order are asserted in the browser, from where the tiles sit.

const open = async (page: Page) => {
  await page.goto('/?example=masonry-grid')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
  await freezeAnimations(page)
  await expect(page.locator('#masonry-default li').first()).toHaveAttribute('data-column', /\d/)
}

interface Box {
  id: number
  left: number
  top: number
  width: number
  height: number
}

/** Where each tile of the grid in `section` sits, relative to the grid, in DOM order. */
const boxes = (page: Page, section: string): Promise<Box[]> =>
  page.evaluate((selector) => {
    const ul = document.querySelector(`${selector} ul`)!.getBoundingClientRect()
    return [...document.querySelectorAll(`${selector} li`)].map((li) => {
      const r = li.getBoundingClientRect()
      return {
        id: Number(li.querySelector('[data-tile]')!.getAttribute('data-tile')),
        left: Math.round((r.left - ul.left) * 100) / 100,
        top: Math.round((r.top - ul.top) * 100) / 100,
        width: Math.round(r.width * 100) / 100,
        height: Math.round(r.height * 100) / 100,
      }
    })
  }, section)

/** Checks the layout rule against the boxes alone: each tile sits in the shortest column of the tiles before it. */
function expectShortestColumnFirst(placed: Box[], gap: number) {
  const lefts = [...new Set(placed.map((b) => b.left))].sort((a, b) => a - b)
  const bottoms = lefts.map(() => 0)
  const used = lefts.map(() => 0)
  for (const box of placed) {
    let column = 0
    for (let c = 1; c < lefts.length; c++) if (bottoms[c]! < bottoms[column]! - 0.5) column = c
    expect(box.left, `tile ${box.id} column`).toBeCloseTo(lefts[column]!, 1)
    expect(box.top, `tile ${box.id} top`).toBeCloseTo(used[column]! === 0 ? 0 : bottoms[column]! + gap, 1)
    bottoms[column] = box.top + box.height
    used[column] = used[column]! + 1
  }
}

for (const [name, width, columns] of [
  ['phone', 480, 2],
  ['tablet', 900, 3],
  ['desktop', 1280, 4],
] as const) {
  test.describe(`MasonryGrid at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })
    test.beforeEach(async ({ page }) => open(page))

    test('matches the snapshot in both canvases', async ({ page }) => {
      const target = page.locator('#masonry-default')
      await expect(target).toHaveScreenshot(`masonry-grid-${name}-light.png`, { maxDiffPixelRatio: 0.01 })
      await applyDarkCanvasMode(page)
      await expect(target).toHaveScreenshot(`masonry-grid-${name}-dark.png`, { maxDiffPixelRatio: 0.01 })
    })

    test(`has ${columns} columns, the first row on top and each tile in the shortest column`, async ({ page }) => {
      const placed = await boxes(page, '#masonry-default')
      expect(new Set(placed.map((b) => b.left)).size).toBe(columns)
      // The first `columns` tiles are the top row, left to right.
      expect(placed.slice(0, columns).map((b) => b.top)).toEqual(new Array(columns).fill(0))
      expect(placed.slice(0, columns).map((b) => b.left)).toEqual([...placed.slice(0, columns).map((b) => b.left)].sort((a, b) => a - b))
      expectShortestColumnFirst(placed, 12)
    })

    test('keeps the DOM, and so the reading order, in item order', async ({ page }) => {
      const list = page.locator('#masonry-default ul')
      await expect(list).toHaveAttribute('role', 'list')
      await expect(list).toHaveAttribute('aria-label', 'Tiles, in reading order')
      const ids = await page.locator('#masonry-default li [data-tile]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-tile'))))
      expect(ids).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
    })

    test('tiles are the column width wide and ratio-shaped, 12px apart', async ({ page }) => {
      const placed = await boxes(page, '#masonry-default')
      const ratios = [0.75, 1.5, 1, 0.6, 1.78, 1, 0.8, 1.33, 0.67, 1.5, 1, 0.75, 1.2, 0.56, 1.78, 1, 0.9, 1.33]
      placed.forEach((b, i) => {
        expect(b.width).toBeCloseTo(placed[0]!.width, 1)
        expect(b.width / b.height).toBeCloseTo(ratios[i]!, 1)
      })
      const lefts = [...new Set(placed.map((b) => b.left))].sort((a, b) => a - b)
      expect(lefts[1]! - lefts[0]!).toBeCloseTo(placed[0]!.width + 12, 1)
    })

    test('Tab visits the tiles in item order', async ({ page }) => {
      await page.locator('#masonry-default [data-tile="1"]').focus()
      for (let id = 2; id <= 18; id++) {
        await page.keyboard.press('Tab')
        await expect(page.locator(`#masonry-default [data-tile="${id}"]`)).toBeFocused()
      }
    })
  })
}

test.describe('MasonryGrid, responsive to its own width', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('re-counts its columns when the window is resized', async ({ page }) => {
    await open(page)
    const count = async () => new Set((await boxes(page, '#masonry-default')).map((b) => b.left)).size
    expect(await count()).toBe(4)
    await page.setViewportSize({ width: 480, height: 900 })
    await expect.poll(count).toBe(2)
    await page.setViewportSize({ width: 900, height: 900 })
    await expect.poll(count).toBe(3)
    expectShortestColumnFirst(await boxes(page, '#masonry-default'), 12)
  })
})

test.describe('MasonryGrid with a caption under each tile', () => {
  test.use({ viewport: { width: 900, height: 900 } })
  test.beforeEach(async ({ page }) => {
    await open(page)
  })

  test('adds extraHeight to each tile, places by it and uses the 16px gap', async ({ page }) => {
    const placed = await boxes(page, '#masonry-captioned')
    expect(placed).toHaveLength(8)
    const ratios = [0.75, 1.5, 1, 0.6, 1.78, 1, 0.8, 1.33]
    placed.forEach((b, i) => expect(b.height - 36).toBeCloseTo(b.width / ratios[i]!, 1))
    expectShortestColumnFirst(placed, 16)
  })

  test('matches the snapshot in both canvases', async ({ page }) => {
    const target = page.locator('#masonry-captioned')
    await expect(target).toHaveScreenshot('masonry-grid-captioned-light.png', { maxDiffPixelRatio: 0.01 })
    await applyDarkCanvasMode(page)
    await expect(target).toHaveScreenshot('masonry-grid-captioned-dark.png', { maxDiffPixelRatio: 0.01 })
  })
})

test.describe('MasonryGrid before its first measure (server markup, #811)', () => {
  test.use({ viewport: { width: 900, height: 900 } })
  const RATIOS = [0.75, 1.5, 1, 0.6, 1.78, 1, 0.8, 1.33]

  test('gives every tile a height and a place at the smallest breakpoint\'s column count', async ({ page }) => {
    await open(page)
    // The markup is never hydrated here, so it is still in the layout a server render sends.
    await expect(page.locator('#masonry-unmeasured ul')).not.toHaveClass(/masonry-grid--placed/)
    await expect(page.locator('#masonry-unmeasured li[data-column]')).toHaveCount(0)
    const placed = await boxes(page, '#masonry-unmeasured')
    expect(placed).toHaveLength(8)
    // 2 columns, though the measured grid is 3 wide at this width: the fallback is the default map's first count.
    expect(new Set(placed.map((b) => b.left)).size).toBe(2)
    placed.forEach((b, i) => {
      expect(b.height, `tile ${b.id} height`).toBeGreaterThan(0)
      expect(b.width).toBeCloseTo(placed[0]!.width, 1)
      expect(b.width / b.height).toBeCloseTo(RATIOS[i]!, 1)
    })
    expectShortestColumnFirst(placed, 12)
    // The list is as tall as its tallest column, so the page below it does not start at zero.
    const listHeight = await page.locator('#masonry-unmeasured ul').evaluate((ul) => ul.getBoundingClientRect().height)
    const tallest = Math.max(...placed.map((b) => b.top + b.height))
    expect(listHeight).toBeCloseTo(tallest, 0)
  })

  test('scales with the grid\'s width', async ({ page }) => {
    await open(page)
    const before = await boxes(page, '#masonry-unmeasured')
    await page.setViewportSize({ width: 500, height: 900 })
    await expect.poll(async () => (await boxes(page, '#masonry-unmeasured'))[0]!.width).toBeLessThan(before[0]!.width)
    const after = await boxes(page, '#masonry-unmeasured')
    after.forEach((b, i) => expect(b.width / b.height).toBeCloseTo(RATIOS[i]!, 1))
  })
})

// The grid is measured with the page's scrollbar in or out: on a system with classic scrollbars a column
// change can show or hide it, and the width moves by its width (about 15px) across the breakpoint. The
// count must not follow that back (#811). The test page pads 24px each side, so the grid is 48px narrower
// than the viewport; headless Chromium hides scrollbars, so the widths here are set by hand.
test.describe('MasonryGrid at a breakpoint edge', () => {
  test.use({ viewport: { width: 1000, height: 900 } })
  const PAD = 48
  const gridWidth = (page: Page) => page.locator('#masonry-default ul').evaluate((ul) => ul.getBoundingClientRect().width)
  const columnCount = async (page: Page) => new Set((await boxes(page, '#masonry-default')).map((b) => b.left)).size

  /** Resizes so the grid is `width` px wide, and lets the grid's ResizeObserver run. */
  const resizeGridTo = async (page: Page, width: number) => {
    await page.setViewportSize({ width: width + PAD, height: 900 })
    await expect.poll(() => gridWidth(page)).toBe(width)
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }

  test('keeps 3 columns while the width wobbles by a scrollbar below 768, and 2 above it', async ({ page }) => {
    await open(page)
    await resizeGridTo(page, 790)
    await expect.poll(() => columnCount(page)).toBe(3)
    for (const width of [760, 775, 755, 775, 760]) {
      await resizeGridTo(page, width)
      expect(await columnCount(page), `${width}px wide, from 3`).toBe(3)
    }
    // Truly past the edge (more than 24px below 768): it follows.
    await resizeGridTo(page, 730)
    await expect.poll(() => columnCount(page)).toBe(2)
    for (const width of [745, 765, 750, 785, 770]) {
      await resizeGridTo(page, width)
      expect(await columnCount(page), `${width}px wide, from 2`).toBe(2)
    }
    await resizeGridTo(page, 800)
    await expect.poll(() => columnCount(page)).toBe(3)
  })

  test('leaves the count alone away from every edge', async ({ page }) => {
    await open(page)
    for (const [width, columns] of [[500, 2], [700, 2], [850, 3], [1050, 3], [1150, 4], [1350, 4], [1450, 5], [900, 3], [400, 2]] as const) {
      await resizeGridTo(page, width)
      await expect.poll(() => columnCount(page), `${width}px wide`).toBe(columns)
    }
  })
})
