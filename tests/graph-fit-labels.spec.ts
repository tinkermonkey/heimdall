import { test, expect, type Locator, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts, assertFontsLoaded } from './utils/test-helpers'

// fitView / zoom-to-fit frame the edge labels drawn at rest, not only the nodes (#520).

async function prepare(page: Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
  await freezeAnimations(page)
}

async function waitForSettledViewport(canvas: Locator) {
  const viewport = canvas.locator('[data-testid="graph-viewport"]')
  let last: string | null = null
  await expect
    .poll(async () => {
      const current = await viewport.getAttribute('transform')
      const settled = current !== null && current === last
      last = current
      return settled
    }, { intervals: [250] })
    .toBe(true)
}

/** How far (px) the label boxes reach outside the canvas box; <= 0 means all in frame. */
async function labelOverflow(canvas: Locator) {
  return canvas.evaluate((root) => {
    const box = root.getBoundingClientRect()
    const rects = [...root.querySelectorAll('.graph-edge__label-bg')].map((el) => el.getBoundingClientRect())
    return { count: rects.length, worst: Math.max(...rects.map((c) => Math.max(box.left - c.left, c.right - box.right, box.top - c.top, c.bottom - box.bottom))) }
  })
}

test.describe('integration: fit frames edge labels (#520)', () => {
  test('mount fit keeps a label wider than the nodes in frame', async ({ page }) => {
    await prepare(page, '/?example=fit-labels&fitView=1')
    const canvas = page.locator('.graph-canvas')
    await waitForSettledViewport(canvas)
    const { count, worst } = await labelOverflow(canvas)
    expect(count).toBeGreaterThan(0)
    expect(worst).toBeLessThanOrEqual(0.5)
  })

  test('toolbar zoom-to-fit keeps the label in frame', async ({ page }) => {
    await prepare(page, '/?example=fit-labels')
    const canvas = page.locator('.graph-canvas')
    await waitForSettledViewport(canvas)
    await canvas.getByRole('button', { name: 'Zoom to fit' }).click()
    await waitForSettledViewport(canvas)
    const { count, worst } = await labelOverflow(canvas)
    expect(count).toBeGreaterThan(0)
    expect(worst).toBeLessThanOrEqual(0.5)
  })
})
