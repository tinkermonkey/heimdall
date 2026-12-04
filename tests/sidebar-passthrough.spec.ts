import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// What a data-heavy tree needs from Sidebar (#485): data-* / title / aria-label on a row, status
// rows, a parent that selects as well as toggles, a section with no title.
// Page: src/test-pages/SidebarPassthroughTestPage.tsx (?example=sidebar-passthrough).

test.describe('Sidebar passthrough, status rows and selectable parents', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?example=sidebar-passthrough')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await freezeAnimations(page)
  })

  test('a row carries its data attributes, title and accessible name', async ({ page }) => {
    const row = page.getByTestId('nav-c4-containers')
    await expect(row).toHaveAttribute('data-parts', '3')
    await expect(row).toHaveAttribute('title', 'Containers, 3 parts')
    await expect(row).toHaveAccessibleName('Containers, 3 parts')
    const changeset = page.getByTestId('nav-changeset-plan')
    await expect(changeset).toHaveAttribute('data-purpose', 'feature')
    await expect(changeset).toHaveAttribute('data-recorded', 'false')
    await expect(changeset).toHaveAccessibleName('my-plan · Feature')
    // A row without them has none.
    await expect(page.getByTestId('nav-c4-api')).not.toHaveAttribute('title')
    await expect(page.getByTestId('nav-c4-api')).not.toHaveAttribute('aria-label')
  })

  test('a status row is polite status text, not an item', async ({ page }) => {
    const status = page.getByTestId('nav-architecture-status')
    await expect(status).toHaveAttribute('role', 'status')
    await expect(status).toHaveText('Loading…')
    await expect(status).toHaveAttribute('data-load-state', 'loading')
    expect(await status.evaluate((el) => el.tagName)).toBe('DIV')
    await expect(page.getByRole('status')).toHaveCount(2)
    // Not a button or link: clicking it selects nothing.
    await status.click()
    await expect(page.getByTestId('selected')).toHaveText('')
    // Indented like the items at its depth (depth 3: 34px + 14px).
    expect(await status.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft))).toBe(48)
  })

  test('a selectable parent selects from its label and toggles from its chevron', async ({ page }) => {
    const box = page.getByTestId('sidebar-passthrough')
    const row = page.getByTestId('nav-c4-containers')
    await expect(row).toHaveAttribute('aria-current', 'page')
    await expect(row).not.toHaveAttribute('aria-expanded')

    await box.getByTestId('nav-section-architecture').click()
    await expect(page.getByTestId('selected')).toHaveText('architecture')
    await expect(box.getByTestId('nav-c4-context')).toBeVisible()
    await expect(box.getByTestId('nav-section-architecture')).toHaveAttribute('aria-current', 'page')

    const toggle = box.getByRole('button', { name: 'Collapse Architecture', exact: true })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await toggle.click()
    await expect(box.getByTestId('nav-c4-context')).toHaveCount(0)
    await expect(page.getByTestId('selected')).toHaveText('architecture')
    await box.getByRole('button', { name: 'Expand Architecture', exact: true }).click()
    await expect(box.getByTestId('nav-c4-context')).toBeVisible()
  })

  test('a parent that is not selectable is still only the toggle', async ({ page }) => {
    const box = page.getByTestId('sidebar-passthrough')
    const parent = box.getByRole('button', { name: /^Changesets/ })
    await expect(parent).toHaveAttribute('aria-expanded', 'true')
    await parent.click()
    await expect(page.getByTestId('nav-changeset-plan')).toHaveCount(0)
    await expect(page.getByTestId('selected')).toHaveText('')
  })

  test('a section with no title has no heading, and a titled one still does', async ({ page }) => {
    const box = page.getByTestId('sidebar-passthrough')
    await expect(box.locator('.sidebar__section')).toHaveCount(2)
    await expect(box.locator('.sidebar__section-title')).toHaveText(['Titled section'])
  })

  test('collapsed, status rows and nested rows are hidden and a selectable parent selects', async ({ page }) => {
    const box = page.getByTestId('sidebar-passthrough')
    await box.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(box.locator('.sidebar__status')).toHaveCount(0)
    await expect(box.locator('.sidebar__item-toggle')).toHaveCount(0)
    await box.getByTestId('nav-section-architecture').click()
    await expect(page.getByTestId('selected')).toHaveText('architecture')
  })
})
