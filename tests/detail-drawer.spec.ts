import { test, expect } from '@playwright/test'

test.describe('DetailDrawer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=detail-drawer')
    await page.waitForLoadState('networkidle')
  })

  test('a closed drawer is fully hidden even when the consumer class adds padding and a border', async ({ page }) => {
    const drawer = page.getByTestId('detail-drawer')
    await expect(drawer).toBeHidden()
    const style = await drawer.evaluate((el) => {
      const s = getComputedStyle(el)
      return {
        visibility: s.visibility,
        pointerEvents: s.pointerEvents,
        padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft],
        border: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
        shadow: s.boxShadow,
        width: el.getBoundingClientRect().width,
      }
    })
    expect(style.visibility).toBe('hidden')
    expect(style.pointerEvents).toBe('none')
    expect(style.padding).toEqual(['0px', '0px', '0px', '0px'])
    expect(style.border).toEqual(['0px', '0px', '0px', '0px'])
    expect(style.shadow).toBe('none')
    expect(style.width).toBe(0)
  })

  test('is mostly opaque, so its text stays readable, and keeps its blur', async ({ page }) => {
    const bg = await page.getByTestId('detail-drawer').evaluate((el) => {
      const s = getComputedStyle(el)
      return { background: s.backgroundColor, blur: s.backdropFilter }
    })
    const alpha = Number(bg.background.match(/\/\s*([\d.]+)\)|,\s*([\d.]+)\)$/)?.slice(1).find(Boolean) ?? 1)
    expect(alpha).toBeGreaterThanOrEqual(0.85)
    expect(alpha).toBeLessThan(1)
    expect(bg.blur).toContain('blur(8px)')
  })

  test('does not cover the view behind it when closed', async ({ page }) => {
    const behind = page.getByTestId('behind-drawer')
    await behind.click({ timeout: 2000 })
    const topmost = await behind.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
    })
    expect(topmost).toBe(true)
  })

  test('opens with its width animation, shows its consumer padding and border, and hides again after the transition', async ({ page }) => {
    const drawer = page.getByTestId('detail-drawer')
    const toggle = page.getByTestId('toggle-drawer')
    await toggle.click()
    await expect(drawer).toBeVisible()
    await expect.poll(async () => (await drawer.boundingBox())?.width).toBe(300)
    const open = await drawer.evaluate((el) => {
      const s = getComputedStyle(el)
      return { visibility: s.visibility, padding: s.paddingLeft, border: s.borderLeftWidth, transition: s.transitionProperty }
    })
    expect(open.visibility).toBe('visible')
    expect(open.padding).toBe('24px')
    expect(open.border).toBe('4px')
    expect(open.transition).toContain('width')

    await toggle.click()
    await expect(drawer).toBeHidden()
    await expect.poll(async () => drawer.evaluate((el) => el.getBoundingClientRect().width)).toBe(0)
  })
})
