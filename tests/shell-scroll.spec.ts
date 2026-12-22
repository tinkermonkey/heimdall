import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// ShellLayout is an ordinary page (#610): it is at least the viewport tall, grows with its content, and
// the window scrolls, with the titlebar, topbar, sidebar and statusbar sticky. <ShellPage mode="fill">
// makes the shell exactly the viewport tall and the page's own regions scroll.
// Page: src/test-pages/ShellScrollTestPage.tsx (?example=shell-scroll&variant=...), at a desktop and a phone size.

const SIZES = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
]
type Size = (typeof SIZES)[number]

async function open(page: Page, query: string, size: Size) {
  await page.setViewportSize({ width: size.width, height: size.height })
  await page.goto(`/?example=shell-scroll&${query}`)
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await freezeAnimations(page)
}

const rect = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect)

// A custom property as a length: the chrome's variables are unregistered, so their computed text is the
// value as written (`calc(48px + env(...))`, #743), not pixels. A probe takes it as a length.
const lengthOf = (page: Page, selector: string, name: string) =>
  page.locator(selector).first().evaluate((el, n) => {
    const probe = document.createElement('div')
    probe.style.height = `var(${n})`
    el.appendChild(probe)
    const h = probe.getBoundingClientRect().height
    probe.remove()
    return h
  }, name)

const metrics = (page: Page) =>
  page.evaluate(() => ({
    docHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    scrollY: window.scrollY,
  }))

