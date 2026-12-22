import { test, expect } from '@playwright/test'
import { loadSelfHostedFonts } from './utils/test-helpers'

// #744: Popover and CommandPalette take Escape through the shared overlay stack, so Escape closes the topmost
// overlay only, with the real keyboard, and the next Escape closes the Modal or Lightbox under it.
// Behaviour only: nothing here is a screenshot.

test.describe('integration: Escape through the overlay stack', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=overlay-escape-stack')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
  })

  test('a Popover in a Modal: the first Escape closes the popover, the second the Modal', async ({ page }) => {
    await page.getByTestId('open-modal').click()
    const modal = page.getByRole('dialog', { name: 'Edit item' })
    await expect(modal).toBeVisible()
    await page.getByTestId('modal-popover-trigger').click()
    await expect(page.getByTestId('modal-popover-content')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('modal-popover-content')).toHaveCount(0)
    await expect(modal).toBeVisible()
    await expect(page.getByTestId('modal-popover-trigger')).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
  })

  test('a Popover with focus in its field: Escape still closes only the popover', async ({ page }) => {
    await page.getByTestId('open-modal').click()
    await page.getByTestId('modal-popover-trigger').click()
    await page.getByTestId('modal-popover-field').focus()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('modal-popover-content')).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: 'Edit item' })).toBeVisible()
    await expect(page.getByTestId('modal-popover-trigger')).toBeFocused()
  })

  test('a Popover in a Lightbox: the first Escape closes the popover, the second the viewer', async ({ page }) => {
    await page.getByTestId('open-viewer').click()
    const viewer = page.getByRole('dialog', { name: 'Image viewer' })
    await expect(viewer).toBeVisible()
    await page.getByTestId('viewer-popover-trigger').click()
    await expect(page.getByTestId('viewer-popover-content')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('viewer-popover-content')).toHaveCount(0)
    await expect(viewer).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
  })

  test('a CommandPalette over a Modal: the first Escape closes the palette, the second the Modal', async ({ page }) => {
    await page.getByTestId('open-modal').click()
    const modal = page.getByRole('dialog', { name: 'Edit item' })
    await page.getByTestId('open-palette').click()
    await expect(page.getByTestId('command-palette')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('command-palette')).toHaveCount(0)
    await expect(modal).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
  })
})
