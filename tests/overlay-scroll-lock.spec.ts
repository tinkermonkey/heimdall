import { test, expect, type Page } from '@playwright/test'
import { loadSelfHostedFonts } from './utils/test-helpers'

// useBodyOverflow (#707): the scroll lock of Modal and Drawer hides the window's overflow, which removes a
// classic scrollbar; the body takes that width as padding-right while locked so the page, sticky chrome
// included, does not move, and gives it back after.
// Page: src/test-pages/ShellScrollTestPage.tsx (?example=shell-scroll&variant=long&overlays=1).

// A classic scrollbar (the platform's default off macOS, not Playwright's headless default) is what the lock
// removes, so this file runs with scrollbars on. It is its own file because that is a launch option.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar'] } })

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/?example=shell-scroll&variant=long&titlebar=1&overlays=1')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  // No animation at all (not paused at its first frame, which leaves a Drawer off screen).
  await page.addStyleTag({ content: '* { animation: none !important; transition: none !important }' })
}

test.describe('scroll lock keeps the page where it was', () => {
  // A click event sent to the button: Playwright's click, and focus(), scroll the window first (a button in
  // the sticky topbar is inside the root's scroll-padding), and this test is about where the page stays.
  const press = (page: Page, testId: string) => page.getByTestId(testId).dispatchEvent('click')
  const layout = (page: Page) =>
    page.evaluate(() => {
      const r = (sel: string) => {
        const b = document.querySelector(sel)!.getBoundingClientRect()
        return { left: b.left, right: b.right, top: b.top, width: b.width }
      }
      return {
        scrollbar: window.innerWidth - document.documentElement.clientWidth,
        titlebar: r('.titlebar'),
        topbar: r('.topbar'),
        statusbar: r('.statusbar'),
        canvas: r('.shell-layout__canvas'),
        text: r('[data-testid="page-header"]'),
      }
    })

  test('the body takes the scrollbar width as padding while a Modal is open, and gives it back', async ({ page }) => {
    await open(page)
    await page.evaluate(() => window.scrollTo(0, 300))
    const before = await layout(page)
    expect(before.scrollbar).toBeGreaterThan(0)

    await press(page, 'open-modal')
    await expect(page.getByTestId('modal')).toBeVisible()
    const body = await page.evaluate(() => ({
      overflow: document.body.style.overflow,
      padding: document.body.style.paddingRight,
    }))
    expect(body).toEqual({ overflow: 'hidden', padding: `${before.scrollbar}px` })
    expect(await layout(page)).toEqual({ ...before, scrollbar: 0 })
    expect(await page.evaluate(() => window.scrollY)).toBe(300)

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('modal')).toHaveCount(0)
    expect(await page.evaluate(() => [document.body.style.overflow, document.body.style.paddingRight])).toEqual(['', ''])
    expect(await layout(page)).toEqual(before)
    expect(await page.evaluate(() => window.scrollY)).toBe(300)
  })

  test('a Modal over a Drawer pads once, and the last one closing restores the body', async ({ page }) => {
    await open(page)
    const { scrollbar } = await layout(page)
    await press(page, 'open-drawer')
    await press(page, 'open-modal-from-drawer')
    await expect(page.getByTestId('drawer-modal')).toBeVisible()
    expect(await page.evaluate(() => document.body.style.paddingRight)).toBe(`${scrollbar}px`)
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => document.body.style.paddingRight)).toBe(`${scrollbar}px`)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('drawer')).toHaveCount(0)
    expect(await page.evaluate(() => [document.body.style.overflow, document.body.style.paddingRight])).toEqual(['', ''])
  })
})
