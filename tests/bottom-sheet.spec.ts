import { test, expect, type Locator, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, expectFocusRing, loadSelfHostedFonts } from './utils/test-helpers'

// BottomSheet (#612): image-board's phone panel. The page holds a 640px frame with the sheet pinned to its foot at
// 56px (the peek), 62% and 100%. Screenshots at each snap point on the light and the dark canvas, at a phone width
// (375) and a tablet width (768); the state under them (height, aria-expanded, inert, the page behind) is
// asserted in the DOM and computed style. The handle is driven by click, Enter, Space and the arrow keys; a swipe
// by synthesised pointer events with set timestamps (so a fling's speed is exact) and by the real mouse.

const FRAME = 640
const PEEK = 56

const open = async (page: Page, query = '') => {
  await page.goto(`/?example=bottom-sheet${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

const sheet = (page: Page) => page.getByTestId('bottom-sheet')
const handle = (page: Page) => page.getByRole('button', { name: 'Resize sheet' })
const frame = (page: Page) => page.getByTestId('sheet-frame')

const heightOf = async (locator: Locator) => (await locator.boundingBox())!.height
/** The sheet's height is where its snap point puts it, to a pixel. */
const expectHeight = async (page: Page, expected: number) => {
  await expect.poll(() => heightOf(sheet(page)), { message: `the sheet is ${expected}px tall` }).toBeGreaterThan(expected - 1)
  expect(await heightOf(sheet(page))).toBeLessThan(expected + 1)
}
const SNAP_HEIGHT = [PEEK, FRAME * 0.62, FRAME]

/**
 * A swipe of the handle by pointer events, each with a timestamp: `steps` are [y, ms]. The press is at `from`,
 * the pointer lifts at the last step. `pointerType` touch, as a phone sends them.
 */
const swipe = (page: Page, from: number, steps: [number, number][]) =>
  page.evaluate(
    ([from, steps]) => {
      const head = document.querySelector('.bottom-sheet__head')!
      const rect = head.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const send = (type: string, y: number, t: number) => {
        const event = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true })
        Object.defineProperty(event, 'timeStamp', { value: 1000 + t })
        head.dispatchEvent(event)
      }
      send('pointerdown', from as number, 0)
      for (const [y, t] of steps as [number, number][]) send('pointermove', y, t)
      const [y, t] = (steps as [number, number][])[(steps as [number, number][]).length - 1]
      send('pointerup', y, t)
    },
    [from, steps] as const,
  )

for (const [name, width, height] of [
  ['phone', 375, 760],
  ['tablet', 768, 900],
] as const) {
  test.describe(`${name} width`, () => {
    test.use({ viewport: { width, height }, reducedMotion: 'reduce' })

    test('each snap point sets the sheet’s height and aria-expanded, on both canvases', async ({ page }) => {
      await open(page)
      for (let snap = 0; snap < 3; snap++) {
        if (snap > 0) await handle(page).click()
        await expectHeight(page, SNAP_HEIGHT[snap])
        await expect(handle(page)).toHaveAttribute('aria-expanded', snap === 0 ? 'false' : 'true')
        await expect(sheet(page)).toHaveAttribute('data-snap', String(snap))
        // The sheet sits on the frame's bottom edge (inside its 1px border) and spans its width (inside the borders' sides: none).
        const box = (await sheet(page).boundingBox())!
        const f = (await frame(page).boundingBox())!
        expect(Math.round(box.y + box.height)).toBe(Math.round(f.y + f.height) - 1)
        expect(Math.round(box.width)).toBe(Math.round(f.width))
        await page.mouse.move(0, 0)
        await expect(frame(page)).toHaveScreenshot(`bottom-sheet-${name}-snap${snap}-light.png`, { maxDiffPixelRatio: 0.01 })
        await applyDarkCanvasMode(page)
        await expect(frame(page)).toHaveScreenshot(`bottom-sheet-${name}-snap${snap}-dark.png`, { maxDiffPixelRatio: 0.01 })
        await page.evaluate(() => document.body.classList.remove('dark-canvas'))
      }
    })
  })
}

test.describe('handle and keyboard', () => {
  test.use({ viewport: { width: 375, height: 760 }, reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => open(page))

  test('the handle is a disclosure button that names the body it controls', async ({ page }) => {
    const button = handle(page)
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    const controls = await button.getAttribute('aria-controls')
    expect(controls).toBeTruthy()
    await expect(page.locator(`[id="${controls}"]`)).toHaveClass(/bottom-sheet__body/)
    await expect(sheet(page)).toHaveAttribute('role', 'region')
    await expect(sheet(page)).toHaveAccessibleName('Board')
  })

  test('Tab reaches the handle and draws the focus ring on it', async ({ page }) => {
    await page.keyboard.press('Tab') // the button behind the sheet
    await page.keyboard.press('Tab')
    await expectFocusRing(handle(page))
    await expect(frame(page)).toHaveScreenshot('bottom-sheet-handle-focus.png', { maxDiffPixelRatio: 0.01 })
  })

  test('Enter and Space move to the next snap point and wrap from the last to the first', async ({ page }) => {
    await handle(page).focus()
    await page.keyboard.press('Enter')
    await expectHeight(page, SNAP_HEIGHT[1])
    await page.keyboard.press('Space')
    await expectHeight(page, SNAP_HEIGHT[2])
    await page.keyboard.press('Enter')
    await expectHeight(page, SNAP_HEIGHT[0])
    await expect(handle(page)).toBeFocused()
    await expect(page.getByTestId('changes')).toHaveText('1,2,0')
  })

  test('Arrow Up and Arrow Down move between snap points and stop at the ends', async ({ page }) => {
    await handle(page).focus()
    await page.keyboard.press('ArrowDown')
    await expectHeight(page, SNAP_HEIGHT[0])
    await page.keyboard.press('ArrowUp')
    await expectHeight(page, SNAP_HEIGHT[1])
    await page.keyboard.press('ArrowUp')
    await expectHeight(page, SNAP_HEIGHT[2])
    await page.keyboard.press('ArrowUp')
    await expectHeight(page, SNAP_HEIGHT[2])
    await page.keyboard.press('ArrowDown')
    await expectHeight(page, SNAP_HEIGHT[1])
    await expect(page.getByTestId('changes')).toHaveText('1,2,1')
  })

  test('the body is inert at the peek and live above it, and keeps what it holds mounted', async ({ page }) => {
    const body = page.locator('.bottom-sheet__body')
    expect(await body.evaluate((el) => (el as HTMLElement & { inert: boolean }).inert)).toBe(true)
    await expect(page.getByTestId('inside-button')).toHaveCount(1)
    await handle(page).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('inside-button')).not.toBeFocused()
    await handle(page).click()
    expect(await body.evaluate((el) => (el as HTMLElement & { inert: boolean }).inert)).toBe(false)
    // Collapse it and open it again: the tab chosen in the body is still chosen.
    await page.getByRole('radio', { name: 'Generate' }).click()
    await handle(page).click()
    await handle(page).click()
    await expectHeight(page, SNAP_HEIGHT[0])
    await handle(page).click()
    await expect(page.getByRole('radio', { name: 'Generate' })).toBeChecked()
  })
})

test.describe('not modal', () => {
  test.use({ viewport: { width: 375, height: 760 }, reducedMotion: 'reduce' })

  test('the page behind stays operable with the sheet open: no backdrop, trap or scroll lock', async ({ page }) => {
    await open(page)
    await handle(page).click()
    await handle(page).click()
    await expectHeight(page, SNAP_HEIGHT[2])
    // At the full height the sheet covers the frame; at 62% the button above it is still reachable.
    await handle(page).click()
    await expectHeight(page, SNAP_HEIGHT[0])
    await handle(page).click()
    await expectHeight(page, SNAP_HEIGHT[1])
    await page.getByTestId('behind-button').click()
    await expect(page.getByTestId('behind-count')).toHaveText('1')
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden')
    await expect(page.locator('[aria-modal="true"], [role="dialog"]')).toHaveCount(0)
    // Tab leaves the sheet for the page: nothing holds focus in it.
    await handle(page).focus()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByTestId('behind-button')).toBeFocused()
  })
})

test.describe('swipe', () => {
  test.use({ viewport: { width: 375, height: 760 }, reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => open(page))

  const peekY = async (page: Page) => {
    const box = (await sheet(page).boundingBox())!
    return box.y + 12 // the middle of the 24px handle
  }

  test('a slow drag follows the pointer and settles on the snap point nearest where it lifts', async ({ page }) => {
    const y = await peekY(page)
    // 300px up: the sheet is 356px tall, nearer the 62% (397px) than the peek or the top.
    await swipe(page, y, [[y - 100, 1000], [y - 200, 2000], [y - 300, 3000]])
    await expectHeight(page, SNAP_HEIGHT[1])
    await expect(page.getByTestId('changes')).toHaveText('1')
  })

  test('a drag past the 62% settles on the top', async ({ page }) => {
    const y = await peekY(page)
    await swipe(page, y, [[y - 300, 1000], [y - 560, 2000]])
    await expectHeight(page, SNAP_HEIGHT[2])
  })

  test('a short slow drag settles back on the peek and reports no change', async ({ page }) => {
    const y = await peekY(page)
    await swipe(page, y, [[y - 20, 1000], [y - 40, 2000]])
    await expectHeight(page, SNAP_HEIGHT[0])
    await expect(page.getByTestId('changes')).toHaveText('')
  })

  test('a fast flick from the peek goes to the next snap point, though the drag was short', async ({ page }) => {
    const y = await peekY(page)
    // 50px in 25ms: 2px/ms, a fling; the sheet is 106px tall when it lifts, nearer the peek.
    await swipe(page, y, [[y - 25, 12], [y - 50, 25]])
    await expectHeight(page, SNAP_HEIGHT[1])
  })

  test('a fast flick down from the top goes to the next snap point down, not to the peek', async ({ page }) => {
    await handle(page).click()
    await handle(page).click()
    await expectHeight(page, SNAP_HEIGHT[2])
    const y = await peekY(page)
    await swipe(page, y, [[y + 25, 12], [y + 60, 25]])
    await expectHeight(page, SNAP_HEIGHT[1])
  })

  test('works from the header as from the handle', async ({ page }) => {
    const header = page.locator('.bottom-sheet__header')
    const box = (await header.boundingBox())!
    await page.evaluate(
      ([y]) => {
        const target = document.querySelector('.bottom-sheet__header')!
        const send = (type: string, yy: number, t: number) => {
          const event = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 100, clientY: yy, pointerId: 9, pointerType: 'touch', isPrimary: true })
          Object.defineProperty(event, 'timeStamp', { value: 1000 + t })
          target.dispatchEvent(event)
        }
        send('pointerdown', y, 0)
        send('pointermove', y - 150, 1000)
        send('pointermove', y - 300, 2000)
        send('pointerup', y - 300, 2000)
      },
      [box.y + box.height / 2] as const,
    )
    await expectHeight(page, SNAP_HEIGHT[1])
  })

  test('the real mouse drags the handle: it follows the pointer, then settles', async ({ page }) => {
    const box = (await handle(page).boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 150, { steps: 6 })
    await page.mouse.move(x, y - 300, { steps: 6 })
    await expect.poll(() => heightOf(sheet(page))).toBeGreaterThan(300)
    await expect(sheet(page)).toHaveClass(/bottom-sheet--dragging/)
    await page.waitForTimeout(160) // stopped for longer than the speed window: a drag, not a flick
    await page.mouse.up()
    await expectHeight(page, SNAP_HEIGHT[1])
    await expect(sheet(page)).not.toHaveClass(/bottom-sheet--dragging/)
    // The click that follows the drag did not also move the sheet.
    await expect(page.getByTestId('changes')).toHaveText('1')
  })
})

test.describe('controlled', () => {
  test.use({ viewport: { width: 375, height: 760 }, reducedMotion: 'reduce' })

  test('shows the snap the page holds, and reports changes it asks for', async ({ page }) => {
    await open(page, '&controlled=1')
    await expect(page.getByTestId('snap-index')).toHaveText('0')
    await page.getByTestId('set-snap-2').click()
    await expectHeight(page, SNAP_HEIGHT[2])
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('changes')).toHaveText('')
    await handle(page).click()
    await expect(page.getByTestId('snap-index')).toHaveText('0')
    await expectHeight(page, SNAP_HEIGHT[0])
    await expect(page.getByTestId('changes')).toHaveText('0')
  })

  test('focus in the body moves to the handle when the page collapses the sheet, not to the page', async ({ page }) => {
    await open(page, '&controlled=1')
    await page.getByTestId('set-snap-1').click()
    await expectHeight(page, SNAP_HEIGHT[1])
    await page.getByTestId('inside-button').focus()
    await expect(page.getByTestId('inside-button')).toBeFocused()
    // A script's click, as a timer or a store would make: a real click would take focus to the button first.
    await page.getByTestId('set-snap-0').evaluate((el) => (el as HTMLElement).click())
    await expect(page.getByTestId('snap-index')).toHaveText('0')
    await expect(handle(page)).toBeFocused()
  })

  test('starts at defaultSnap when uncontrolled', async ({ page }) => {
    await open(page, '&defaultSnap=1')
    await expectHeight(page, SNAP_HEIGHT[1])
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
  })
})

test.describe('motion', () => {
  test.use({ viewport: { width: 375, height: 760 } })

  test('the height changes over 160ms by default', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await open(page)
    expect(await sheet(page).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.16s')
    expect(await sheet(page).evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('height')
    await expect(sheet(page)).not.toHaveAttribute('data-motion', 'reduced')
  })

  test('there is no transition when the person prefers reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await expect(sheet(page)).toHaveAttribute('data-motion', 'reduced')
    expect(await sheet(page).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s')
    await handle(page).click()
    // No frame in between: the very next read is the new height.
    expect(await heightOf(sheet(page))).toBeGreaterThan(FRAME * 0.62 - 1)
  })
})
