import { test, expect, type Page } from '@playwright/test'

// A page built on Heimdall keeps to the screen's width on a phone (#645): text fields are 16px on
// touch screens, so iOS Safari doesn't zoom in on focus, and the status bar's slots shrink.

// Pages whose fields cover the shared inputs (primitives), the key-value editor and entity picker
// (forms), the chat composer and the filter dropdown's search.
const PAGES = ['primitives', 'forms', 'chat', 'filter-dropdown-search']

const FIELDS =
  '.text-input, .number-input, .text-area, .topbar__search, .command-palette__input, .chat-composer__input, ' +
  '.filter-bar__search-input, .filter-dropdown__search-input, .entity-picker__input, .key-value-editor__row select'

async function fieldSizes(page: Page): Promise<{ cls: string; size: number }[]> {
  return page.locator(FIELDS).evaluateAll((els) =>
    els.map((el) => ({ cls: el.className, size: parseFloat(window.getComputedStyle(el).fontSize) })),
  )
}

test.describe('integration: text fields on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })

  for (const example of PAGES) {
    test(`every text field on the ${example} page is at least 16px`, async ({ page }) => {
      await page.goto(`/?example=${example}`)
      await page.waitForLoadState('networkidle')
      expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true)

      const sizes = await fieldSizes(page)
      expect(sizes.length).toBeGreaterThan(0)
      for (const field of sizes) expect(field.size, field.cls).toBeGreaterThanOrEqual(16)
    })
  }

  test('the shell framework page keeps every slot of the status bar on screen', async ({ page }) => {
    await page.goto('/?example=shell-framework')
    await page.waitForLoadState('networkidle')

    const width = await page.evaluate(() => document.documentElement.clientWidth)
    const slots = await page
      .locator('.statusbar__slot')
      .evaluateAll((els) => els.map((el) => ({ cls: el.className, right: el.getBoundingClientRect().right })))
    expect(slots.length).toBeGreaterThan(0)
    for (const slot of slots) expect(slot.right, slot.cls).toBeLessThanOrEqual(width + 0.5)
  })
})

test.describe('integration: text fields with a mouse', () => {
  test.use({ hasTouch: false, viewport: { width: 1200, height: 800 } })

  for (const example of PAGES) {
    test(`text fields on the ${example} page keep their desktop sizes, all under 16px`, async ({ page }) => {
      await page.goto(`/?example=${example}`)
      await page.waitForLoadState('networkidle')
      expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(false)

      const sizes = await fieldSizes(page)
      expect(sizes.length).toBeGreaterThan(0)
      for (const field of sizes) expect(field.size, field.cls).toBeLessThan(16)
    })
  }
})
