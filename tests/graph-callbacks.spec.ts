import { test, expect, type Page } from '@playwright/test'

// tinkermonkey/heimdall#440, #441: GraphCanvas reports onBackgroundClick and onToggleCollapse.
// Behaviour only, no screenshots. GraphCallbacksTestPage records every call on
// window.__graphCallbacks.

type CallbackEvent = { type: 'toggle'; nodeId: string } | { type: 'background' } | { type: 'edgeSelect'; edgeId: string }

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

  // Counts every time the control leaves the DOM from now on, so a flicker the next assertion would miss still fails.
  async function countControlRemovals(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { __controlRemovals: number }
      w.__controlRemovals = 0
      new MutationObserver((records) => {
        for (const r of records) {
          r.removedNodes.forEach((n) => {
            if (n instanceof Element && (n.matches('[data-testid^="graph-collapse-control-"]') || n.querySelector('[data-testid^="graph-collapse-control-"]'))) {
              w.__controlRemovals++
            }
          })
        }
      }).observe(document.body, { childList: true, subtree: true })
    })
  }
  const controlRemovals = (page: Page) =>
    page.evaluate(() => (window as unknown as { __controlRemovals: number }).__controlRemovals)
  async function centreOf(locator: ReturnType<Page['locator']>) {
    const box = (await locator.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  test('GraphCollapseControl stays while the pointer moves from its node onto it, and a mouse click toggles', async ({ page }) => {
    await open(page)
    await page.locator('[data-testid="graph-node-parent"]').hover()
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    await expect(control).toBeVisible()
    await countControlRemovals(page)

    // Rest on the gap between the node and the control, midway between the node's edge and the control at mid-height
    // (so the point stays off the button at any fit scale): the pointer-move check over the corridor alone holds the
    // control there (#798), and nothing in the gap takes the pointer, so what is under it is the canvas.
    const nodeBox = (await page.locator('[data-testid="graph-node-parent"]').boundingBox())!
    const controlBox = (await control.boundingBox())!
    const nodeRight = nodeBox.x + nodeBox.width
    const gap = { x: nodeRight + (controlBox.x - nodeRight) / 2, y: nodeBox.y + nodeBox.height / 2 }
    await page.mouse.move(gap.x, gap.y, { steps: 12 })
    await page.waitForTimeout(100)
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.graph-collapse-controls'), [gap.x, gap.y])).toBe(false)
    await expect(control).toBeVisible()

    const target = await centreOf(control)
    await page.mouse.move(target.x, target.y, { steps: 12 })
    await page.waitForTimeout(100)
    await expect(control).toBeVisible()
    // onNodeHover still reads the pointer on the node only (node, then off it): the control is held by its own state.
    const hovers = (await page.evaluate(() => window.__graphHovers))!
    expect(hovers.slice(hovers.indexOf('parent'))).toEqual(['parent', null])

    await page.mouse.down()
    await page.mouse.up()
    expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
    await expect(page.locator('[data-testid="graph-node-child_a"]')).not.toBeAttached()
    // The pointer is still on it, so it stays, now offering the opposite action.
    await expect(control).toHaveAccessibleName('Expand Parent')
    expect(await controlRemovals(page)).toBe(0)
  })

  // tinkermonkey/heimdall#777: the control was only held over the control's 24-unit band, so for a node taller than that
  // a pointer leaving the node's right edge above or below the band crossed bare canvas and the control unmounted.
  // The corridor is the node's full height, from its right edge to the control's far edge, so a straight path from
  // any point on the node's right side onto the control stays inside it (#798 holds it by a pointer-move check).
  for (const corner of ['top', 'bottom'] as const) {
    for (const path of ['diagonal', 'slide'] as const) {
      const how = path === 'diagonal' ? 'in a straight line to the control' : 'sliding along the edge to the control'
      test(`GraphCollapseControl stays when the pointer leaves a tall node at its ${corner}-right corner ${how}, and a mouse click toggles`, async ({ page }) => {
        await open(page, '&tall=1')
        const node = page.locator('[data-testid="graph-node-parent"]')
        await node.hover()
        const control = page.locator('[data-testid="graph-collapse-control-parent"]')
        await expect(control).toBeVisible()
        await countControlRemovals(page)

        const nodeBox = (await node.boundingBox())!
        const controlBox = (await control.boundingBox())!
        // The node is taller than the control, so its corners lie outside the control's band.
        expect(nodeBox.height).toBeGreaterThan(controlBox.height)
        const right = nodeBox.x + nodeBox.width
        // A few percent in from the corner, so the point stays inside the corridor at any fit zoom.
        const inset = nodeBox.height * 0.06
        const cornerY = corner === 'top' ? nodeBox.y + inset : nodeBox.y + nodeBox.height - inset
        const target = await centreOf(control)

        // Start inside the node at that corner.
        await page.mouse.move(right - 3, cornerY, { steps: 4 })
        if (path === 'diagonal') {
          // Straight to the control's centre, no waypoint: the line leaves the node by its edge near the corner.
          await page.mouse.move(target.x, target.y, { steps: 16 })
        } else {
          // Out across the edge there, down (or up) it to the control's height, then across onto the control.
          const edgeX = right + (controlBox.x - right) / 2
          await page.mouse.move(edgeX, cornerY, { steps: 4 })
          await page.mouse.move(edgeX, target.y, { steps: 12 })
          await page.mouse.move(target.x, target.y, { steps: 8 })
        }
        await page.waitForTimeout(100)
        await expect(control).toBeVisible()
        // onNodeHover still reads the pointer on the node only: the control is held by its own state.
        const hovers = (await page.evaluate(() => window.__graphHovers))!
        expect(hovers.slice(hovers.indexOf('parent'))).toEqual(['parent', null])

        await page.mouse.down()
        await page.mouse.up()
        expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
        expect(await controlRemovals(page)).toBe(0)
      })
    }
  }

  // The corridor is mapped through the current zoom and pan, not the fit framing: zoom in and pan, then leave a tall node
  // at its bottom-right corner straight to the control.
  test('GraphCollapseControl stays through a corner exit after a zoom and a pan', async ({ page }) => {
    await open(page, '&tall=1')
    const { x: ex, y: ey } = await emptySpot(page)
    const transform = () => page.locator('[data-testid="graph-viewport"]').getAttribute('transform')
    const fit = await transform()
    await page.mouse.move(ex, ey)
    await page.mouse.wheel(0, -300)
    await page.waitForTimeout(300)
    await press(page, 30, 20)
    expect(await transform()).not.toBe(fit)

    const node = page.locator('[data-testid="graph-node-parent"]')
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    await node.hover()
    await expect(control).toBeVisible()
    await countControlRemovals(page)
    const nodeBox = (await node.boundingBox())!
    const target = await centreOf(control)
    await page.mouse.move(nodeBox.x + nodeBox.width - 3, nodeBox.y + nodeBox.height * 0.94, { steps: 4 })
    await page.mouse.move(target.x, target.y, { steps: 16 })
    await page.waitForTimeout(100)
    await expect(control).toBeVisible()
    expect(await controlRemovals(page)).toBe(0)
    await page.mouse.down()
    await page.mouse.up()
    expect(await calls(page)).toEqual([{ type: 'toggle', nodeId: 'parent' }])
  })

  // tinkermonkey/heimdall#798: the corridor holds the control by a pointer-move check, not a hit area, so an edge that
  // crosses it keeps its hover, click and cursor while the control shows, and a press on it is the edge's, not the
  // canvas's. `e3` leaves parent's right side below the control (tall page).
  test('GraphCollapseControl leaves an edge in its corridor hoverable and selectable', async ({ page }) => {
    await open(page, '&tall=1')
    const node = page.locator('[data-testid="graph-node-parent"]')
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    await node.hover()
    await expect(control).toBeVisible()
    await countControlRemovals(page)

    // A point on e3 inside the corridor (past the node's right edge, short of the control's far edge) and clear of the
    // control's own band, in client space.
    const nodeBox = (await node.boundingBox())!
    const controlBox = (await control.boundingBox())!
    const onEdge = await page.evaluate(
      ({ right, farX, bandTop, bandBottom, top, bottom }) => {
        const hit = document.querySelector<SVGPathElement>('[data-testid="graph-edge-e3"] .graph-edge__hit')!
        const ctm = hit.getScreenCTM()!
        const total = hit.getTotalLength()
        for (let i = 0; i <= 400; i++) {
          const p = hit.getPointAtLength((total * i) / 400)
          const s = new DOMPoint(p.x, p.y).matrixTransform(ctm)
          if (s.x > right + 3 && s.x < farX - 3 && s.y > top + 2 && s.y < bottom - 2 && (s.y < bandTop - 3 || s.y > bandBottom + 3)) return { x: s.x, y: s.y }
        }
        return null
      },
      {
        right: nodeBox.x + nodeBox.width,
        farX: controlBox.x + controlBox.width,
        bandTop: controlBox.y,
        bandBottom: controlBox.y + controlBox.height,
        top: nodeBox.y,
        bottom: nodeBox.y + nodeBox.height,
      },
    )
    expect(onEdge).not.toBeNull()
    const { x, y } = onEdge!

    await page.mouse.move(x, y, { steps: 12 })
    await page.waitForTimeout(100)
    // The control is still open, and the edge under the pointer is its own: it reported the hover and shows its cursor.
    await expect(control).toBeVisible()
    const under = await page.evaluate(([px, py]) => {
      const el = document.elementFromPoint(px, py)
      return { cls: el?.getAttribute('class'), cursor: el ? getComputedStyle(el).cursor : null, inControls: !!el?.closest('.graph-collapse-controls') }
    }, [x, y])
    expect(under).toEqual({ cls: 'graph-edge__hit', cursor: 'pointer', inControls: false })
    expect((await page.evaluate(() => window.__graphEdgeHovers))!.filter((id) => id !== null)).toEqual(['e3'])
    // onNodeHover still reads the pointer on the node only.
    const hovers = (await page.evaluate(() => window.__graphHovers))!
    expect(hovers.slice(hovers.indexOf('parent'))).toEqual(['parent', null])

    // A press on it selects the edge; it is not a background click, and no pan starts.
    const transform = () => page.locator('[data-testid="graph-viewport"]').getAttribute('transform')
    const before = await transform()
    await page.mouse.down()
    await page.mouse.move(x + 1, y + 1)
    await page.mouse.up()
    expect(await calls(page)).toEqual([{ type: 'edgeSelect', edgeId: 'e3' }])
    expect(await transform()).toBe(before)
    await expect(control).toBeVisible()
    expect(await controlRemovals(page)).toBe(0)

    // Out of the corridor, and the control goes.
    const { x: ex, y: ey } = await emptySpot(page)
    await page.mouse.move(ex, ey, { steps: 12 })
    await expect(control).not.toBeAttached()
  })

  test('GraphCollapseControl goes when the pointer leaves the control and its node together', async ({ page }) => {
    await open(page)
    const node = page.locator('[data-testid="graph-node-parent"]')
    const control = page.locator('[data-testid="graph-collapse-control-parent"]')
    const { x: ex, y: ey } = await emptySpot(page)

    // Node -> control -> straight off its far side onto empty canvas, never back across the node.
    await node.hover()
    const box = (await control.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
    await expect(control).toBeVisible()
    await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2, { steps: 12 })
    await expect(control).not.toBeAttached()

    // Node -> empty canvas, never touching the control.
    await node.hover()
    await expect(control).toBeVisible()
    await page.mouse.move(ex, ey, { steps: 12 })
    await expect(control).not.toBeAttached()

    // Control -> back onto the node keeps the control without a flicker; then off the node clears it.
    await node.hover()
    const at = await centreOf(control)
    await page.mouse.move(at.x, at.y, { steps: 12 })
    await countControlRemovals(page)
    await node.hover()
    await expect(control).toBeVisible()
    expect(await controlRemovals(page)).toBe(0)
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
