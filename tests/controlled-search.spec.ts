import { test, expect } from '@playwright/test'
import { loadSelfHostedFonts } from './utils/test-helpers'

// Topbar's search input and CommandPalette's query, controlled by the page (#657, #658): no DOM
// queries into the components' own markup. Page: src/test-pages/ControlledSearchTestPage.tsx
// (?example=controlled-search). Behaviour only: no screenshots.

test.describe('Controlled search', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/?example=controlled-search')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
  })

  test('Topbar search is cleared, submitted and focused by the page', async ({ page }) => {
    const input = page.getByTestId('page-search')
    await input.fill('life')
    await expect(page.getByTestId('search-state')).toHaveText('life')
    await input.press('Enter')
    await expect(page.getByTestId('submitted')).toHaveText('life')

    await page.getByTestId('clear-search').click()
    await expect(input).toHaveValue('')
    await expect(page.getByTestId('search-state')).toHaveText('')

    await page.getByTestId('focus-search').click()
    await expect(input).toBeFocused()
    await input.blur()
    await page.keyboard.press('/')
    await expect(input).toBeFocused()
    // The shortcut key is not typed into the field.
    await expect(input).toHaveValue('')
  })

  test('CommandPalette opens with a query, reports keystrokes and shows highlighted results from the page', async ({ page }) => {
    await page.getByTestId('open-palette').click()
    const palette = page.getByTestId('entity-palette')
    await expect(palette).toBeVisible()
    const input = page.getByTestId('command-palette-input')
    await expect(input).toHaveValue('life')
    await expect(page.getByTestId('command-palette-item-life.organism')).toBeVisible()
    await expect(page.getByTestId('command-palette-item-schema.class')).toHaveCount(0)
    await expect(palette.locator('mark').first()).toHaveText('life')

    await input.fill('schema')
    await expect(page.getByTestId('typed')).toHaveText('schema')
    await expect(page.getByTestId('command-palette-item-schema.class')).toBeVisible()
    await expect(page.getByTestId('command-palette-item-life.organism')).toHaveCount(0)

    await page.keyboard.press('Enter')
    await expect(page.getByTestId('chosen')).toHaveText('schema.class')
    await expect(palette).toHaveCount(0)
  })
})
