import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// Checkbox, Toast with an action and a pause on hover/focus, indeterminate ProgressBar and EmptyState
// (#637, #659, #674). Each state is screenshotted on the light and the dark canvas.

test.describe('Feedback states: Checkbox, Toast action, indeterminate ProgressBar, EmptyState', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=feedback-states')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
  })

  // A frozen page shows the sliding fill part-way along the track, not off its left end.
  const freeze = async (page: Page) => {
    await freezeAnimations(page)
    await page.addStyleTag({ content: '.progress-bar--indeterminate .progress-bar__fill { animation-delay: -0.7s !important; }' })
  }

  const bothCanvases = async (page: Page, selector: string, name: string) => {
    const target = page.locator(selector)
    await expect(target).toHaveScreenshot(`${name}-light.png`, { maxDiffPixelRatio: 0.01 })
    await applyDarkCanvasMode(page)
    await expect(target).toHaveScreenshot(`${name}-dark.png`, { maxDiffPixelRatio: 0.01 })
  }

  test('Checkbox: states match the snapshot in both canvases', async ({ page }) => {
    await freeze(page)
    await bothCanvases(page, '#checkbox-states', 'checkbox-states')
  })

  test('Checkbox: a click on the label toggles it, and indeterminate follows the selection', async ({ page }) => {
    const controlled = page.getByTestId('cb-controlled')
    await expect(controlled).toBeChecked()
    await page.getByText('Notify on failure').click()
    await expect(controlled).not.toBeChecked()

    const all = page.getByTestId('cb-all')
    await expect(all).toHaveAttribute('aria-checked', 'mixed')
    expect(await all.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(true)
    await page.getByTestId('cb-row-b').check()
    await page.getByTestId('cb-row-c').check()
    await expect(all).toBeChecked()
    expect(await all.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(false)
    await all.uncheck()
    await expect(page.getByTestId('cb-row-a')).not.toBeChecked()

    await expect(page.getByTestId('cb-disabled')).toBeDisabled()
    await page.getByText('Disabled', { exact: true }).click({ force: true })
    await expect(page.getByTestId('cb-disabled')).not.toBeChecked()
  })

  test('Checkbox: keyboard focus draws the focus ring', async ({ page }) => {
    await page.getByTestId('cb-unchecked').focus()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('cb-unchecked')).toBeChecked()
    const ring = await page.getByTestId('cb-unchecked').evaluate((el) => getComputedStyle(el).boxShadow)
    expect(ring).not.toBe('none')
  })

  test('Toast: an action matches the snapshot in both canvases', async ({ page }) => {
    await freezeAnimations(page)
    await bothCanvases(page, '#toast-states >> nth=0', 'toast-action')
  })

  test('Toast: the action runs its handler and leaves the toast open', async ({ page }) => {
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByTestId('undone')).toHaveText('undone: 1')
    await expect(page.getByTestId('toast-action')).toBeVisible()
  })

  test('Toast: hover or focus keeps it open past its duration, and it closes after', async ({ page }) => {
    const toast = page.getByTestId('toast-live')

    // Pointer over it.
    await page.getByTestId('show-live').click()
    await expect(toast).toBeVisible()
    await toast.hover()
    await page.waitForTimeout(2200)
    await expect(toast).toBeVisible()
    await page.mouse.move(2, 2)
    await expect(toast).toBeHidden({ timeout: 3000 })

    // Focus inside it.
    await page.getByTestId('show-live').click()
    await expect(toast).toBeVisible()
    await page.getByRole('button', { name: 'Open run' }).focus()
    await page.waitForTimeout(2200)
    await expect(toast).toBeVisible()
    await page.getByTestId('show-live').focus()
    await expect(toast).toBeHidden({ timeout: 3000 })
  })

  test('ProgressBar: an indeterminate bar slides and carries no value attributes', async ({ page }) => {
    const bar = page.getByTestId('indeterminate-cyan')
    await expect(bar).toHaveAttribute('role', 'progressbar')
    await expect(bar).toHaveAttribute('aria-busy', 'true')
    await expect(bar).toHaveAttribute('aria-label', 'cyan working')
    for (const attr of ['aria-valuenow', 'aria-valuemin', 'aria-valuemax']) {
      await expect(bar).not.toHaveAttribute(attr, /.*/)
    }
    await expect(page.getByTestId('determinate')).toHaveAttribute('aria-valuenow', '60')
    const fill = bar.locator('.progress-bar__fill')
    const running = await fill.evaluate((el) => el.getAnimations().map((a) => ({ name: (a as CSSAnimation).animationName, state: a.playState })))
    expect(running).toEqual([{ name: 'progress-bar-slide', state: 'running' }])
    // It moves: two reads of its box differ.
    const first = await fill.evaluate((el) => el.getBoundingClientRect().left)
    await page.waitForTimeout(300)
    const second = await fill.evaluate((el) => el.getBoundingClientRect().left)
    expect(second).not.toBe(first)
  })

  test('ProgressBar: under reduced motion the indeterminate bar is still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const fill = page.getByTestId('indeterminate-cyan').locator('.progress-bar__fill')
    const style = await fill.evaluate((el) => {
      const cs = getComputedStyle(el)
      return { animation: cs.animationName, opacity: cs.opacity, running: el.getAnimations().length }
    })
    expect(style).toEqual({ animation: 'none', opacity: '0.45', running: 0 })
    await freezeAnimations(page)
    await bothCanvases(page, '#progress-states', 'progress-reduced-motion')
  })

  test('ProgressBar: indeterminate bars match the snapshot in both canvases', async ({ page }) => {
    await freeze(page)
    await bothCanvases(page, '#progress-states', 'progress-indeterminate')
  })

  test('EmptyState: page, panel, table cell and title-only match the snapshot in both canvases', async ({ page }) => {
    await freeze(page)
    await bothCanvases(page, '#empty-states', 'empty-states')
  })

  test('EmptyState: centred in its box, with role status', async ({ page }) => {
    const box = page.getByTestId('empty-page')
    const empty = box.locator('.empty-state')
    await expect(empty).toHaveAttribute('role', 'status')
    const [outer, inner] = await Promise.all([box.boundingBox(), empty.locator('.empty-state__title').boundingBox()])
    const centre = (inner!.x + inner!.width / 2) - (outer!.x + outer!.width / 2)
    expect(Math.abs(centre)).toBeLessThan(1)
    await expect(page.getByTestId('empty-table')).toHaveAttribute('role', 'status')
    await expect(page.getByTestId('empty-table')).toBeVisible()
  })
})
