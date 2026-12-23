import { test, expect, type Page } from '@playwright/test'

// BranchMap with layout="centered" on Heimdall's own project (src/test-pages/branchMap/BranchMapCenteredTestPage.tsx).
// The headless layout and routing are unit-tested in src/utils/__tests__/branchMapCentered*.test.ts; this
// checks the drawing: folded history by default and the control that shows all of it, selection, the
// keyboard, fit to the page width, and both canvases.
//
// Hooks: a station and a task are role="button" named "<label>, <stop|decision>, <status>, …" and
// "<label>, task, <open|done>…"; a line is "<label>, line, <status>, …" (data-line-id); the fold control
// is "Show all history" / "Fold history".

const BASE = '/?example=branch-map-centered'

async function open(page: Page, query = '') {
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

const map = (page: Page) => page.getByTestId('branch-map-centered')
const selection = (page: Page) => page.getByTestId('branch-map-centered-selection')
const foldState = (page: Page) => page.getByTestId('branch-map-centered-fold')
const station = (page: Page, label: string) => map(page).getByRole('button', { name: new RegExp(`^${label}, (stop|decision),`) })
const line = (page: Page, label: string) => map(page).getByRole('button', { name: new RegExp(`^${label}, line,`) })

test.describe('BranchMap, centered layout', () => {
  test('folds the history by default and draws with no console errors', async ({ page }) => {
    const errors = await open(page)
    await expect(foldState(page)).toHaveText('history folded')
    await expect(station(page, '0.19.0 — C4 for the viewer')).toBeVisible()
    await expect(station(page, 'Layout engine approach')).toHaveCount(0)
    await expect(map(page).getByRole('button', { name: 'Show all history' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('the control shows all history, and folds it again', async ({ page }) => {
    await open(page)
    await map(page).getByRole('button', { name: 'Show all history' }).click()
    await expect(foldState(page)).toHaveText('history shown')
    await expect(station(page, 'Layout engine approach')).toBeVisible()
    await map(page).getByRole('button', { name: 'Fold history' }).click()
    await expect(foldState(page)).toHaveText('history folded')
    await expect(station(page, 'Layout engine approach')).toHaveCount(0)
  })

  test('the dropped control hides dropped work, shows it again, and counts it', async ({ page }) => {
    await open(page, '&fold=0')
    const hide = map(page).getByRole('button', { name: /^Hide dropped work \(\d+\)$/ })
    await expect(page.getByTestId('branch-map-centered-dropped')).toHaveText('dropped shown')
    await expect(line(page, 'Ship BranchMap fixes for House')).toBeVisible()
    await hide.click()
    await expect(page.getByTestId('branch-map-centered-dropped')).toHaveText('dropped hidden')
    await expect(line(page, 'Ship BranchMap fixes for House')).toHaveCount(0)
    await map(page).getByRole('button', { name: /^Show dropped work \(\d+\)$/ }).click()
    await expect(line(page, 'Ship BranchMap fixes for House')).toBeVisible()
  })

  test('opens with dropped work hidden when asked, and the fold control stays beside it', async ({ page }) => {
    await open(page, '&dropped=0')
    await expect(line(page, 'Ship BranchMap fixes for House')).toHaveCount(0)
    const fold = await map(page).getByRole('button', { name: 'Show all history' }).boundingBox()
    const dropped = await map(page).getByRole('button', { name: /^Show dropped work/ }).boundingBox()
    expect(dropped!.x).toBeGreaterThan(fold!.x + fold!.width)
    expect(Math.abs(dropped!.y - fold!.y)).toBeLessThan(2)
  })

  test('the dropped control works from the keyboard, with the exact count, and clears a selection it hides', async ({ page }) => {
    await open(page, '&fold=0&select=lane-17')
    await expect(selection(page)).toHaveText('selected lane-17')
    const control = map(page).getByRole('button', { name: 'Hide dropped work (1)' })
    await expect(control).toHaveAttribute('tabindex', '0')
    await expect(control).toContainText('HIDE DROPPED (1)')
    await control.focus()
    await page.keyboard.press('a')
    await expect(page.getByTestId('branch-map-centered-dropped')).toHaveText('dropped shown')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('branch-map-centered-dropped')).toHaveText('dropped hidden')
    await expect(selection(page)).toHaveText('selected none')
    await map(page).getByRole('button', { name: 'Show dropped work (1)' }).focus()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('branch-map-centered-dropped')).toHaveText('dropped shown')
  })

  test('draws everything and offers no control when there is no dropped work, even asked to hide it', async ({ page }) => {
    await open(page, '&data=dense&dropped=0')
    await expect(map(page).getByRole('button', { name: /dropped work/ })).toHaveCount(0)
    await expect(map(page).getByRole('button', { name: /, line,/ }).first()).toBeVisible()
  })

  test('has no dropped control when there is no dropped work', async ({ page }) => {
    await open(page, '&data=dense')
    await expect(map(page).getByRole('button', { name: /dropped work/ })).toHaveCount(0)
  })

  test('fits the page width and takes its content height', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 })
    await open(page)
    const box = (await map(page).boundingBox())!
    expect(Math.round(box.width)).toBe(1200)
    expect(box.height).toBeGreaterThan(800)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(800)
  })

  test('click selects a station, again clears', async ({ page }) => {
    await open(page)
    const target = station(page, '0.19.0 — C4 for the viewer')
    await target.click()
    await expect(selection(page)).toHaveText('selected r-0190')
    await expect(target).toHaveAttribute('aria-pressed', 'true')
    await target.click()
    await expect(selection(page)).toHaveText('selected none')
  })

  test('keyboard: Enter selects a station, Space a line, arrows move, Escape clears', async ({ page }) => {
    await open(page)
    const target = station(page, '0.19.0 — C4 for the viewer')
    await target.focus()
    await page.keyboard.press('Enter')
    await expect(selection(page)).toHaveText('selected r-0190')

    await page.keyboard.press('ArrowDown')
    await expect(map(page).locator(':focus')).not.toHaveAttribute('data-station-id', 'r-0190')

    const stream = line(page, 'Resume the orthogonal placement run')
    await stream.focus()
    await page.keyboard.press('Space')
    await expect(stream).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(selection(page)).toHaveText('selected none')
  })

  test('clicking a workstream head selects its line', async ({ page }) => {
    await open(page)
    // The head's own mark: the centre of the whole head's box can fall between its mark and its label, where the
    // click lands on the svg behind (it did in the Playwright image, whose fonts set the label's width).
    await map(page).locator('[data-head-id]').first().locator('.branch-map-centered__head-mark').click()
    await expect(selection(page)).not.toHaveText('selected none')
    await expect(map(page).locator('[data-line-id][aria-pressed="true"]')).toHaveCount(1)
  })

  // The point midway between a head's mark and its label, on the mark's row: inside the head's box, on neither the
  // mark nor a glyph. A click there used to land on the svg behind the head.
  async function headGap(page: Page, index: number) {
    const head = map(page).locator('[data-head-id]').nth(index)
    await head.scrollIntoViewIfNeeded()
    return head.evaluate((head) => {
      const mark = head.querySelector('.branch-map-centered__head-mark')!.getBoundingClientRect()
      const label = head.querySelector('.branch-map-centered__label--head')!.getBoundingClientRect()
      const [from, to] = label.left >= mark.right ? [mark.right, label.left] : [label.right, mark.left]
      return { x: (from + to) / 2, y: (mark.top + mark.bottom) / 2, width: to - from }
    })
  }

  // Each head on a fresh page, so one head's selection does not stand in for the next.
  async function eachHeadGap(page: Page, check: (gap: { x: number; y: number }, i: number) => Promise<void>) {
    await open(page)
    const count = await map(page).locator('[data-head-id]').count()
    expect(count).toBeGreaterThan(0)
    let tried = 0
    for (let i = 0; i < count; i++) {
      if (i > 0) await open(page)
      const gap = await headGap(page, i)
      if (gap.width < 2) continue // no gap to land in
      tried++
      await check(gap, i)
    }
    expect(tried, 'at least one head has a gap between its mark and its label').toBeGreaterThan(0)
  }

  test('a click in the gap between a head’s mark and its label selects its line', async ({ page }) => {
    await eachHeadGap(page, async (_gap, i) => {
      // The line its mark selects is the one the gap must select too: not another lane's.
      await map(page).locator('[data-head-id]').nth(i).locator('.branch-map-centered__head-mark').click()
      await expect(selection(page)).not.toHaveText('selected none')
      const line = await selection(page).innerText()
      await open(page)
      await expect(selection(page)).toHaveText('selected none')
      const again = await headGap(page, i)
      await page.mouse.click(again.x, again.y)
      await expect(selection(page), `head ${i}: a click in the gap`).toHaveText(line)
      await expect(map(page).locator('[data-line-id][aria-pressed="true"]')).toHaveCount(1)
    })
  })

  test('a pointer in the gap between a head’s mark and its label hovers the head', async ({ page }) => {
    await eachHeadGap(page, async (gap, i) => {
      await page.mouse.move(gap.x, gap.y)
      await expect(map(page).getByRole('tooltip'), `head ${i}: the pointer in the gap`).toBeVisible()
    })
  })

  // A narrow layout (layoutwidth) crowds the columns: each is a fraction of its side, narrower than the 54px a head's
  // label reaches from its line (14 to the label, 40 minimum text width). The head's hit rect stays inside its column,
  // so the next column's line still takes a click and a hover where the head's label would have reached.
  for (const layoutWidth of [400, 600]) {
    test(`a head's hit area stays off the neighbouring columns' lines in a narrow layout (${layoutWidth}px)`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 1400 })
      await open(page, `&fold=0&data=dense&layoutwidth=${layoutWidth}`)
      const heads = await map(page).locator('[data-head-hit-id]').count()
      expect(heads).toBeGreaterThan(0)

      const result = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="branch-map-centered"]')!
        const paths = [...root.querySelectorAll<SVGPathElement>('.branch-map__line-hit')]
        const out: { id: string; width: number; covered: string[]; reached: string[]; probed: number }[] = []
        for (const hit of root.querySelectorAll<SVGRectElement>('[data-head-hit-id]')) {
          const id = hit.getAttribute('data-head-hit-id')!
          const x0 = hit.x.baseVal.value
          const x1 = x0 + hit.width.baseVal.value
          const y0 = hit.y.baseVal.value
          const y1 = y0 + hit.height.baseVal.value
          // The head's own lane: its head id is the lane id and an `-h`.
          const ownLane = id.replace(/-h\d*$/, '')
          const head = root.querySelector(`[data-head-id="${id}"]`)!
          const markBox = head.querySelector('.branch-map-centered__head-mark')!.getBoundingClientRect()
          hit.scrollIntoView({ block: 'center' })
          const covered: string[] = []
          const reached: string[] = []
          let probed = 0
          for (const path of paths) {
            const lane = path.closest('[data-line-id]')?.getAttribute('data-line-id') ?? '?'
            if (lane === ownLane) continue
            const len = path.getTotalLength()
            // How far this line's drawn casing reaches from its centre, so the probe lands on its visible edge.
            const casing = Math.max(0, ...[...path.closest('[data-line-id]')!.querySelectorAll('.branch-map-centered__casing')].map((c) => Number(c.getAttribute('stroke-width'))))
            for (let at = 0; at <= len; at += 1) {
              const p = path.getPointAtLength(at)
              if (p.y < y0 || p.y > y1) continue
              // The rect covering another lane's line, centre line, is the defect.
              if (p.x >= x0 && p.x <= x1) { covered.push(lane); break }
            }
            // A point on that line at the head's own height, near the head, picks that line and not this head.
            for (let at = 0; at <= len; at += 1) {
              const p = path.getPointAtLength(at)
              if (Math.abs(p.y - (y0 + y1) / 2) > 0.5 || Math.abs(p.x - (x0 + x1) / 2) > 80) continue
              // The line's edge nearest the head, not its centre.
              const edge = p.x + Math.sign((x0 + x1) / 2 - p.x) * Math.max(0, casing / 2 - 1)
              const screen = new DOMPoint(edge, p.y).matrixTransform(path.getScreenCTM()!)
              // Not under this head's own mark either (the mark is drawn, and takes its own click).
              if (screen.x >= markBox.left - 1 && screen.x <= markBox.right + 1) continue
              probed++
              const top = document.elementFromPoint(screen.x, screen.y)
              if (top && (top === hit || top.closest(`[data-head-id="${id}"]`))) { reached.push(lane); break }
            }
          }
          out.push({ id, width: x1 - x0, covered, reached, probed })
        }
        return out
      })

      for (const r of result) {
        expect(r.covered, `${r.id}: its hit rect covers no other lane's line`).toEqual([])
        expect(r.reached, `${r.id}: a point on another lane's line, at the head's height, does not hit this head`).toEqual([])
      }
      expect(result.reduce((n, r) => n + r.probed, 0), 'points on neighbouring lines were probed').toBeGreaterThan(0)
      // The clamp is what keeps it off: the label's own reach (54px) would not have fitted these columns.
      expect(Math.min(...result.map((r) => r.width)), 'some head sits in a column narrower than its label reaches').toBeLessThan(54)
    })
  }

  // The head itself is the click target (#800): a plain click on it, at its centre, reaches the head on every head,
  // whether the centre falls on the mark, the label's box or the gap between (Playwright's actionability check passes).
  for (const [name, query] of [['the default sample', ''], ['subs', '&data=subs'], ['a dense period, 600px', '&fold=0&data=dense&layoutwidth=600']] as const) {
    test(`clicking a head selects its line, on every head (${name})`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 1400 })
      await open(page, query)
      const ids = await map(page).locator('[data-head-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-head-id')!))
      expect(ids.length).toBeGreaterThan(0)
      for (const id of ids) {
        await map(page).locator(`[data-head-id="${id}"]`).click()
        const lane = id.replace(/-h\d*$/, '')
        await expect(map(page).locator(`[data-line-id="${lane}"]`), `${id}: its line is selected`).toHaveAttribute('aria-pressed', 'true')
        // A second click on a selected head clears it, so the next head starts from none.
        await map(page).locator(`[data-head-id="${id}"]`).click()
        await expect(selection(page)).toHaveText('selected none')
      }
    })
  }

  // A head's label text takes no pointer events (#800): where its characters cross another lane's line (a narrow
  // layout), that line takes the click and the hover, not the head. The point goes to the crossed lane (its line, or
  // its own head when that lane's head sits there), never to the head whose label it is.
  // 400px crowds the heads onto each other's lines, so its points go to the crossed lane's own head with or without
  // the rule; 600px has bare lines under the text, which the rule is what frees.
  for (const layoutWidth of [600]) {
    test(`a head label's text leaves the pointer to a neighbouring column's line it crosses (${layoutWidth}px)`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 1400 })
      await open(page, `&fold=0&data=dense&layoutwidth=${layoutWidth}`)

      for (const part of ['label--head', 'meta']) {
        await expect(map(page).locator(`[data-head-id] .branch-map-centered__${part}`).first()).toHaveCSS('pointer-events', 'none')
      }

      const result = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="branch-map-centered"]')!
        const paths = [...root.querySelectorAll<SVGPathElement>('.branch-map__line-hit')]
        const laneOf = (el: Element | null) => {
          const id = el?.closest('[data-head-id]')?.getAttribute('data-head-id') ?? el?.getAttribute('data-head-hit-id')
          return id ? id.replace(/-h\d*$/, '') : el?.closest('[data-line-id]')?.getAttribute('data-line-id') ?? null
        }
        const wrong: { head: string; crossed: string; got: string | null; tag: string }[] = []
        let probed = 0
        let underText = 0
        for (const head of root.querySelectorAll<SVGGElement>('[data-head-id]')) {
          const id = head.getAttribute('data-head-id')!
          const ownLane = id.replace(/-h\d*$/, '')
          head.scrollIntoView({ block: 'center' })
          for (const text of head.querySelectorAll('.branch-map-centered__label')) {
            const box = text.getBoundingClientRect()
            for (const path of paths) {
              const crossed = path.closest('[data-line-id]')?.getAttribute('data-line-id') ?? '?'
              if (crossed === ownLane) continue
              const ctm = path.getScreenCTM()!
              const len = path.getTotalLength()
              for (let at = 0; at <= len; at += 1) {
                const q = path.getPointAtLength(at)
                const p = new DOMPoint(q.x, q.y).matrixTransform(ctm)
                // Inside the label's box, on the line's centre.
                if (p.x < box.left + 1 || p.x > box.right - 1 || p.y < box.top + 1 || p.y > box.bottom - 1) continue
                probed++
                // Under a glyph's own box, where the text would have taken the pointer.
                if ([...text.querySelectorAll('tspan')].some((t) => { const r = t.getBoundingClientRect(); return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom })) underText++
                const top = document.elementFromPoint(p.x, p.y)
                if (laneOf(top) !== crossed) wrong.push({ head: id, crossed, got: laneOf(top), tag: top?.tagName ?? 'none' })
              }
            }
          }
        }
        return { wrong, probed, underText }
      })
      expect(result.probed, 'points where a head label crosses another lane’s line were probed').toBeGreaterThan(0)
      expect(result.underText, 'some of them lie under a glyph box of the label, where its text would have taken the pointer').toBeGreaterThan(0)
      expect(result.wrong, 'every probed point goes to the lane whose line it is on').toEqual([])
    })
  }

  test('hovering a head’s label area still hovers the head', async ({ page }) => {
    await open(page)
    const head = map(page).locator('[data-head-id]').first()
    await head.scrollIntoViewIfNeeded()
    const spot = await head.evaluate((head) => {
      const box = head.querySelector('.branch-map-centered__label--head')!.getBoundingClientRect()
      const title = [...head.querySelectorAll('.branch-map-centered__label--head > tspan')].map((t) => t.textContent).join(' ').replace(/\s+/g, ' ').trim()
      return { x: box.left + Math.min(8, box.width / 2), y: box.top + 4, title }
    })
    await page.mouse.move(spot.x, spot.y)
    await expect(map(page).getByRole('tooltip')).toContainText(spot.title)
  })

  test('a head draws what its run waits on after its label, and its line says so', async ({ page }) => {
    await open(page)
    const head = map(page).locator('[data-head-id="organic-h0"]')
    // The label keeps its own line; the wait starts a line of its own, in the wait tone.
    await expect(head.locator('.branch-map-centered__label--head > tspan').first()).toHaveText('Organic outlier run')
    const wait = head.locator('.branch-map-centered__tone-wait')
    await expect(wait.first()).toBeVisible()
    expect((await wait.allTextContents()).map((t) => t.trim()).join(' ')).toBe('waits for the layout loop survey')
    await expect(line(page, 'Organic outlier run')).toHaveAccessibleName(/, waits for the layout loop survey$/)
    await expect(head).toHaveScreenshot('centered-head-waits.png')
  })

  test('hover shows the tooltip', async ({ page }) => {
    await open(page)
    await station(page, '0.19.0 — C4 for the viewer').hover()
    await expect(map(page).getByRole('tooltip')).toContainText('0.19.0 — C4 for the viewer')
  })

  for (const dark of [false, true]) {
    test(`draws the folded map, ${dark ? 'dark' : 'light'} canvas`, async ({ page }) => {
      await open(page, dark ? '&dark=1' : '')
      await expect(map(page)).toHaveScreenshot(`branch-map-centered-folded-${dark ? 'dark' : 'light'}.png`)
    })
  }

  test('draws all history', async ({ page }) => {
    await open(page, '&fold=0')
    await expect(map(page)).toHaveScreenshot('branch-map-centered-all-history.png')
  })

  test('draws a selected line in context, the rest dimmed', async ({ page }) => {
    await open(page, '&select=r-0190')
    await expect(map(page)).toHaveScreenshot('branch-map-centered-selected.png')
  })

  test.describe('sub-workstreams', () => {
    test('a sub-workstream says so in its head, and its parent counts it', async ({ page }) => {
      const errors = await open(page, '&data=subs')
      const sub = map(page).locator('[data-head-id="bus-h0"]')
      await expect(sub).toHaveAttribute('data-sub-workstream', '')
      await expect(sub).toContainText('SUB-WORKSTREAM · 0/2 done')
      await expect(map(page).locator('[data-head-id="ortho-h3"]')).toContainText('0/1 done · 1 SUB')
      await expect(map(page).locator('[data-head-id="ortho-h0"]')).not.toContainText('SUB')
      expect(errors).toEqual([])
    })

    test('clicking its head selects the sub-workstream’s line', async ({ page }) => {
      await open(page, '&data=subs')
      await map(page).locator('[data-head-id="bus-h0"]').click()
      await expect(selection(page)).toHaveText('selected bus')
    })

    for (const dark of [false, true]) {
      test(`draws a sub-workstream off its parent lane, ${dark ? 'dark' : 'light'} canvas`, async ({ page }) => {
        await open(page, `&data=subs${dark ? '&dark=1' : ''}`)
        await expect(map(page)).toHaveScreenshot(`branch-map-centered-sub-workstream-${dark ? 'dark' : 'light'}.png`)
      })
    }
  })

  // The House adapter's output, and a busy period.
  test.describe('data', () => {
    test('the House snapshot, through the adapter, draws with no console errors', async ({ page }) => {
      const errors = await open(page, '&data=house')
      await expect(map(page).locator('[data-line-id]').first()).toBeVisible()
      await expect(line(page, 'Resume the orthogonal placement run')).toBeVisible()
      expect(errors).toEqual([])
    })

    for (const dark of [false, true]) {
      test(`draws a dense period, ${dark ? 'dark' : 'light'} canvas`, async ({ page }) => {
        const errors = await open(page, `&data=dense&fold=0${dark ? '&dark=1' : ''}`)
        expect(errors).toEqual([])
        await expect(map(page)).toHaveScreenshot(`branch-map-centered-dense-${dark ? 'dark' : 'light'}.png`)
      })
    }

    test('draws the House snapshot', async ({ page }) => {
      await open(page, '&data=house&fold=0')
      await expect(map(page)).toHaveScreenshot('branch-map-centered-house.png')
    })
  })

  // Line widths by tasks carried (width="tasks"): off by default, a choice per graph.
  test.describe('line weights', () => {
    test('are off by default: no legend, every lane one piece and one width', async ({ page }) => {
      await open(page)
      await expect(page.getByTestId('branch-map-centered-legend')).toHaveCount(0)
      await expect(map(page).locator('.branch-map-centered__lane--weighted')).toHaveCount(0)
      await expect(map(page).locator('.branch-map-centered__trunk-planned')).toHaveCount(0)
    })

    test('draw lanes in pieces, plan the trunk as a band, and say what the widths mean', async ({ page }) => {
      const errors = await open(page, '&data=subs&width=tasks')
      await expect(page.getByTestId('branch-map-centered-legend')).toHaveText('Width = tasks carried, 0 to 37')
      await expect(map(page).locator('.branch-map-centered__lane--weighted').first()).toBeVisible()
      await expect(map(page).locator('.branch-map-centered__trunk-band').first()).toBeAttached()
      // The orthogonal lane steps up twice: three pieces under the casing.
      await expect(map(page).locator('[data-line-id="ortho"] .branch-map-centered__stroke')).toHaveCount(3)
      await expect(map(page).locator('[data-line-id="bus"] .branch-map-centered__stroke')).toHaveCount(1)
      expect(errors).toEqual([])
    })

    for (const dark of [false, true]) {
      test(`draws the folded map with weights on, ${dark ? 'dark' : 'light'} canvas`, async ({ page }) => {
        await open(page, `&data=subs&width=tasks${dark ? '&dark=1' : ''}`)
        await expect(map(page)).toHaveScreenshot(`branch-map-centered-weighted-${dark ? 'dark' : 'light'}.png`)
      })
    }

    test('draws all history with weights on', async ({ page }) => {
      await open(page, '&fold=0&width=tasks')
      await expect(map(page)).toHaveScreenshot('branch-map-centered-weighted-all-history.png')
    })
  })
})
