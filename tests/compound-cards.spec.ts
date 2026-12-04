import { test, expect, type Page } from '@playwright/test'

// The 0.19.0 demo: a four-level compound graph of titled cards with wrapped edge labels. DOM
// geometry only (no screenshot baselines): the layout loop's checks, as assertions.
type Box = { x: number; y: number; width: number; height: number }
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
const inside = (outer: Box, inner: Box) =>
  inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5
const gap = (b: Box, p: { x: number; y: number }) =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - (b.x + b.width)), Math.max(b.y - p.y, 0, p.y - (b.y + b.height)))

const LEAVES = ['shopper', 'web', 'mobile', 'api', 'worker', 'db', 'payments', 'mail']
const GROUPS = ['enterprise', 'shop', 'frontend', 'backend', 'services']
const EDGES: Array<[string, string, string]> = [
  ['e1', 'shopper', 'web'], ['e2', 'shopper', 'mobile'], ['e3', 'web', 'api'], ['e4', 'mobile', 'api'],
  ['e5', 'api', 'db'], ['e6', 'api', 'worker'], ['e7', 'worker', 'payments'], ['e8', 'worker', 'mail'],
]
const card = (id: string) => `[data-testid="graph-node-${id}"] [data-testid="card-${id}"]`
const group = (id: string) => `[data-group-id="${id}"] .graph-group__box`
const labelBg = (id: string) => `[data-testid="graph-edge-${id}"] .graph-edge__label-bg`

const box = async (page: Page, selector: string): Promise<Box> => {
  const b = await page.locator(selector).first().boundingBox()
  expect(b, selector).not.toBeNull()
  return b!
}

test.describe('integration: compound graph with cards and wrapped labels', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=compound-cards')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('[data-group-id]')).toHaveCount(GROUPS.length)
    await expect(page.locator(card('api'))).toBeVisible()
  })

  test('nests four levels: every group contains its children', async ({ page }) => {
    const parent: Record<string, string> = { shop: 'enterprise', frontend: 'shop', backend: 'shop', services: 'backend', payments: 'enterprise', web: 'frontend', mobile: 'frontend', api: 'services', worker: 'services', db: 'backend' }
    for (const [child, p] of Object.entries(parent)) {
      const childBox = await box(page, GROUPS.includes(child) ? group(child) : card(child))
      expect(inside(await box(page, group(p)), childBox), `${child} in ${p}`).toBe(true)
    }
  })

  test('no node overlaps a node, and no group holds a node it does not own', async ({ page }) => {
    const boxes: Record<string, Box> = {}
    for (const id of LEAVES) boxes[id] = await box(page, card(id))
    for (let i = 0; i < LEAVES.length; i++) {
      for (let j = i + 1; j < LEAVES.length; j++) expect(overlaps(boxes[LEAVES[i]], boxes[LEAVES[j]]), `${LEAVES[i]} / ${LEAVES[j]}`).toBe(false)
    }
    for (const id of ['shopper', 'mail']) expect(overlaps(await box(page, group('enterprise')), boxes[id]), id).toBe(false)
  })

  test('edge labels wrap, and none overlaps a card or another label', async ({ page }) => {
    const labels: Record<string, Box> = {}
    for (const [id] of EDGES) labels[id] = await box(page, labelBg(id))
    // The long labels wrapped: taller than a one-line pill (18px), and no wider than the cap.
    // (Boxes are in screen px; the canvas is fitted, so divide by its scale: a card is 190 wide.)
    const scale = (await box(page, card('shopper'))).width / 190
    for (const [id] of EDGES) expect(labels[id].width / scale, id).toBeLessThanOrEqual(130 + 1)
    expect(labels.e1.height / scale).toBeGreaterThan(18 * 1.5)
    const tspans = await page.locator('[data-testid="graph-edge-e3"] .graph-edge__label-text tspan').count()
    expect(tspans).toBeGreaterThan(1)

    for (const [id] of EDGES) {
      for (const leaf of LEAVES) expect(overlaps(labels[id], await box(page, card(leaf))), `${id} over ${leaf}`).toBe(false)
    }
    const ids = EDGES.map(([id]) => id)
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) expect(overlaps(labels[ids[i]], labels[ids[j]]), `${ids[i]} / ${ids[j]}`).toBe(false)
    }
  })

  test('every edge stays attached to its two cards', async ({ page }) => {
    for (const [id, source, target] of EDGES) {
      const ends = await page.locator(`[data-testid="graph-edge-${id}"] .graph-edge__line`).first().evaluate((el) => {
        const path = el as unknown as SVGPathElement
        const m = path.getScreenCTM()!
        const at = (len: number) => {
          const p = path.getPointAtLength(len)
          return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f }
        }
        return { start: at(0), end: at(path.getTotalLength()) }
      })
      expect(gap(await box(page, card(source)), ends.start), `${id} start`).toBeLessThanOrEqual(6)
      expect(gap(await box(page, card(target)), ends.end), `${id} end`).toBeLessThanOrEqual(6)
    }
  })
})
