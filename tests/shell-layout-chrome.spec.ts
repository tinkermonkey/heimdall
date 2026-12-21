import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// ShellLayout with no sidebar (#608, #609): no left column and no app title rail, the app's mark
// leading the topbar. Page: src/test-pages/ShellLayoutChromeTestPage.tsx
// (?example=shell-layout-chrome&variant=...).

async function open(page: Page, variant: string) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`/?example=shell-layout-chrome&variant=${variant}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await freezeAnimations(page)
}

test.describe('ShellLayout chrome', () => {
  test('no sidebar leaves no left column or app title rail', async ({ page }) => {
    for (const variant of ['no-sidebar', 'sidebar-false']) {
      await open(page, variant)
      await expect(page.locator('.shell-layout')).toBeVisible()
      await expect(page.locator('.shell-layout__sidebar-col')).toHaveCount(0)
      await expect(page.locator('.app-title')).toHaveCount(0)
      // The topbar and canvas start at the left edge of the shell.
      const left = await page.locator('.shell-layout__content').evaluate((el) => el.getBoundingClientRect().left)
      expect(left).toBe(0)
    }
    await open(page, 'no-sidebar')
    await expect(page).toHaveScreenshot('shell-layout-no-sidebar.png')

    // With a sidebar, the title stays in its header and the column keeps its width.
    await open(page, 'default')
    await expect(page.locator('.shell-layout__sidebar-col .app-title')).toHaveCount(1)
    await expect(page.locator('.shell-layout__app-mark')).toHaveCount(0)
    const width = await page.locator('.shell-layout__sidebar-col').evaluate((el) => el.getBoundingClientRect().width)
    expect(width).toBe(256)
  })

  test('the app mark leads the topbar, named for the app', async ({ page }) => {
    await open(page, 'no-sidebar')
    const mark = page.getByRole('img', { name: 'Image board' })
    await expect(mark).toHaveCount(1)
    const [markBox, crumbBox, topbarBox] = await Promise.all([
      mark.evaluate((el) => el.getBoundingClientRect().toJSON()),
      page.locator('.breadcrumbs').evaluate((el) => el.getBoundingClientRect().toJSON()),
      page.locator('.topbar').evaluate((el) => el.getBoundingClientRect().toJSON()),
    ])
    expect(markBox.right).toBeLessThanOrEqual(crumbBox.left)
    expect(markBox.top).toBeGreaterThanOrEqual(topbarBox.top)
    expect(markBox.bottom).toBeLessThanOrEqual(topbarBox.bottom)

    await open(page, 'custom-mark')
    await expect(page.locator('.shell-layout__app-mark .app-title__mark--custom svg')).toBeVisible()
    await expect(page).toHaveScreenshot('shell-layout-no-sidebar-custom-mark.png')

    // No `appTitle`: no mark either.
    await open(page, 'no-title')
    await expect(page.locator('.shell-layout__app-mark')).toHaveCount(0)
  })
})
