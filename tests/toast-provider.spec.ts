import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, loadSelfHostedFonts } from './utils/test-helpers'

// ToastProvider and useToast (#671): a stack in both canvases and at phone width, the default
// durations on the page clock, dismiss by id, and reduced motion.

test.describe('ToastProvider', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=toast-provider')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
  })

  // Reduced motion also stops the slide-in, so the screenshot shows the toasts at rest.
  const showStackAtRest = async (page: Page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByTestId('show-stack').click()
    await expect(page.getByRole('region', { name: 'Notifications' }).locator('.toast')).toHaveCount(3)
    // The pointer is over the Show stack button, not a toast.
    await page.mouse.move(2, 2)
  }

  test('a stack matches the snapshot in both canvases', async ({ page }) => {
    await showStackAtRest(page)
    await expect(page).toHaveScreenshot('toast-stack-light.png')
    await applyDarkCanvasMode(page)
    await expect(page).toHaveScreenshot('toast-stack-dark.png')
  })

  test('a stack runs the width of a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await showStackAtRest(page)
    const viewport = await page.getByRole('region', { name: 'Notifications' }).boundingBox()
    expect(viewport!.x).toBe(12)
    expect(viewport!.width).toBe(375 - 24)
    for (const toast of await page.locator('.toast-viewport .toast').all()) {
      expect((await toast.boundingBox())!.width).toBe(375 - 24)
    }
    await expect(page).toHaveScreenshot('toast-stack-phone-light.png')
    await applyDarkCanvasMode(page)
    await expect(page).toHaveScreenshot('toast-stack-phone-dark.png')
  })

  test('a stack sits bottom-right with the newest at the bottom', async ({ page }) => {
    await showStackAtRest(page)
    const size = page.viewportSize()!
    const boxes = []
    for (const toast of await page.locator('.toast-viewport .toast').all()) boxes.push((await toast.boundingBox())!)
    expect(boxes.map((b) => b.y)).toEqual([...boxes.map((b) => b.y)].sort((a, b) => a - b))
    const last = boxes[boxes.length - 1]
    expect(size.width - (last.x + last.width)).toBe(24)
    expect(size.height - (last.y + last.height)).toBe(24)
    await expect(page.getByRole('alert')).toContainText('Apply failed')
  })

  // Chromium emulates the device insets without `viewport-fit=cover`; the other tests run with insets of 0.
  test('a stack keeps its gap above the device safe area (#740)', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    const setInsets = (insets: { top: number; bottom: number; left: number; right: number }) =>
      cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })
    const gapsOfLastToast = async () => {
      const size = page.viewportSize()!
      const box = (await page.locator('.toast-viewport .toast').last().boundingBox())!
      return { right: size.width - (box.x + box.width), bottom: size.height - (box.y + box.height), left: box.x }
    }

    // A portrait phone: the bottom inset lifts the stack, the 12px gap stays.
    await page.setViewportSize({ width: 390, height: 844 })
    await setInsets({ top: 47, bottom: 34, left: 0, right: 0 })
    await showStackAtRest(page)
    expect(await gapsOfLastToast()).toEqual({ right: 12, bottom: 12 + 34, left: 12 })

    // A landscape phone (wider than 640px): the side and bottom insets add to the 24px gap.
    await page.setViewportSize({ width: 844, height: 390 })
    await setInsets({ top: 0, bottom: 21, left: 47, right: 47 })
    expect(await gapsOfLastToast()).toMatchObject({ right: 24 + 47, bottom: 24 + 21 })
  })

  test('toasts expire by the default durations and an error stays', async ({ page }) => {
    await page.clock.install()
    await page.getByTestId('show-defaults').click()
    const toasts = page.locator('.toast-viewport .toast')
    await expect(toasts).toHaveCount(3)
    await page.clock.runFor(4100)
    await expect(toasts).toHaveCount(2)
    await expect(page.getByText('Default 4 s')).toBeHidden()
    await page.clock.runFor(4000)
    await expect(toasts).toHaveCount(1)
    await expect(page.getByText('Action 8 s')).toBeHidden()
    await page.clock.runFor(10 * 60_000)
    await expect(toasts).toHaveCount(1)
    await expect(page.getByRole('alert')).toContainText('Error stays')
    await page.getByRole('button', { name: 'Dismiss notification' }).click()
    await expect(toasts).toHaveCount(0)
  })

  test('hover keeps a toast with an action past its 8 s', async ({ page }) => {
    await page.clock.install()
    await page.getByTestId('show-defaults').click()
    const toast = page.locator('.toast', { hasText: 'Action 8 s' })
    await toast.hover()
    await page.clock.runFor(30_000)
    await expect(toast).toBeVisible()
    await page.mouse.move(2, 2)
    await page.clock.runFor(8100)
    await expect(toast).toBeHidden()
  })

  test('dismiss(id) removes that toast', async ({ page }) => {
    await page.getByTestId('show-one').click()
    await page.getByTestId('show-one').click()
    const toasts = page.locator('.toast-viewport .toast')
    await expect(toasts).toHaveCount(2)
    await page.getByTestId('dismiss-one').click()
    await expect(toasts).toHaveCount(1)
  })

  test('a toast slides in, and does not when the user prefers reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.getByTestId('show-one').click()
    const toast = page.locator('.toast-viewport .toast')
    expect(await toast.evaluate((el) => getComputedStyle(el).animationName)).toBe('slideIn')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await toast.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  })

  test('the empty viewport lets a click through to the page', async ({ page }) => {
    await expect(page.getByRole('region', { name: 'Notifications' })).toBeAttached()
    expect(await page.getByRole('region', { name: 'Notifications' }).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')
  })
})
