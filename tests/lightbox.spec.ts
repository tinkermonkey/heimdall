import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// Lightbox (#676): the full-window image viewer frame. Screenshots on the light and the dark canvas, at a
// desktop width and at a phone width; the keys, Escape with a menu open, focus and the layout are checked
// in the browser. The images are inline SVG, so the snapshots do not move.

const open = async (page: Page, query = '') => {
  await page.goto(`/?example=lightbox${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
  await freezeAnimations(page)
  await expect(page.getByRole('dialog', { name: 'Image viewer' })).toBeVisible()
}

const bothCanvases = async (page: Page, name: string) => {
  const target = page.locator('.lightbox')
  await expect(target).toHaveScreenshot(`${name}-light.png`, { maxDiffPixelRatio: 0.01 })
  await applyDarkCanvasMode(page)
  await expect(target).toHaveScreenshot(`${name}-dark.png`, { maxDiffPixelRatio: 0.01 })
}

test.describe('Lightbox desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } })
  test.beforeEach(async ({ page }) => open(page))

  test('matches the snapshot in both canvases', async ({ page }) => {
    await bothCanvases(page, 'lightbox-desktop')
  })

  test('with a pending cell in the filmstrip matches the snapshot in both canvases', async ({ page }) => {
    await open(page, '&pending=1')
    await bothCanvases(page, 'lightbox-pending')
  })

  test('the scrim covers the page behind the surface', async ({ page }) => {
    await expect(page).toHaveScreenshot('lightbox-scrim-light.png', { maxDiffPixelRatio: 0.01 })
  })

  test('layout: stage on canvas-bg-2, a 360-380px details column, the surface inset from the window', async ({ page }) => {
    const details = (await page.locator('.lightbox__details').boundingBox())!
    expect(details.width).toBeGreaterThanOrEqual(360)
    expect(details.width).toBeLessThanOrEqual(380)
    const surface = (await page.locator('.lightbox').boundingBox())!
    expect(surface.x).toBeGreaterThan(0)
    expect(surface.y).toBeGreaterThan(0)
    const stageBg = await page.locator('.lightbox__stage').evaluate((el) => getComputedStyle(el).backgroundColor)
    const token = await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.style.backgroundColor = 'rgb(var(--canvas-bg-2))'
      document.body.appendChild(probe)
      const c = getComputedStyle(probe).backgroundColor
      probe.remove()
      return c
    })
    expect(stageBg).toBe(token)
    // The filmstrip is there, with the current thumbnail the only tab stop.
    await expect(page.locator('button.lightbox__thumb')).toHaveCount(6)
    await expect(page.locator('button.lightbox__thumb[tabindex="0"]')).toHaveCount(1)
    await expect(page.locator('button.lightbox__thumb[aria-current="true"]')).toHaveAttribute('aria-label', 'Sample image 2')
  })

  test('keys: arrows, Home and End move and stop at the ends; the counter follows', async ({ page }) => {
    const counter = page.locator('.lightbox__counter')
    await expect(counter).toHaveText('2 / 6 · All')
    await page.keyboard.press('ArrowRight')
    await expect(counter).toHaveText('3 / 6 · All')
    await page.keyboard.press('End')
    await expect(counter).toHaveText('6 / 6 · All')
    await page.keyboard.press('ArrowRight')
    await expect(counter).toHaveText('6 / 6 · All')
    await expect(page.getByRole('button', { name: 'Next image' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Home')
    await expect(counter).toHaveText('1 / 6 · All')
    await page.keyboard.press('ArrowLeft')
    await expect(counter).toHaveText('1 / 6 · All')
  })

  test('keys: a field in the details keeps its arrow keys', async ({ page }) => {
    await page.getByTestId('caption').focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('.lightbox__counter')).toHaveText('2 / 6 · All')
  })

  test('shortcuts: a single key runs the handler, but not inside a field', async ({ page }) => {
    await page.keyboard.press('g')
    await expect(page.getByTestId('viewer-log')).toHaveText('g')
    await page.getByTestId('caption').focus()
    await page.keyboard.press('g')
    await expect(page.getByTestId('viewer-log')).toHaveText('g')
  })

  test('filmstrip: an arrow key on the current thumbnail moves it, focus follows, and the next Tab leaves the strip', async ({ page }) => {
    await page.locator('button.lightbox__thumb[aria-current="true"]').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('button.lightbox__thumb[aria-current="true"]')).toHaveAttribute('aria-label', 'Sample image 3')
    await expect(page.locator('button.lightbox__thumb[aria-current="true"]')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.locator('.lightbox__strip').locator(':focus')).toHaveCount(0)
    await expect(page.locator('.lightbox__details').locator(':focus')).toHaveCount(1)
  })

  test('filmstrip: a click on a thumbnail moves to it', async ({ page }) => {
    await page.getByRole('button', { name: 'Sample image 5' }).click()
    await expect(page.locator('.lightbox__counter')).toHaveText('5 / 6 · All')
  })

  test('filmstrip: the current thumbnail is scrolled into view in a narrow strip', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 })
    await page.evaluate(() => (document.querySelector<HTMLElement>('.lightbox__strip')!.style.maxWidth = '120px'))
    await page.keyboard.press('End')
    const strip = (await page.locator('.lightbox__strip').boundingBox())!
    const thumb = (await page.locator('button.lightbox__thumb[aria-current="true"]').boundingBox())!
    expect(thumb.x + thumb.width).toBeLessThanOrEqual(strip.x + strip.width + 1)
    expect(thumb.x).toBeGreaterThanOrEqual(strip.x - 1)
  })

  test('Escape with a RowMenu open closes only the menu; the next Escape closes the viewer', async ({ page }) => {
    await page.getByRole('button', { name: 'Image actions' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: 'Image viewer' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Image viewer' })).toHaveCount(0)
  })

  test('arrow keys inside the open menu move the menu, not the viewer', async ({ page }) => {
    await page.getByRole('button', { name: 'Image actions' }).click()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('End')
    await expect(page.locator('.lightbox__counter')).toHaveText('2 / 6 · All')
  })

  test('focus: starts inside, is trapped by Tab, and returns to the button that opened it', async ({ page }) => {
    await expect(page.getByRole('dialog', { name: 'Image viewer' })).toBeFocused()
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('.lightbox'))).toBe(true)
    }
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('.lightbox'))).toBe(true)
    // Shift+Tab from the dialog itself, where focus starts, wraps to the last control instead of leaving.
    await page.getByRole('dialog', { name: 'Image viewer' }).focus()
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('.lightbox') && document.activeElement !== document.querySelector('.lightbox'))).toBe(true)
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('a click on the scrim closes it', async ({ page }) => {
    await page.mouse.click(8, 8)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByTestId('viewer-state')).toHaveText('closed')
  })

  test('focus returns to the button that opened the viewer', async ({ page }) => {
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('viewer-state')).toHaveText('closed')
    await page.getByTestId('open-viewer').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Image viewer' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('open-viewer')).toBeFocused()
  })
})

test.describe('Lightbox phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test.beforeEach(async ({ page }) => open(page))

  test('matches the snapshot in both canvases', async ({ page }) => {
    await bothCanvases(page, 'lightbox-phone')
  })

  test('layout: full screen, no filmstrip, the details below the stage', async ({ page }) => {
    const surface = (await page.locator('.lightbox').boundingBox())!
    expect(surface.x).toBe(0)
    expect(surface.y).toBe(0)
    expect(surface.width).toBe(390)
    expect(surface.height).toBe(844)
    await expect(page.locator('.lightbox__strip')).toHaveCount(0)
    const stage = (await page.locator('.lightbox__stage').boundingBox())!
    const details = (await page.locator('.lightbox__details').boundingBox())!
    expect(details.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1)
    expect(details.width).toBeGreaterThan(380)
  })
})
