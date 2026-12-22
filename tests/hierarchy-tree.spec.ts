import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode } from './utils/test-helpers'

// HierarchyRow kinds, tone, chevron and "more" variant, and HierarchyTree as an ARIA tree (#670).
// The existing hierarchy-tree page and its snapshots live in data-display.spec.ts and are not touched.

async function open(page: Page) {
  await page.goto('/?example=hierarchy-tree-states')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
  await freezeAnimations(page)
}

async function shot(page: Page, testId: string, file: string, dark = false) {
  await open(page)
  if (dark) await applyDarkCanvasMode(page)
  await expect(page.getByTestId(testId)).toHaveScreenshot(file, { maxDiffPixelRatio: 0.01 })
}

test.describe('HierarchyTree states', () => {
  test('individual rows and an unknown kind snapshot', ({ page }) => shot(page, 'ht-individual', 'hierarchy-tree-individual.png'))
  test('more row snapshot', ({ page }) => shot(page, 'ht-more', 'hierarchy-tree-more.png'))
  test('tone snapshot', ({ page }) => shot(page, 'ht-tone', 'hierarchy-tree-tone.png'))
  test('expanded and collapsed rows snapshot', ({ page }) => shot(page, 'ht-expanded', 'hierarchy-tree-expanded.png'))

  test.describe('dark canvas', () => {
    test('individual rows and an unknown kind dark snapshot', ({ page }) => shot(page, 'ht-individual', 'hierarchy-tree-individual-dark.png', true))
    test('more row dark snapshot', ({ page }) => shot(page, 'ht-more', 'hierarchy-tree-more-dark.png', true))
    test('tone dark snapshot', ({ page }) => shot(page, 'ht-tone', 'hierarchy-tree-tone-dark.png', true))
    test('expanded and collapsed rows dark snapshot', ({ page }) => shot(page, 'ht-expanded', 'hierarchy-tree-expanded-dark.png', true))
  })
})

test.describe('HierarchyTree keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await open(page)
  })

  test('the navigator is a tree of treeitems with levels and expanded state', async ({ page }) => {
    const tree = page.getByRole('tree', { name: 'Navigator' })
    await expect(tree).toBeVisible()
    const rows = tree.getByRole('treeitem')
    await expect(rows).toHaveCount(5)
    await expect(rows.nth(0)).toHaveAttribute('aria-level', '1')
    await expect(rows.nth(0)).toHaveAttribute('aria-expanded', 'true')
    await expect(rows.nth(2)).toHaveAttribute('aria-level', '3')
    await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'false')
    await expect(rows.nth(3)).not.toHaveAttribute('aria-expanded')
  })

  test('the arrow keys walk, open and close the tree', async ({ page }) => {
    const tree = page.getByRole('tree', { name: 'Navigator' })
    const rows = tree.getByRole('treeitem')
    await tree.getByRole('treeitem').first().focus()
    await expect(rows.first()).toBeFocused()

    await page.keyboard.press('ArrowDown')
    await expect(rows.nth(1)).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(rows.nth(2)).toBeFocused() // cls_organism, closed
    await page.keyboard.press('ArrowRight') // opens
    await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'true')
    await expect(rows).toHaveCount(7)
    await page.keyboard.press('ArrowRight') // steps into the first child
    await expect(rows.nth(3)).toBeFocused()
    await page.keyboard.press('ArrowLeft') // a leaf goes to its parent
    await expect(rows.nth(2)).toBeFocused()
    await page.keyboard.press('ArrowLeft') // closes
    await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('End')
    await expect(rows.last()).toBeFocused()
    await page.keyboard.press('Home')
    await expect(rows.first()).toBeFocused()
  })

  test('Enter selects the focused row, and a click on the chevron opens without selecting', async ({ page }) => {
    const tree = page.getByRole('tree', { name: 'Navigator' })
    const rows = tree.getByRole('treeitem')
    await rows.nth(1).focus()
    await page.keyboard.press('Enter')
    await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true')

    await rows.nth(2).locator('.hierarchy-row__chevron').click()
    await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'true')
    await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'false')
  })

  test('Enter on the more row loads the rows and focus lands on the first loaded row', async ({ page }) => {
    const rows = page.getByRole('tree', { name: 'Lazy list' }).getByRole('treeitem')
    await expect(rows).toHaveCount(25)
    await rows.first().focus()
    await page.keyboard.press('End') // the more row, below the fold
    const more = rows.last()
    await expect(more).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(rows).toHaveCount(30)
    // The row in the more row's place, in view where the more row was: not the first row, which would scroll the list away.
    const firstLoaded = rows.nth(24)
    await expect(firstLoaded).toContainText('ind_25')
    await expect(firstLoaded).toBeFocused()
    await expect(firstLoaded).toBeInViewport()
    await expect(page.getByRole('tree', { name: 'Lazy list' }).locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
  })

  test('one row is a tab stop', async ({ page }) => {
    const stops = page.getByRole('tree', { name: 'Navigator' }).locator('[role="treeitem"][tabindex="0"]')
    await expect(stops).toHaveCount(1)
  })
})
