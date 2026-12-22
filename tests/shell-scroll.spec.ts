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
  // The background colour of the element painted at a point (for the safe-area strips, which are padding).
  const paintedAt = (page: Page, x: number, y: number) =>
    page.evaluate(([px, py]) => getComputedStyle(document.elementFromPoint(px, py)!).backgroundColor, [x, y])
  const pad = (page: Page, selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const s = getComputedStyle(el)
      return { top: s.paddingTop, right: s.paddingRight, bottom: s.paddingBottom, left: s.paddingLeft }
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
      return { top: s.paddingTop, rect: el.getBoundingClientRect().toJSON() }
    })
    expect(drawer).toMatchObject({ top: '47px' })
    expect(drawer.rect.top).toBe(0)
    expect((await rect(page, '.shell-layout__drawer .drawer__close')).top).toBeGreaterThanOrEqual(47)
    // The bottom band is the body's padding, on the Sidebar's surface, so no darker strip shows below it (#746).
    expect(await pad(page, '.shell-layout__drawer .drawer__body')).toMatchObject({ bottom: '34px' })
    const [sidebar, innerHeight, surfaces] = await Promise.all([
      rect(page, '.shell-layout__drawer .sidebar'),
      page.evaluate(() => window.innerHeight),
      page.evaluate(() => ({
        body: getComputedStyle(document.querySelector('.shell-layout__drawer .drawer__body')!).backgroundColor,
        sidebar: getComputedStyle(document.querySelector('.shell-layout__drawer .sidebar')!).backgroundColor,
      })),
    ])
    expect(sidebar.bottom).toBe(innerHeight - 34 - 1) // the drawer's 1px border below the band
    expect(surfaces.body).toBe(surfaces.sidebar)
    // What is painted in the home-indicator strip is the Sidebar's colour (--shell-bg-2), not the shell's darker one.
    expect(await paintedAt(page, 100, innerHeight - 10)).toBe(surfaces.sidebar)
  })

  test('an embedded shell is not at the screen\'s edges and takes no inset', async ({ page }) => {
    await open(page, 'variant=embedded&titlebar=1', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 47, right: 47 })
    const heights = await page.locator('.shell-layout').first().evaluate((el) => {
      const h = (selector: string) => el.querySelector(selector)!.getBoundingClientRect().height
      const pad = (selector: string) => {
        const s = getComputedStyle(el.querySelector(selector)!)
        return [s.paddingLeft, s.paddingRight]
      }
      return { titlebar: h(':scope > .titlebar'), statusbar: h(':scope > .statusbar'), titlebarPad: pad(':scope > .titlebar'), statusbarPad: pad(':scope > .statusbar') }
    })
    expect(heights).toEqual({ titlebar: 48, statusbar: 27, titlebarPad: ['16px', '16px'], statusbarPad: ['16px', '16px'] })
  })

  // A landscape phone: wider than the mobile breakpoint, so the desktop layout, with a notch at the left
  // and right (#746). Backgrounds still reach the edges; content moves in.
  const LANDSCAPE: Size = { name: 'landscape', width: 844, height: 390 }
  const SIDES = { top: 0, bottom: 21, left: 47, right: 47 }

  test('a landscape phone\'s side insets pad the bars\' content and move the sidebar column in, the backgrounds still reaching the edges', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&titlebar=1&sides=1', LANDSCAPE)
    await setInsets(page, SIDES)
    const [titlebar, statusbar, col, sidebar, titlebarLeft, titlebarRight, statusbarLeft, statusbarRight] = await Promise.all([
      rect(page, '.titlebar'),
      rect(page, '.statusbar'),
      rect(page, '.shell-layout__sidebar-col'),
      rect(page, '.sidebar'),
      rect(page, '.titlebar__slot--left'),
      rect(page, '.titlebar__slot--right'),
      rect(page, '.statusbar__slot--left'),
      rect(page, '.statusbar__slot--right'),
    ])
    // The bars span the screen, and their content is inside the insets (the bars' own 16px beyond them).
    for (const bar of [titlebar, statusbar]) {
      expect(bar.left).toBe(0)
      expect(bar.right).toBe(LANDSCAPE.width)
    }
    expect(await pad(page, '.titlebar')).toMatchObject({ left: '63px', right: '63px' })
    expect(await pad(page, '.statusbar')).toMatchObject({ left: '63px', right: '63px' })
    expect(titlebarLeft.left).toBeGreaterThanOrEqual(47)
    expect(titlebarRight.right).toBeLessThanOrEqual(LANDSCAPE.width - 47)
    expect(statusbarLeft.left).toBeGreaterThanOrEqual(47)
    expect(statusbarRight.right).toBeLessThanOrEqual(LANDSCAPE.width - 47)
    // The sidebar column starts at the screen's edge, in the Sidebar's own surface, and the Sidebar is inside the inset.
    expect(col.left).toBe(0)
    expect(col.width).toBe(256 + 47)
    expect(sidebar.left).toBe(47)
    expect(sidebar.width).toBe(256)
    const surfaces = await page.evaluate(() => ({
      col: getComputedStyle(document.querySelector('.shell-layout__sidebar-col')!).backgroundColor,
      sidebar: getComputedStyle(document.querySelector('.sidebar')!).backgroundColor,
    }))
    expect(surfaces.col).toBe(surfaces.sidebar)
    // The topbar and canvas are beside the sidebar column, so they take the right inset only.
    expect(await pad(page, '.topbar')).toMatchObject({ left: '16px', right: '63px' })
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '20px', right: '67px' })
    const [topbar, canvas, actions] = await Promise.all([rect(page, '.topbar'), rect(page, '.shell-layout__canvas'), rect(page, '.topbar__actions')])
    expect(topbar.right).toBe(LANDSCAPE.width)
    expect(canvas.right).toBe(LANDSCAPE.width)
    expect(actions.right).toBeLessThanOrEqual(LANDSCAPE.width - 47)
  })

  // The side insets are `:where()` rules at the specificity of a bar's own `padding`, so an app's single-class
  // padding on a bar still wins (#746). Its top and bottom padding stay the shell's: the insets of #743 hold.
  test('an app\'s single-class padding on a bar still wins over the side insets', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&titlebar=1&sides=1', LANDSCAPE)
    await setInsets(page, { top: 47, bottom: 34, left: 47, right: 47 })
    await page.addStyleTag({ content: '.titlebar, .topbar, .statusbar { padding: 0 14px }' })
    expect(await pad(page, '.titlebar')).toMatchObject({ top: '47px', left: '14px', right: '14px' })
    expect(await pad(page, '.topbar')).toMatchObject({ top: '0px', left: '14px', right: '14px' })
    expect(await pad(page, '.statusbar')).toMatchObject({ bottom: '34px', left: '14px', right: '14px' })
  })

  test('the canvas and topbar take the left inset when there is no sidebar column, and the right inset always', async ({ page }) => {
    // No sidebar.
    await open(page, 'variant=long', LANDSCAPE)
    await setInsets(page, SIDES)
    await expect(page.locator('.shell-layout__sidebar-col')).toHaveCount(0)
    expect(await pad(page, '.topbar')).toMatchObject({ left: '63px', right: '63px' })
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '67px', right: '67px' })
    expect((await rect(page, '.breadcrumbs')).left).toBeGreaterThanOrEqual(47)
    // The sidebar is the drawer on a phone narrower than the breakpoint: the mobile header takes the left inset.
    const narrow: Size = { name: 'narrow-landscape', width: 700, height: 360 }
    await open(page, 'variant=long&sidebar=expanded&topbar=none', narrow)
    await setInsets(page, SIDES)
    await expect(page.locator('.shell-layout__sidebar-col')).toHaveCount(0)
    expect(await pad(page, '.shell-layout__mobile-header')).toMatchObject({ left: '61px', right: '61px' })
    expect((await rect(page, '.shell-layout__mobile-menu-toggle')).left).toBeGreaterThanOrEqual(47)
    // The menu drawer's Sidebar sits inside the left inset, the band beside it on the Sidebar's surface.
    await page.getByRole('button', { name: 'Open sidebar menu' }).click()
    await page.addStyleTag({ content: '.drawer { animation: none !important }' })
    expect((await rect(page, '.shell-layout__drawer .sidebar')).left).toBe(47 + 1) // and the drawer's 1px border
    expect(await pad(page, '.shell-layout__drawer .drawer__body')).toMatchObject({ left: '47px' })
    // The strip under the side notch is the Sidebar's colour (--shell-bg-2) too, not the shell's darker one.
    const sidebarBg = await page.locator('.shell-layout__drawer .sidebar').evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(await paintedAt(page, 20, narrow.height - 100)).toBe(sidebarBg)
    await expect(page).toHaveScreenshot('shell-scroll-drawer-landscape-inset.png')
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '67px', right: '67px' })
    // A fill page is edge to edge, and still clears the notch.
    await open(page, 'variant=fill', LANDSCAPE)
    await setInsets(page, SIDES)
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '47px', right: '47px' })
  })

  test('the sidebar column takes the top inset without a titlebar and the bottom inset without a statusbar', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&statusbar=none', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    await page.evaluate(() => window.scrollTo(0, 700))
    const [col, sidebar, topbar, innerHeight] = await Promise.all([
      rect(page, '.shell-layout__sidebar-col'),
      rect(page, '.sidebar'),
      rect(page, '.topbar'),
      page.evaluate(() => window.innerHeight),
    ])
    // The column is the window tall, and the Sidebar is between the notch and the home indicator.
    expect(col.top).toBe(0)
    expect(col.bottom).toBe(innerHeight)
    expect(await pad(page, '.shell-layout__sidebar-col')).toMatchObject({ top: '47px', bottom: '34px' })
    expect(sidebar.top).toBe(47)
    expect(sidebar.bottom).toBe(innerHeight - 34)
    // With no titlebar the topbar is the bar at the top edge, so it takes the same inset, and is as tall as the column's padding plus its own 48px.
    expect(topbar.top).toBe(0)
    expect(topbar.height).toBe(48 + 47)
    // With no statusbar the end of the page clears the home indicator.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ bottom: '66px' })
    const [canvas, lastRow] = await Promise.all([rect(page, '.shell-layout__canvas'), page.locator('.shell-layout__canvas tbody tr').last().evaluate((el) => el.getBoundingClientRect().bottom)])
    expect(Math.abs(canvas.bottom - innerHeight)).toBeLessThanOrEqual(1)
    expect(lastRow).toBeLessThanOrEqual(innerHeight - 34)
    // The root's scroll-padding keeps scrollIntoView and focus off the home indicator too.
    expect((await rootPadding(page)).bottom).toBe('34px')

    // With both a titlebar and a statusbar, the bars take those insets and the column takes none of its own.
    await open(page, 'variant=long&sidebar=expanded&titlebar=1', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    expect(await pad(page, '.shell-layout__sidebar-col')).toMatchObject({ top: '0px', bottom: '0px', left: '0px' })
  })

  // With no titlebar, no topbar and no mobile header nothing is at the top edge, so the canvas takes the
  // top inset itself, its background still reaching the edge (#750).
  test('a page shell with nothing at the top edge keeps its canvas content below the notch', async ({ page }) => {
    const canvasBackground = (selector: string) =>
      page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor)
    // A phone in portrait, no sidebar, so no mobile header either.
    await open(page, 'variant=long&topbar=none', SIZES[1])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    const [canvas, header] = await Promise.all([rect(page, '.shell-layout__canvas'), rect(page, '[data-testid="page-header"]')])
    expect(canvas.top).toBe(0)
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ top: '61px' }) // 14px + the inset
    expect(header.top).toBe(47 + 14)
    expect(await paintedAt(page, 195, 10)).toBe(await canvasBackground('.shell-layout__canvas'))
    // The bottom is the statusbar's, as before.
    expect((await rect(page, '.statusbar')).bottom).toBe(SIZES[1].height)

    // A desktop window with a sidebar: the column and the canvas both reach the notch.
    await open(page, 'variant=long&sidebar=expanded&topbar=none', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ top: '69px' }) // 22px + the inset
    expect(await pad(page, '.shell-layout__sidebar-col')).toMatchObject({ top: '47px' })
    expect((await rect(page, '[data-testid="page-header"]')).top).toBe(47 + 22)

    // A fill page is edge to edge, and clears the notch too.
    await open(page, 'variant=fill&topbar=none', SIZES[0])
    await setInsets(page, { top: 47, bottom: 34, left: 47, right: 47 })
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ top: '47px', left: '47px', right: '47px' })
    expect((await rect(page, '[data-testid="page-header"]')).top).toBeGreaterThanOrEqual(47)
    expect((await rect(page, '[data-testid="fill-page"]')).top).toBe(47)
    // An overlay an app pins to the canvas's edge sits at the screen's edge, as the skill says; the shell's
    // variables keep it inside the inset.
    const [pinned, kept] = await page.evaluate(() => {
      const canvas = document.querySelector('.shell-layout__canvas')!
      const pin = (style: string) => {
        const el = document.createElement('div')
        el.style.cssText = `position: absolute; width: 10px; height: 10px; ${style}`
        canvas.appendChild(el)
        return el.getBoundingClientRect().toJSON() as DOMRect
      }
      return [pin('top: 0; right: 0'), pin('top: var(--shell-canvas-inset-top, 0px); right: var(--shell-inset-right, 0px)')]
    })
    expect(pinned.right).toBe(SIZES[0].width)
    expect(pinned.top).toBe(0)
    expect(kept.right).toBe(SIZES[0].width - 47)
    expect(kept.top).toBe(47)

    // With a bar at the top edge the canvas adds nothing: a topbar, a titlebar, and a phone's mobile header.
    for (const [query, size] of [
      ['variant=long', SIZES[0]],
      ['variant=long&titlebar=1&topbar=none', SIZES[0]],
      ['variant=long&sidebar=expanded&topbar=none', SIZES[1]],
      ['variant=fill', SIZES[0]],
    ] as const) {
      await open(page, query, size)
      await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
      const top = (await pad(page, '.shell-layout__canvas')).top
      expect(top, query).toBe(query.startsWith('variant=fill') ? '0px' : size === SIZES[1] ? '14px' : '22px')
    }
  })

  // With nothing at the top edge the sticky offset and the root's scroll-padding-top are the top inset too
  // (#755): an app's own sticky element at `top: var(--shell-sticky-top)` sticks under the notch, and an
  // anchor or `scrollIntoView` lands clear of it. Every other shell keeps its sum of bars.
  test('a page shell with nothing at the top edge sticks an app\'s element, and lands anchors and scrollIntoView, clear of the notch', async ({ page }) => {
    const INSET = 47
    // A phone in portrait with no sidebar (so no mobile header either), a desktop window with a sidebar, and a fill page.
    for (const [query, size] of [
      ['variant=long&topbar=none', SIZES[1]],
      ['variant=long&sidebar=expanded&topbar=none', SIZES[0]],
      ['variant=fill&topbar=none', SIZES[0]],
    ] as const) {
      await open(page, query, size)
      await setInsets(page, { top: INSET, bottom: 34, left: 0, right: 0 })
      expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top'), query).toBe(INSET)
      expect((await rootPadding(page)).top, query).toBe(`${INSET}px`)
      if (query.startsWith('variant=fill')) continue

      // The sticky table header (`top: var(--shell-sticky-top)`) sticks at the inset, not under the notch.
      await page.evaluate(() => window.scrollTo(0, 900))
      expect((await rect(page, '.table__header')).top, query).toBe(INSET)

      // `scrollIntoView` and a hash jump put the target at the inset. The page header is the first thing in the canvas.
      for (const jump of [
        () => document.querySelector('[data-testid="page-header"]')!.scrollIntoView({ block: 'start' }),
        () => {
          document.querySelector('[data-testid="page-header"]')!.id = 'page-top'
          window.location.hash = '#page-top'
        },
      ]) {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await page.evaluate(jump)
        await expect.poll(async () => (await rect(page, '[data-testid="page-header"]')).top, { message: query }).toBe(INSET)
      }
    }

    // A bar at the top edge, and an embedded shell: unchanged. The inset is on the bar, once, or not at all.
    await open(page, 'variant=long&titlebar=1&topbar=none', SIZES[0])
    await setInsets(page, { top: INSET, bottom: 34, left: 0, right: 0 })
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(48 + INSET)
    expect((await rootPadding(page)).top).toBe(`${48 + INSET}px`)
    await open(page, 'variant=long', SIZES[0])
    await setInsets(page, { top: INSET, bottom: 34, left: 0, right: 0 })
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(48 + INSET)
    expect((await rootPadding(page)).top).toBe(`${48 + INSET}px`)
    await open(page, 'variant=embedded', SIZES[0])
    await setInsets(page, { top: INSET, bottom: 34, left: 0, right: 0 })
    expect(await lengthOf(page, '[data-testid="inner-shell"]', '--shell-sticky-top')).toBe(48 + 48)
    expect((await rootPadding(page)).top).toBe('auto') // no page shell, so the root is left alone

    // Without insets (no `viewport-fit=cover`) the value is still 0.
    await setInsets(page, { top: 0, bottom: 0, left: 0, right: 0 })
    await open(page, 'variant=long&topbar=none', SIZES[1])
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(0)
    expect((await rootPadding(page)).top).toBe('0px')
  })

  // `isMobile` is false on the server and before hydration, but the CSS hides the sidebar column at
  // 768px, so the content's left inset is decided in CSS there too (#750). `?ssr=1` is the server HTML,
  // never hydrated.
  test('a narrow landscape phone\'s server HTML pads the topbar and canvas by the left inset before hydration', async ({ page }) => {
    const narrow: Size = { name: 'narrow-landscape', width: 700, height: 360 }
    await open(page, 'variant=long&sidebar=expanded&ssr=1', narrow)
    await setInsets(page, SIDES)
    await expect(page.locator('.shell-layout')).not.toHaveAttribute('data-mobile', /.*/)
    expect(await page.locator('.shell-layout__sidebar-col').evaluate((el) => getComputedStyle(el).display)).toBe('none')
    expect(await pad(page, '.topbar')).toMatchObject({ left: '63px', right: '63px' })
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '67px', right: '67px' })
    expect((await rect(page, '.breadcrumbs')).left).toBeGreaterThanOrEqual(47)
    expect((await rect(page, '[data-testid="page-header"]')).left).toBeGreaterThanOrEqual(47)
    // A shell nested in the canvas is at no edge: it does not inherit the outer content's left inset.
    await open(page, 'variant=nested&sidebar=expanded&ssr=1', narrow)
    await setInsets(page, SIDES)
    expect(await pad(page, '[data-testid="inner-shell"] .topbar')).toMatchObject({ left: '16px' })
    // An app's own `--shell-content-inset-left` (on the shell's style) is still read without insets. The emulated
    // insets last across open(), so they are put back to 0 first.
    await setInsets(page, { top: 0, bottom: 0, left: 0, right: 0 })
    await open(page, 'variant=long&sidebar=expanded&ssr=1', narrow)
    await page.locator('.shell-layout').evaluate((el) => (el as HTMLElement).style.setProperty('--shell-content-inset-left', '10px'))
    expect(await pad(page, '.topbar')).toMatchObject({ left: '26px' })
    // A fill page too.
    await open(page, 'variant=fill&sidebar=expanded&ssr=1', narrow)
    await setInsets(page, SIDES)
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '47px', right: '47px' })

    // Wider than 768px the column is drawn, at the screen's edge, and the content takes none of the left inset.
    await open(page, 'variant=long&sidebar=expanded&ssr=1', LANDSCAPE)
    await setInsets(page, SIDES)
    expect(await page.locator('.shell-layout__sidebar-col').evaluate((el) => getComputedStyle(el).display)).toBe('flex')
    expect(await pad(page, '.topbar')).toMatchObject({ left: '16px', right: '63px' })
    expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: '20px', right: '67px' })
  })

  // A custom `mobileBreakpoint` is known only to the client. Before hydration the server HTML follows the
  // 768px query, for the column and the content's inset alike; once `data-mobile` is set it decides both.
  // Either way the content takes the left inset exactly when the column is not drawn.
  test('a custom mobileBreakpoint keeps the content\'s left inset in step with the sidebar column', async ({ page }) => {
    const inStep = async () => {
      const drawn = await page.evaluate(() => {
        const col = document.querySelector('.shell-layout__sidebar-col')
        return !!col && getComputedStyle(col).display !== 'none'
      })
      expect(await pad(page, '.topbar')).toMatchObject({ left: drawn ? '16px' : '63px' })
      expect(await pad(page, '.shell-layout__canvas')).toMatchObject({ left: drawn ? '20px' : '67px' })
      return drawn
    }
    const wide: Size = { name: 'landscape-900', width: 900, height: 400 }
    const narrow: Size = { name: 'narrow-landscape', width: 700, height: 360 }
    // Hydrated, breakpoint 1024: a 900px window is mobile, so the drawer replaces the column.
    await open(page, 'variant=long&sidebar=expanded&breakpoint=1024', wide)
    await setInsets(page, SIDES)
    await expect(page.locator('.shell-layout')).toHaveAttribute('data-mobile', 'true')
    expect(await inStep()).toBe(false)
    // Hydrated, breakpoint false: the column stays at every width.
    await open(page, 'variant=long&sidebar=expanded&breakpoint=false', narrow)
    await setInsets(page, SIDES)
    await expect(page.locator('.shell-layout')).toHaveAttribute('data-mobile', 'false')
    expect(await inStep()).toBe(true)
    // Server HTML: the 768px query decides both, whatever the breakpoint says.
    await open(page, 'variant=long&sidebar=expanded&breakpoint=1024&ssr=1', wide)
    await setInsets(page, SIDES)
    expect(await inStep()).toBe(true)
    await open(page, 'variant=long&sidebar=expanded&breakpoint=false&ssr=1', narrow)
    await setInsets(page, SIDES)
    expect(await inStep()).toBe(false)
  })
})

