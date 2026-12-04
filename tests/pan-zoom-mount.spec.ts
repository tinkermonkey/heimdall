import { test, expect, type Page } from '@playwright/test'

// A custom diagram on usePanZoom, framed by a zoomTo + panTo in a layout effect on mount, with
// the stock GraphToolbar driven through its `controls` prop (no GraphCanvas). DOM geometry only.
const viewport = async (page: Page) =>
  JSON.parse((await page.getByTestId('pz-viewport').textContent()) ?? '{}') as { x: number; y: number; zoom: number }

test.describe('pan-zoom-mount', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=pan-zoom-mount')
    await page.getByTestId('pz-container').waitFor()
  })

  test('a zoomTo and panTo made in a layout effect on mount are kept', async ({ page }) => {
    await page.waitForTimeout(300)
    expect(await viewport(page)).toEqual({ x: 40, y: 50, zoom: 2 })
    await expect(page.getByTestId('pz-content')).toHaveAttribute('transform', 'matrix(2, 0, 0, 2, 40, 50)')
  })

  test('the toolbar works outside a GraphCanvas, without the galaxy toggle', async ({ page }) => {
    const toolbar = page.locator('.graph-toolbar')
    await expect(toolbar.getByRole('button', { name: 'Zoom in' })).toBeVisible()
    await expect(toolbar.getByRole('button', { name: /live simulation/i })).toHaveCount(0)
    await toolbar.getByRole('button', { name: 'Zoom in' }).click()
    expect((await viewport(page)).zoom).toBeCloseTo(2.6, 5)
    await toolbar.getByRole('button', { name: 'Zoom to fit' }).click()
    expect(await viewport(page)).toEqual({ x: 0, y: 0, zoom: 1 })
    await toolbar.getByRole('button', { name: 'Lock pan and zoom' }).click()
    await expect(toolbar.getByRole('button', { name: 'Unlock pan and zoom' })).toHaveAttribute('aria-pressed', 'true')
    // `locked` reaches usePanZoom: a wheel zoom no longer moves the viewport.
    const before = await viewport(page)
    await page.getByTestId('pz-container').hover()
    await page.mouse.wheel(0, -300)
    await page.waitForTimeout(200)
    expect(await viewport(page)).toEqual(before)
  })
})
