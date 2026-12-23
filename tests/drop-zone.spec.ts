import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, loadSelfHostedFonts } from './utils/test-helpers'

// DropZone and useFileDrop (#616). A real file drag cannot be scripted, so the page gets the events a browser sends:
// a DragEvent whose DataTransfer holds File objects (its `types` then include "Files", as a drag from the desktop's),
// and a ClipboardEvent for a paste. Screenshots of the overlay on the light and the dark canvas, in window and element
// mode and at a phone width; the DOM carries the assertions (overlay present, live region text, where the overlay sits,
// what the page was given and what it turned away).

interface FileSpec {
  name: string
  type: string
  size?: number
}
const PNG: FileSpec = { name: 'photo.png', type: 'image/png', size: 100 }

const open = async (page: Page, query = '') => {
  await page.goto(`/?example=drop-zone${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

/** Dispatches a drag event on `selector` ('window' for the window). With `text`, the drag carries text and no file. */
const drag = (page: Page, selector: string, type: string, files: FileSpec[] = [PNG], text = false) =>
  page.evaluate(
    ([selector, type, files, text]) => {
      const dt = new DataTransfer()
      if (text) dt.setData('text/plain', 'some words')
      else for (const f of files as FileSpec[]) dt.items.add(new File([new Uint8Array(f.size ?? 10)], f.name, { type: f.type }))
      const target = selector === 'window' ? window : document.querySelector(selector as string)!
      target.dispatchEvent(new DragEvent(type as string, { bubbles: true, cancelable: true, dataTransfer: dt }))
    },
    [selector, type, files, text] as const,
  )

/** Dispatches a paste carrying `files` on the element `selector` names. */
const paste = (page: Page, selector: string, files: FileSpec[] = [PNG]) =>
  page.evaluate(
    ([selector, files]) => {
      const dt = new DataTransfer()
      for (const f of files as FileSpec[]) dt.items.add(new File([new Uint8Array(f.size ?? 10)], f.name, { type: f.type }))
      document.querySelector(selector as string)!.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }))
    },
    [selector, files] as const,
  )

const overlay = (page: Page) => page.locator('.drop-zone')
const status = (page: Page) => page.getByRole('status')

// The overlay fades in over 120ms; screenshots ask for reduced motion so they show it settled, and a test below
// checks the animation itself.
test.describe('window mode', () => {
  test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => open(page, '&label=Drop%20to%20find%20similar%20images'))

  test('no overlay until a file is dragged over; it covers the window and goes when the drag leaves', async ({ page }) => {
    await expect(overlay(page)).toHaveCount(0)
    await drag(page, 'body', 'dragenter')
    await expect(overlay(page)).toBeVisible()
    await expect(overlay(page)).toHaveText('Drop to find similar images')
    const box = (await overlay(page).boundingBox())!
    expect(box).toMatchObject({ x: 0, y: 0, width: 1280, height: 720 })
    await drag(page, 'body', 'dragleave')
    await expect(overlay(page)).toHaveCount(0)
  })

  test('matches the snapshot in both canvases', async ({ page }) => {
    await drag(page, 'body', 'dragenter')
    await expect(overlay(page)).toBeVisible()
    await expect(page).toHaveScreenshot('drop-zone-window-light.png', { maxDiffPixelRatio: 0.01 })
    await applyDarkCanvasMode(page)
    await expect(page).toHaveScreenshot('drop-zone-window-dark.png', { maxDiffPixelRatio: 0.01 })
  })

  test('the overlay is an amber dashed box on a scrim of the canvas, above the page, and lets pointer events through', async ({ page }) => {
    await drag(page, 'body', 'dragenter')
    const css = await page.evaluate(() => {
      const probe = (value: string) => {
        const el = document.createElement('div')
        el.style.color = value
        document.body.appendChild(el)
        const c = getComputedStyle(el).color
        el.remove()
        return c
      }
      const root = document.querySelector('.drop-zone')!
      const box = document.querySelector('.drop-zone__box')!
      const r = getComputedStyle(root)
      const b = getComputedStyle(box)
      return {
        position: r.position,
        pointerEvents: r.pointerEvents,
        zIndex: r.zIndex,
        boxBorderStyle: b.borderTopStyle,
        boxBorderWidth: b.borderTopWidth,
        boxBorderColor: b.borderTopColor,
        amber: probe('rgb(var(--accent-primary))'),
        radius: b.borderTopLeftRadius,
        token: probe('rgb(var(--canvas-fg-1))'),
        labelColor: getComputedStyle(document.querySelector('.drop-zone__label')!).color,
        shadow: b.boxShadow,
        rootShadow: r.boxShadow,
      }
    })
    expect(css.position).toBe('fixed')
    expect(css.pointerEvents).toBe('none')
    expect(Number(css.zIndex)).toBe(195) // just under a Modal (200)
    expect(css.boxBorderStyle).toBe('dashed')
    expect(css.boxBorderWidth).toBe('2px')
    expect(css.boxBorderColor).toBe(css.amber)
    expect(css.radius).toBe('6px')
    expect(css.labelColor).toBe(css.token)
    expect(css.shadow).toBe('none')
    expect(css.rootShadow).toBe('none')
  })

  test('the status region announces the label while the drag lasts, and is empty after', async ({ page }) => {
    const region = status(page)
    await expect(region).toHaveAttribute('aria-live', 'polite')
    await expect(region).toHaveText('')
    await drag(page, 'body', 'dragenter')
    await expect(region).toHaveText('Drop to find similar images')
    await drag(page, 'body', 'dragleave')
    await expect(region).toHaveText('')
    // The overlay itself is hidden from a screen reader: the region is what speaks.
    await drag(page, 'body', 'dragenter')
    await expect(overlay(page)).toHaveAttribute('aria-hidden', 'true')
  })

  test('crossing from one element to another does not hide the overlay: enters and leaves are counted', async ({ page }) => {
    await drag(page, 'body', 'dragenter')
    await drag(page, '[data-testid="words"]', 'dragenter')
    await drag(page, 'body', 'dragleave')
    await expect(overlay(page)).toBeVisible()
    await drag(page, '[data-testid="words"]', 'dragleave')
    await expect(overlay(page)).toHaveCount(0)
  })

  test('a drag that carries text, not a file, opens nothing and is not cancelled', async ({ page }) => {
    const prevented = await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.setData('text/plain', 'some words')
      const e = new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt })
      document.body.dispatchEvent(e)
      return e.defaultPrevented
    })
    expect(prevented).toBe(false)
    await expect(overlay(page)).toHaveCount(0)
    await expect(status(page)).toHaveText('')
  })

  test('a drop hands the file over, closes the overlay and is cancelled so the browser does not open it', async ({ page }) => {
    await drag(page, 'body', 'dragenter')
    const prevented = await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(10)], 'photo.png', { type: 'image/png' }))
      const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
      document.body.dispatchEvent(e)
      return e.defaultPrevented
    })
    expect(prevented).toBe(true)
    await expect(overlay(page)).toHaveCount(0)
    await expect(page.getByTestId('received')).toHaveText('photo.png')
    await expect(page.getByTestId('rejected')).toHaveText('')
  })

  test('paste: an image on the clipboard is taken; text fields keep their paste', async ({ page }) => {
    await paste(page, 'body', [{ name: 'clip.png', type: 'image/png' }])
    await expect(page.getByTestId('received')).toHaveText('clip.png')
    await page.getByTestId('words').focus()
    await paste(page, '[data-testid="words"]', [{ name: 'typed.png', type: 'image/png' }])
    await expect(page.getByTestId('received')).toHaveText('clip.png')
  })

  test('the file picker beside it sends its file through the same handler', async ({ page }) => {
    await page.getByTestId('picker-input').setInputFiles({ name: 'picked.png', mimeType: 'image/png', buffer: Buffer.from('x') })
    await expect(page.getByTestId('received')).toHaveText('picked.png')
  })
})

test.describe('window mode: motion', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('the overlay fades in over 120ms, and not at all when the person asks for less motion', async ({ page }) => {
    await open(page)
    await drag(page, 'body', 'dragenter')
    const anim = () => overlay(page).evaluate((el) => ({ name: getComputedStyle(el).animationName, duration: getComputedStyle(el).animationDuration }))
    expect(await anim()).toEqual({ name: 'drop-zone-fade', duration: '0.12s' })
    await drag(page, 'body', 'dragleave')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await drag(page, 'body', 'dragenter')
    expect((await anim()).name).toBe('none')
  })
})

test.describe('window mode: limits', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('accept: a file of another type is rejected as `type`', async ({ page }) => {
    await open(page, '&accept=image/*&multiple=1')
    await drag(page, 'body', 'drop', [PNG, { name: 'notes.txt', type: 'text/plain' }])
    await expect(page.getByTestId('received')).toHaveText('photo.png')
    await expect(page.getByTestId('rejected')).toHaveText('notes.txt:type')
  })

  test('maxBytes: a file over the limit is rejected as `size`', async ({ page }) => {
    await open(page, '&maxBytes=500&multiple=1')
    await drag(page, 'body', 'drop', [{ ...PNG, size: 400 }, { name: 'huge.png', type: 'image/png', size: 501 }])
    await expect(page.getByTestId('received')).toHaveText('photo.png')
    await expect(page.getByTestId('rejected')).toHaveText('huge.png:size')
  })

  test('multiple off: the first file is taken and the rest are rejected as `too-many`', async ({ page }) => {
    await open(page)
    await drag(page, 'body', 'drop', [PNG, { name: 'second.png', type: 'image/png' }])
    await expect(page.getByTestId('received')).toHaveText('photo.png')
    await expect(page.getByTestId('rejected')).toHaveText('second.png:too-many')
  })

  test('multiple on: every file is taken', async ({ page }) => {
    await open(page, '&multiple=1')
    await drag(page, 'body', 'drop', [PNG, { name: 'second.png', type: 'image/png' }])
    await expect(page.getByTestId('received')).toHaveText('photo.png, second.png')
  })

  test('enabled=false: no overlay, no live region, the browser keeps the drop', async ({ page }) => {
    await open(page, '&enabled=0')
    const prevented = await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(10)], 'photo.png', { type: 'image/png' }))
      const e = new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt })
      document.body.dispatchEvent(e)
      return e.defaultPrevented
    })
    expect(prevented).toBe(false)
    await expect(overlay(page)).toHaveCount(0)
    await expect(status(page)).toHaveCount(0)
    await paste(page, 'body')
    await expect(page.getByTestId('received')).toHaveText('')
  })
})

test.describe('element mode', () => {
  test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => open(page, '&mode=element&label=Drop%20photos%20here'))

  test('the overlay covers the element and nothing else; a drag elsewhere does nothing', async ({ page }) => {
    await drag(page, '[data-testid="words"]', 'dragenter')
    await expect(overlay(page)).toHaveCount(0)
    await drag(page, '[data-testid="drop-target-child"]', 'dragenter')
    await expect(overlay(page)).toBeVisible()
    const target = (await page.getByTestId('drop-target').boundingBox())!
    const box = (await overlay(page).boundingBox())!
    expect(box.x).toBeCloseTo(target.x, 0)
    expect(box.y).toBeCloseTo(target.y, 0)
    expect(box.width).toBeCloseTo(target.width, 0)
    expect(box.height).toBeCloseTo(target.height, 0)
    await expect(overlay(page)).toHaveClass(/drop-zone--element/)
    await expect(status(page)).toHaveText('Drop photos here')
    await drag(page, '[data-testid="drop-target-child"]', 'dragleave')
    await expect(overlay(page)).toHaveCount(0)
  })

  test('matches the snapshot in both canvases', async ({ page }) => {
    await drag(page, '[data-testid="drop-target"]', 'dragenter')
    await expect(overlay(page)).toBeVisible()
    await expect(page).toHaveScreenshot('drop-zone-element-light.png', { maxDiffPixelRatio: 0.01 })
    await applyDarkCanvasMode(page)
    await expect(page).toHaveScreenshot('drop-zone-element-dark.png', { maxDiffPixelRatio: 0.01 })
  })

  test('a drop on the element is taken; one outside it is not; paste needs focus inside', async ({ page }) => {
    await drag(page, '[data-testid="words"]', 'drop')
    await expect(page.getByTestId('received')).toHaveText('')
    await drag(page, '[data-testid="drop-target-child"]', 'drop')
    await expect(page.getByTestId('received')).toHaveText('photo.png')
    await paste(page, 'body', [{ name: 'outside.png', type: 'image/png' }])
    await expect(page.getByTestId('received')).toHaveText('photo.png')
    await page.getByTestId('drop-target').focus()
    await paste(page, '[data-testid="drop-target"]', [{ name: 'inside.png', type: 'image/png' }])
    await expect(page.getByTestId('received')).toHaveText('photo.png, inside.png')
  })
})

test.describe('phone width', () => {
  test.use({ viewport: { width: 390, height: 760 }, reducedMotion: 'reduce' })

  test('the overlay fills the window with its label readable; both canvases', async ({ page }) => {
    await open(page, '&label=Drop%20to%20find%20similar%20images')
    await drag(page, 'body', 'dragenter')
    await expect(overlay(page)).toBeVisible()
    const box = (await overlay(page).boundingBox())!
    expect(box).toMatchObject({ x: 0, y: 0, width: 390, height: 760 })
    await expect(page).toHaveScreenshot('drop-zone-phone-light.png', { maxDiffPixelRatio: 0.01 })
    await applyDarkCanvasMode(page)
    await expect(page).toHaveScreenshot('drop-zone-phone-dark.png', { maxDiffPixelRatio: 0.01 })
  })
})
