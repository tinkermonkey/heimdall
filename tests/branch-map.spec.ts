import { test, expect, type Page } from '@playwright/test'

// BranchMap on House data (src/test-pages/branchMap/BranchMapTestPage.tsx): the House adapter
// (houseBranchMapAdapter.ts) feeding the library view. The mapping is unit-tested in
// houseBranchMapAdapter.test.ts and the layout in src/utils/__tests__/branchMap.test.ts; this
// checks selection, the keyboard, expanding bundles, and both canvases.
//
// Hooks follow BranchMap's: stations and lines are role="button" with accessible names
// "<label>, <stop|decision>, <status>, …" and "<label>, line, <status>, …"; lines carry
// data-line-id and data-kind (line | bundle | more | spur), links data-link-id; a bundle or
// "N more" line expands when activated instead of selecting; a group's toggle is named
// "Expand <group>: …" / "Collapse <group>: …". The page passes data-testid through to the root.

const BASE = '/?example=branch-map'
const THREE = '&projects=heimdall,dr_viewer,context_studio'
const DR = '&projects=documentation_robotics'

async function open(page: Page, query = '') {
  // Labels are measured in the map's fonts and re-measured when they load.
  const errors: string[] = []
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', (err) => errors.push(String(err)))
  await page.goto(BASE + query)
  await page.waitForLoadState('networkidle')
  await expect(map(page)).toBeVisible()
  await expect(map(page).getByRole('button').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return errors
}

const map = (page: Page) => page.getByTestId('branch-map')
const selection = (page: Page) => page.getByTestId('branch-map-selection')
const expandedIds = (page: Page) => page.getByTestId('branch-map-expanded')
const station = (page: Page, label: string) => map(page).getByRole('button', { name: new RegExp(`^${label}, (stop|decision),`) })
const line = (page: Page, label: string) => map(page).getByRole('button', { name: new RegExp(`^${label}, line,`) })
const bundles = (page: Page) => map(page).locator('[data-kind="bundle"], [data-kind="more"]')

test.describe('BranchMap on House data', () => {
  test('draws the three projects from now with no console errors', async ({ page }) => {
    const errors = await open(page, THREE)
    await expect(page.getByTestId('branch-map-caption')).toContainText('3 projects')
    await expect(station(page, 'DR model gaps closed')).toBeVisible()
    await expect(line(page, 'Close the DR model gaps')).toBeVisible()
    expect(errors).toEqual([])
  })

  // Stations are clicked (the centre of their box is the mark); lines are reached by keyboard,
  // since the centre of a line's box is usually off its stroke.
  test('click selects a station, again clears; the inspector shows the House record', async ({ page }) => {
    await open(page, THREE)
    const target = station(page, 'DR model gaps closed')
    await target.click()
    await expect(selection(page)).toHaveText('selected 2:01a21304-8568-7764-8fd8-9e59109b856b')
    const inspector = page.getByRole('complementary', { name: 'Inspector' })
    await expect(inspector.getByRole('heading', { name: 'DR model gaps closed' })).toBeVisible()
    await expect(inspector).toContainText('MILESTONE')
    await target.click()
    await expect(selection(page)).toHaveText('selected none')
  })

  test('keyboard: Enter selects a station, Space a line, Escape clears', async ({ page }) => {
    await open(page, THREE)
    const target = station(page, 'DR model gaps closed')
    await target.focus()
    await expect(target).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(selection(page)).toHaveText('selected 2:01a21304-8568-7764-8fd8-9e59109b856b')
    await expect(target).toHaveAttribute('aria-pressed', 'true')

    const stream = line(page, 'Close the DR model gaps')
    await stream.focus()
    await page.keyboard.press('Space')
    await expect(stream).toHaveAttribute('aria-pressed', 'true')
    const inspector = page.getByRole('complementary', { name: 'Inspector' })
    await expect(inspector).toContainText('WORKSTREAM')
    await expect(inspector.getByRole('heading', { name: 'Close the DR model gaps' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(selection(page)).toHaveText('selected none')
  })

  test('Documentation Robotics bundles past the lane budget; a bundle and the group expand', async ({ page }) => {
    await open(page, DR)
    await expect(page.getByTestId('branch-map-caption')).toContainText('20 lines')
    await expect(page.getByTestId('branch-map-caption')).not.toContainText(' 0 bundled')
    const before = await bundles(page).count()
    expect(before).toBeGreaterThan(0)

    // Activating a bundle draws its lines instead of selecting it.
    const first = bundles(page).first()
    const id = await first.getAttribute('data-line-id')
    await expect(first).toHaveAttribute('aria-expanded', 'false')
    await first.focus()
    await page.keyboard.press('Enter')
    await expect(expandedIds(page)).toHaveText(`expanded ${id}`)
    await expect(selection(page)).toHaveText('selected none')
    await expect(map(page).locator(`[data-line-id="${id}"]`)).toHaveCount(0)

    // With anything of the group expanded, its toggle collapses it all again.
    const collapse = map(page).getByRole('button', { name: /^Collapse Documentation Robotics:/ })
    await collapse.click()
    await expect(expandedIds(page)).toHaveText('expanded none')
    await expect(bundles(page)).toHaveCount(before)

    // The group toggle draws every line, and collapses again.
    await map(page).getByRole('button', { name: /^Expand Documentation Robotics:/ }).click()
    await expect(expandedIds(page)).toHaveText('expanded documentation_robotics')
    await expect(bundles(page)).toHaveCount(0)
    await expect(page.getByTestId('branch-map-caption')).toContainText(' 0 bundled')
    await collapse.click()
    await expect(expandedIds(page)).toHaveText('expanded none')
  })

  test('the inspector links to what a station waits on, in another project', async ({ page }) => {
    await open(page, '&projects=dr_viewer,documentation_robotics&select=2:01a2126b-9188-7166-993a-57a161430ba2')
    const inspector = page.getByRole('complementary', { name: 'Inspector' })
    await expect(inspector.getByRole('heading', { name: 'C4 rules read from the DR spec' })).toBeVisible()
    await expect(map(page).locator('[data-link-id="dep:2:01a2126b-8f64-7118-bd9a-b2ab16732148->2:01a2126b-9188-7166-993a-57a161430ba2"]')).toHaveCount(1)
    await inspector.getByRole('button', { name: 'C4 mapping in the DR spec' }).click()
    await expect(selection(page)).toHaveText('selected 2:01a2126b-8f64-7118-bd9a-b2ab16732148')
  })

  test('a bundle expanded through the expanded prop gets a COLLAPSE that re-bundles it', async ({ page }) => {
    await open(page, DR)
    const id = await map(page).locator('[data-kind="bundle"]').first().getAttribute('data-line-id')
    expect(id).toBeTruthy()
    await open(page, `${DR}&expand=${encodeURIComponent(id!)}`)
    await expect(expandedIds(page)).toHaveText(`expanded ${id}`)
    await expect(map(page).locator(`[data-line-id="${id}"]`)).toHaveCount(0)
    await map(page).getByRole('button', { name: /^Collapse Documentation Robotics:/ }).click()
    await expect(expandedIds(page)).toHaveText('expanded none')
    await expect(map(page).locator(`[data-line-id="${id}"]`)).toHaveCount(1)
  })
})

test.describe('BranchMap on House data: visual', () => {
  // Room for three projects side by side without panning.
  test.use({ viewport: { width: 1680, height: 1200 } })

  for (const dark of [false, true]) {
    test(`three projects from now, ${dark ? 'dark' : 'light'} canvas`, async ({ page }) => {
      await open(page, THREE + (dark ? '&dark=1' : ''))
      await expect(map(page)).toHaveScreenshot(`branch-map-three-projects-${dark ? 'dark' : 'light'}.png`)
    })
  }

  test('Documentation Robotics, bundled', async ({ page }) => {
    await open(page, DR)
    await expect(map(page)).toHaveScreenshot('branch-map-dr-bundled.png')
  })

  test('Documentation Robotics, expanded', async ({ page }) => {
    await open(page, `${DR}&expand=documentation_robotics`)
    await expect(map(page)).toHaveScreenshot('branch-map-dr-expanded.png')
  })

  // The House case behind #446: Heimdall's gate waited on by a Documentation Robotics Viewer milestone.
  test('House: a gate and the milestone waiting on it in the next project', async ({ page }) => {
    await open(page, '&projects=heimdall,dr_viewer')
    await expect(map(page)).toHaveScreenshot('branch-map-house-gate-link.png')
  })
})

// Small fixtures that reproduce one defect each (BranchMapCasesPage, fixtures/branchMapCases.ts).
test.describe('BranchMap defect cases: visual', () => {
  test.use({ viewport: { width: 900, height: 700 } })

  // #447: the left group's meta line ran under the right group's.
  test('narrow groups side by side keep their meta lines apart', async ({ page }) => {
    await page.goto('/?example=branch-map-cases&case=narrow-groups')
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    await expect(map(page)).toHaveScreenshot('branch-map-narrow-groups.png')
  })

  // #446: a gate waited on by the next group's station; the link clears the first group's labels.
  test('a dependency link leaves a gate clear of the station labels', async ({ page }) => {
    await page.goto('/?example=branch-map-cases&case=gate-link')
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    await expect(map(page)).toHaveScreenshot('branch-map-gate-link.png')
  })
})

// #449: links are reachable by keyboard. They are one tab stop after the stations and lines
// (arrow keys move between links); focus shows what hover shows, Enter/Space selects.
test.describe('BranchMap links by keyboard', () => {
  test.use({ viewport: { width: 900, height: 700 } })
  const link = (page: Page) => map(page).locator('[data-link-focus-id]').first()

  test('Tab reaches a link after the stations: named, ringed, and Enter selects it', async ({ page }) => {
    await page.goto('/?example=branch-map-cases&case=gate-link')
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    // One stop for stations and lines, then one for links.
    await map(page).getByRole('button').first().focus()
    await page.keyboard.press('Tab')
    await expect(link(page)).toBeFocused()
    await expect(link(page)).toHaveAttribute('aria-label', /^(Depends on|Provides): .+ → .+/)
    await expect(map(page)).toHaveScreenshot('branch-map-link-focused.png')
    await page.keyboard.press('Enter')
    await expect(link(page)).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Space')
    await expect(link(page)).toHaveAttribute('aria-pressed', 'false')
  })

  test('autoHeight, locked: moving to a link leaves the map where it is', async ({ page }) => {
    await page.goto('/?example=branch-map-cases&case=gate-link&autoheight=1')
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page).getByRole('button').first()).toBeVisible()
    const transform = () => map(page).locator('svg.branch-map__svg > g').first().getAttribute('transform')
    const before = await transform()
    await link(page).focus()
    await expect(link(page)).toBeFocused()
    expect(await transform()).toBe(before)
  })

  // Hover shows a link's label when it would land in a third group's column; focus must too.
  test('focus shows a label that is hidden at rest, as hover does', async ({ page }) => {
    await page.goto(`${BASE}${THREE}`)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    const id = 'if:2:01a2126a-dd0e-719e-8da1-302978b32cf0:heimdall->context_studio'
    const label = map(page).locator(`[data-link-id="${id}"] .branch-map__link-label`)
    await expect(label).toHaveCount(0)
    await map(page).locator(`[data-link-focus-id="${id}"]`).focus()
    await expect(label).toHaveText('heimdall-ui for apps')
    await map(page).locator('[data-link-focus-id]').first().focus()
    await expect(label).toHaveCount(0)
  })

  test('unlocked, an off-screen link is panned into view by the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 })
    await page.goto(`${BASE}${THREE}&locked=0`)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    const content = map(page).locator('svg.branch-map__svg > g').first()
    const first = map(page).locator('[data-link-focus-id]').first()
    const last = map(page).locator('[data-link-focus-id]:focus')
    const inside = async () => {
      const m = (await map(page).boundingBox())!
      const b = (await last.locator('.branch-map__link-ring').boundingBox())!
      const cx = b.x + b.width / 2
      const cy = b.y + b.height / 2
      return cx >= m.x && cx <= m.x + m.width && cy >= m.y && cy <= m.y + m.height
    }
    // Zoomed in, so some links are off screen.
    for (let i = 0; i < 4; i++) await map(page).getByRole('button', { name: /zoom in/i }).click()
    await first.focus()
    const before = await content.getAttribute('transform')
    await page.keyboard.press('Home')
    await expect(last).toHaveCount(1)
    await expect.poll(async () => await content.getAttribute('transform')).not.toBe(before)
    await expect.poll(inside).toBe(true)
  })
})

// #423 (toolbar) and #448 (fit on open): the wide-groups case is six groups side by side, far
// wider than a phone.
test.describe('BranchMap toolbar and fit', () => {
  const WIDE = '/?example=branch-map-cases&case=wide-groups'
  const content = (page: Page) => map(page).locator('svg.branch-map__svg > g').first()
  const toolbar = (page: Page) => map(page).locator('.graph-toolbar')
  const zoomOf = async (page: Page) => {
    const m = /matrix\(([^,]+),[^,]+,[^,]+,[^,]+,([^,]+),([^)]+)\)/.exec((await content(page).getAttribute('transform')) ?? '')
    return { zoom: Number(m?.[1]), x: Number(m?.[2]), y: Number(m?.[3]) }
  }
  async function openWide(page: Page, query = '') {
    await page.goto(WIDE + query)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    await expect(map(page).getByRole('button').first()).toBeVisible()
    // Ready means the map has laid out and set its view, and the toolbar (unless switched off) has mounted.
    // A cold dev server can reload the page once while it optimizes dependencies; the first assertion
    // that holds after the reload is this one, so the tests below never act on a half-mounted map.
    await expect(content(page)).toHaveAttribute('transform', /matrix\(/)
    if (!query.includes('toolbar=0')) await expect(toolbar(page)).toBeVisible()
  }
  /** Whether everything the map drew sits inside the map's own box. */
  const wholeMapInView = (page: Page) =>
    page.evaluate(() => {
      const root = document.querySelector('[data-testid="branch-map"]')!.getBoundingClientRect()
      const r = document.querySelector('[data-testid="branch-map"] svg.branch-map__svg > g')!.getBoundingClientRect()
      return r.left >= root.left - 1 && r.right <= root.right + 1 && r.top >= root.top - 1 && r.bottom <= root.bottom + 1
    })

  test.describe('at phone width', () => {
    test.use({ viewport: { width: 390, height: 700 } })

    test("initialView 'fit' shows the whole wide map", async ({ page }) => {
      await openWide(page, '&view=fit&toolbar=0')
      expect((await zoomOf(page)).zoom).toBeLessThan(0.5)
      await expect.poll(() => wholeMapInView(page)).toBe(true)
      await expect(map(page)).toHaveScreenshot('branch-map-wide-fit-phone.png')
    })

    test("without 'fit' the wide map opens at 1:1 and runs off the view", async ({ page }) => {
      await openWide(page)
      expect((await zoomOf(page)).zoom).toBe(1)
      expect(await wholeMapInView(page)).toBe(false)
    })

    test("'fit' fits again when the set of groups changes", async ({ page }) => {
      await openWide(page, '&view=fit')
      await expect.poll(() => wholeMapInView(page)).toBe(true)
      const before = (await zoomOf(page)).zoom
      await page.getByRole('button', { name: 'Drop last group' }).click()
      await expect.poll(async () => (await zoomOf(page)).zoom).toBeGreaterThan(before)
      await expect.poll(() => wholeMapInView(page)).toBe(true)
    })
  })

  test.describe('toolbar', () => {
    test.use({ viewport: { width: 1000, height: 700 } })

    test('shows by default at the bottom right, with the five controls', async ({ page }) => {
      await openWide(page)
      await expect(toolbar(page)).toHaveClass(/graph-toolbar--bottom-right/)
      for (const name of ['Zoom in', 'Zoom out', 'Zoom to fit', 'Lock pan and zoom', 'Fullscreen']) {
        await expect(toolbar(page).getByRole('button', { name })).toBeVisible()
      }
      const m = (await map(page).boundingBox())!
      const t = (await toolbar(page).boundingBox())!
      expect(m.x + m.width - (t.x + t.width)).toBeLessThan(30)
      expect(m.y + m.height - (t.y + t.height)).toBeLessThan(30)
      expect(t.x).toBeGreaterThan(m.x + m.width / 2)
    })

    test('toolbar=0 (showToolbar false) draws none', async ({ page }) => {
      await openWide(page, '&toolbar=0')
      await expect(toolbar(page)).toHaveCount(0)
    })

    test('zoom in and out change the transform; zoom to fit shows the whole map', async ({ page }) => {
      await openWide(page)
      const start = await zoomOf(page)
      await toolbar(page).getByRole('button', { name: 'Zoom in' }).click()
      expect((await zoomOf(page)).zoom).toBeGreaterThan(start.zoom)
      await toolbar(page).getByRole('button', { name: 'Zoom out' }).click()
      await toolbar(page).getByRole('button', { name: 'Zoom out' }).click()
      expect((await zoomOf(page)).zoom).toBeLessThan(start.zoom)
      await toolbar(page).getByRole('button', { name: 'Zoom to fit' }).click()
      await expect.poll(() => wholeMapInView(page)).toBe(true)
    })

    test('a toolbar click does not clear the selection', async ({ page }) => {
      await openWide(page)
      const s = map(page).getByRole('button', { name: /^Platform ready, stop,/ })
      await s.click()
      await expect(s).toHaveAttribute('aria-pressed', 'true')
      await toolbar(page).getByRole('button', { name: 'Zoom in' }).click()
      await expect(s).toHaveAttribute('aria-pressed', 'true')
    })

    test('lock stops wheel and drag; unlock gives them back; the buttons still zoom', async ({ page }) => {
      await openWide(page)
      const box = (await map(page).boundingBox())!
      const cx = box.x + box.width / 2
      const cy = box.y + 8 // empty canvas above the headers
      await toolbar(page).getByRole('button', { name: 'Lock pan and zoom' }).click()
      await expect(toolbar(page).getByRole('button', { name: 'Unlock pan and zoom' })).toHaveAttribute('aria-pressed', 'true')

      const locked = await zoomOf(page)
      await page.mouse.move(cx, cy)
      await page.mouse.wheel(0, -400)
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx + 120, cy + 60, { steps: 6 })
      await page.mouse.up()
      await page.waitForTimeout(150)
      expect(await zoomOf(page)).toEqual(locked)

      await toolbar(page).getByRole('button', { name: 'Zoom in' }).click()
      expect((await zoomOf(page)).zoom).toBeGreaterThan(locked.zoom)

      await toolbar(page).getByRole('button', { name: 'Unlock pan and zoom' }).click()
      const unlocked = await zoomOf(page)
      await page.mouse.move(cx, cy)
      await page.mouse.wheel(0, -400)
      await expect.poll(async () => (await zoomOf(page)).zoom).toBeGreaterThan(unlocked.zoom)
    })

    test('a map can open locked: defaultLocked', async ({ page }) => {
      await openWide(page, '&locked=1')
      await expect(toolbar(page).getByRole('button', { name: 'Unlock pan and zoom' })).toBeVisible()
      const before = await zoomOf(page)
      const box = (await map(page).boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + 8)
      await page.mouse.wheel(0, -400)
      await page.waitForTimeout(150)
      expect(await zoomOf(page)).toEqual(before)
    })
  })
})

