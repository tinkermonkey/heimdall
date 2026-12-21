import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// ShellLayout is an ordinary page (#610): it is at least the viewport tall, grows with its content, and
// the window scrolls, with the titlebar, topbar, sidebar and statusbar sticky. <ShellPage mode="fill">
// makes the shell exactly the viewport tall and the page's own regions scroll.
// Page: src/test-pages/ShellScrollTestPage.tsx (?example=shell-scroll&variant=...), at a desktop and a phone size.

const SIZES = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
]
type Size = (typeof SIZES)[number]

async function open(page: Page, query: string, size: Size) {
  await page.setViewportSize({ width: size.width, height: size.height })
  await page.goto(`/?example=shell-scroll&${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await freezeAnimations(page)
}

const rect = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect)

const metrics = (page: Page) =>
  page.evaluate(() => ({
    docHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    scrollY: window.scrollY,
  }))

test.describe('ShellLayout document flow', () => {
  for (const size of SIZES) {
    test(`a short page fills the window to the statusbar without scrolling it (${size.name})`, async ({ page }) => {
      await open(page, 'variant=short', size)
      const m = await metrics(page)
      expect(m.docHeight).toBe(m.innerHeight)
      const [canvas, statusbar, shell] = await Promise.all([
        rect(page, '.shell-layout__canvas'),
        rect(page, '.statusbar'),
        rect(page, '.shell-layout'),
      ])
      expect(canvas.bottom).toBe(statusbar.top)
      expect(statusbar.bottom).toBe(m.innerHeight)
      expect(shell.height).toBe(m.innerHeight)
    })

    test(`a long page scrolls the window, not the canvas, and the chrome stays in view (${size.name})`, async ({ page }) => {
      await open(page, 'variant=long&titlebar=1', size)
      const before = await metrics(page)
      expect(before.docHeight).toBeGreaterThan(before.innerHeight * 2)
      const canvasStyle = await page.locator('.shell-layout__canvas').evaluate((el) => {
        const s = getComputedStyle(el)
        return { overflowY: s.overflowY, display: s.display, scroll: el.scrollHeight - el.clientHeight, gutter: s.scrollbarGutter }
      })
      expect(canvasStyle).toEqual({ overflowY: 'visible', display: 'block', scroll: 0, gutter: 'auto' })

      await page.evaluate(() => window.scrollTo(0, 900))
      expect((await metrics(page)).scrollY).toBe(900)
      const [titlebar, topbar, statusbar] = await Promise.all([rect(page, '.titlebar'), rect(page, '.topbar'), rect(page, '.statusbar')])
      expect(titlebar.top).toBe(0)
      expect(topbar.top).toBe(titlebar.bottom)
      expect(statusbar.bottom).toBe(before.innerHeight)
      // The canvas moved under the chrome.
      expect((await rect(page, '.shell-layout__canvas')).top).toBeLessThan(0)
    })

    test(`--shell-sticky-top is the chrome above the page, and a sticky table header sits under it (${size.name})`, async ({ page }) => {
      await open(page, 'variant=long&titlebar=1', size)
      const sticky = await page.getByTestId('long-panel').evaluate((el) => {
        const probe = document.createElement('div')
        probe.style.height = 'var(--shell-sticky-top)'
        el.appendChild(probe)
        const h = probe.getBoundingClientRect().height
        probe.remove()
        return h
      })
      const topbar = await rect(page, '.topbar')
      expect(sticky).toBe(topbar.bottom)
      expect(sticky).toBe(96)

      await page.evaluate(() => window.scrollTo(0, 1200))
      const th = await rect(page, '.table__header')
      expect(th.top).toBe((await rect(page, '.topbar')).bottom)
    })

    test(`scrollIntoView and anchors land between the topbar and the statusbar (${size.name})`, async ({ page }) => {
      await open(page, 'variant=long', size)
      await page.getByTestId('end-heading').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      const [h, topbar] = await Promise.all([rect(page, '[data-testid="end-heading"]'), rect(page, '.topbar')])
      expect(h.top).toBeGreaterThanOrEqual(topbar.bottom)
      await page.getByTestId('end-heading').evaluate((el) => el.scrollIntoView({ block: 'end' }))
      const [h2, statusbar] = await Promise.all([rect(page, '[data-testid="end-heading"]'), rect(page, '.statusbar')])
      expect(h2.bottom).toBeLessThanOrEqual(statusbar.top)
    })

    test(`a fill page is exactly the window, edge to edge, and its regions scroll on their own (${size.name})`, async ({ page }) => {
      await open(page, 'variant=fill', size)
      const m = await metrics(page)
      expect(m.docHeight).toBe(m.innerHeight)
      const canvas = page.locator('.shell-layout__canvas')
      expect(await canvas.evaluate((el) => getComputedStyle(el).padding)).toBe('0px')
      expect(await canvas.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)

      const [c, fill, statusbar] = await Promise.all([
        rect(page, '.shell-layout__canvas'),
        rect(page, '[data-testid="fill-page"]'),
        rect(page, '.statusbar'),
      ])
      expect(fill.left).toBe(c.left)
      expect(fill.top).toBe(c.top)
      expect(fill.width).toBe(c.width)
      expect(fill.height).toBe(c.height)
      expect(c.bottom).toBe(statusbar.top)

      const results = page.getByTestId('results-region')
      expect(await results.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
      await results.evaluate((el) => el.scrollTo(0, 120))
      expect(await results.evaluate((el) => el.scrollTop)).toBe(120)
      expect((await metrics(page)).scrollY).toBe(0)
      await results.evaluate((el) => el.scrollTo(0, 0))
      await expect(page).toHaveScreenshot(`shell-scroll-fill-${size.name}.png`)

      // A SplitPane that is `height: 100%` of a `flex: 1; min-height: 0` body fills the rest.
      await open(page, 'variant=fill-split', size)
      const [body, first, c2] = await Promise.all([
        rect(page, '[data-testid="page-body"]'),
        rect(page, '[data-testid="results-region"]'),
        rect(page, '.shell-layout__canvas'),
      ])
      expect(Math.abs(first.height - body.height)).toBeLessThanOrEqual(1)
      expect(Math.abs(body.bottom - c2.bottom)).toBeLessThanOrEqual(1)
    })
  }

  test('a long page scrolled: sticky chrome and table header', async ({ page }) => {
    await open(page, 'variant=long', SIZES[0])
    await page.evaluate(() => window.scrollTo(0, 700))
    await expect(page).toHaveScreenshot('shell-scroll-long-scrolled.png')
  })

  test('the sidebar stays beside a long page, expanded and collapsed (desktop)', async ({ page }) => {
    for (const [state, width] of [['expanded', 256], ['collapsed', 64]] as const) {
      await open(page, `variant=long&sidebar=${state}&titlebar=1`, SIZES[0])
      await page.evaluate(() => window.scrollTo(0, 700))
      const [col, titlebar, statusbar, canvas] = await Promise.all([
        rect(page, '.shell-layout__sidebar-col'),
        rect(page, '.titlebar'),
        rect(page, '.statusbar'),
        rect(page, '.shell-layout__canvas'),
      ])
      expect(col.width).toBe(width)
      expect(col.top).toBe(titlebar.bottom)
      expect(col.bottom).toBe(statusbar.top)
      expect(canvas.left).toBe(col.right)
      await expect(page).toHaveScreenshot(`shell-scroll-sidebar-${state}.png`)
    }
  })

  test('the sidebar column is full height beside a short page', async ({ page }) => {
    await open(page, 'variant=short&sidebar=expanded', SIZES[0])
    const [col, statusbar] = await Promise.all([rect(page, '.shell-layout__sidebar-col'), rect(page, '.statusbar')])
    expect(col.bottom).toBe(statusbar.top)
  })

  test('on a phone the sidebar is the drawer and the mobile header sticks', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&topbar=none', SIZES[1])
    expect(await page.locator('.shell-layout__sidebar-col').count()).toBe(0)
    await page.evaluate(() => window.scrollTo(0, 900))
    const header = await rect(page, '.shell-layout__mobile-header')
    expect(header.top).toBe(0)
    expect(header.height).toBe(56)
    await page.getByRole('button', { name: 'Open sidebar menu' }).click()
    await expect(page.getByRole('navigation', { name: 'Sidebar navigation' }).last()).toBeVisible()
    await expect(page).toHaveScreenshot('shell-scroll-sidebar-mobile.png')
  })
})