// An app sets each bar's own height through `--shell-titlebar-height`, `--shell-topbar-height`,
// `--shell-mobile-header-height` and `--shell-statusbar-height` (#752), set on `:root` here as an app's
// stylesheet would. The bars, the sidebar column, `--shell-sticky-top` and the root's scroll-padding all
// follow; the safe-area insets are still added on top. Nothing here changes a snapshot: with the variables
// unset every height is what it was.
test.describe('ShellLayout bar height variables', () => {
  const setInsets = async (page: Page, insets: { top: number; bottom: number; left: number; right: number }) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  const setHeights = (page: Page, heights: string) => page.addStyleTag({ content: `:root { ${heights} }` })
  const rootPadding = (page: Page) =>
    page.evaluate(() => {
      const s = getComputedStyle(document.documentElement)
      return { top: s.scrollPaddingTop, bottom: s.scrollPaddingBottom }
    })
  const innerHeightOf = (page: Page) => page.evaluate(() => window.innerHeight)

  // The four things a bar's height sets: the bar, the sidebar column, `--shell-sticky-top`, the root's scroll-padding.
  test('the bar, the sidebar column, --shell-sticky-top and the root\'s scroll-padding follow a variable set on the root', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&titlebar=1', SIZES[0])
    const innerHeight = await innerHeightOf(page)
    // Unset: the heights the bars are drawn at.
    let [titlebar, topbar, statusbar, col] = await Promise.all([rect(page, '.titlebar'), rect(page, '.topbar'), rect(page, '.statusbar'), rect(page, '.shell-layout__sidebar-col')])
    expect([titlebar.height, topbar.height, statusbar.height, col.height]).toEqual([48, 48, 27, innerHeight - 48 - 27])
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(96)
    expect(await rootPadding(page)).toEqual({ top: '96px', bottom: '27px' })

    // Each variable on its own: the statusbar to 26px (context-studio's), then the titlebar to 40px.
    await setHeights(page, '--shell-statusbar-height: 26px')
    statusbar = await rect(page, '.statusbar')
    col = await rect(page, '.shell-layout__sidebar-col')
    expect(statusbar.height).toBe(26)
    expect(statusbar.bottom).toBe(innerHeight)
    expect(col.height).toBe(innerHeight - 48 - 26)
    expect(col.bottom).toBe(statusbar.top)
    expect(await rootPadding(page)).toEqual({ top: '96px', bottom: '26px' })
    await setHeights(page, '--shell-titlebar-height: 40px')
    expect((await rect(page, '.titlebar')).height).toBe(40)
    expect(await lengthOf(page, '.shell-layout', '--shell-titlebar-h')).toBe(40)
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(88)
    expect(await rootPadding(page)).toEqual({ top: '88px', bottom: '26px' })

    // And the topbar, with the page scrolled so the chrome is stuck.
    await setHeights(page, '--shell-topbar-height: 44px')
    await page.evaluate(() => window.scrollTo(0, 700))
    ;[titlebar, topbar, statusbar, col] = await Promise.all([rect(page, '.titlebar'), rect(page, '.topbar'), rect(page, '.statusbar'), rect(page, '.shell-layout__sidebar-col')])
    expect([titlebar.top, titlebar.height]).toEqual([0, 40])
    expect([topbar.top, topbar.height]).toEqual([40, 44])
    expect([statusbar.height, statusbar.bottom]).toEqual([26, innerHeight])
    expect([col.top, col.bottom, col.height]).toEqual([40, statusbar.top, innerHeight - 40 - 26])
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(topbar.bottom)
    expect(topbar.bottom).toBe(84)
    expect(await rootPadding(page)).toEqual({ top: '84px', bottom: '26px' })
    // A sticky element placed by `--shell-sticky-top` sits right under the topbar.
    await page.evaluate(() => window.scrollTo(0, 1200))
    expect((await rect(page, '.table__header')).top).toBe(topbar.bottom)
    // An absent bar is still 0px: no statusbar, no variable to follow.
    await open(page, 'variant=long&statusbar=none', SIZES[0])
    await setHeights(page, '--shell-statusbar-height: 26px; --shell-titlebar-height: 40px')
    expect(await lengthOf(page, '.shell-layout', '--shell-statusbar-h')).toBe(0)
    expect(await lengthOf(page, '.shell-layout', '--shell-titlebar-h')).toBe(0)
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(48)
    expect(await rootPadding(page)).toEqual({ top: '48px', bottom: '0px' })

    // Set on the shell itself (a class on `.shell-layout`), the bars and what is sized by them follow, but the
    // page root's scroll-padding cannot see the variable: documented, so an app sets them on :root.
    await open(page, 'variant=long&sidebar=expanded', SIZES[0])
    await page.addStyleTag({ content: '.shell-layout { --shell-statusbar-height: 30px }' })
    const onShell = await rect(page, '.statusbar')
    expect([onShell.height, onShell.bottom]).toEqual([30, await innerHeightOf(page)])
    expect((await rect(page, '.shell-layout__sidebar-col')).bottom).toBe(onShell.top)
    expect(await rootPadding(page)).toEqual({ top: '48px', bottom: '27px' })
  })

  test('the safe-area insets are still added on top of an app\'s heights', async ({ page }) => {
    await open(page, 'variant=long&sidebar=expanded&titlebar=1', SIZES[0])
    await setHeights(page, '--shell-titlebar-height: 40px; --shell-statusbar-height: 26px')
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    await page.evaluate(() => window.scrollTo(0, 700))
    const [titlebar, topbar, statusbar, col, innerHeight] = await Promise.all([
      rect(page, '.titlebar'),
      rect(page, '.topbar'),
      rect(page, '.statusbar'),
      rect(page, '.shell-layout__sidebar-col'),
      innerHeightOf(page),
    ])
    // The titlebar's 40px and the top inset; the statusbar's 26px and the bottom inset.
    expect([titlebar.top, titlebar.height]).toEqual([0, 40 + 47])
    expect(topbar.height).toBe(48)
    expect(topbar.top).toBe(titlebar.bottom)
    expect([statusbar.height, statusbar.bottom]).toEqual([26 + 34, innerHeight])
    expect([col.top, col.bottom, col.height]).toEqual([titlebar.bottom, statusbar.top, innerHeight - 87 - 60])
    expect(await lengthOf(page, '.shell-layout', '--shell-titlebar-h')).toBe(87)
    expect(await lengthOf(page, '.shell-layout', '--shell-statusbar-h')).toBe(60)
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(topbar.bottom)
    expect(topbar.bottom).toBe(135)
    expect(await rootPadding(page)).toEqual({ top: '135px', bottom: '60px' })

    // Without a titlebar the topbar is the bar at the top edge: its own variable, and the inset on top.
    await open(page, 'variant=long&sidebar=expanded', SIZES[0])
    await setHeights(page, '--shell-topbar-height: 44px')
    await setInsets(page, { top: 47, bottom: 34, left: 0, right: 0 })
    const bar = await rect(page, '.topbar')
    expect([bar.top, bar.height]).toEqual([0, 44 + 47])
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(91)
    expect(await rootPadding(page)).toEqual({ top: '91px', bottom: '61px' })
  })

  test('the mobile header takes its own variable, an embedded shell follows variables set on itself, and a single-class height on a bar still does not win', async ({ page }) => {
    // On a phone with a sidebar and no topbar the header is drawn in the topbar's place, with a variable of its own.
    await open(page, 'variant=long&sidebar=expanded&topbar=none', SIZES[1])
    await setHeights(page, '--shell-mobile-header-height: 50px; --shell-topbar-height: 30px')
    await page.evaluate(() => window.scrollTo(0, 900))
    const header = await rect(page, '.shell-layout__mobile-header')
    expect([header.top, header.height]).toEqual([0, 50])
    expect(await lengthOf(page, '.shell-layout', '--shell-sticky-top')).toBe(50)
    expect(await rootPadding(page)).toMatchObject({ top: '50px' })
    // The top inset is added on top of the header's own variable.
    await setInsets(page, { top: 47, bottom: 0, left: 0, right: 0 })
    expect((await rect(page, '.shell-layout__mobile-header')).height).toBe(50 + 47)
    expect(await rootPadding(page)).toMatchObject({ top: '97px' })
    await setInsets(page, { top: 0, bottom: 0, left: 0, right: 0 })

    // The bar-height rules keep their specificity: an app's own rule on a bar is not how its height is set.
    await open(page, 'variant=long&titlebar=1', SIZES[0])
    await page.addStyleTag({ content: '.titlebar { height: 30px } .topbar { height: 30px } .statusbar { height: 20px }' })
    expect([(await rect(page, '.titlebar')).height, (await rect(page, '.topbar')).height, (await rect(page, '.statusbar')).height]).toEqual([48, 48, 27])

    // An embedded shell (given `--shell-height`) is no page: set on itself, or an ancestor, they apply, with no root to move.
    await open(page, 'variant=embedded', SIZES[0])
    await page.locator('[data-testid="inner-shell"]').evaluate((el) => {
      el.style.setProperty('--shell-titlebar-height', '40px')
      el.style.setProperty('--shell-statusbar-height', '26px')
    })
    const inner = await page.locator('[data-testid="inner-shell"]').evaluate((el) => ({
      titlebar: el.querySelector(':scope > .titlebar')!.getBoundingClientRect().height,
      statusbar: el.querySelector(':scope > .statusbar')!.getBoundingClientRect().height,
    }))
    expect([inner.titlebar, inner.statusbar]).toEqual([40, 26])
    expect(await lengthOf(page, '[data-testid="inner-shell"]', '--shell-sticky-top')).toBe(88)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingTop)).toBe('auto')
  })
})