// #450: autoHeight. The map sits in a scrolling page (the test pages' ?autoheight=1) and takes the
// height of its content at the container's width. It opens locked, so wheel and touch scroll the page.
test.describe('BranchMap autoHeight', () => {
  const WIDE = '/?example=branch-map-cases&case=wide-groups&autoheight=1'
  const DR_PAGE = '/?example=branch-map&projects=documentation_robotics&autoheight=1'
  const content = (page: Page) => map(page).locator('svg.branch-map__svg > g').first()
  const toolbar = (page: Page) => map(page).locator('.graph-toolbar')
  const zoomOf = async (page: Page) => {
    const m = /matrix\(([^,]+),[^,]+,[^,]+,[^,]+,([^,]+),([^)]+)\)/.exec((await content(page).getAttribute('transform')) ?? '')
    return { zoom: Number(m?.[1]), x: Number(m?.[2]), y: Number(m?.[3]) }
  }
  const heightOf = async (page: Page) => (await map(page).boundingBox())!.height
  const scrollY = (page: Page) => page.evaluate(() => window.scrollY)
  async function openAuto(page: Page, url = WIDE) {
    await page.goto(url)
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)
    await expect(map(page)).toBeVisible()
    await expect(map(page).getByRole('button').first()).toBeVisible()
  }
  /** The map's height is its content's: everything drawn is inside it, and what is left is the frame's padding. */
  const heightFollowsContent = (page: Page) =>
    page.evaluate(() => {
      const root = document.querySelector('[data-testid="branch-map"]')!.getBoundingClientRect()
      const g = document.querySelector('[data-testid="branch-map"] svg.branch-map__svg > g')!.getBoundingClientRect()
      const bar = document.querySelector('[data-testid="branch-map"] .graph-toolbar')?.getBoundingClientRect()
      return {
        inside: g.bottom <= root.bottom + 1 && g.top >= root.top - 1 && g.right <= root.right + 1 && g.left >= root.left - 1,
        spare: root.bottom - g.bottom,
        // The toolbar sits in the band below the content, covering none of it.
        toolbarClear: bar ? bar.top >= g.bottom && bar.bottom <= root.bottom + 1 : true,
      }
    })

  for (const [label, viewport] of [['phone', { width: 390, height: 700 }], ['desktop', { width: 1280, height: 800 }]] as const) {
    test.describe(`at ${label} width`, () => {
      test.use({ viewport })

      test('takes its content height at the width, with the page around it', async ({ page }) => {
        await openAuto(page)
        const { inside, spare, toolbarClear } = await heightFollowsContent(page)
        expect(inside).toBe(true)
        expect(toolbarClear).toBe(true)
        // The frame's padding plus the toolbar's band.
        expect(spare).toBeGreaterThanOrEqual(60)
        expect(spare).toBeLessThan(60 + 60)
        const z = (await zoomOf(page)).zoom
        expect(z).toBeLessThanOrEqual(1)
        if (label === 'phone') expect(z).toBeLessThan(0.5)
        const m = (await map(page).boundingBox())!
        expect(m.width).toBeGreaterThan(viewport.width - 40)
        await expect(map(page)).toHaveScreenshot(`branch-map-auto-height-${label}.png`)
      })

      test('opens locked: the toolbar offers unlock and the zoom and fit buttons are off', async ({ page }) => {
        await openAuto(page)
        await expect(toolbar(page).getByRole('button', { name: 'Unlock pan and zoom' })).toHaveAttribute('aria-pressed', 'true')
        await expect(toolbar(page).getByRole('button', { name: 'Zoom in' })).toBeDisabled()
        await expect(toolbar(page).getByRole('button', { name: 'Zoom out' })).toBeDisabled()
        await expect(toolbar(page).getByRole('button', { name: 'Zoom to fit' })).toBeDisabled()
      })
    })
  }

  test.describe('in a page', () => {
    test.use({ viewport: { width: 390, height: 700 } })

    test('wheel over the locked map scrolls the page, and the map does not move', async ({ page }) => {
      await openAuto(page)
      const before = await zoomOf(page)
      const h = await heightOf(page)
      const box = (await map(page).boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, 300)
      await expect.poll(() => scrollY(page)).toBeGreaterThan(100)
      expect(await zoomOf(page)).toEqual(before)
      expect(await heightOf(page)).toBe(h)
    })

    test.describe('touch', () => {
      test.use({ hasTouch: true })

      // One finger drawn up the page, as real touch input (a synthesized scroll gesture skips touch-action).
      const swipe = async (page: Page, on = map(page)) => {
        const box = (await on.boundingBox())!
        const x = Math.round(box.x + box.width / 2)
        const y = Math.round(box.y + box.height / 2)
        const cdp = await page.context().newCDPSession(page)
        const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy: number) =>
          cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] })
        await touch('touchStart', 0)
        for (let i = 1; i <= 10; i++) await touch('touchMove', -30 * i)
        await touch('touchEnd', 0)
      }

      test('a swipe on the locked map scrolls the page: the map leaves touch to the browser', async ({ page }) => {
        await openAuto(page)
        await expect(map(page)).toHaveCSS('touch-action', 'manipulation') // pan-x pan-y pinch-zoom, as the browser reports it
        await swipe(page)
        await expect.poll(() => scrollY(page)).toBeGreaterThan(100)
      })

      test('unlocked, the map takes the swipe and the page stays put', async ({ page }) => {
        await openAuto(page)
        // Clicking the toolbar scrolls it into view when it sits below the fold; that is the page moving
        // for the click, not for the swipe, so the swipe is measured from where the click left it.
        await toolbar(page).getByRole('button', { name: 'Unlock pan and zoom' }).click()
        const before = await scrollY(page)
        await swipe(page)
        await page.waitForTimeout(300)
        expect(await scrollY(page)).toBe(before)
      })
    })

    test('unlocking gives pan and zoom back and keeps the height; locking again snaps back to the fit', async ({ page }) => {
      await openAuto(page)
      const fitted = await zoomOf(page)
      const h = await heightOf(page)
      const box = (await map(page).boundingBox())!
      await toolbar(page).getByRole('button', { name: 'Unlock pan and zoom' }).click()
      await expect(map(page)).toHaveCSS('touch-action', 'none')
      await expect(toolbar(page).getByRole('button', { name: 'Zoom in' })).toBeEnabled()
      expect(await heightOf(page)).toBe(h)

      await page.mouse.move(box.x + box.width / 2, box.y + 30)
      await page.mouse.wheel(0, -400)
      await expect.poll(async () => (await zoomOf(page)).zoom).toBeGreaterThan(fitted.zoom)
      expect(await heightOf(page)).toBe(h)

      await toolbar(page).getByRole('button', { name: 'Lock pan and zoom' }).click()
      await expect.poll(async () => (await zoomOf(page)).zoom).toBeCloseTo(fitted.zoom, 5)
      expect(await zoomOf(page)).toEqual(fitted)
      expect(await heightOf(page)).toBe(h)
    })

    test('a width change works the height out again', async ({ page }) => {
      await openAuto(page)
      const z = (await zoomOf(page)).zoom
      const h = await heightOf(page)
      await page.setViewportSize({ width: 700, height: 700 })
      await expect.poll(async () => (await zoomOf(page)).zoom).toBeGreaterThan(z)
      await expect.poll(() => heightOf(page)).toBeGreaterThan(h)
      expect((await heightFollowsContent(page)).inside).toBe(true)
      await page.setViewportSize({ width: 390, height: 700 })
      await expect.poll(() => heightOf(page)).toBe(h)
    })

    test('a changed set of groups works the height out again', async ({ page }) => {
      await openAuto(page)
      const z = (await zoomOf(page)).zoom
      await page.getByRole('button', { name: 'Drop last group' }).click()
      await expect.poll(async () => (await zoomOf(page)).zoom).toBeGreaterThan(z)
      expect((await heightFollowsContent(page)).inside).toBe(true)
    })

    test('toolbar=0 reserves no band', async ({ page }) => {
      await openAuto(page, `${WIDE}&toolbar=0`)
      expect((await heightFollowsContent(page)).spare).toBeLessThan(60)
    })

    test('an explicit locked=0 opens it unlocked', async ({ page }) => {
      await openAuto(page, `${WIDE}&locked=0`)
      await expect(toolbar(page).getByRole('button', { name: 'Lock pan and zoom' })).toBeVisible()
      await expect(map(page)).toHaveCSS('touch-action', 'none')
    })
  })

  test.describe('expanding', () => {
    test.use({ viewport: { width: 1000, height: 800 } })

    test('expand and collapse work the height out again', async ({ page }) => {
      await openAuto(page, DR_PAGE)
      const h = await heightOf(page)
      await map(page).getByRole('button', { name: /^Expand Documentation Robotics:/ }).click()
      await expect(expandedIds(page)).toHaveText('expanded documentation_robotics')
      await expect.poll(() => heightOf(page)).toBeGreaterThan(h)
      expect((await heightFollowsContent(page)).inside).toBe(true)
      await map(page).getByRole('button', { name: /^Collapse Documentation Robotics:/ }).click()
      await expect(expandedIds(page)).toHaveText('expanded none')
      await expect.poll(() => heightOf(page)).toBe(h)
    })
  })
})
