import { test, expect } from '@playwright/test'

// layout="compound" group strips as keyboard targets (#489): role, name, state, Tab stop, Enter and
// Space, the roving-focus props (groupTabStopId, onGroupFocus, onGroupKeyDown, groupsRef) and a
// visible focus ring in both themes. DOM assertions only, so no screenshot baselines.
const strip = (id: string) => `[data-group-header="${id}"]`
// The pan/zoom transform of the world layer, which the group strips sit in.
const worldTransform = (page: import('@playwright/test').Page) =>
  page.locator('[data-group-id="platform"]').evaluate((el) => el.closest('g[transform]')?.getAttribute('transform') ?? '')

test.describe('integration: compound group keyboard (#489)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=compound-group-keyboard')
    await expect(page.locator('[data-group-id]')).toHaveCount(3)
  })

  test('a strip is a button named by the group label, pressed when selected', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'web tier', exact: true })).toHaveCount(1)
    await expect(page.locator(strip('web'))).toHaveAttribute('aria-pressed', 'false')
    await page.locator(strip('web')).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('group-selected')).toHaveText('web')
    await expect(page.locator(strip('web'))).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator(strip('data'))).toHaveAttribute('aria-pressed', 'false')
  })

  test('Space selects too', async ({ page }) => {
    await page.locator(strip('data')).focus()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('group-selected')).toHaveText('data')
  })

  test('groupTabStopId makes one strip the Tab stop', async ({ page }) => {
    await expect(page.locator(strip('platform'))).toHaveAttribute('tabindex', '0')
    await expect(page.locator(strip('web'))).toHaveAttribute('tabindex', '-1')
    await expect(page.locator(strip('data'))).toHaveAttribute('tabindex', '-1')
  })

  test('arrow keys move between groups through onGroupKeyDown and groupsRef, and report focus', async ({ page }) => {
    await page.locator(strip('platform')).focus()
    await expect(page.getByTestId('group-focused')).toHaveText('platform')
    await page.keyboard.press('ArrowDown')
    await expect(page.locator(strip('web'))).toBeFocused()
    await expect(page.getByTestId('group-focused')).toHaveText('web')
    await page.keyboard.press('ArrowDown')
    await expect(page.locator(strip('data'))).toBeFocused()
    await expect(page.locator(strip('data'))).toHaveAttribute('tabindex', '0')
    await expect(page.locator(strip('platform'))).toHaveAttribute('tabindex', '-1')
    await page.keyboard.press('ArrowUp')
    await expect(page.locator(strip('web'))).toBeFocused()
  })

  test('a handled arrow key does not pan the canvas, an unhandled one does', async ({ page }) => {
    await page.locator(strip('platform')).focus()
    const before = await worldTransform(page)
    await page.keyboard.press('ArrowDown')
    expect(await worldTransform(page)).toBe(before)
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => worldTransform(page)).not.toBe(before)
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`a focused strip shows a ring with 3:1 contrast on the ${theme} canvas`, async ({ page }) => {
      if (theme === 'dark') await page.evaluate(() => document.body.classList.add('dark-canvas'))
      await page.locator(strip('platform')).focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(page.locator(strip('platform'))).toBeFocused()
      const { stroke, width, bg } = await page.locator(strip('platform')).evaluate((el) => ({
        stroke: getComputedStyle(el).stroke,
        width: parseFloat(getComputedStyle(el).strokeWidth),
        bg: getComputedStyle(document.body).backgroundColor,
      }))
      expect(width).toBeGreaterThanOrEqual(2)
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const a = lum(rgb(stroke))
      const b = lum(rgb(bg))
      expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(3)
    })
  }
})
