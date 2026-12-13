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
    // A page's views sit to its right, in the same row.
    const page1 = (await page.locator(`${canvas} [data-testid="graph-node-page1"]`).boundingBox())!
    const view = (await page.locator(`${canvas} [data-testid="graph-node-view1_1"]`).boundingBox())!
    expect(view.x).toBeGreaterThan(page1.x + page1.width)
    expect(Math.abs(view.y - page1.y)).toBeLessThan(2)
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
})
