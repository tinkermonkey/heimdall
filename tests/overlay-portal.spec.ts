import { test, expect, type Page } from '@playwright/test'
import { loadSelfHostedFonts } from './utils/test-helpers'

// Modal, ConfirmDialog, Drawer and CommandPalette render in a portal on document.body (#706), so a dialog
// opened from the shell's sticky titlebar or topbar sits above all of the shell. Body scroll lock pads the
// body by the scrollbar width it removes, so nothing moves (#707).
// Page: src/test-pages/ShellScrollTestPage.tsx (?example=shell-scroll&variant=long&overlays=1).

const SIZE = { width: 1280, height: 800 }

async function open(page: Page, query = 'variant=long&titlebar=1&overlays=1') {
  await page.setViewportSize(SIZE)
  await page.goto(`/?example=shell-scroll&${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  // No animation at all (not paused at its first frame, which leaves a Drawer off screen).
  await page.addStyleTag({ content: '* { animation: none !important; transition: none !important }' })
}

/** The element at the middle of `selector`'s box is inside `within`. */
const topAt = (page: Page, selector: string, within: string) =>
  page.evaluate(
    ([sel, inside]) => {
      const box = document.querySelector(sel)!.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return !!hit?.closest(inside)
    },
    [selector, within],
  )

/** The overlay's root is in its portal container, which is a child of body. */
const onBody = (page: Page, selector: string) =>
  page.evaluate((sel) => document.querySelector(sel)!.parentElement?.parentElement === document.body, selector)

const activeIn = (page: Page, selector: string) =>
  page.evaluate((sel) => !!document.activeElement?.closest(sel), selector)

test.describe('overlays render in a portal', () => {
  test('a Modal opened from the topbar is a child of body and covers the whole shell, chrome included', async ({ page }) => {
    await open(page)
    await page.evaluate(() => window.scrollTo(0, 600))
    await page.getByTestId('open-modal').click()
    const modal = page.getByTestId('modal')
    await expect(modal).toBeVisible()

    expect(await onBody(page, '.modal-backdrop')).toBe(true)
    for (const chrome of ['.titlebar', '.topbar', '.statusbar']) {
      expect(await topAt(page, chrome, '.modal-backdrop'), chrome).toBe(true)
    }
    await expect(page).toHaveScreenshot('overlay-portal-modal-over-chrome.png')
  })

  test('focus goes into the dialog, stays in it, and returns to the button that opened it', async ({ page }) => {
    await open(page)
    const opener = page.getByTestId('open-modal')
    await opener.focus()
    await opener.click()
    await expect(page.getByTestId('modal')).toBeVisible()
    expect(await activeIn(page, '.modal')).toBe(true)

    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      expect(await activeIn(page, '.modal'), `after ${i + 1} Tab`).toBe(true)
    }
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Shift+Tab')
      expect(await activeIn(page, '.modal'), `after ${i + 1} Shift+Tab`).toBe(true)
    }

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('modal')).toHaveCount(0)
    await expect(opener).toBeFocused()
  })

  test('a Modal opened from a Drawer stacks above it, and Escape closes one at a time', async ({ page }) => {
    await open(page)
    await page.getByTestId('open-drawer').click()
    await expect(page.getByTestId('drawer')).toBeVisible()
    expect(await activeIn(page, '.drawer')).toBe(true)
    await page.getByTestId('open-modal-from-drawer').click()
    const modal = page.getByTestId('drawer-modal')
    await expect(modal).toBeVisible()
    expect(await topAt(page, '[data-testid="drawer-modal"]', '.modal-backdrop')).toBe(true)
    // The Drawer's own middle is under the Modal's backdrop.
    expect(await topAt(page, '[data-testid="drawer"]', '.modal-backdrop')).toBe(true)
    const z = await page.evaluate(() => ({
      drawer: Number(getComputedStyle(document.querySelector('.drawer-backdrop')!).zIndex),
      modal: Number(getComputedStyle(document.querySelector('.modal-backdrop')!).zIndex),
    }))
    expect(z.modal).toBeGreaterThan(z.drawer)
    expect(await activeIn(page, '.modal')).toBe(true)
    await expect(page).toHaveScreenshot('overlay-portal-modal-over-drawer.png')

    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(page.getByTestId('drawer')).toBeVisible()
    await expect(page.getByTestId('open-modal-from-drawer')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drawer')).toHaveCount(0)
    await expect(page.getByTestId('open-drawer')).toBeFocused()
  })

  test('the stacking order starts over once every overlay is closed', async ({ page }) => {
    await open(page)
    const zs = () =>
      page.evaluate(() => ({
        modal: Number(getComputedStyle(document.querySelector('.modal-backdrop') ?? document.body).zIndex) || 0,
        drawer: Number(getComputedStyle(document.querySelector('.drawer-backdrop') ?? document.body).zIndex) || 0,
      }))
    await page.getByTestId('open-modal').click()
    const first = (await zs()).modal
    await page.keyboard.press('Escape')
    await page.getByTestId('open-modal').click()
    expect((await zs()).modal).toBe(first)
  })

  test('the CommandPalette is above the chrome, and focuses its input', async ({ page }) => {
    await open(page)
    await page.getByTestId('open-palette').click()
    await expect(page.getByTestId('command-palette')).toBeVisible()
    await expect(page.getByTestId('command-palette-input')).toBeFocused()
    expect(await onBody(page, '.command-palette-backdrop')).toBe(true)
    expect(await topAt(page, '.titlebar', '.command-palette-backdrop')).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('command-palette')).toHaveCount(0)
    await expect(page.getByTestId('open-palette')).toBeFocused()
  })

  test('the CommandPalette opened over a Modal is above it', async ({ page }) => {
    await open(page)
    await page.getByTestId('open-modal').click()
    await expect(page.getByTestId('modal')).toBeVisible()
    // The topbar button is under the Modal's backdrop: send the click itself.
    await page.getByTestId('open-palette').dispatchEvent('click')
    await expect(page.getByTestId('command-palette')).toBeVisible()
    const zs = await page.evaluate(() => ({
      modal: Number(getComputedStyle(document.querySelector('.modal-backdrop')!).zIndex),
      palette: Number(getComputedStyle(document.querySelector('.command-palette-backdrop')!).zIndex),
    }))
    expect(zs.palette).toBeGreaterThan(zs.modal)
    expect(await topAt(page, '.command-palette', '.command-palette-backdrop')).toBe(true)
  })

  test('a click in a Modal opened from a Popover does not close the Popover', async ({ page }) => {
    await open(page)
    await page.getByTestId('open-popover').click()
    await expect(page.locator('.popover-panel')).toBeVisible()
    await page.getByTestId('open-modal-from-popover').click()
    await expect(page.getByTestId('popover-modal')).toBeVisible()
    await page.getByTestId('popover-modal-button').click()
    await expect(page.locator('.popover-panel')).toBeVisible()
    // The backdrop is outside both, but it closes the Modal, which is the click's target.
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('popover-modal')).toHaveCount(0)
  })

  test('a Modal opened from a Popover in the canvas is above the Popover', async ({ page }) => {
    await open(page, 'variant=long&titlebar=1&canvaspopover=1')
    await page.getByTestId('canvas-open-popover').click()
    await expect(page.locator('.popover-panel')).toBeVisible()
    await page.getByTestId('canvas-open-modal-from-popover').click()
    await expect(page.getByTestId('canvas-popover-modal')).toBeVisible()
    // The Popover stays open, and the Modal's backdrop and dialog are over its panel.
    await expect(page.locator('.popover-panel')).toBeVisible()
    expect(await topAt(page, '.popover-panel', '.modal-backdrop')).toBe(true)
    expect(await topAt(page, '[data-testid="canvas-popover-modal-button"]', '.modal')).toBe(true)
  })

  test('a Modal opened from an embedded shell is still on the body, above everything', async ({ page }) => {
    await open(page, 'variant=nested&overlays=1')
    await page.getByTestId('inner-open-modal').click()
    await expect(page.getByTestId('inner-modal')).toBeVisible()
    expect(await onBody(page, '.modal-backdrop')).toBe(true)
    expect(await topAt(page, '[data-testid="inner-shell"] .titlebar', '.modal-backdrop')).toBe(true)
  })

  test('in a fullscreen element a Modal renders in it, and moves to body, as the same element, when fullscreen ends', async ({ page }) => {
    await page.setViewportSize(SIZE)
    await page.goto('/?example=fullscreen-container-ref')
    await page.waitForLoadState('networkidle')
    await page.locator('[aria-label="Fullscreen"]').click()
    await expect(page.locator('[aria-label="Exit fullscreen"]')).toBeVisible()

    await page.getByTestId('open-modal').click()
    const modal = page.getByTestId('over-graph-modal')
    await expect(modal).toBeVisible()
    expect(await page.evaluate(() => document.fullscreenElement?.contains(document.querySelector('.modal-backdrop')) ?? false)).toBe(true)

    // Mark the dialog's element: re-parenting must move it, not rebuild it.
    await modal.evaluate((el) => ((el as unknown as { __mark: number }).__mark = 1))
    await page.evaluate(() => document.exitFullscreen())
    await expect(page.locator('[aria-label="Fullscreen"]')).toBeVisible()
    await expect(modal).toBeVisible()
    expect(await modal.evaluate((el) => (el as unknown as { __mark?: number }).__mark)).toBe(1)
    expect(await onBody(page, '.modal-backdrop')).toBe(true)
  })
})
