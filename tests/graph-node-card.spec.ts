import { test, expect, type Page } from '@playwright/test'

// GraphNodeCard under layout="compound": DOM geometry only, so no screenshot baselines. The
// canvas measures each rendered card, so differing heights must still lay out without overlap.
type Box = { x: number; y: number; width: number; height: number }
const box = async (page: Page, selector: string): Promise<Box> => {
  const b = await page.locator(selector).first().boundingBox()
  expect(b, selector).not.toBeNull()
  return b!
}
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
const inside = (outer: Box, inner: Box) =>
  inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5

// GraphCanvas also keeps a hidden copy of each node to measure it: scope to the drawn one.
const card = (id: string) => `[data-testid="graph-node-${id}"] [data-testid="card-${id}"]`
const IDS = ['shopper', 'web', 'api', 'db', 'mail']

test.describe('integration: GraphNodeCard', () => {
  test('wraps the body and grows with its text, and the layout spaces cards by their size', async ({ page }) => {
    await page.goto('/?example=graph-node-card')
    await page.waitForLoadState('networkidle')
    await expect(page.locator(card('api'))).toBeVisible()

    const boxes: Record<string, Box> = {}
    for (const id of IDS) boxes[id] = await box(page, card(id))
    // Same width, height by content: the long body and long title make `api` the tallest.
    expect(boxes.api.height).toBeGreaterThan(boxes.web.height)
    expect(boxes.web.height).toBeGreaterThan(boxes.db.height)
    expect(boxes.db.height).toBeGreaterThan(boxes.shopper.height)
    expect(boxes.api.width).toBeCloseTo(boxes.web.width, 0)

    // Nothing is clipped: each card's content fits inside it.
    for (const id of IDS) {
      const fits = await page.locator(card(id)).evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)
      expect(fits, id).toBe(true)
    }
    // No two cards overlap, and the group holds its three cards.
    for (let i = 0; i < IDS.length; i++) for (let j = i + 1; j < IDS.length; j++) expect(overlaps(boxes[IDS[i]], boxes[IDS[j]]), `${IDS[i]} / ${IDS[j]}`).toBe(false)
    const shop = await box(page, '[data-group-id="shop"] .graph-group__box')
    for (const id of ['web', 'api', 'db']) expect(inside(shop, boxes[id]), id).toBe(true)
  })

  test('onSelect makes a card a focusable button', async ({ page }) => {
    await page.goto('/?example=graph-node-card')
    await page.waitForLoadState('networkidle')
    const web = page.locator(card('web'))
    await expect(web).toHaveAttribute('role', 'button')
    await web.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('card-selected')).toHaveText('selected: web')
    await expect(web).toHaveAttribute('aria-pressed', 'true')
  })
})
