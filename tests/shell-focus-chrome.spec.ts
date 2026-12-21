import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// Focus that moves into a page-level ShellLayout's sticky chrome (titlebar, topbar, sidebar, statusbar)
// while the window is scrolled must not scroll the window (#713): the root's scroll-padding, which
// keeps content focus clear of the chrome (WCAG 2.4.11), makes the browser see the chrome as out of
// view. Focus into the content still respects the padding.
// Run in Chromium, Firefox and WebKit (playwright.config.ts): each scrolls for focus in its own way.
// Page: src/test-pages/ShellScrollTestPage.tsx (?example=shell-scroll&variant=long&focusables=1).

const SIZE = { width: 1280, height: 800 }
const PADDING_TOP = 96 // titlebar + topbar
const PADDING_BOTTOM = 27 // statusbar
const SCROLLED = 300

async function open(page: Page, query = '') {
  await page.setViewportSize(SIZE)
  await page.goto(`/?example=shell-scroll&variant=long&titlebar=1&focusables=1${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await freezeAnimations(page)
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))
// Scrolls and waits for the frames in which the browser reports it, as a person's scroll is before they press Tab.
const scrollTo = (page: Page, y: number) =>
  page.evaluate(
    (top) =>
      new Promise((resolve) => {
        window.scrollTo(0, top)
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      }),
    y
  )
const active = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName)
const settle = (page: Page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

test.describe('Focus into the sticky chrome keeps the window where it is', () => {
  for (const testId of ['titlebar-button', 'topbar-button', 'statusbar-button']) {
    test(`element.focus() on the ${testId.replace('-button', '')} control (scrolled ${SCROLLED}px)`, async ({ page }) => {
      await open(page)
      await scrollTo(page, SCROLLED)
      expect(await scrollY(page)).toBe(SCROLLED)
      await page.evaluate((id) => (document.querySelector(`[data-testid="${id}"]`) as HTMLElement).focus(), testId)
      await settle(page)
      expect(await active(page)).toBe(testId)
      expect(await scrollY(page)).toBe(SCROLLED)
    })
  }

  test('a sidebar item takes focus without scrolling the window', async ({ page }) => {
    await open(page, '&sidebar=expanded')
    await scrollTo(page, SCROLLED)
    await page.evaluate(() => (document.querySelector('.shell-layout__sidebar-col button, .shell-layout__sidebar-col a') as HTMLElement).focus())
    await settle(page)
    expect(await page.evaluate(() => !!document.activeElement?.closest('.shell-layout__sidebar-col'))).toBe(true)
    expect(await scrollY(page)).toBe(SCROLLED)
  })

  test('Tab and Shift+Tab into the chrome keep the scroll position', async ({ page, browserName }) => {
    // WebKit on macOS does not Tab to buttons without the system's full keyboard access.
    test.skip(browserName === 'webkit' && process.platform === 'darwin', 'Tab skips buttons in WebKit on macOS')
    await open(page)
    // From the first content control, scrolled out of view above: Shift+Tab moves back into the topbar and the titlebar.
    await page.evaluate(() => (document.querySelector('[data-testid="content-start"]') as HTMLElement).focus())
    await scrollTo(page, SCROLLED)
    await page.keyboard.press('Shift+Tab')
    await settle(page)
    expect(await active(page)).toBe('topbar-button')
    expect(await scrollY(page)).toBe(SCROLLED)
    await page.keyboard.press('Shift+Tab')
    await settle(page)
    expect(await active(page)).toBe('titlebar-button')
    expect(await scrollY(page)).toBe(SCROLLED)
    // And forward again, out of the chrome into the content, which is not held to the old position.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await settle(page)
    expect(await active(page)).toBe('content-start')

    // From the last content control, Tab moves into the statusbar.
    await page.evaluate(() => (document.querySelector('[data-testid="content-end"]') as HTMLElement).focus())
    await settle(page)
    const before = await scrollY(page)
    await page.keyboard.press('Tab')
    await settle(page)
    expect(await active(page)).toBe('statusbar-button')
    expect(await scrollY(page)).toBe(before)
  })

  test('a Topbar, Statusbar or nested shell in the canvas is scrolled into view, not held where it was', async ({ page }) => {
    await open(page)
    for (const id of ['canvas-topbar-button', 'canvas-statusbar-button', 'nested-titlebar-button']) {
      await scrollTo(page, 0)
      await page.evaluate((i) => (document.querySelector(`[data-testid="${i}"]`) as HTMLElement).focus(), id)
      await settle(page)
      expect(await active(page)).toBe(id)
      expect(await scrollY(page)).toBeGreaterThan(0)
      const box = await page.evaluate((i) => {
        const r = (document.querySelector(`[data-testid="${i}"]`) as HTMLElement).getBoundingClientRect()
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) }
      }, id)
      expect(box.bottom).toBeGreaterThan(0)
      expect(box.top).toBeLessThan(SIZE.height)
    }
  })

  test('a key press after focus enters the chrome scrolls the window, and is not put back', async ({ page }) => {
    await open(page)
    await scrollTo(page, SCROLLED)
    await page.evaluate(() => (document.querySelector('[data-testid="topbar-button"]') as HTMLElement).focus())
    await page.keyboard.press('End')
    await expect.poll(() => scrollY(page)).toBeGreaterThan(SCROLLED)
    // Wait for the scroll to come to rest, then it is where the key took it.
    await expect.poll(async () => {
      const a = await scrollY(page)
      await settle(page)
      return a === (await scrollY(page))
    }).toBe(true)
    expect(await scrollY(page)).toBeGreaterThan(SCROLLED + 100)
  })

  test('a wheel scroll after focus enters the chrome is not put back', async ({ page }) => {
    await open(page)
    await scrollTo(page, 1000)
    await page.evaluate(() => (document.querySelector('[data-testid="statusbar-button"]') as HTMLElement).focus())
    await settle(page)
    expect(await scrollY(page)).toBe(1000)
    await page.mouse.move(640, 400)
    await page.mouse.wheel(0, -400)
    await expect.poll(() => scrollY(page)).toBeLessThan(1000)
  })

  test('focus into the content still clears the chrome (the scroll-padding stays)', async ({ page }) => {
    await open(page)
    const top = (id: string) => page.evaluate((i) => Math.round((document.querySelector(`[data-testid="${i}"]`) as HTMLElement).getBoundingClientRect().top), id)
    const bottom = (id: string) => page.evaluate((i) => Math.round((document.querySelector(`[data-testid="${i}"]`) as HTMLElement).getBoundingClientRect().bottom), id)

    // A control scrolled under the topbar: focus brings it out from under the chrome.
    const startTop = await page.evaluate(() => Math.round((document.querySelector('[data-testid="content-start"]') as HTMLElement).getBoundingClientRect().top + window.scrollY))
    await scrollTo(page, startTop - 60)
    expect(await top('content-start')).toBe(60)
    await page.evaluate(() => (document.querySelector('[data-testid="content-start"]') as HTMLElement).focus())
    await settle(page)
    expect(await top('content-start')).toBeGreaterThanOrEqual(PADDING_TOP)

    // One at the bottom of the page, under the statusbar's edge: it comes up above it.
    await scrollTo(page, 0)
    await page.evaluate(() => (document.querySelector('[data-testid="content-end"]') as HTMLElement).focus())
    await settle(page)
    expect(await bottom('content-end')).toBeLessThanOrEqual(SIZE.height - PADDING_BOTTOM)
  })
})
