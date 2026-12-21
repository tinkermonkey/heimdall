import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// ShellLayout's scroll model (#610): the canvas is the one padded scroller and a flex column, a
// ShellPage in fill mode makes a page edge to edge. Page: src/test-pages/ShellScrollTestPage.tsx
// (?example=shell-scroll&variant=...), at a desktop and a phone size.

const SIZES = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
]

async function open(page: Page, variant: string, size: (typeof SIZES)[number]) {
  await page.setViewportSize({ width: size.width, height: size.height })
  await page.goto(`/?example=shell-scroll&variant=${variant}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await freezeAnimations(page)
}

const rect = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect)

// The shell never lets the document scroll, and it ends at the bottom of the window.
async function expectShellFitsWindow(page: Page) {
  const m = await page.evaluate(() => ({
    docOverflow: document.documentElement.scrollHeight - window.innerHeight,
    scrollY: window.scrollY,
    shellBottom: document.querySelector('.shell-layout')!.getBoundingClientRect().bottom,
    statusbarBottom: document.querySelector('.statusbar')!.getBoundingClientRect().bottom,
    innerHeight: window.innerHeight,
  }))
  expect(m.docOverflow).toBeLessThanOrEqual(0)
  expect(m.scrollY).toBe(0)
  expect(m.shellBottom).toBe(m.innerHeight)
  expect(m.statusbarBottom).toBe(m.innerHeight)
}

test.describe('ShellLayout scroll model', () => {
  for (const size of SIZES) {
    test(`a header and a body fill the canvas without overflowing (${size.name})`, async ({ page }) => {
      await open(page, 'header-body', size)
      await expectShellFitsWindow(page)
      const canvas = page.locator('.shell-layout__canvas')
      expect(await canvas.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)

      const [c, header, body] = await Promise.all([
        rect(page, '.shell-layout__canvas'),
        rect(page, '[data-testid="page-header"]'),
        rect(page, '[data-testid="page-body"]'),
      ])
      const paddingBottom = await canvas.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))
      expect(header.height).toBe(40)
      expect(body.top).toBe(header.bottom)
      expect(Math.abs(body.bottom - (c.bottom - paddingBottom))).toBeLessThanOrEqual(1)

      // The body scrolls its own rows.
      const results = page.getByTestId('results-region')
      expect(await results.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
      if (size.name === 'desktop') await expect(page).toHaveScreenshot('shell-scroll-header-body.png')
    })

    test(`direct children keep their height and the canvas scrolls (${size.name})`, async ({ page }) => {
      await open(page, 'long', size)
      await expectShellFitsWindow(page)
      const canvas = page.locator('.shell-layout__canvas')
      const [clientHeight, scrollHeight] = await canvas.evaluate((el) => [el.clientHeight, el.scrollHeight])
      expect(scrollHeight).toBeGreaterThan(clientHeight)
      const [panel, table] = await Promise.all([rect(page, '[data-testid="long-panel"]'), rect(page, '.table')])
      // Neither is squeezed to fit the canvas.
      expect(panel.height).toBeGreaterThan(60)
      expect(table.height).toBeGreaterThan(clientHeight)
      expect(table.height).toBeGreaterThan(60 * 24)
    })

    test(`a sticky table header sticks to the canvas scroller (${size.name})`, async ({ page }) => {
      await open(page, 'long', size)
      const canvas = page.locator('.shell-layout__canvas')
      const th = page.locator('.table__header').first()
      const atRest = await th.evaluate((el) => el.getBoundingClientRect().top)
      const canvasTop = await canvas.evaluate((el) => el.getBoundingClientRect().top)
      expect(atRest).toBeGreaterThan(canvasTop + 20)
      await canvas.evaluate((el) => el.scrollTo(0, 600))
      expect(await canvas.evaluate((el) => el.scrollTop)).toBeGreaterThan(300)
      const stuck = await th.evaluate((el) => el.getBoundingClientRect().top)
      // Stuck inside the scrollport (Chromium holds it at the padding's inner edge), never scrolled away.
      const paddingTop = await canvas.evaluate((el) => parseFloat(getComputedStyle(el).paddingTop))
      expect(stuck).toBeGreaterThanOrEqual(canvasTop)
      expect(stuck).toBeLessThanOrEqual(canvasTop + paddingTop + 1)
    })

    test(`a fill page is edge to edge and its regions scroll on their own (${size.name})`, async ({ page }) => {
      await open(page, 'fill', size)
      await expectShellFitsWindow(page)
      const canvas = page.locator('.shell-layout__canvas')
      const style = await canvas.evaluate((el) => {
        const s = getComputedStyle(el)
        return { padding: s.padding, overflow: s.overflowY, gutter: s.scrollbarGutter }
      })
      expect(style.padding).toBe('0px')
      expect(['hidden', 'clip']).toContain(style.overflow)
      expect(await canvas.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)

      const [c, fill] = await Promise.all([rect(page, '.shell-layout__canvas'), rect(page, '[data-testid="fill-page"]')])
      expect(fill.left).toBe(c.left)
      expect(fill.top).toBe(c.top)
      expect(fill.width).toBe(c.width)
      expect(fill.height).toBe(c.height)

      const results = page.getByTestId('results-region')
      expect(await results.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
      await results.evaluate((el) => el.scrollTo(0, 120))
      expect(await results.evaluate((el) => el.scrollTop)).toBe(120)
      expect(await canvas.evaluate((el) => el.scrollTop)).toBe(0)
      await results.evaluate((el) => el.scrollTo(0, 0))
      await expect(page).toHaveScreenshot(`shell-scroll-fill-${size.name}.png`)

      // A SplitPane that is `height: 100%` of a `flex: 1; min-height: 0` body fills the rest.
      await open(page, 'fill-split', size)
      const [body, first] = await Promise.all([rect(page, '[data-testid="page-body"]'), rect(page, '[data-testid="results-region"]')])
      expect(Math.abs(first.height - body.height)).toBeLessThanOrEqual(1)
      expect(Math.abs(body.bottom - c.bottom)).toBeLessThanOrEqual(1)
    })
  }
})
