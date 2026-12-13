import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode } from './utils/test-helpers'

test.describe('integration: FilterDropdown search', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=filter-dropdown-search')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
    await freezeAnimations(page)
  })

  const checkbox = (page: import('@playwright/test').Page) => page.getByTestId('checkbox-search')
  const options = (page: import('@playwright/test').Page) => page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item]')
  const search = (page: import('@playwright/test').Page) => page.getByRole('textbox', { name: 'Search layers' })

  test('focuses the search input when the panel opens', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await expect(search(page)).toBeFocused()
    await expect(options(page)).toHaveCount(12)
  })

  test('typing filters the options by label, case-insensitively', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('DATA')
    await expect(options(page)).toHaveText([/data-model/, /datastore/])
  })

  test('a section with no matching option hides, title and all', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('ux')
    await expect(options(page)).toHaveCount(1)
    const titles = page.locator('.filter-dropdown__panel:not([hidden]) .dropdown-section-title')
    await expect(titles.filter({ hasText: 'Model' })).toBeHidden()
    await expect(titles.filter({ hasText: 'Views' })).toBeVisible()
  })

  test('shows an empty state when nothing matches', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('zzz')
    await expect(options(page)).toHaveCount(0)
    await expect(page.getByRole('status')).toHaveText('No options match.')
    await search(page).fill('')
    await expect(page.getByRole('status')).toHaveCount(0)
    await expect(options(page)).toHaveCount(12)
  })

  test('selections made out of view are kept', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('security')
    await options(page).first().click()
    await expect(page.getByTestId('layers-selected')).toHaveText('api,security')

    // api is filtered out now; it stays selected
    await search(page).fill('ux')
    await expect(options(page)).toHaveCount(1)
    await expect(page.getByTestId('layers-selected')).toHaveText('api,security')
    await expect(checkbox(page).locator('.filter-dropdown__summary')).toHaveText('2 selected')

    // and it is still checked when it comes back
    await search(page).fill('')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item=\"api\"]')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item=\"security\"]')).toHaveAttribute('aria-selected', 'true')
  })

  test('the query clears when the panel closes', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('ux')
    await page.keyboard.press('Escape')
    await expect(page.locator('.filter-dropdown__panel').first()).toBeHidden()
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await expect(search(page)).toHaveValue('')
    await expect(options(page)).toHaveCount(12)
  })

  test('keyboard: ArrowDown moves from the input to the first match, ArrowUp from it back', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('data')
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item=\"data-model\"]')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item=\"datastore\"]')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect(search(page)).toBeFocused()
  })

  test('keyboard: Tab goes from the input into the options, Space toggles, Escape returns focus to the trigger', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('apm')
    await page.keyboard.press('Tab')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item=\"apm\"]')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('layers-selected')).toHaveText('api,apm')
    await page.keyboard.press('Escape')
    await expect(checkbox(page).locator('.filter-dropdown__trigger')).toBeFocused()
  })

  test('keyboard: Home and End move the caret in the input, not the focus', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('data')
    await page.keyboard.press('Home')
    await expect(search(page)).toBeFocused()
    await page.keyboard.press('End')
    await expect(search(page)).toBeFocused()
  })

  test('hovering an option does not pull focus out of the input mid-word', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await page.keyboard.type('da')
    await options(page).first().hover()
    await page.keyboard.type('ta')
    await expect(search(page)).toBeFocused()
    await expect(search(page)).toHaveValue('data')
    await expect(options(page)).toHaveCount(2)
  })

  test('keyboard: Tab and ArrowDown still leave the input after an option was clicked and the input clicked again', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('security')
    await options(page).first().click()
    await search(page).click()
    await page.keyboard.press('Tab')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item="security"]')).toBeFocused()
    await search(page).click()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('.filter-dropdown__panel:not([hidden]) [data-dropdown-item="security"]')).toBeFocused()
  })

  test('radio mode: filters, selects a match and closes', async ({ page }) => {
    const radio = page.getByTestId('radio-search')
    await radio.locator('.filter-dropdown__trigger').click()
    await page.getByRole('textbox', { name: 'Search kinds' }).fill('rel')
    await expect(options(page)).toHaveCount(1)
    await options(page).first().click()
    await expect(page.getByTestId('kind-selected')).toHaveText('relationship')
    await expect(page.locator('.filter-dropdown__panel').nth(1)).toBeHidden()
  })

  test('exposes a dialog holding a named search and a listbox', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    const dialog = page.getByRole('dialog', { name: 'Layers' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('search')).toBeVisible()
    await expect(dialog.getByRole('listbox')).toBeVisible()
  })

  test('visual snapshot of the search panel with a query', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('data')
    await expect(page).toHaveScreenshot('filter-dropdown-search.png')
  })

  test('visual snapshot of the empty state', async ({ page }) => {
    await checkbox(page).locator('.filter-dropdown__trigger').click()
    await search(page).fill('zzz')
    await expect(page).toHaveScreenshot('filter-dropdown-search-empty.png')
  })

  test.describe('dark canvas', () => {
    test('visual snapshot of the search panel - dark', async ({ page }) => {
      await applyDarkCanvasMode(page)
      await checkbox(page).locator('.filter-dropdown__trigger').click()
      await search(page).fill('data')
      await expect(page).toHaveScreenshot('filter-dropdown-search-dark.png')
    })
  })
})
