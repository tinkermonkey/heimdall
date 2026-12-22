import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, expectFocusRing, freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// ConfirmDialog `confirmText` and `loading`, and Modal `dismissible` (#668). Page:
// src/test-pages/ConfirmDialogStatesTestPage.tsx (?example=confirm-dialog-states): a dialog open on load that
// asks for "cls_organism", and whose Confirm starts work that never ends. The default dialog's snapshots are
// overlay-components.spec.ts's and do not change. The dialog opens with focus in the input (#718). Screenshots are taken with reduced motion, so the spinner sits still.

test.use({ reducedMotion: 'reduce' })

async function open(page: Page) {
  await page.goto('/?example=confirm-dialog-states')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
  await expect(page.locator('[role="dialog"]')).toBeVisible()
  await freezeAnimations(page)
}

const confirm = (page: Page) => page.getByRole('button', { name: 'Delete', exact: true })
const input = (page: Page) => page.getByLabel('Type cls_organism to confirm')

test.describe('integration: ConfirmDialog states', () => {
  for (const canvas of ['light', 'dark'] as const) {
    test.describe(`${canvas} canvas`, () => {
      test.beforeEach(async ({ page }) => {
        await open(page)
        if (canvas === 'dark') await applyDarkCanvasMode(page)
      })

      test('typed empty: Confirm is off until the name is typed', async ({ page }) => {
        await expect(confirm(page)).toBeDisabled()
        // Focus starts in the input (#718), so the snapshot shows its ring: asserted, not left to the pixels.
        await expectFocusRing(input(page))
        await expect(page).toHaveScreenshot(`confirm-dialog-typed-empty-${canvas}.png`, { maxDiffPixelRatio: 0.01 })
      })

      test('typed matched: Confirm is on', async ({ page }) => {
        await input(page).fill('cls_organism')
        await expect(confirm(page)).toBeEnabled()
        await expect(page).toHaveScreenshot(`confirm-dialog-typed-matched-${canvas}.png`, { maxDiffPixelRatio: 0.01 })
      })

      test('loading: both buttons off, Confirm spinning, nothing closes it', async ({ page }) => {
        await input(page).fill('cls_organism')
        await confirm(page).click()
        await expect(page.locator('[role="dialog"]')).toHaveAttribute('aria-busy', 'true')
        await expect(page).toHaveScreenshot(`confirm-dialog-loading-${canvas}.png`, { maxDiffPixelRatio: 0.01 })
      })
    })
  }

  test.describe('behaviour', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('a typed dialog opens with focus in the input, and Enter there confirms once the name matches', async ({ page }) => {
      await expect(input(page)).toBeFocused()
      await page.keyboard.type('cls_organism')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('log')).toHaveText('confirm')
    })

    test('Enter confirms only once the name matches', async ({ page }) => {
      await input(page).fill('cls_organ')
      await input(page).press('Enter')
      await expect(page.getByTestId('log')).toHaveText('idle')
      await input(page).fill('cls_organism')
      await input(page).press('Enter')
      await expect(page.getByTestId('log')).toHaveText('confirm')
    })

    test('while loading, Escape, the backdrop and the close button do nothing and the dialog stays', async ({ page }) => {
      await input(page).fill('cls_organism')
      await confirm(page).click()
      const dialog = page.locator('[role="dialog"]')
      await expect(dialog).toHaveAttribute('aria-busy', 'true')
      await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled()
      await expect(confirm(page)).toHaveAttribute('aria-disabled', 'true')
      const close = page.getByRole('button', { name: 'Close dialog' })
      await expect(close).toBeDisabled()
      await expect(close).toHaveCSS('opacity', '0.4')

      await page.keyboard.press('Escape')
      await page.mouse.click(5, 5)
      await close.click({ force: true })
      await confirm(page).click({ force: true })
      await expect(dialog).toBeVisible()
      // Only the first Confirm reached the app; nothing asked to close.
      await expect(page.getByTestId('log')).toHaveText('confirm')
    })

    test('before loading, Escape closes the dialog as it always did', async ({ page }) => {
      await page.keyboard.press('Escape')
      await expect(page.locator('[role="dialog"]')).toHaveCount(0)
      await expect(page.getByTestId('log')).toHaveText('close')
    })
  })
})
