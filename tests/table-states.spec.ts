import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, loadSelfHostedFonts } from './utils/test-helpers'

// Table `loading`, forwarded attributes and `rowProps`, controlled sort, and select-all over the
// rendered rows (#663). Page: src/test-pages/TableStatesTestPage.tsx (?example=table-states).
// Screenshots are taken with reduced motion, so the skeleton sweep sits still.

async function open(page: Page) {
  await page.setViewportSize({ width: 800, height: 1800 })
  await page.goto('/?example=table-states')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

const rowHeight = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.height

test.describe('Table states', () => {
  test.describe('loading snapshots, with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })
    test.beforeEach(async ({ page }) => open(page))

    for (const section of ['table-loading', 'table-loading-selectable']) {
      test(`${section} matches the snapshot in both canvases`, async ({ page }) => {
        const target = page.getByTestId(section)
        await expect(target).toHaveScreenshot(`${section}-light.png`)
        await applyDarkCanvasMode(page)
        await expect(target).toHaveScreenshot(`${section}-dark.png`)
      })
    }
  })

  test.describe('loading', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('draws 5 skeleton rows, sets aria-busy and keeps the header', async ({ page }) => {
      const table = page.getByTestId('loading-table')
      await expect(table).toHaveAttribute('aria-busy', 'true')
      await expect(table.locator('tbody tr')).toHaveCount(5)
      await expect(table.locator('tbody tr.table__row--skeleton')).toHaveCount(5)
      await expect(table.locator('tbody .skeleton')).toHaveCount(15)
      await expect(table.locator('th')).toHaveText(['Name', 'Kind', 'Size'])
      // Nothing for assistive technology to read in the body.
      await expect(table.locator('tbody tr').first()).toHaveAttribute('aria-hidden', 'true')
    })

    test('a skeleton row is as tall as a data row, so the table does not jump when the data arrives', async ({ page }) => {
      const skeleton = await rowHeight(page, '[data-testid="toggle-table"] tbody tr')
      await page.getByTestId('toggle-loading').click()
      const data = await rowHeight(page, '[data-testid="toggle-table"] tbody tr')
      expect(Math.abs(skeleton - data)).toBeLessThanOrEqual(1)
    })

    test('hides the emptyState while loading and shows it once the load ends', async ({ page }) => {
      const table = page.getByTestId('toggle-table')
      await page.getByTestId('toggle-empty').click()
      await expect(table).toHaveAttribute('aria-busy', 'true')
      await expect(table).not.toContainText('No files match these filters.')
      await page.getByTestId('toggle-loading').click()
      await expect(table).not.toHaveAttribute('aria-busy')
      await expect(table).toContainText('No files match these filters.')
      await expect(table.locator('.skeleton')).toHaveCount(0)
    })

    test('shows the rows when the load ends', async ({ page }) => {
      const table = page.getByTestId('toggle-table')
      await page.getByTestId('toggle-loading').click()
      await expect(table.locator('tbody tr[data-row-key]')).toHaveCount(3)
    })

    test('a loading selectable table has its select-all disabled', async ({ page }) => {
      await expect(page.getByTestId('table-loading-selectable').locator('thead input[type="checkbox"]')).toBeDisabled()
    })
  })

  test.describe('attributes and rowProps', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('puts the attributes on the table and rowProps on each row', async ({ page }) => {
      const table = page.getByTestId('attr-table')
      await expect(table).toHaveAttribute('aria-label', 'Files')
      await expect(table).toHaveClass(/table attr-table/)
      const index = page.getByTestId('row-f_03')
      await expect(index).toHaveClass(/table__row .*row-index/)
      await expect(index).toHaveAttribute('data-position', '2')
      await expect(index).toHaveAttribute('aria-label', 'File idx_climate')
      await expect(index).toHaveAttribute('data-row-key', 'f_03')
      await expect(page.getByTestId('row-f_01')).not.toHaveClass(/row-index/)
    })

    test('a row click still reaches onRowClick', async ({ page }) => {
      await page.getByTestId('row-f_02').click()
      await expect(page.getByTestId('clicked')).toHaveText('Clicked: cls_station')
    })
  })

  test.describe('controlled sort', () => {
    test.beforeEach(async ({ page }) => open(page))

    const names = (page: Page) => page.locator('[data-testid="sort-table"] tbody tr td:first-child')
    const header = (page: Page, label: string) => page.locator('[data-testid="sort-table"] th', { hasText: label })

    test('starts sorted as the owner says', async ({ page }) => {
      await expect(header(page, 'Size')).toHaveAttribute('aria-sort', 'descending')
      await expect(header(page, 'Name')).toHaveAttribute('aria-sort', 'none')
      await expect(names(page).first()).toHaveText('cls_organism')
      await expect(page.getByTestId('sort-state')).toHaveText('Sorted by size (desc)')
    })

    test('a header click is reported to the owner, who applies it', async ({ page }) => {
      await header(page, 'Name').click()
      await expect(header(page, 'Name')).toHaveAttribute('aria-sort', 'ascending')
      await expect(header(page, 'Size')).toHaveAttribute('aria-sort', 'none')
      await expect(page.getByTestId('sort-state')).toHaveText('Sorted by name (asc)')
      await expect(names(page).first()).toHaveText('cls_database')
    })

    test('the owner can set the sort and reset it', async ({ page }) => {
      await page.getByTestId('sort-name').click()
      await expect(header(page, 'Name')).toHaveAttribute('aria-sort', 'ascending')
      await page.getByTestId('sort-reset').click()
      await expect(header(page, 'Name')).toHaveAttribute('aria-sort', 'none')
      await expect(header(page, 'Size')).toHaveAttribute('aria-sort', 'none')
      await expect(page.getByTestId('sort-state')).toHaveText('Unsorted')
      await expect(names(page).first()).toHaveText('cls_organism')
    })

    test('the keyboard sorts a header', async ({ page }) => {
      await header(page, 'Kind').focus()
      await page.keyboard.press('Enter')
      await expect(header(page, 'Kind')).toHaveAttribute('aria-sort', 'ascending')
      await page.keyboard.press('Space')
      await expect(header(page, 'Kind')).toHaveAttribute('aria-sort', 'descending')
    })
  })

  test.describe('selection across pages', () => {
    test.beforeEach(async ({ page }) => open(page))

    const selectAll = (page: Page) => page.locator('[data-testid="pages-table"] thead input[type="checkbox"]')
    const indeterminate = (page: Page) => selectAll(page).evaluate((el) => (el as HTMLInputElement).indeterminate)

    test('select-all selects the rendered rows, and leaves the first page\'s selection alone on the next page', async ({ page }) => {
      await selectAll(page).check()
      await expect(page.getByTestId('selected')).toHaveText('Selected: f_01, f_02, f_03')
      await expect(selectAll(page)).toBeChecked()
      await page.getByTestId('page-2').click()
      // Nothing on this page is selected: not checked, not indeterminate, though three keys are selected.
      await expect(selectAll(page)).not.toBeChecked()
      expect(await indeterminate(page)).toBe(false)
      await selectAll(page).check()
      await expect(page.getByTestId('selected')).toHaveText('Selected: f_01, f_02, f_03, f_04, f_05, f_06')
      await selectAll(page).uncheck()
      await expect(page.getByTestId('selected')).toHaveText('Selected: f_01, f_02, f_03')
    })

    test('the header is indeterminate when only some rendered rows are selected', async ({ page }) => {
      await page.locator('[data-testid="pages-table"] tbody tr[data-row-key="f_02"] input').check()
      expect(await indeterminate(page)).toBe(true)
      await expect(selectAll(page)).not.toBeChecked()
      // Select-all from there selects the rest, and keeps f_02.
      await selectAll(page).check()
      await expect(page.getByTestId('selected')).toHaveText('Selected: f_02, f_01, f_03')
      expect(await indeterminate(page)).toBe(false)
      await expect(selectAll(page)).toBeChecked()
    })
  })

  test.describe('scroll margin under a sticky header (#785)', () => {
    test.beforeEach(async ({ page }) => {
      // A window shorter than the long table, so a row has to be scrolled to.
      await open(page)
      await page.setViewportSize({ width: 800, height: 600 })
    })

    const header = (page: Page) => page.locator('[data-testid="sticky-table"] thead th').first()
    const row = (page: Page) => page.locator('[data-testid="sticky-table"] tbody tr[data-row-key="l_15"]')

    // A selectable table's header holds the select-all checkbox, whose own margin makes the header taller.
    const marginEqualsHeader = async (page: Page, testId: string) => {
      const headerHeight = (await page.locator(`[data-testid="${testId}"] thead th`).first().boundingBox())!.height
      const margin = await page
        .locator(`[data-testid="${testId}"] tbody tr`)
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).scrollMarginTop))
      expect(margin).toBeCloseTo(headerHeight, 1)
    }

    test("a plain table's row takes the header's height as its scroll margin", async ({ page }) => {
      await marginEqualsHeader(page, 'sticky-table')
    })

    test("a selectable table's row takes the header's height as its scroll margin", async ({ page }) => {
      await marginEqualsHeader(page, 'pages-table')
    })

    test('a click on a row scrolled under a sticky header lands on the row', async ({ page }) => {
      // scrollIntoView honours scroll-margin-top, as Playwright's own scroll-into-view and keyboard
      // focus do: without the margin the row's top edge goes to the window's top, under the header.
      await row(page).evaluate((el) => el.scrollIntoView({ block: 'start' }))
      const headerBox = (await header(page).boundingBox())!
      const rowBox = (await row(page).boundingBox())!
      // Scroll offsets snap to whole pixels, so the row can land up to half a pixel above the margin.
      expect(rowBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height - 1)

      await page.mouse.click(rowBox.x + rowBox.width / 2, rowBox.y + rowBox.height / 2)
      await expect(page.getByTestId('sticky-clicked')).toHaveText('Clicked: l_15')
    })
  })
})
