import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// Sidebar and ShellLayout's `sidebar` with no `collapsed` / `onCollapse`: the toggle keeps its own
// state (#424). Page: src/test-pages/SidebarUncontrolledTestPage.tsx (?example=sidebar-uncontrolled).

test.describe('Sidebar uncontrolled collapse', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?example=sidebar-uncontrolled')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await freezeAnimations(page)
  })

  test('toggle collapses and expands with no props', async ({ page }) => {
    const box = page.getByTestId('sidebar-plain')
    const sidebar = box.locator('.sidebar')
    await expect(sidebar).not.toHaveClass(/sidebar--collapsed/)
    await box.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(sidebar).toHaveClass(/sidebar--collapsed/)
    await expect(box).toHaveScreenshot('sidebar-uncontrolled-collapsed.png')
    await box.getByRole('button', { name: 'Expand sidebar' }).click()
    await expect(sidebar).not.toHaveClass(/sidebar--collapsed/)
  })

  test('defaultCollapsed seeds the initial state', async ({ page }) => {
    const box = page.getByTestId('sidebar-default-collapsed')
    await expect(box.locator('.sidebar')).toHaveClass(/sidebar--collapsed/)
    await box.getByRole('button', { name: 'Expand sidebar' }).click()
    await expect(box.locator('.sidebar')).not.toHaveClass(/sidebar--collapsed/)
  })

  test('onCollapse is still called when uncontrolled', async ({ page }) => {
    const box = page.getByTestId('sidebar-reporting')
    await box.getByRole('button', { name: 'Collapse sidebar' }).click()
    await box.getByRole('button', { name: 'Expand sidebar' }).click()
    await expect(page.getByTestId('reported')).toHaveText('true,false')
  })

  test('ShellLayout sidebar toggle works uncontrolled', async ({ page }) => {
    const shell = page.getByTestId('shell-uncontrolled')
    await shell.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(shell.locator('.sidebar')).toHaveClass(/sidebar--collapsed/)
    const w = await shell.locator('.shell-layout__sidebar-col').evaluate((el) => el.getBoundingClientRect().width)
    expect(w).toBeLessThan(100)
    await expect(shell).toHaveScreenshot('sidebar-uncontrolled-shell-collapsed.png')
  })
})
