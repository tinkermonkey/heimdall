import { test, expect } from '@playwright/test'
import {
  freezeAnimations,
  loadSelfHostedFonts,
  assertFontsLoaded,
  applyDarkCanvasMode,
  removeDarkCanvasMode,
} from './utils/test-helpers'

test.describe('integration: Chart Components', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=charts')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
    await freezeAnimations(page)
  })

  test.afterEach(async ({ page }) => {
    await removeDarkCanvasMode(page)
  })

  // ── Smoke ──────────────────────────────────────────────────────────────────
  test('page loads with chart SVGs', async ({ page }) => {
    const svgs = page.locator('svg')
    expect(await svgs.count()).toBeGreaterThan(10)
  })

  // ── Sparkline ──────────────────────────────────────────────────────────────
  test.describe('Sparkline', () => {
    test('renders all canonical hex-color variants', async ({ page }) => {
      for (let i = 0; i < 6; i++) {
        const el = page.locator(`svg[data-testid="sparkline-${i}"]`)
        await expect(el).toBeVisible()
      }
    })

    test('renders StatusColor backward-compat variants', async ({ page }) => {
      for (const c of ['emerald', 'amber', 'rose', 'cyan', 'neutral']) {
        await expect(page.locator(`svg[data-testid="sparkline-${c}"]`)).toBeVisible()
      }
    })

    test('uses path elements (not polylines)', async ({ page }) => {
      const sparkline = page.locator('svg[data-testid="sparkline-0"]')
      const paths = sparkline.locator('path')
      // area fill path + line path = 2
      expect(await paths.count()).toBe(2)
      expect(await sparkline.locator('polyline').count()).toBe(0)
    })

    test('no-area variant has one path', async ({ page }) => {
      const sparkline = page.locator('svg[data-testid="sparkline-no-area"]')
      expect(await sparkline.locator('path').count()).toBe(1)
    })

    test('area fill uses linearGradient', async ({ page }) => {
      const sparkline = page.locator('svg[data-testid="sparkline-0"]')
      await expect(sparkline.locator('linearGradient')).toHaveCount(1)
    })

    test('default dimensions are 88×28', async ({ page }) => {
      const sparkline = page.locator('svg[data-testid="sparkline-0"]')
      await expect(sparkline).toHaveAttribute('width', '88')
      await expect(sparkline).toHaveAttribute('height', '28')
    })
  })

  // ── LineChart ──────────────────────────────────────────────────────────────
  test.describe('LineChart', () => {
    test('micro renders without axes', async ({ page }) => {
      const el = page.locator('svg[data-testid="linechart-micro"]')
      await expect(el).toBeVisible()
      // no axis lines (no `line` elements)
      expect(await el.locator('line').count()).toBe(0)
    })

    test('standard renders with axes, grid and threshold', async ({ page }) => {
      const el = page.locator('svg[data-testid="linechart-standard"]')
      await expect(el).toBeVisible()
      // grid + axes lines
      expect(await el.locator('line').count()).toBeGreaterThan(0)
      // threshold dashed line exists
      const dashed = el.locator('line[stroke-dasharray]')
      expect(await dashed.count()).toBeGreaterThan(0)
    })

    test('standard uses path not polyline for series', async ({ page }) => {
      const el = page.locator('svg[data-testid="linechart-standard"]')
      expect(await el.locator('path[stroke]').count()).toBeGreaterThan(0)
      expect(await el.locator('polyline').count()).toBe(0)
    })

    test('feature renders multi-series with markers', async ({ page }) => {
      const el = page.locator('svg[data-testid="linechart-feature"]')
      await expect(el).toBeVisible()
      // amber marker dot (--accent-primary-hover, #F59E0B)
      const fills = await el.locator('circle').evaluateAll(cs => cs.map(c => getComputedStyle(c).fill))
      expect(fills).toContain('rgb(245, 158, 11)')
    })

    test('area fill uses linearGradient', async ({ page }) => {
      const el = page.locator('svg[data-testid="linechart-standard"]')
      expect(await el.locator('linearGradient').count()).toBeGreaterThan(0)
    })

    test('dark canvas variant is visible', async ({ page }) => {
      await expect(page.locator('svg[data-testid="linechart-dark"]')).toBeVisible()
    })
  })

  // ── BarV ───────────────────────────────────────────────────────────────────
  test.describe('BarV', () => {
    test('micro renders rect bars', async ({ page }) => {
      const el = page.locator('svg[data-testid="barv-micro"]')
      await expect(el).toBeVisible()
      expect(await el.locator('rect').count()).toBeGreaterThan(0)
    })

    test('standard renders axes + threshold line', async ({ page }) => {
      const el = page.locator('svg[data-testid="barv-standard"]')
      await expect(el).toBeVisible()
      const dashed = el.locator('line[stroke-dasharray]')
      expect(await dashed.count()).toBeGreaterThan(0)
    })

    test('bar rects have non-zero height', async ({ page }) => {
      const el = page.locator('svg[data-testid="barv-micro"]')
      const bars = el.locator('rect')
      for (let i = 0; i < await bars.count(); i++) {
        const h = parseFloat(await bars.nth(i).getAttribute('height') ?? '0')
        expect(h).toBeGreaterThan(0)
      }
    })
  })

  // ── BarH ───────────────────────────────────────────────────────────────────
  test.describe('BarH', () => {
    test('standard renders with bars and labels', async ({ page }) => {
      const el = page.locator('svg[data-testid="barh-standard"]')
      await expect(el).toBeVisible()
      expect(await el.locator('rect').count()).toBeGreaterThan(0)
      expect(await el.locator('text').count()).toBeGreaterThan(0)
    })

    test('feature renders wider than standard', async ({ page }) => {
      const std  = page.locator('svg[data-testid="barh-standard"]')
      const feat = page.locator('svg[data-testid="barh-feature"]')
      const wStd  = parseInt(await std.getAttribute('width')  ?? '0')
      const wFeat = parseInt(await feat.getAttribute('width') ?? '0')
      expect(wFeat).toBeGreaterThan(wStd)
    })
  })

  // ── StackedBar ─────────────────────────────────────────────────────────────
  test.describe('StackedBar', () => {
    test('standard renders multi-color rect stacks', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-standard"]')
      await expect(el).toBeVisible()
      expect(await el.locator('rect').count()).toBeGreaterThan(7)
    })

    test('normalized variant has percentage y-labels', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-normalized"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      let hasPercent = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        if (t?.includes('%')) { hasPercent = true; break }
      }
      expect(hasPercent).toBe(true)
    })

    test('stackLabel="total" renders stack totals above columns', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-stacklabel-total"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      // Should have labels for each stack (7 stacks)
      expect(await texts.count()).toBeGreaterThan(7)
      let hasTotal = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        // Should include totals like 92, 102, 91 etc
        if (t && /^\d+$/.test(t)) { hasTotal = true; break }
      }
      expect(hasTotal).toBe(true)
    })

    test('stackLabel with custom function renders formatted labels', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-stacklabel-custom"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      let hasUppercase = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        if (t === 'MON' || t === 'TUE' || t === 'WED') { hasUppercase = true; break }
      }
      expect(hasUppercase).toBe(true)
    })

    test('stackLabel="total" with normalized shows raw counts not percentages', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-stacklabel-normalized"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      // Y-axis should have percentages, but stack labels should be raw counts
      let hasYPercent = false
      let hasStackTotal = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        if (t?.includes('%')) { hasYPercent = true }
        if (t && /^\d{2,3}$/.test(t) && !t.includes('%')) { hasStackTotal = true }
      }
      expect(hasYPercent).toBe(true)
      expect(hasStackTotal).toBe(true)
    })

    test('does not render NaN labels for stacks with NaN parts', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-with-nan-and-zero"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      // Check that no text element contains "NaN"
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        expect(t).not.toBe('NaN')
      }
    })

    test('renders "0" label for zero-sum stacks', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-with-nan-and-zero"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      // Should contain a "0" label for the zero-sum stack
      let hasZeroLabel = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        if (t === '0') { hasZeroLabel = true; break }
      }
      expect(hasZeroLabel).toBe(true)
    })

    test('stackLabel positions above each bar proportionally', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-stacklabel-total"]')
      await expect(el).toBeVisible()
      // Get all text elements that represent stack labels (numeric totals)
      const texts = el.locator('text')
      const labels = []
      for (let i = 0; i < await texts.count(); i++) {
        const textEl = texts.nth(i)
        const content = await textEl.textContent()
        // Stack labels are numeric and positioned at top (low y values)
        if (content && /^\d+$/.test(content)) {
          const y = await textEl.evaluate((e: SVGTextElement) => parseFloat(e.getAttribute('y') ?? '0'))
          labels.push({ content, y })
        }
      }
      // Should have multiple labels with varying y positions (different heights)
      expect(labels.length).toBeGreaterThan(1)
      const yValues = labels.map(l => l.y)
      // Y values should not all be the same (labels at different heights)
      const uniqueYs = new Set(yValues)
      expect(uniqueYs.size).toBeGreaterThan(1)
    })

    test('NaN stacks with normalized mode render proportionally without overflow', async ({ page }) => {
      const el = page.locator('svg[data-testid="stackedbar-nan-normalized"]')
      await expect(el).toBeVisible()
      // Check that bars are rendered (rects exist)
      expect(await el.locator('rect').count()).toBeGreaterThan(0)
      // Get the SVG viewBox/dimensions to ensure bars don't overflow
      const height = await el.evaluate((e: SVGSVGElement) => e.getAttribute('height'))
      const width = await el.evaluate((e: SVGSVGElement) => e.getAttribute('width'))
      expect(height).toBeTruthy()
      expect(width).toBeTruthy()
      // All rects should have valid y and height attributes (no NaN)
      const rects = el.locator('rect')
      for (let i = 0; i < await rects.count(); i++) {
        const rect = rects.nth(i)
        const y = await rect.getAttribute('y')
        const h = await rect.getAttribute('height')
        expect(y).not.toContain('NaN')
        expect(h).not.toContain('NaN')
        // Heights should be positive numbers
        const heightNum = parseFloat(h ?? '0')
        expect(heightNum).toBeGreaterThanOrEqual(0)
      }
      // Y-axis should show percentage labels
      const texts = el.locator('text')
      let hasPercent = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        if (t?.includes('%')) { hasPercent = true; break }
      }
      expect(hasPercent).toBe(true)
    })
  })

  // ── Donut ──────────────────────────────────────────────────────────────────
  test.describe('Donut', () => {
    test('micro renders arc paths', async ({ page }) => {
      const el = page.locator('svg[data-testid="donut-micro"]')
      await expect(el).toBeVisible()
      expect(await el.locator('path').count()).toBeGreaterThan(0)
    })

    test('standard shows center value text', async ({ page }) => {
      const el = page.locator('svg[data-testid="donut-standard"]')
      const texts = el.locator('text')
      let hasValue = false
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        if (t?.includes('267')) { hasValue = true; break }
      }
      expect(hasValue).toBe(true)
    })

    test('paths have valid d attributes (no NaN)', async ({ page }) => {
      const el = page.locator('svg[data-testid="donut-standard"]')
      const paths = el.locator('path')
      for (let i = 0; i < await paths.count(); i++) {
        const d = await paths.nth(i).getAttribute('d') ?? ''
        expect(d).not.toContain('NaN')
        expect(d.length).toBeGreaterThan(0)
      }
    })

    test('single full-circle slice renders visible path', async ({ page }) => {
      const el = page.locator('svg[data-testid="donut-single"]')
      await expect(el).toBeVisible()
      const paths = el.locator('path')
      expect(await paths.count()).toBeGreaterThan(0)
      const d = await paths.first().getAttribute('d') ?? ''
      expect(d).not.toContain('NaN')
      expect(d.length).toBeGreaterThan(10)
    })
  })

  // ── Heatmap ────────────────────────────────────────────────────────────────
  test.describe('Heatmap', () => {
    test('standard renders 7×24 = 168 cells', async ({ page }) => {
      const el = page.locator('svg[data-testid="heatmap-standard"]')
      await expect(el).toBeVisible()
      // 7 rows × 24 cols
      expect(await el.locator('rect').count()).toBe(168)
    })

    test('feature renders with axis labels', async ({ page }) => {
      const el = page.locator('svg[data-testid="heatmap-feature"]')
      await expect(el).toBeVisible()
      expect(await el.locator('text').count()).toBeGreaterThan(0)
    })

    test('cell fill is the base color, fill-opacity is in [0.12, 1]', async ({ page }) => {
      const el = page.locator('svg[data-testid="heatmap-standard"]')
      const cells = await el.locator('rect[fill-opacity]').evaluateAll(rs =>
        rs.map(r => ({ fill: r.getAttribute('fill'), opacity: Number(r.getAttribute('fill-opacity')) })))
      expect(cells.length).toBeGreaterThan(0)
      for (const { fill, opacity } of cells) {
        expect(fill).toBe('#10B981')
        expect(opacity).toBeGreaterThanOrEqual(0.12)
        expect(opacity).toBeLessThanOrEqual(1)
      }
    })

    test('showValues renders numeric values in cells', async ({ page }) => {
      const el = page.locator('svg[data-testid="heatmap-showvalues"]')
      await expect(el).toBeVisible()
      // Get all text elements; cell values have y-coordinates around cell centers,
      // axis labels are positioned at the edges. Filter by position to exclude axis labels.
      const svgBox = await el.boundingBox()
      if (!svgBox) throw new Error('SVG not found')
      const texts = el.locator('text')
      let hasNumericCellValue = false
      for (let i = 0; i < await texts.count(); i++) {
        const textEl = texts.nth(i)
        const box = await textEl.boundingBox()
        const t = await textEl.textContent()
        // Cell values are interior; skip text at SVG edges (axis labels)
        if (box && t && /^0\.\d+$/.test(t) && box.y > svgBox.y + 10 && box.y < svgBox.y + svgBox.height - 20) {
          hasNumericCellValue = true
          break
        }
      }
      expect(hasNumericCellValue).toBe(true)
    })

    test('valueFormat custom function is applied to cell values', async ({ page }) => {
      const el = page.locator('svg[data-testid="heatmap-valueformat"]')
      await expect(el).toBeVisible()
      // Cell values formatted by valueFormat function (rounded integers like 0, 1, etc)
      // Exclude axis labels '0', '6', '12', etc by checking y-position
      const svgBox = await el.boundingBox()
      if (!svgBox) throw new Error('SVG not found')
      const texts = el.locator('text')
      let hasFormattedCellValue = false
      for (let i = 0; i < await texts.count(); i++) {
        const textEl = texts.nth(i)
        const box = await textEl.boundingBox()
        const t = await textEl.textContent()
        // Cell values are in the interior; axis labels are at bottom (y near svgBox.height)
        if (box && t && /^\d$/.test(t) && box.y < svgBox.y + svgBox.height - 25) {
          hasFormattedCellValue = true
          break
        }
      }
      expect(hasFormattedCellValue).toBe(true)
    })

    test('showValues does not render NaN values', async ({ page }) => {
      const el = page.locator('svg[data-testid="heatmap-nan"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      for (let i = 0; i < await texts.count(); i++) {
        const t = await texts.nth(i).textContent()
        expect(t).not.toBe('NaN')
      }
    })
  })

  // ── StatusTimeline ─────────────────────────────────────────────────────────
  test.describe('StatusTimeline', () => {
    test('standard renders 4 track labels', async ({ page }) => {
      const el = page.locator('svg[data-testid="timeline-standard"]')
      await expect(el).toBeVisible()
      const texts = el.locator('text')
      const labels = ['graph daemon', 'pubmed_genes', 'nyx.lab', 'vega.lab']
      for (const lab of labels) {
        let found = false
        for (let i = 0; i < await texts.count(); i++) {
          if ((await texts.nth(i).textContent())?.includes(lab)) { found = true; break }
        }
        expect(found).toBe(true)
      }
    })

    test('feature renders amber event marker', async ({ page }) => {
      const el = page.locator('svg[data-testid="timeline-feature"]')
      await expect(el).toBeVisible()
      // --status-amber, #F59E0B
      const fills = await el.locator('circle').evaluateAll(cs => cs.map(c => getComputedStyle(c).fill))
      expect(fills).toContain('rgb(245, 158, 11)')
    })

    test('segment rects use semantic status colors', async ({ page }) => {
      const el = page.locator('svg[data-testid="timeline-standard"]')
      const fills = new Set(await el.locator('rect').evaluateAll(rs => rs.map(r => getComputedStyle(r).fill)))
      // Should include ok (emerald #10B981), warn (amber #F59E0B), error (rose #F43F5E)
      expect(fills.has('rgb(16, 185, 129)')).toBe(true)
      expect(fills.has('rgb(245, 158, 11)')).toBe(true)
      expect(fills.has('rgb(244, 63, 94)')).toBe(true)
    })
  })

  // ── ProgressBar ────────────────────────────────────────────────────────────
  test.describe('ProgressBar', () => {
    test('renders all percent variants', async ({ page }) => {
      for (const id of ['progress-0','progress-25','progress-50','progress-75','progress-100']) {
        await expect(page.locator(`[data-testid="${id}"]`)).toBeVisible()
      }
    })

    test('showLabel draws the label and keeps aria-label', async ({ page }) => {
      const bar = page.locator('[data-testid="progress-labelled"]')
      await expect(bar).toHaveAttribute('aria-label', '2 of 5 criteria met')
      await expect(page.locator('.progress-bar__label')).toHaveText('2 of 5 criteria met')
      await expect(page.locator('[data-testid="progress-0"]').locator('xpath=..')).not.toHaveClass(/progress-bar-field/)
    })

    test('track uses a canvas token, not the shell surface', async ({ page }) => {
      const bg = await page.locator('[data-testid="progress-0"]').evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(bg).toBe('rgb(214, 220, 227)')
    })

    test('0% bar has empty fill', async ({ page }) => {
      const fill = page.locator('[data-testid="progress-0"] .progress-bar__fill')
      const w = await fill.evaluate((el: HTMLElement) => el.style.width)
      expect(parseFloat(w)).toBe(0)
    })

    test('100% bar has full fill', async ({ page }) => {
      const fill = page.locator('[data-testid="progress-100"] .progress-bar__fill')
      const w = await fill.evaluate((el: HTMLElement) => el.style.width)
      expect(parseFloat(w)).toBe(100)
    })

    test('NaN defaults to 0', async ({ page }) => {
      const fill = page.locator('[data-testid="progress-nan"] .progress-bar__fill')
      const w = await fill.evaluate((el: HTMLElement) => el.style.width)
      expect(parseFloat(w)).toBe(0)
    })

    test('has WAI-ARIA progressbar attributes', async ({ page }) => {
      const el = page.locator('[data-testid="progress-50"]')
      await expect(el).toHaveAttribute('role', 'progressbar')
      await expect(el).toHaveAttribute('aria-valuenow', '50')
      await expect(el).toHaveAttribute('aria-valuemin', '0')
      await expect(el).toHaveAttribute('aria-valuemax', '100')
    })
  })

  // ── MetricRow ──────────────────────────────────────────────────────────────
  test.describe('MetricRow', () => {
    test('renders all four rows', async ({ page }) => {
      for (const id of ['metric-row-cpu','metric-row-memory','metric-row-network','metric-row-error']) {
        await expect(page.locator(`[data-testid="${id}"]`)).toBeVisible()
      }
    })

    test('each row has a sparkline SVG', async ({ page }) => {
      const rows = page.locator('.metric-row')
      for (let i = 0; i < await rows.count(); i++) {
        expect(await rows.nth(i).locator('svg').count()).toBeGreaterThan(0)
      }
    })
  })

  // ── Visual Regression — Light Canvas ──────────────────────────────────────
  test.describe('Visual Regression — Light Canvas', () => {
    test('Sparkline snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="sparkline-emerald"]')).toHaveScreenshot('sparkline-light.png')
    })

    test('LineChart standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="linechart-standard"]')).toHaveScreenshot('linechart-standard-light.png')
    })

    test('LineChart feature snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="linechart-feature"]')).toHaveScreenshot('linechart-feature-light.png')
    })

    test('BarV standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="barv-standard"]')).toHaveScreenshot('barv-standard-light.png')
    })

    test('BarH standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="barh-standard"]')).toHaveScreenshot('barh-standard-light.png')
    })

    test('StackedBar standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-standard"]')).toHaveScreenshot('stackedbar-standard-light.png')
    })

    test('StackedBar stackLabel="total" snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-stacklabel-total"]')).toHaveScreenshot('stackedbar-stacklabel-total-light.png')
    })

    test('StackedBar stackLabel custom function snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-stacklabel-custom"]')).toHaveScreenshot('stackedbar-stacklabel-custom-light.png')
    })

    test('StackedBar stackLabel="total" normalized snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-stacklabel-normalized"]')).toHaveScreenshot('stackedbar-stacklabel-normalized-light.png')
    })

    test('StackedBar NaN with normalized snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-nan-normalized"]')).toHaveScreenshot('stackedbar-nan-normalized-light.png')
    })

    test('Donut standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="donut-standard"]')).toHaveScreenshot('donut-standard-light.png')
    })

    test('Heatmap standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-standard"]')).toHaveScreenshot('heatmap-standard-light.png')
    })

    test('Heatmap showValues snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-showvalues"]')).toHaveScreenshot('heatmap-showvalues-light.png')
    })

    test('Heatmap cellMark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-cellmark"]')).toHaveScreenshot('heatmap-cellmark-light.png')
    })

    test('Heatmap combined snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-combined"]')).toHaveScreenshot('heatmap-combined-light.png')
    })

    test('StatusTimeline standard snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="timeline-standard"]')).toHaveScreenshot('timeline-standard-light.png')
    })

    test('MetricRow snapshot', async ({ page }) => {
      await expect(page.locator('.metric-row').first()).toHaveScreenshot('metric-row-light.png')
    })
  })

  // ── Visual Regression — Dark Canvas ───────────────────────────────────────
  test.describe('Visual Regression — Dark Canvas', () => {
    test.beforeEach(async ({ page }) => {
      await applyDarkCanvasMode(page)
    })

    test('Sparkline dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="sparkline-emerald"]')).toHaveScreenshot('sparkline-dark.png')
    })

    test('LineChart dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="linechart-dark"]')).toHaveScreenshot('linechart-dark.png')
    })

    test('BarV dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="barv-standard"]')).toHaveScreenshot('barv-standard-dark.png')
    })

    test('BarH dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="barh-standard"]')).toHaveScreenshot('barh-standard-dark.png')
    })

    test('StackedBar dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-standard"]')).toHaveScreenshot('stackedbar-standard-dark.png')
    })

    test('StackedBar stackLabel="total" dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-stacklabel-total"]')).toHaveScreenshot('stackedbar-stacklabel-total-dark.png')
    })

    test('StackedBar stackLabel custom function dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-stacklabel-custom"]')).toHaveScreenshot('stackedbar-stacklabel-custom-dark.png')
    })

    test('StackedBar stackLabel="total" normalized dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-stacklabel-normalized"]')).toHaveScreenshot('stackedbar-stacklabel-normalized-dark.png')
    })

    test('StackedBar NaN with normalized dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="stackedbar-nan-normalized"]')).toHaveScreenshot('stackedbar-nan-normalized-dark.png')
    })

    test('Donut dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="donut-standard"]')).toHaveScreenshot('donut-standard-dark.png')
    })

    test('Heatmap dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-standard"]')).toHaveScreenshot('heatmap-standard-dark.png')
    })

    test('Heatmap showValues dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-showvalues"]')).toHaveScreenshot('heatmap-showvalues-dark.png')
    })

    test('Heatmap cellMark dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-cellmark"]')).toHaveScreenshot('heatmap-cellmark-dark.png')
    })

    test('Heatmap combined dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="heatmap-combined"]')).toHaveScreenshot('heatmap-combined-dark.png')
    })

    test('StatusTimeline dark snapshot', async ({ page }) => {
      await expect(page.locator('svg[data-testid="timeline-standard"]')).toHaveScreenshot('timeline-standard-dark.png')
    })

    test('MetricRow dark snapshot', async ({ page }) => {
      await expect(page.locator('.metric-row').first()).toHaveScreenshot('metric-row-dark.png')
    })
  })
})
