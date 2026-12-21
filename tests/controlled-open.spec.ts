import { test, expect } from '@playwright/test'

// RowMenu, Select and FilterDropdown opened from outside their own trigger through `open` /
// `onOpenChange` (#611), and `defaultOpen`. Page: src/test-pages/ControlledOpenTestPage.tsx
// (?example=controlled-open). No screenshots: it checks what opens, what has focus and what each
// `onOpenChange` reported, in a real browser, where focus and the hook's key handling run for real.
test.describe('controlled open', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=controlled-open')
    await page.waitForLoadState('networkidle')
  })

  const log = (page: import('@playwright/test').Page) => page.getByTestId('log')

  test('RowMenu: a right-click opens it, the first action takes focus, Escape closes it and focus returns to the trigger', async ({ page }) => {
    await page.getByTestId('tile').click({ button: 'right', position: { x: 20, y: 20 } })
    const trigger = page.getByTestId('row-menu-trigger')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('row-menu-dropdown')).toBeVisible()
    await expect(page.getByTestId('row-menu-action-rename')).toBeFocused()
    // The caller opened it: nothing to report yet.
    await expect(log(page)).toHaveText('')

    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('row-menu-action-remove')).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByTestId('row-menu-dropdown')).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(log(page)).toHaveText('menu:false')
  })

  test('RowMenu: an action reports itself and then the close; an outside click reports the close', async ({ page }) => {
    const tile = page.getByTestId('tile')
    await tile.click({ button: 'right', position: { x: 20, y: 20 } })
    await page.getByTestId('row-menu-action-rename').click()
    await expect(page.getByTestId('row-menu-dropdown')).toHaveCount(0)
    await expect(log(page)).toHaveText('action:rename menu:false')

    await tile.click({ button: 'right', position: { x: 20, y: 20 } })
    await expect(page.getByTestId('row-menu-dropdown')).toBeVisible()
    await page.mouse.click(700, 500)
    await expect(page.getByTestId('row-menu-dropdown')).toHaveCount(0)
    await expect(log(page)).toHaveText('action:rename menu:false menu:false')
  })

  test('RowMenu: the trigger reports and the page decides', async ({ page }) => {
    const trigger = page.getByTestId('row-menu-trigger')
    await trigger.click()
    await expect(log(page)).toHaveText('menu:true')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await trigger.click()
    await expect(log(page)).toHaveText('menu:true menu:false')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  test('Select: a key press opens it with the first item focused, and the arrow keys and Enter work', async ({ page }) => {
    const trigger = page.getByTestId('shortcut-select-trigger')
    const panel = page.getByTestId('shortcut-select-panel')
    // The trigger is a select-only combobox (#690), not a button.
    await expect(page.getByRole('combobox')).toHaveCount(1)
    await expect(page.getByRole('combobox')).toHaveAttribute('data-testid', 'shortcut-select-trigger')
    await expect(panel).toBeHidden()
    await page.keyboard.press('o')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(panel).toBeVisible()
    await expect(page.getByTestId('shortcut-select-item-a')).toBeFocused()

    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('shortcut-select-item-b')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(panel).toBeHidden()
    await expect(trigger).toHaveText('Beta')
    await expect(trigger).toBeFocused()
    await expect(log(page)).toHaveText('select:false')
  })

  test('Select: Escape and an outside click each report the close', async ({ page }) => {
    await page.keyboard.press('o')
    await expect(page.getByTestId('shortcut-select-panel')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('shortcut-select-panel')).toBeHidden()
    await expect(page.getByTestId('shortcut-select-trigger')).toBeFocused()

    await page.keyboard.press('o')
    await expect(page.getByTestId('shortcut-select-panel')).toBeVisible()
    await page.mouse.click(700, 500)
    await expect(page.getByTestId('shortcut-select-panel')).toBeHidden()
    await expect(log(page)).toHaveText('select:false select:false')
  })

  test('FilterDropdown: a button opens it, Arrow Down moves from the first row, Escape closes it', async ({ page }) => {
    const trigger = page.getByTestId('filter-trigger')
    const panel = page.locator('.filter-dropdown__panel').first()
    await page.getByTestId('open-filter').click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const rows = panel.locator('.dropdown-item')
    await expect(rows.nth(0)).toBeFocused()

    await page.keyboard.press('ArrowDown')
    await expect(rows.nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
    await expect(log(page)).toHaveText('filter:false')
  })

  test('defaultOpen: a Select mounts open with its chosen row focused and working arrow keys', async ({ page }) => {
    await page.getByTestId('mount-select').click()
    const trigger = page.getByTestId('default-select-trigger')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('default-select-panel')).toBeVisible()
    // Alpha is the chosen value, so it is the row that takes focus.
    await expect(page.getByTestId('default-select-item-a')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('default-select-item-b')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(log(page)).toHaveText('default-select:false')
  })

  test('defaultOpen: a FilterDropdown mounts open with the first row focused and working arrow keys', async ({ page }) => {
    await page.getByTestId('mount-filter').click()
    const trigger = page.getByTestId('default-filter-trigger')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const rows = page.locator('.filter-dropdown__panel').last().locator('.dropdown-item')
    await expect(rows.nth(0)).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(rows.nth(1)).toBeFocused()
    // Picking a radio option closes it.
    await page.keyboard.press('Enter')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(log(page)).toHaveText('default-filter:false')
  })
})
