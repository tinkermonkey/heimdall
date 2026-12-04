import { test, expect, type Page } from '@playwright/test'

// layout="compound": DOM geometry assertions only (no screenshot baselines), so the spec is
// platform-independent. The engine's own post-conditions are unit-tested in
// src/utils/compoundLayout.test.ts; this checks the GraphCanvas wiring.
type Box = { x: number; y: number; width: number; height: number }
const box = async (page: Page, selector: string): Promise<Box> => {
  const b = await page.locator(selector).first().boundingBox()
  expect(b, selector).not.toBeNull()
  return b!
}
const inside = (outer: Box, inner: Box) =>
  inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5
const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5

const node = (id: string) => `[data-testid="graph-node-${id}"]`
const group = (id: string) => `[data-group-id="${id}"] .graph-group__box`

test.describe('integration: compound layout', () => {
  test('draws children inside their groups at every level, without overlap', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
    page.on('pageerror', (err) => errors.push(String(err)))
    await page.goto('/?example=compound-layout')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('[data-group-id]')).toHaveCount(3)

    const platform = await box(page, group('platform'))
    const web = await box(page, group('web'))
    const data = await box(page, group('data'))
    expect(inside(platform, web)).toBe(true)
    expect(inside(platform, data)).toBe(true)
    expect(inside(web, await box(page, node('ui')))).toBe(true)
    expect(inside(web, await box(page, node('api')))).toBe(true)
    expect(inside(data, await box(page, node('db')))).toBe(true)
    expect(inside(platform, await box(page, node('user')))).toBe(false)
    expect(overlaps(web, data)).toBe(false)
    expect(overlaps(platform, await box(page, node('mail')))).toBe(false)
    expect(errors).toEqual([])
  })

  test('reports each open group through onGroupRects', async ({ page }) => {
    await page.goto('/?example=compound-layout')
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('compound-group-ids')).toHaveText('data,platform,web')
  })

  test('draws every edge as an axis-parallel route', async ({ page }) => {
    await page.goto('/?example=compound-layout')
    await page.waitForLoadState('networkidle')
    const paths = await page.locator('[data-testid="compound-canvas"] path.graph-edge__line').evaluateAll((els) => els.map((e) => e.getAttribute('d') ?? ''))
    expect(paths.length).toBe(5)
    for (const d of paths) {
      expect(d.includes('C') || d.includes('Q')).toBe(false)
      const pts = [...d.matchAll(/[ML]\s*(-?[\d.]+)\s+(-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }))
      expect(pts.length).toBeGreaterThanOrEqual(2)
      for (let i = 1; i < pts.length; i++) expect(Math.abs(pts[i].x - pts[i - 1].x) < 0.5 || Math.abs(pts[i].y - pts[i - 1].y) < 0.5).toBe(true)
    }
  })

  test('collapses a group to a single node and expands it again', async ({ page }) => {
    await page.goto('/?example=compound-layout')
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Collapse web tier' }).click()
    await expect(page.locator(node('ui'))).toHaveCount(0)
    await expect(page.locator(node('web'))).toHaveCount(1)
    await expect(page.getByTestId('compound-group-ids')).toHaveText('data,platform')
    // user -> ui now ends on the collapsed node; ui -> api is inside it and not drawn.
    await expect(page.locator('[data-testid="compound-canvas"] path.graph-edge__line')).toHaveCount(4)
    await page.getByRole('button', { name: 'Expand web tier', exact: true }).click()
    await expect(page.locator(node('ui'))).toHaveCount(1)
    await expect(page.getByTestId('compound-group-ids')).toHaveText('data,platform,web')
  })

  test('settles: an inline onToggleCollapse does not relayout in a loop', async ({ page }) => {
    await page.goto('/?example=compound-layout')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('[data-group-id]')).toHaveCount(3)
    await page.waitForTimeout(500)
    // Once laid out, nothing in the canvas should change on its own.
    const mutations = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let n = 0
          const root = document.querySelector('.graph-groups')!.closest('svg')!.parentElement!
          const mo = new MutationObserver((list) => { n += list.length })
          mo.observe(root, { subtree: true, childList: true, attributes: true })
          setTimeout(() => { mo.disconnect(); resolve(n) }, 1000)
        }),
    )
    expect(mutations).toBe(0)
  })
})
