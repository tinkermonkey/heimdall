import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts, assertFontsLoaded } from './utils/test-helpers'

test.describe('AppTitle mark prop and positioned ShellLayout canvas', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=app-title-mark')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
    await freezeAnimations(page)
  })

  test('a mark replaces the amber mark and fits the 28px slot', async ({ page }) => {
    const gallery = page.locator('#mark-gallery')
    const marks = gallery.locator('.app-title__mark')
    await expect(marks).toHaveCount(3)
    await expect(marks.nth(0)).not.toHaveClass(/app-title__mark--custom/)
    await expect(marks.nth(1)).toHaveClass(/app-title__mark--custom/)
    await expect(marks.nth(2)).toHaveClass(/app-title__mark--custom/)
    await expect(marks.nth(1).locator('svg')).toBeVisible()
    const custom = await marks.nth(1).evaluate((el) => {
      const cs = getComputedStyle(el)
      const after = getComputedStyle(el, '::after')
      return { w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, bg: cs.backgroundImage, after: after.display }
    })
    expect(custom).toEqual({ w: 28, h: 28, bg: 'none', after: 'none' })
    await expect(gallery).toHaveScreenshot('app-title-mark.png', { maxDiffPixelRatio: 0.01 })
  })

  test('the shell sidebar title uses the mark prop too', async ({ page }) => {
    await expect(page.locator('.shell-layout .app-title__mark--custom').first()).toBeVisible()
  })

  test('absolutely positioned page content is positioned against the canvas', async ({ page }) => {
    const canvas = page.locator('.shell-layout__canvas')
    const probe = page.getByTestId('canvas-probe')
    expect(await probe.evaluate((el) => (el as HTMLElement).offsetParent === document.querySelector('.shell-layout__canvas'))).toBe(true)
    expect(await canvas.evaluate((el) => getComputedStyle(el).position)).toBe('relative')
    // Its offsets are the canvas's, 300vh down: the page grows to hold it and the window scrolls to it.
    const [offsetTop, innerHeight, scrollHeight] = await Promise.all([
      probe.evaluate((el) => (el as HTMLElement).offsetTop),
      page.evaluate(() => window.innerHeight),
      page.evaluate(() => document.documentElement.scrollHeight),
    ])
    expect(offsetTop).toBe(innerHeight * 3)
    expect(scrollHeight).toBeGreaterThan(innerHeight * 3)
  })
})
