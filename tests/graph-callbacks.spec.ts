import { test, expect, type Page } from '@playwright/test'

// tinkermonkey/heimdall#440, #441: GraphCanvas reports onBackgroundClick and onToggleCollapse.
// Behaviour only, no screenshots. GraphCallbacksTestPage records every call on
// window.__graphCallbacks.

type CallbackEvent = { type: 'toggle'; nodeId: string } | { type: 'background' }

async function open(page: Page, query = '') {
  await page.goto('/?example=graph-callbacks' + query)
  await page.waitForLoadState('networkidle')
  await expect(page.locator('[data-testid="callbacks-canvas"]')).toBeVisible()
  await expect(page.locator('[data-testid="graph-node-parent"]')).toBeVisible()
  // Let the mount framing land.
  await page.waitForTimeout(200)
}

function calls(page: Page): Promise<CallbackEvent[]> {
  return page.evaluate(() => JSON.parse(JSON.stringify(window.__graphCallbacks ?? [])))
}

// Top-centre of the canvas: clear of every node and of the toolbar (bottom-right).
async function emptySpot(page: Page) {
  const box = await page.locator('[data-testid="callbacks-canvas"]').boundingBox()
  if (!box) throw new Error('Canvas not visible')
  return { x: box.x + box.width / 2, y: box.y + 12 }
}

async function press(page: Page, dx: number, dy: number) {
  const { x, y } = await emptySpot(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 10 })
  await page.mouse.up()
}

test.describe('GraphCanvas onBackgroundClick', () => {
  test('a press and release on empty canvas fires it once', async ({ page }) => {
    await open(page)
    await press(page, 0, 0)
    expect(await calls(page)).toEqual([{ type: 'background' }])
  })

  test('a release within the drag threshold still counts as a click', async ({ page }) => {
    await open(page)
    await press(page, 1, 1)
    expect(await calls(page)).toEqual([{ type: 'background' }])
  })

  test('a pan drag never fires it', async ({ page }) => {
    await open(page)
    await press(page, 80, 60)
    expect(await calls(page)).toEqual([])
  })

  test('it fires while pan/zoom is locked, and a drag still does not', async ({ page }) => {
    await open(page)
    await page.locator('[aria-label="Lock pan and zoom"]').click()
    await expect(page.locator('[aria-label="Unlock pan and zoom"]')).toBeVisible()

    await press(page, 80, 60)
    expect(await calls(page)).toEqual([])

    await press(page, 0, 0)
    expect(await calls(page)).toEqual([{ type: 'background' }])
  })

  test('a click on a node does not fire it', async ({ page }) => {
    await open(page)
    await page.locator('[data-testid="graph-node-child_a"]').click()
    expect(await calls(page)).toEqual([])
  })
})

test.describe('GraphCanvas onToggleCollapse', () => {
  test('GraphCollapseControl reports the node id, and the caller collapses the subtree', async ({ page }) => {
    await open(page)
    await page.locator('[data-testid="graph-node-parent"]').hover()
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    await expect(control).toBeVisible()
    await expect(control).toHaveAccessibleName('Collapse Parent')

    await control.click()
    expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
    await expect(page.locator('[data-testid="graph-node-child_a"]')).not.toBeAttached()

    await page.locator('[data-testid="graph-node-parent"]').hover()
    await expect(control).toHaveAccessibleName('Expand Parent')
    await control.click()
    expect(await calls(page)).toEqual([
      { type: 'toggle', nodeId: 'parent' },
      { type: 'toggle', nodeId: 'parent' },
    ])
    await expect(page.locator('[data-testid="graph-node-child_a"]')).toBeVisible()
  })

  // tinkermonkey/heimdall#773: the control is drawn only while its node is hovered and sits outside the node, so
  // a real mouse crossing the gap used to un-hover the node and unmount the control under the pointer.
  test('GraphCollapseControl stays while the pointer moves from its node onto it, and a mouse click toggles', async ({ page }) => {
    await open(page)
    await page.locator('[data-testid="graph-node-parent"]').hover()
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    await expect(control).toBeVisible()
    const box = (await control.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
    await page.waitForTimeout(300)
    await expect(control).toBeVisible()
    // The control is held by its own state: onNodeHover still reads the pointer on the node only (node, then off it).
    const hovers = (await page.evaluate(() => window.__graphHovers))!
    expect(hovers.slice(hovers.indexOf('parent'))).toEqual(['parent', null])
    await page.mouse.down()
    await page.mouse.up()
    expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
    await expect(page.locator('[data-testid="graph-node-child_a"]')).not.toBeAttached()
    // The pointer is still on it, so it stays, now offering the opposite action.
    await expect(control).toHaveAccessibleName('Expand Parent')
  })

  test('GraphCollapseControl goes when the pointer leaves the control and its node together', async ({ page }) => {
    await open(page)
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    const { x: ex, y: ey } = await emptySpot(page)

    // Node -> control -> empty canvas.
    await page.locator('[data-testid="graph-node-parent"]').hover()
    const box = (await control.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
    await page.waitForTimeout(300)
    await expect(control).toBeVisible()
    await page.mouse.move(ex, ey, { steps: 12 })
    await expect(control).not.toBeAttached()

    // Node -> empty canvas, never touching the control.
    await page.locator('[data-testid="graph-node-parent"]').hover()
    await expect(control).toBeVisible()
    await page.mouse.move(ex, ey, { steps: 12 })
    await expect(control).not.toBeAttached()

    // Control -> back onto the node keeps it; then off the node clears it.
    await page.locator('[data-testid="graph-node-parent"]').hover()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
    await page.locator('[data-testid="graph-node-parent"]').hover()
    await page.waitForTimeout(300)
    await expect(control).toBeVisible()
    await page.mouse.move(ex, ey, { steps: 12 })
    await expect(control).not.toBeAttached()
  })

  test('GraphCollapseControl is operable from the keyboard', async ({ page }) => {
    await open(page)
    await page.locator('[data-testid="graph-node-parent"]').hover()
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    await control.focus()
    await page.keyboard.press('Enter')
    expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
  })

  test('Shift+Enter on a focused custom-rendered node reports it; plain Enter does not', async ({ page }) => {
    await open(page, '&custom=1')
    const node = page.locator('[data-testid="graph-node-parent"]')
    await node.focus()

    await page.keyboard.press('Enter')
    expect(await calls(page)).toEqual([])

    await page.keyboard.press('Shift+Enter')
    expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
    await expect(page.locator('[data-testid="graph-node-child_a"]')).not.toBeAttached()
  })

  test('a leaf node reports nothing and offers no control', async ({ page }) => {
    await open(page, '&custom=1')
    const leaf = page.locator('[data-testid="graph-node-child_a"]')
    await leaf.hover()
    await expect(page.locator('[data-testid="graph-collapse-control-child_a"]')).not.toBeAttached()
    await leaf.focus()
    await page.keyboard.press('Shift+Enter')
    expect(await calls(page)).toEqual([])
  })
})
