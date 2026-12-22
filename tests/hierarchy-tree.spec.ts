import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode } from './utils/test-helpers'

// HierarchyRow kinds, tone, chevron and "more" variant, and HierarchyTree as an ARIA tree (#670).
// The existing hierarchy-tree page and its snapshots live in data-display.spec.ts and are not touched.

const SECTIONS = [
  ['individual', 'ht-individual'],
  ['more', 'ht-more'],
  ['tone', 'ht-tone'],
  ['expanded and collapsed', 'ht-expanded'],
] as const

async function open(page: Page) {
  await page.goto('/?example=hierarchy-tree-states')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
  await freezeAnimations(page)
}

test.describe('HierarchyTree states', () => {
  for (const [name, id] of SECTIONS) {
    test(`${name} snapshot`, async ({ page }) => {
      await open(page)
      await expect(page.getByTestId(id)).toHaveScreenshot(`hierarchy-tree-${id.replace('ht-', '')}.png`, { maxDiffPixelRatio: 0.01 })
    })
  }

  test.describe('dark canvas', () => {
    for (const [name, id] of SECTIONS) {
      test(`${name} dark snapshot`, async ({ page }) => {
        await open(page)
        await applyDarkCanvasMode(page)
        await expect(page.getByTestId(id)).toHaveScreenshot(`hierarchy-tree-${id.replace('ht-', '')}-dark.png`, { maxDiffPixelRatio: 0.01 })
      })
    }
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

  test('Tab reaches one row, and the arrow keys walk, open and close the tree', async ({ page }) => {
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

  test('one row is a tab stop', async ({ page }) => {
    const stops = page.getByRole('tree', { name: 'Navigator' }).locator('[role="treeitem"][tabindex="0"]')
    await expect(stops).toHaveCount(1)
  })
})
