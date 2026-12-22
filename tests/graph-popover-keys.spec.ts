import { test, expect } from '@playwright/test'

// Regression for tinkermonkey/heimdall#768: a key typed into a field inside a node popover belongs to the field.
// The canvas used to pan on the arrows and zoom on + and -, and prevent the default, so those keys could not be typed.
// No screenshots: every assertion reads the field's value or the viewport transform. See GraphPopoverKeysTestPage.

test.describe('integration: GraphCanvas popover field keys (#768)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=graph-popover-keys')
    await expect(page.getByTestId('graph-node-cell')).toBeVisible()
  })

  test('typing - and + in a popover field leaves the viewport where it was', async ({ page }) => {
    const viewport = page.getByTestId('graph-viewport')
    await page.getByTestId('graph-node-cell').click()
    const field = page.getByTestId('popover-keys-field')
    await expect(field).toBeVisible()
    await expect(field).toBeFocused()
    const before = await viewport.getAttribute('transform')

    await page.keyboard.type('a-b+c=d_e')
    await expect(field).toHaveValue('a-b+c=d_e')

    // The arrows move the caret: Left twice, then insert, lands the text before the last two characters.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('X')
    await expect(field).toHaveValue('a-b+c=dX_e')

    // Give a frame for any pan or zoom the keys would have started, then compare.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await viewport.getAttribute('transform')).toBe(before)
  })
})
