import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, loadSelfHostedFonts } from './utils/test-helpers'

// Pagination and Table's `footer` slot (#664). Page: src/test-pages/PaginationTestPage.tsx
// (?example=pagination). Snapshots: under a Table, the first page, and compact, in both canvases.

async function open(page: Page) {
  await page.setViewportSize({ width: 800, height: 1500 })
  await page.goto('/?example=pagination')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

test.describe('Pagination', () => {
  test.describe('snapshots', () => {
    test.beforeEach(async ({ page }) => open(page))

    for (const section of ['pagination-table', 'pagination-first', 'pagination-compact']) {
      test(`${section} matches the snapshot in both canvases`, async ({ page }) => {
        const target = page.getByTestId(section)
        await expect(target).toHaveScreenshot(`${section}-light.png`)
        await applyDarkCanvasMode(page)
        await expect(target).toHaveScreenshot(`${section}-dark.png`)
      })
    }
  })

  test.describe('under a Table', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('is a nav labelled "Pagination" in a tfoot row that spans the table', async ({ page }) => {
      const table = page.getByTestId('live-table')
      const footer = table.locator('tfoot')
      await expect(footer.locator('tr')).toHaveCount(1)
      await expect(footer.locator('td')).toHaveAttribute('colspan', '3')
      await expect(footer.getByRole('navigation', { name: 'Pagination' })).toBeVisible()
      const [tableBox, cellBox] = await Promise.all([table.boundingBox(), footer.locator('td').boundingBox()])
      expect(Math.abs(cellBox!.width - (tableBox!.width - 2))).toBeLessThanOrEqual(1)
    })

    test('the table draws the border between the rows and the footer, the pager draws none', async ({ page }) => {
      const table = page.getByTestId('live-table')
      const cell = table.locator('tfoot td')
      expect(await cell.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px')
      expect(await table.locator('tbody tr').last().locator('td').first().evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('0px')
      expect(await table.locator('nav').evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px')
    })

    test('draws no bar when the pager renders nothing', async ({ page }) => {
      const empty = page.getByTestId('pagination-empty')
      await expect(empty.getByRole('navigation')).toHaveCount(0)
      await expect(empty.locator('tfoot td')).toBeEmpty()
      expect((await empty.locator('tfoot td').boundingBox())!.height).toBeLessThanOrEqual(1)
    })
  })

  test.describe('keyboard and screen reader', () => {
    test.beforeEach(async ({ page }) => open(page))

    const live = (page: Page) => page.getByTestId('live-table').locator('[aria-live="polite"]')
    const next = (page: Page) => page.getByTestId('live-table').getByRole('button', { name: 'Next page' })
    const previous = (page: Page) => page.getByTestId('live-table').getByRole('button', { name: 'Previous page' })

    test('the live label and the page label read 1–50 of 208, Page 1 of 5', async ({ page }) => {
      const nav = page.getByTestId('live-table').getByRole('navigation', { name: 'Pagination' })
      await expect(live(page)).toHaveText('1–50 of 208')
      await expect(nav).toContainText('Page 1 of 5')
      await expect(previous(page)).toBeDisabled()
      await expect(next(page)).toBeEnabled()
    })

    test('Enter and Space on a focused button page, and Shift+Tab goes back to previous', async ({ page }) => {
      await next(page).focus()
      await page.keyboard.press('Enter')
      await expect(live(page)).toHaveText('51–100 of 208')
      await page.keyboard.press('Space')
      await expect(live(page)).toHaveText('101–150 of 208')
      await expect(page.getByTestId('live-state')).toHaveText('page=3 pageSize=50')
      await page.keyboard.press('Shift+Tab')
      await expect(previous(page)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(live(page)).toHaveText('51–100 of 208')
    })

    test('Tab order runs from the Rows picker to previous to next', async ({ page }) => {
      await next(page).focus()
      await page.keyboard.press('Enter')
      const picker = page.getByTestId('live-table').getByRole('combobox', { name: 'Rows' })
      await picker.focus()
      await page.keyboard.press('Tab')
      await expect(previous(page)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(next(page)).toBeFocused()
    })

    test('disabled previous is skipped by Tab', async ({ page }) => {
      const picker = page.getByTestId('live-table').getByRole('combobox', { name: 'Rows' })
      await picker.focus()
      await page.keyboard.press('Tab')
      await expect(next(page)).toBeFocused()
    })

    test('paging to the last page moves focus off the button that just went disabled', async ({ page }) => {
      await next(page).focus()
      for (let i = 0; i < 4; i++) await page.keyboard.press('Enter')
      await expect(live(page)).toHaveText('201–208 of 208')
      await expect(next(page)).toBeDisabled()
      await expect(previous(page)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(live(page)).toHaveText('151–200 of 208')
    })

    test('paging back to the first page moves focus to next', async ({ page }) => {
      await next(page).focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Shift+Tab')
      await expect(previous(page)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(previous(page)).toBeDisabled()
      await expect(next(page)).toBeFocused()
    })

    test('the Rows picker opens from the keyboard, picks a size and starts again at page 1', async ({ page }) => {
      await next(page).focus()
      await page.keyboard.press('Enter')
      await expect(live(page)).toHaveText('51–100 of 208')
      const picker = page.getByTestId('live-table').getByRole('combobox', { name: 'Rows' })
      await picker.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('option', { name: '50' })).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(page.getByRole('option', { name: '25' })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('live-state')).toHaveText('page=1 pageSize=25')
      await expect(live(page)).toHaveText('1–25 of 208')
      await expect(page.getByTestId('live-table')).toContainText('Page 1 of 9')
      await expect(picker).toBeFocused()
    })

    test('the Rows panel opens above the footer without being clipped by the table', async ({ page }) => {
      const picker = page.getByTestId('live-table').getByRole('combobox', { name: 'Rows' })
      await picker.click()
      const panel = page.getByRole('listbox')
      await expect(panel).toBeVisible()
      const [panelBox, pickerBox] = await Promise.all([panel.boundingBox(), picker.boundingBox()])
      expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(pickerBox!.y + 1)
    })

    test('compact has no Page label and no picker, but keeps the range and the buttons', async ({ page }) => {
      const compact = page.getByTestId('pagination-compact')
      await expect(compact.locator('[aria-live="polite"]')).toHaveText('51–100 of 208')
      await expect(compact).not.toContainText('Page 2')
      await expect(compact.getByRole('combobox')).toHaveCount(0)
      await expect(compact.getByRole('button')).toHaveCount(2)
    })
  })
})
