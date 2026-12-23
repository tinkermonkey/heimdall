import { test, expect, type Locator, type Page } from '@playwright/test'
import { loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode, expectFocusRing, freezeAnimations } from './utils/test-helpers'

// ImageTile (#615). The test page (?example=image-tile) holds the tiles; screenshots are taken in both
// canvases, and the states that matter are asserted in the DOM or in computed style beside them.

async function openPage(page: Page) {
  await page.goto('/?example=image-tile')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

/** Resolves a CSS color expression (tokens included) the way the page does, for comparing computed colors. */
const resolveColor = (page: Page, color: string) =>
  page.evaluate((value) => {
    const probe = document.createElement('span')
    probe.style.cssText = `position:absolute;visibility:hidden;color:${value}`
    document.body.appendChild(probe)
    const resolved = getComputedStyle(probe).color
    probe.remove()
    return resolved
  }, color)

const barOf = (tile: Locator) => tile.getByRole('toolbar')
const logOf = (page: Page) => page.getByTestId('log')

/** Keyboard focus on `el`: Tab away and Shift+Tab back, so the browser's focus-visible heuristic sees the keyboard. */
async function keyboardFocus(page: Page, el: Locator) {
  await el.focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(el).toBeFocused()
}

test.describe('integration: ImageTile', () => {
  test.beforeEach(async ({ page }) => {
    await openPage(page)
  })

  test('the tile is a focusable figure with a toolbar of buttons, shortcuts declared', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    expect(await tile.evaluate((el) => el.tagName)).toBe('FIGURE')
    await expect(tile).toHaveAttribute('tabindex', '0')
    await expect(tile).toHaveAttribute('aria-label', 'Interactive')
    await expect(tile).toHaveAttribute('aria-keyshortcuts', 'G V S')
    await expect(tile.locator('figcaption')).toHaveText('example.com')
    await expect(tile.locator('img')).toHaveAttribute('alt', '')

    const toolbar = barOf(tile)
    await expect(toolbar).toHaveCount(1)
    await expect(toolbar).toHaveAttribute('role', 'toolbar')
    await expect(toolbar).toHaveAttribute('aria-label', 'Actions for Interactive')
    await expect(toolbar).toHaveAttribute('aria-orientation', 'horizontal')
    const buttons = toolbar.getByRole('button')
    await expect(buttons).toHaveCount(4) // three actions and the More menu
    await expect(buttons.nth(0)).toHaveAccessibleName('Generate from this')
    await expect(buttons.nth(0)).toHaveAttribute('aria-keyshortcuts', 'G')
    await expect(buttons.nth(1)).toHaveAccessibleName('View full size')
    await expect(buttons.nth(1)).toHaveAttribute('aria-keyshortcuts', 'V')
    await expect(buttons.nth(3)).toHaveAccessibleName('More')
  })

  test('the toolbar is dark on both canvases, with its secondary buttons drawn light', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    const bar = barOf(tile)
    const secondary = tile.getByRole('button', { name: 'View full size' })
    for (const dark of [false, true]) {
      if (dark) await applyDarkCanvasMode(page)
      await tile.hover()
      await expect(bar).toHaveCSS('background-color', await resolveColor(page, 'rgb(var(--shell-bg) / 0.78)'))
      await expect(secondary).toHaveCSS('color', await resolveColor(page, 'rgb(var(--shell-fg-1))'))
      await expect(secondary).toHaveCSS('border-top-color', await resolveColor(page, 'rgb(var(--shell-border-2))'))
    }
  })

  test('the bar shows on hover and on keyboard focus, not at rest', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    const bar = barOf(tile)
    await page.mouse.move(0, 0)
    await expect(bar).toHaveCSS('opacity', '0')
    await tile.hover()
    await expect(bar).toHaveCSS('opacity', '1')
    await page.mouse.move(0, 0)
    await expect(bar).toHaveCSS('opacity', '0')
    await keyboardFocus(page, tile)
    await expect(bar).toHaveCSS('opacity', '1')
  })

  test('the badge always shows; the corner control shows with the bar', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    const corner = tile.locator('.image-tile__corner')
    await page.mouse.move(0, 0)
    await expect(tile.getByTestId('badge')).toBeVisible()
    await expect(corner).toHaveCSS('opacity', '0')
    await tile.hover()
    await expect(corner).toHaveCSS('opacity', '1')
    await expect(corner).toHaveCSS('background-color', await resolveColor(page, 'rgb(var(--shell-bg) / 0.78)'))
    await corner.getByRole('button', { name: 'What made it' }).click()
    await expect(logOf(page)).toHaveText('live:origin')
    await expect(page.getByTestId('opened')).toHaveText('opened:0')
    // Tab order: the tile, then the toolbar, then the corner.
    await page.mouse.move(0, 0)
    await keyboardFocus(page, tile)
    await page.keyboard.press('Tab')
    await expect(tile.getByRole('toolbar').locator('button[tabindex="0"]')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(corner.getByRole('button')).toBeFocused()
  })

  test('keyboard focus draws the --focus-ring on the tile', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    await keyboardFocus(page, tile)
    await expectFocusRing(tile)
    await expect(tile).toHaveCSS('border-top-color', await resolveColor(page, 'rgb(var(--accent-primary))'))
  })

  test('single-key shortcuts act only while the tile has focus', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    await page.getByTestId('outside').focus()
    await page.keyboard.press('g')
    await expect(logOf(page)).toHaveText('')

    await tile.focus()
    await page.keyboard.press('g')
    await page.keyboard.press('s')
    await expect(logOf(page)).toHaveText('live:generate live:similar')

    // With focus on a button inside the tile, a letter still works and Enter is the button's own.
    await tile.getByRole('button', { name: 'View full size' }).focus()
    await page.keyboard.press('v')
    await expect(logOf(page)).toHaveText('live:generate live:similar live:view')
    await page.keyboard.press('Enter')
    await expect(logOf(page)).toHaveText('live:generate live:similar live:view live:view')

    // Another tile's shortcuts do not reach this one.
    await page.getByTestId('tile-controlled').focus()
    await page.keyboard.press('g')
    await expect(logOf(page)).toContainText('ctl:generate')
    await expect(logOf(page)).not.toContainText('live:generate live:similar live:view live:view live:generate')
  })

  test('the toolbar takes one tab stop and arrow keys move along it', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    const buttons = barOf(tile).getByRole('button')
    await tile.focus()

    // Tab goes from the figure to the toolbar's one stop.
    await page.keyboard.press('Tab')
    await expect(buttons.nth(0)).toBeFocused()
    await expect(buttons.nth(0)).toHaveAttribute('tabindex', '0')
    await expect(buttons.nth(1)).toHaveAttribute('tabindex', '-1')

    await page.keyboard.press('ArrowRight')
    await expect(buttons.nth(1)).toBeFocused()
    await expect(buttons.nth(1)).toHaveAttribute('tabindex', '0')
    await expect(buttons.nth(0)).toHaveAttribute('tabindex', '-1')
    await page.keyboard.press('End')
    await expect(buttons.nth(3)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(buttons.nth(3)).toBeFocused() // stops at the end
    await page.keyboard.press('Home')
    await expect(buttons.nth(0)).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(buttons.nth(0)).toBeFocused() // stops at the start

    // The toolbar is one stop: Tab leaves it for the next tile, and Shift+Tab comes back to the figure.
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Tab')
    await expect(tile.getByRole('toolbar').getByRole('button').nth(1)).not.toBeFocused()
    // Next is the corner control (after the toolbar in the tab order), then the next tile.
    await expect(tile.locator('.image-tile__corner').getByRole('button')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('tile-controlled')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(buttons.nth(1)).toBeFocused() // back on the toolbar's remembered stop
    await page.keyboard.press('Shift+Tab')
    await expect(tile).toBeFocused()
  })

  test('a click on the image opens it; a click on a button runs the button and does not open', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    await expect(page.getByTestId('opened')).toHaveText('opened:0')
    await tile.locator('img').click()
    await expect(page.getByTestId('opened')).toHaveText('opened:1')
    await tile.hover()
    await tile.getByRole('button', { name: 'View full size' }).click()
    await expect(logOf(page)).toHaveText('live:view')
    await expect(page.getByTestId('opened')).toHaveText('opened:1')
  })

  test('the More menu opens from the toolbar, and its keys do not move the toolbar', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    await tile.hover()
    await tile.getByRole('button', { name: 'More' }).click()
    const item = page.getByRole('menuitem', { name: 'Remove' })
    await expect(item).toBeVisible()
    // The menu's keys stay the menu's: the toolbar's tab stop and focus do not move, and a tile
    // shortcut typed in the menu does not run its action.
    const toolbar = tile.getByRole('toolbar')
    const stops = () => toolbar.locator('button[tabindex="0"]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim()))
    const before = await stops()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Home')
    await page.keyboard.press('v')
    await expect(logOf(page)).not.toHaveText('live:view')
    expect(await stops()).toEqual(before)
    await expect(page.getByRole('menu')).toBeVisible()
    await item.click()
    await expect(logOf(page)).toHaveText('live:remove')
  })

  test('each image holds its own ratio', async ({ page }) => {
    const ratio = async (testId: string, alt: string) => {
      const box = await page.getByTestId(testId).locator(`figure[aria-label="${alt}"] img`).boundingBox()
      return box!.width / box!.height
    }
    expect(await ratio('tiles-rest', 'Landscape 4:3')).toBeCloseTo(4 / 3, 2)
    expect(await ratio('tiles-rest', 'Portrait 3:4')).toBeCloseTo(3 / 4, 2)
    expect(await ratio('tiles-rest', 'Wide 16:9')).toBeCloseTo(16 / 9, 2)
  })

  test('a tag is a Chip; busy draws a 3px named progress bar; broken draws the fallback', async ({ page }) => {
    const status = page.getByTestId('tiles-status')
    await expect(status.locator('.chip')).toHaveCount(3)
    await expect(status.locator('figure[aria-label="On board"] .chip')).toHaveText('on board')

    const busy = status.locator('figure[aria-label="Saving"]')
    await expect(busy).toHaveAttribute('aria-busy', 'true')
    const bar = busy.getByRole('progressbar', { name: 'Saving' })
    await expect(bar).toBeVisible()
    expect((await bar.boundingBox())!.height).toBe(3)
    await expect(status.getByRole('progressbar')).toHaveCount(1)

    const broken = page.getByTestId('tiles-broken')
    await expect(broken.locator('.image-tile__broken')).toHaveCount(2)
    await expect(broken.locator('img')).toHaveCount(0)
    await expect(broken.locator('.image-tile__broken svg').first()).toBeVisible()
    // A sized broken tile keeps its shape; an unsized one is 4:3.
    const sized = await broken.locator('figure[aria-label="Broken, sized"] .image-tile__broken').boundingBox()
    expect(sized!.width / sized!.height).toBeCloseTo(4 / 3, 2)
  })

  test('controlled selection: the tile follows the prop', async ({ page }) => {
    const tile = page.getByTestId('tile-controlled')
    await expect(tile).not.toHaveClass(/image-tile--selected/)
    await expect(tile.locator('figcaption')).toHaveText('not selected')
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`ImageTile visual snapshots, ${theme} canvas`, async ({ page }) => {
      if (theme === 'dark') await applyDarkCanvasMode(page)
      await freezeAnimations(page)
      await page.mouse.move(0, 0)
      // Wait for every image to decode so a screenshot never catches a half-drawn tile.
      await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete))

      for (const [id, name] of [
        ['tiles-rest', 'rest'],
        ['tiles-bar', 'bar'],
        ['tiles-status', 'status'],
        ['tiles-broken', 'broken'],
      ] as const) {
        await expect(page.getByTestId(id)).toHaveScreenshot(`image-tile-${name}-${theme}.png`)
      }

      // Hovered: the bar over the tile's foot, and the border one step stronger.
      const live = page.getByTestId('tile-interactive')
      await live.hover()
      await expect(live).toHaveScreenshot(`image-tile-hover-${theme}.png`)

      // Keyboard focus: the amber ring.
      await page.mouse.move(0, 0)
      await keyboardFocus(page, live)
      await expectFocusRing(live)
      await expect(live).toHaveScreenshot(`image-tile-focus-${theme}.png`)
    })
  }
})