test.describe('ShellLayout document flow', () => {
  for (const size of SIZES) {
    test(`a short page fills the window to the statusbar without scrolling it (${size.name})`, async ({ page }) => {
      await open(page, 'variant=short', size)
      const m = await metrics(page)
      expect(m.docHeight).toBe(m.innerHeight)
      const [canvas, statusbar, shell] = await Promise.all([
        rect(page, '.shell-layout__canvas'),
        rect(page, '.statusbar'),
        rect(page, '.shell-layout'),
      ])
      expect(canvas.bottom).toBe(statusbar.top)
      expect(statusbar.bottom).toBe(m.innerHeight)
      expect(shell.height).toBe(m.innerHeight)
    })

    test(`a long page scrolls the window, not the canvas, and the chrome stays in view (${size.name})`, async ({ page }) => {
      await open(page, 'variant=long&titlebar=1', size)
      const before = await metrics(page)
      expect(before.docHeight).toBeGreaterThan(before.innerHeight * 2)
      const canvasStyle = await page.locator('.shell-layout__canvas').evaluate((el) => {
        const s = getComputedStyle(el)
        return { overflowY: s.overflowY, display: s.display, scroll: el.scrollHeight - el.clientHeight, gutter: s.scrollbarGutter }
      })
      expect(canvasStyle).toEqual({ overflowY: 'visible', display: 'block', scroll: 0, gutter: 'auto' })

      await page.evaluate(() => window.scrollTo(0, 900))
      expect((await metrics(page)).scrollY).toBe(900)
      const [titlebar, topbar, statusbar] = await Promise.all([rect(page, '.titlebar'), rect(page, '.topbar'), rect(page, '.statusbar')])
      expect(titlebar.top).toBe(0)
      expect(topbar.top).toBe(titlebar.bottom)
      expect(statusbar.bottom).toBe(before.innerHeight)
      // The canvas moved under the chrome.
      expect((await rect(page, '.shell-layout__canvas')).top).toBeLessThan(0)
    })

    test(`--shell-sticky-top is the chrome above the page, and a sticky table header sits under it (${size.name})`, async ({ page }) => {
      await open(page, 'variant=long&titlebar=1', size)
      const sticky = await page.getByTestId('long-panel').evaluate((el) => {
        const probe = document.createElement('div')
        probe.style.height = 'var(--shell-sticky-top)'
        el.appendChild(probe)
        const h = probe.getBoundingClientRect().height
        probe.remove()
        return h
      })
      const topbar = await rect(page, '.topbar')
      expect(sticky).toBe(topbar.bottom)
      expect(sticky).toBe(96)

      await page.evaluate(() => window.scrollTo(0, 1200))
      const th = await rect(page, '.table__header')
      expect(th.top).toBe((await rect(page, '.topbar')).bottom)
    })

    test(`scrollIntoView and anchors land between the topbar and the statusbar (${size.name})`, async ({ page }) => {
      await open(page, 'variant=long', size)
      await page.getByTestId('end-heading').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      const [h, topbar] = await Promise.all([rect(page, '[data-testid="end-heading"]'), rect(page, '.topbar')])
      expect(h.top).toBeGreaterThanOrEqual(topbar.bottom)
      await page.getByTestId('end-heading').evaluate((el) => el.scrollIntoView({ block: 'end' }))
      const [h2, statusbar] = await Promise.all([rect(page, '[data-testid="end-heading"]'), rect(page, '.statusbar')])
      expect(h2.bottom).toBeLessThanOrEqual(statusbar.top)
    })

    test(`a fill page is exactly the window, edge to edge, and its regions scroll on their own (${size.name})`, async ({ page }) => {
      await open(page, 'variant=fill', size)
      const m = await metrics(page)
      expect(m.docHeight).toBe(m.innerHeight)
      const canvas = page.locator('.shell-layout__canvas')
      expect(await canvas.evaluate((el) => getComputedStyle(el).padding)).toBe('0px')
      expect(await canvas.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)

      const [c, fill, statusbar] = await Promise.all([
        rect(page, '.shell-layout__canvas'),
        rect(page, '[data-testid="fill-page"]'),
        rect(page, '.statusbar'),
      ])
      expect(fill.left).toBe(c.left)
      expect(fill.top).toBe(c.top)
      expect(fill.width).toBe(c.width)
      expect(fill.height).toBe(c.height)
      expect(c.bottom).toBe(statusbar.top)

      const results = page.getByTestId('results-region')
      expect(await results.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
      await results.evaluate((el) => el.scrollTo(0, 120))
      expect(await results.evaluate((el) => el.scrollTop)).toBe(120)
      expect((await metrics(page)).scrollY).toBe(0)
      await results.evaluate((el) => el.scrollTo(0, 0))
      await expect(page).toHaveScreenshot(`shell-scroll-fill-${size.name}.png`)

      // A SplitPane that is `height: 100%` of a `flex: 1; min-height: 0` body fills the rest.
      await open(page, 'variant=fill-split', size)
      const [body, first, c2] = await Promise.all([
        rect(page, '[data-testid="page-body"]'),
        rect(page, '[data-testid="results-region"]'),
        rect(page, '.shell-layout__canvas'),
      ])
      expect(Math.abs(first.height - body.height)).toBeLessThanOrEqual(1)
      expect(Math.abs(body.bottom - c2.bottom)).toBeLessThanOrEqual(1)
    })
  }

  test('a long page scrolled: sticky chrome and table header', async ({ page }) => {
    await open(page, 'variant=long', SIZES[0])
    await page.evaluate(() => window.scrollTo(0, 700))
    await expect(page).toHaveScreenshot('shell-scroll-long-scrolled.png')
  })

  test('the sidebar stays beside a long page, expanded and collapsed (desktop)', async ({ page }) => {
    for (const [state, width] of [['expanded', 256], ['collapsed', 64]] as const) {
      await open(page, `variant=long&sidebar=${state}&titlebar=1`, SIZES[0])
      await page.evaluate(() => window.scrollTo(0, 700))
      const [col, titlebar, statusbar, canvas] = await Promise.all([
        rect(page, '.shell-layout__sidebar-col'),
        rect(page, '.titlebar'),
        rect(page, '.statusbar'),
        rect(page, '.shell-layout__canvas'),
      ])
      expect(col.width).toBe(width)
      expect(col.top).toBe(titlebar.bottom)
      expect(col.bottom).toBe(statusbar.top)
      expect(canvas.left).toBe(col.right)
      await expect(page).toHaveScreenshot(`shell-scroll-sidebar-${state}.png`)
    }
  })

  test('the sidebar column is full height beside a short page', async ({ page }) => {
    await open(page, 'variant=short&sidebar=expanded', SIZES[0])
    const [col, statusbar] = await Promise.all([rect(page, '.shell-layout__sidebar-col'), rect(page, '.statusbar')])
    expect(col.bottom).toBe(statusbar.top)
  })

  test('on a phone the sidebar is the drawer and the mobile header sticks', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&topbar=none', SIZES[1])
    expect(await page.locator('.shell-layout__sidebar-col').count()).toBe(0)
    await page.evaluate(() => window.scrollTo(0, 900))
    const header = await rect(page, '.shell-layout__mobile-header')
    expect(header.top).toBe(0)
    expect(header.height).toBe(56)
    await page.getByRole('button', { name: 'Open sidebar menu' }).click()
    await expect(page.getByRole('navigation', { name: 'Sidebar navigation' }).last()).toBeVisible()
    await expect(page).toHaveScreenshot('shell-scroll-sidebar-mobile.png')
  })
})

