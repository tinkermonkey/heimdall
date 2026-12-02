import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// GraphInspector and GraphEdgeInspector with nothing selected: the empty-state text sits padded off
// the panel edge and centred (#465). Page: src/test-pages/InspectorEmptyStateTestPage.tsx
// (?example=inspector-empty-state).

test.describe('Inspector empty states', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 })
    await page.goto('/?example=inspector-empty-state')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await freezeAnimations(page)
  })

  for (const [testId, cls] of [
    ['graph-inspector-empty', 'graph-inspector__empty'],
    ['graph-edge-inspector-empty', 'graph-edge-inspector__empty'],
  ] as const) {
    test(`${testId}: text is padded off the edge and centred`, async ({ page }) => {
      const panel = page.getByTestId(testId)
      const empty = panel.locator(`.${cls}`)
      await expect(empty).toBeVisible()
      const style = await empty.evaluate((el) => {
        const s = getComputedStyle(el)
        return { left: parseFloat(s.paddingLeft), right: parseFloat(s.paddingRight), align: s.textAlign }
      })
      expect(style.left).toBeGreaterThanOrEqual(16)
      expect(style.right).toBeGreaterThanOrEqual(16)
      expect(style.align).toBe('center')
      await expect(panel).toHaveScreenshot(`${testId}.png`)
    })
  }
})
