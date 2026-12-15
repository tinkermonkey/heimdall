import { test, expect, type Page } from '@playwright/test'

// GraphCanvas `layoutEngine`, `revealEdges` and `labelOnlyInFocus`, on the page-map test page:
// DOM assertions only (no screenshot baselines), so the spec is platform-independent. The engine's
// own post-conditions are unit-tested in src/utils/__tests__/ and the ux-navigation acceptance run.
const canvas = '[data-testid="layout-engine-canvas"]'
const edgePaths = (page: Page) => page.locator(`${canvas} path.graph-edge__line`)
const edge = (page: Page, id: string) => page.locator(`${canvas} [data-testid="graph-edge-${id}"]`)

test.describe('integration: GraphCanvas layout engine', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=layout-engine')
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('layout-state')).toHaveText('idle')
    await expect(page.locator(`${canvas} [data-testid="graph-node-page1"]`)).toBeVisible()
  })

  test('draws every node through the engine, overlap-free, with axis-parallel routes', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
    const nodes = page.locator(`${canvas} [data-testid^="graph-node-"]`)
    const count = await nodes.count()
    expect(count).toBe(18)
    const boxes = []
    for (let i = 0; i < count; i++) boxes.push((await nodes.nth(i).boundingBox())!)
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      expect(ox > 0.5 && oy > 0.5, `${i} overlaps ${j}`).toBe(false)
    }
    // A page's view sits beside it (to its right, in the same row) or below it, never above
    // (#559, Austin 2026-12-15: "B, amend vision and test").
    const page1 = (await page.locator(`${canvas} [data-testid="graph-node-page1"]`).boundingBox())!
    const view = (await page.locator(`${canvas} [data-testid="graph-node-view1_1"]`).boundingBox())!
    if (Math.abs(view.y - page1.y) < 2) expect(view.x).toBeGreaterThan(page1.x + page1.width)
    else expect(view.y).toBeGreaterThanOrEqual(page1.y + page1.height)
    const paths = await edgePaths(page).evaluateAll((els) => els.map((e) => e.getAttribute('d') ?? ''))
    expect(paths.length).toBeGreaterThan(0)
    for (const d of paths) expect(d).toMatch(/^M [\d.\- ]+( L [\d.\- ]+)+$/)
    expect(errors).toEqual([])
  })

  test('routes stay hidden at rest and a hovered page reveals its own, labelled', async ({ page }) => {
    await expect(edge(page, 'nav_page1')).toHaveCount(0)
    await expect(edge(page, 'nav_view1')).toHaveCount(0)
    const structural = await edgePaths(page).count()

    await page.locator(`${canvas} [data-testid="graph-node-page1"]`).hover()
    await expect(edge(page, 'nav_page1')).toHaveCount(1)
    await expect(edge(page, 'nav_page2')).toHaveCount(1) // page2 -> page1 touches the hover too
    await expect(edge(page, 'nav_view1')).toHaveCount(0) // a view's route, the page is expanded
    expect(await edgePaths(page).count()).toBeGreaterThan(structural)
    await expect(edge(page, 'nav_page1').locator('.graph-edge__label-text')).toContainText('to page2')

    await page.mouse.move(2, 2)
    await expect(edge(page, 'nav_page1')).toHaveCount(0)
  })

  test('a selected view reveals its routes while it stays selected', async ({ page }) => {
    await page.locator(`${canvas} [data-testid="graph-node-view1_1"]`).click()
    await page.mouse.move(2, 2)
    await expect(edge(page, 'nav_view1')).toHaveCount(1)
    await page.locator(canvas).click({ position: { x: 4, y: 4 } })
    await expect(edge(page, 'nav_view1')).toHaveCount(0)
  })

  test('a route label is drawn only while its route is in focus', async ({ page }) => {
    const label = page.locator(`${canvas} [data-testid="graph-edge-nav_page1"] .graph-edge__label-text`)
    await page.locator(`${canvas} [data-testid="graph-node-page1"]`).hover()
    await expect(label).toBeVisible()
    await page.mouse.move(2, 2)
    await expect(label).toHaveCount(0)
  })

  // #606: GraphCanvas hands the engine the grid it drew only on a re-run of that run's own output.
  test('passes the engine the grid it drew on a still re-run, and none after a drag', async ({ page }) => {
    type Run = { drawnGrid: boolean; positions: Record<string, { x: number; y: number }> }
    const runs = () => page.evaluate(() => (window as unknown as { __layoutEngineRuns: Run[] }).__layoutEngineRuns)
    const before = (await runs()).length
    expect((await runs())[before - 1].drawnGrid).toBe(false)

    await page.getByTestId('pin-at-output').click()
    await expect.poll(async () => (await runs()).length).toBeGreaterThan(before)
    await expect(page.getByTestId('layout-state')).toHaveText('idle')
    const still = await runs()
    const out = still[before - 1].positions
    expect(still[still.length - 1].drawnGrid).toBe(true)
    // The still re-run moves no node.
    for (const [id, p] of Object.entries(still[still.length - 1].positions)) {
      expect(Math.abs(p.x - out[id].x) + Math.abs(p.y - out[id].y), id).toBeLessThan(0.5)
    }

    const n = still.length
    await page.getByTestId('pin-page1-moved').click()
    await expect.poll(async () => (await runs()).length).toBeGreaterThan(n)
    await expect(page.getByTestId('layout-state')).toHaveText('idle')
    const dragged = await runs()
    expect(dragged[dragged.length - 1].drawnGrid).toBe(false)
  })
})