// Each shell sets its own chrome heights, and only a shell that fills the window touches the page's root (#705, #707).
test.describe('ShellLayout chrome variables and the page root', () => {
  const vars = async (page: Page, selector: string) => ({
    titlebar: await lengthOf(page, selector, '--shell-titlebar-h'),
    topbar: await lengthOf(page, selector, '--shell-topbar-h'),
    statusbar: await lengthOf(page, selector, '--shell-statusbar-h'),
    sticky: await lengthOf(page, selector, '--shell-sticky-top'),
    inline: (await page.locator(selector).first().getAttribute('style')) ?? '',
  })
  const root = (page: Page) =>
    page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement)
      return {
        marked: document.querySelector('style[data-shell-root]') !== null,
        scrollPaddingTop: cs.scrollPaddingTop,
        scrollPaddingBottom: cs.scrollPaddingBottom,
        background: cs.backgroundColor,
        scrollbarColor: cs.scrollbarColor,
        bodyScrollbarColor: getComputedStyle(document.body).scrollbarColor,
        rootVars: [
          cs.getPropertyValue('--shell-titlebar-h'),
          cs.getPropertyValue('--shell-topbar-h'),
          cs.getPropertyValue('--shell-statusbar-h'),
          cs.getPropertyValue('--shell-sticky-top'),
        ].map((v) => v.trim()),
      }
    })

  test('a page-level shell has its heights on its own element and sets the root\'s scroll-padding, background and scrollbar', async ({ page }) => {
    await open(page, 'variant=long&titlebar=1', SIZES[0])
    const shell = await vars(page, '.shell-layout')
    expect(shell).toMatchObject({ titlebar: 48, topbar: 48, statusbar: 27, sticky: 96 })
    // Set as inline style by ShellLayout, not from a rule on the page's root.
    expect(shell.inline).toContain('--shell-sticky-top')

    const r = await root(page)
    expect(r.marked).toBe(true)
    expect(r.rootVars).toEqual(['', '', '', ''])
    expect(r.scrollPaddingTop).toBe('96px')
    expect(r.scrollPaddingBottom).toBe('27px')
    expect(r.background).toBe('rgb(15, 23, 41)')
    // --shell-border-2 on a transparent track; the page's own scrollers keep the platform's.
    expect(r.scrollbarColor).toBe('rgb(42, 58, 92) rgba(0, 0, 0, 0)')
    expect(r.bodyScrollbarColor).toBe('auto')
  })

  test('the dark canvas takes the shell\'s second background for the root', async ({ page }) => {
    await open(page, 'variant=short', SIZES[0])
    await page.evaluate(() => document.body.classList.add('dark-canvas'))
    expect((await root(page)).background).toBe('rgb(19, 32, 58)')
  })

  test('the offsets come from the shell, not from a :has() rule on the root', async ({ page }) => {
    await open(page, 'variant=long&titlebar=1', SIZES[0])
    const rules = await page.evaluate(() => {
      const found: string[] = []
      const walk = (list: CSSRuleList) => {
        for (const rule of Array.from(list)) {
          if ('selectorText' in rule && /:root:has\(/.test((rule as CSSStyleRule).selectorText) && /--shell-(titlebar|topbar|statusbar|sticky)/.test((rule as CSSStyleRule).cssText)) found.push((rule as CSSStyleRule).selectorText)
          if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules)
        }
      }
      for (const sheet of Array.from(document.styleSheets)) {
        try { walk(sheet.cssRules) } catch { /* cross-origin */ }
      }
      return found
    })
    expect(rules).toEqual([])
    // And the sticky offsets still land: the table header under the topbar.
    await page.evaluate(() => window.scrollTo(0, 1200))
    expect((await rect(page, '.table__header')).top).toBe((await rect(page, '.topbar')).bottom)
  })

  test('a shell inside the page has chrome heights of its own and leaves the outer shell and the root alone', async ({ page }) => {
    await open(page, 'variant=nested', SIZES[0])
    const [outer, inner] = [await vars(page, '.shell-layout'), await vars(page, '[data-testid="inner-shell"]')]
    expect(outer).toMatchObject({ titlebar: 0, topbar: 48, statusbar: 27, sticky: 48 })
    expect(inner).toMatchObject({ titlebar: 48, topbar: 48, statusbar: 27, sticky: 96 })
    // A canvas element under the outer shell gets the outer's offset; one inside the inner shell gets its own.
    const offsets = await page.evaluate(() => {
      const px = (host: Element) => {
        const probe = document.createElement('div')
        probe.style.height = 'var(--shell-sticky-top)'
        host.appendChild(probe)
        const h = probe.getBoundingClientRect().height
        probe.remove()
        return h
      }
      return [
        px(document.querySelector('[data-testid="page-header"]')!),
        px(document.querySelector('[data-testid="inner-shell"] .shell-layout__canvas')!),
      ]
    })
    expect(offsets).toEqual([48, 96])

    const r = await root(page)
    expect(r.marked).toBe(true)
    expect(r.scrollPaddingTop).toBe('48px')
    expect(r.scrollPaddingBottom).toBe('27px')
  })

  test('a shell given a height (embedded in a box, no page-level shell) leaves the page\'s root untouched', async ({ page }) => {
    await open(page, 'variant=embedded', SIZES[0])
    const inner = await vars(page, '[data-testid="inner-shell"]')
    expect(inner).toMatchObject({ titlebar: 48, topbar: 48, statusbar: 27, sticky: 96 })
    expect((await rect(page, '[data-testid="inner-shell"]')).height).toBe(300)
    const r = await root(page)
    expect(r.marked).toBe(false)
    expect(r.scrollPaddingTop).toBe('auto')
    expect(r.scrollPaddingBottom).toBe('auto')
    expect(r.background).toBe('rgba(0, 0, 0, 0)')
    expect(r.scrollbarColor).toBe('auto')
    expect(r.rootVars).toEqual(['', '', '', ''])
  })

  test('the root goes back to how it was when the page-level shell unmounts, and is marked again when it returns', async ({ page }) => {
    await open(page, 'variant=short&toggle=1', SIZES[0])
    expect(await root(page)).toMatchObject({ marked: true, scrollPaddingTop: '48px' })
    await page.getByTestId('toggle-shell').click()
    await expect(page.locator('.shell-layout')).toHaveCount(0)
    expect(await root(page)).toMatchObject({ marked: false, scrollPaddingTop: 'auto', scrollPaddingBottom: 'auto', scrollbarColor: 'auto' })
    await page.getByTestId('toggle-shell').click()
    expect(await root(page)).toMatchObject({ marked: true, scrollPaddingTop: '48px' })
  })
})