// A phone: no hover, so the first tap selects the tile and shows its bar.
test.describe('integration: ImageTile on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test.beforeEach(async ({ page }) => {
    await openPage(page)
  })

  test('the first tap selects the tile and shows its bar; a tap on a button runs it; a tap elsewhere clears', async ({ page }) => {
    expect(await page.evaluate(() => window.matchMedia('(hover: none)').matches)).toBe(true)
    const tile = page.getByTestId('tile-interactive')
    await tile.scrollIntoViewIfNeeded()
    const bar = barOf(tile)
    await expect(bar).toHaveCSS('opacity', '0')

    await tile.locator('img').tap()
    await expect(tile).toHaveClass(/image-tile--selected/)
    await expect(bar).toHaveCSS('opacity', '1')
    await expect(page.getByTestId('opened')).toHaveText('opened:0')

    await tile.getByRole('button', { name: 'View full size' }).tap()
    await expect(logOf(page)).toHaveText('live:view')
    await expect(tile).toHaveClass(/image-tile--selected/)

    await freezeAnimations(page)
    await expect(tile).toHaveScreenshot('image-tile-phone-selected.png')

    await page.getByTestId('outside').tap()
    await expect(tile).not.toHaveClass(/image-tile--selected/)
    await expect(bar).toHaveCSS('opacity', '0')

    // A second tap on a selected tile clears it.
    await tile.locator('img').tap()
    await expect(tile).toHaveClass(/image-tile--selected/)
    await tile.locator('img').tap()
    await expect(tile).not.toHaveClass(/image-tile--selected/)
  })

  test('opening the More menu keeps the tile selected and its bar shown', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    await tile.scrollIntoViewIfNeeded()
    await tile.locator('img').tap()
    await expect(tile).toHaveClass(/image-tile--selected/)
    await tile.getByRole('button', { name: 'More' }).tap()
    const item = page.getByRole('menuitem', { name: 'Remove' })
    await expect(item).toBeVisible()
    // Focus is now in a menu portalled to the body; the tile still counts it as its own.
    await page.waitForTimeout(100)
    await expect(tile).toHaveClass(/image-tile--selected/)
    await expect(barOf(tile)).toHaveCSS('opacity', '1')
    await item.tap()
    await expect(logOf(page)).toHaveText('live:remove')
  })

  test('a phone tile at rest', async ({ page }) => {
    const tile = page.getByTestId('tile-interactive')
    await tile.scrollIntoViewIfNeeded()
    await freezeAnimations(page)
    await expect(tile).toHaveScreenshot('image-tile-phone-rest.png')
  })
})
