import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// Sidebar items nested past one level, and a parent that is a link with its own expand button
// (#469). Page: src/test-pages/SidebarNestedTestPage.tsx (?example=sidebar-nested).

test.describe('Sidebar nesting', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?example=sidebar-nested')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await freezeAnimations(page)
  })

  test('each level is indented one step further', async ({ page }) => {
    const box = page.getByTestId('sidebar-nested')
    const left = async (name: string) =>
      box.getByRole('link', { name, exact: false }).first().evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft))
    const house = await left('House 31')
    const runner = await left('House runner')
    const relay = await left('Runner relay')
    expect(house).toBe(34)
    expect(runner).toBe(48)
    expect(relay).toBe(62)
  })

  test('a parent with href is a link, and its chevron toggles its children', async ({ page }) => {
    const box = page.getByTestId('sidebar-nested')
    await box.getByRole('link', { name: /^House\s*31$/ }).click()
    await expect(page.getByTestId('selected')).toHaveText('house')
    await expect(box.getByRole('link', { name: /House graph/ })).toBeVisible()

    const toggle = box.getByRole('button', { name: 'Collapse House', exact: true })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await toggle.click()
    await expect(box.getByRole('link', { name: /House graph/ })).toHaveCount(0)
    await expect(box.getByRole('link', { name: /Runner relay/ })).toHaveCount(0)
    await box.getByRole('button', { name: 'Expand House', exact: true }).click()
    await expect(box.getByRole('link', { name: /Runner relay/ })).toBeVisible()
    await expect(page.getByTestId('selected')).toHaveText('house')
  })

  test('a parent without href stays the toggle', async ({ page }) => {
    const box = page.getByTestId('sidebar-nested')
    const suite = box.getByRole('button', { name: /Automation suite/ })
    await expect(suite).toHaveAttribute('aria-expanded', 'true')
    await suite.click()
    await expect(box.getByRole('link', { name: /^House\s*31$/ })).toHaveCount(0)
  })

  test('the active item at depth 3 is marked', async ({ page }) => {
    const box = page.getByTestId('sidebar-nested')
    await expect(box.getByRole('link', { name: /House runner/ })).toHaveAttribute('aria-current', 'page')
  })

  test('collapsed, only the top level shows', async ({ page }) => {
    const box = page.getByTestId('sidebar-nested')
    await box.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(box.locator('.sidebar__item--child')).toHaveCount(0)
    await expect(box.locator('.sidebar__item-toggle')).toHaveCount(0)
  })
})