// The device's safe-area insets are part of the chrome's heights (#743). Chromium emulates them without
// `viewport-fit=cover`; every other test here runs with insets of 0, where the heights are the bars' own.
test.describe('ShellLayout safe area', () => {
  const setInsets = async (page: Page, insets: { top: number; bottom: number; left: number; right: number }) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  const paddingOf = (page: Page, selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const s = getComputedStyle(el)
      return { top: s.paddingTop, bottom: s.paddingBottom }
    })
  const rootPadding = (page: Page) =>
    page.evaluate(() => {
      const s = getComputedStyle(document.documentElement)
      return { top: s.scrollPaddingTop, bottom: s.scrollPaddingBottom }
    })

  test('the titlebar, topbar and statusbar add the insets to their heights, and the sidebar and scroll padding follow', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&titlebar=1', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    await page.evaluate(() => window.scrollTo(0, 700))
    const [titlebar, topbar, statusbar, col, innerHeight] = await Promise.all([
      rect(page, '.titlebar'),
      rect(page, '.topbar'),
      rect(page, '.statusbar'),
      rect(page, '.shell-layout__sidebar-col'),
      page.evaluate(() => window.innerHeight),
    ])
    // The titlebar takes the top inset: its bar is 47px taller and its content sits below the notch.
    expect(titlebar.top).toBe(0)
    expect(titlebar.height).toBe(48 + 47)
    expect(await paddingOf(page, '.titlebar')).toMatchObject({ top: '47px' })
    expect((await rect(page, '.titlebar__slot')).top).toBeGreaterThanOrEqual(47)
    // The topbar under it keeps its height and sticks to the titlebar's bottom.
    expect(topbar.top).toBe(titlebar.bottom)
    expect(topbar.height).toBe(48)
    expect(await paddingOf(page, '.topbar')).toMatchObject({ top: '0px' })
    // The statusbar takes the bottom inset the same way.
    expect(statusbar.bottom).toBe(innerHeight)
    expect(statusbar.height).toBe(27 + 34)
    expect(await paddingOf(page, '.statusbar')).toMatchObject({ bottom: '34px' })
    expect((await rect(page, '.statusbar__slot')).bottom).toBeLessThanOrEqual(innerHeight - 34)
    // What is sized by the bars follows them.
    expect(col.top).toBe(titlebar.bottom)
    expect(col.bottom).toBe(statusbar.top)
    expect(await lengthOf(page, '.shell-layout', '--shell-titlebar-h')).toBe(95)
    expect(await lengthOf(page, '.shell-layout', '--shell-statusbar-h')).toBe(61)
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(topbar.bottom)
    expect(await rootPadding(page)).toEqual({ top: `${topbar.bottom}px`, bottom: '61px' })
  })

  test('without a titlebar the topbar takes the top inset', async ({ page }) => {
    await open(page, 'variant=long', SIZES[0])
    await setInsets(page, { top: 47, bottom: 0, left: 0, right: 0 })
    const topbar = await rect(page, '.topbar')
    expect(topbar.top).toBe(0)
    expect(topbar.height).toBe(48 + 47)
    expect(await paddingOf(page, '.topbar')).toMatchObject({ top: '47px' })
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(topbar.bottom)
    expect(await rootPadding(page)).toMatchObject({ top: `${topbar.bottom}px` })
  })

  test('on a phone the mobile header takes the top inset and the menu drawer clears the notch', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&topbar=none', SIZES[1])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    await page.evaluate(() => window.scrollTo(0, 900))
    const [header, toggle, statusbar] = await Promise.all([
      rect(page, '.shell-layout__mobile-header'),
      rect(page, '.shell-layout__mobile-menu-toggle'),
      rect(page, '.statusbar'),
    ])
    expect(header.top).toBe(0)
    expect(header.height).toBe(56 + 47)
    expect(toggle.top).toBeGreaterThanOrEqual(47)
    expect(toggle.bottom).toBeLessThanOrEqual(header.bottom)
    expect(statusbar.height).toBe(27 + 34)
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(header.bottom)

    await page.getByRole('button', { name: 'Open sidebar menu' }).click()
    await expect(page.locator('.shell-layout__drawer')).toBeVisible()
    // At rest, not part-way through the slide-in.
    await page.addStyleTag({ content: '.drawer { animation: none !important }' })
    const drawer = await page.locator('.shell-layout__drawer').evaluate((el) => {
      const s = getComputedStyle(el)
      return { top: s.paddingTop, bottom: s.paddingBottom, rect: el.getBoundingClientRect().toJSON() }
    })
    expect(drawer).toMatchObject({ top: '47px', bottom: '34px' })
    expect(drawer.rect.top).toBe(0)
    expect((await rect(page, '.shell-layout__drawer .drawer__close')).top).toBeGreaterThanOrEqual(47)
  })

  test('an embedded shell is not at the screen\'s edges and takes no inset', async ({ page }) => {
    await open(page, 'variant=embedded&titlebar=1', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    const heights = await page.locator('.shell-layout').first().evaluate((el) => {
      const h = (selector: string) => el.querySelector(selector)!.getBoundingClientRect().height
      return { titlebar: h(':scope > .titlebar'), statusbar: h(':scope > .statusbar') }
    })
    expect(heights).toEqual({ titlebar: 48, statusbar: 27 })
  })
})
