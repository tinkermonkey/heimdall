import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, loadSelfHostedFonts } from './utils/test-helpers'

// Disclosure and ShowMore (#675). Page: src/test-pages/DisclosureShowMoreTestPage.tsx
// (?example=disclosure-show-more).

async function open(page: Page) {
  await page.setViewportSize({ width: 800, height: 1500 })
  await page.goto('/?example=disclosure-show-more')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

const log = (page: Page) => page.getByTestId('log').innerText()

test.describe('Disclosure and ShowMore', () => {
  test.use({ reducedMotion: 'reduce' })
  test.beforeEach(async ({ page }) => open(page))

  for (const section of ['disclosure-states', 'disclosure-quiet', 'show-more']) {
    test(`${section} matches the snapshot in both canvases`, async ({ page }) => {
      const target = page.getByTestId(section)
      await expect(target).toHaveScreenshot(`${section}-light.png`)
      await applyDarkCanvasMode(page)
      await expect(target).toHaveScreenshot(`${section}-dark.png`)
    })
  }

  test.describe('Disclosure', () => {
    test('is a native details with the browser as its control', async ({ page }) => {
      const d = page.getByTestId('d-uncontrolled')
      expect(await d.evaluate((el) => el.tagName)).toBe('DETAILS')
      await expect(d).not.toHaveAttribute('open', '')
    })

    test('opens and closes from the keyboard and reports onOpenChange', async ({ page }) => {
      const d = page.getByTestId('d-uncontrolled')
      await d.locator('summary').focus()
      // The browser fires `toggle` a moment after it changes `open`, and merges two toggles that come
      // before it does: wait for each report.
      await page.keyboard.press('Enter')
      await expect(d).toHaveAttribute('open', '')
      await expect.poll(() => log(page)).toBe('uncontrolled:true')
      await page.keyboard.press('Space')
      await expect(d).not.toHaveAttribute('open', '')
      await expect.poll(() => log(page)).toBe('uncontrolled:true\nuncontrolled:false')
    })

    test('the chevron turns when it opens', async ({ page }) => {
      const chevron = page.getByTestId('d-uncontrolled').locator('.disclosure__chevron')
      await expect(chevron).toHaveCSS('transform', 'none')
      await page.getByTestId('d-uncontrolled').locator('summary').click()
      await expect(chevron).not.toHaveCSS('transform', 'none')
    })

    test('controlled: the parent holds the state', async ({ page }) => {
      const d = page.getByTestId('d-controlled')
      await d.locator('summary').click()
      await expect(d).toHaveAttribute('open', '')
      await expect.poll(() => log(page)).toBe('controlled:true')
      await d.locator('summary').click()
      await expect(d).not.toHaveAttribute('open', '')
      await expect.poll(() => log(page)).toBe('controlled:true\ncontrolled:false')
    })

    test('controlled: a parent that refuses keeps it closed', async ({ page }) => {
      const d = page.getByTestId('d-refuses')
      await d.locator('summary').click()
      await expect.poll(async () => log(page)).toContain('refuses:true')
      await expect(d).not.toHaveAttribute('open', '')
    })

    test('lazy renders the children only while open', async ({ page }) => {
      const d = page.getByTestId('d-lazy')
      await expect(page.getByTestId('d-lazy-body')).toHaveCount(0)
      await expect(page.getByTestId('d-eager-body')).toHaveCount(1)
      await d.locator('summary').click()
      await expect(page.getByTestId('d-lazy-body')).toBeVisible()
      await d.locator('summary').click()
      await expect(page.getByTestId('d-lazy-body')).toHaveCount(0)
    })
  })

  test.describe('ShowMore', () => {
    test('shows a button on cut-off content and not on content that fits', async ({ page }) => {
      await expect(page.getByTestId('show-more-long').getByRole('button')).toHaveText('Show more')
      await expect(page.getByTestId('show-more-short').getByRole('button')).toHaveCount(0)
    })

    test('the button toggles the text and keeps aria-expanded and aria-controls', async ({ page }) => {
      const root = page.getByTestId('show-more-long')
      const button = root.getByRole('button')
      const body = root.locator('.show-more__body')
      const clamped = (await body.boundingBox())!.height
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      const controls = await button.getAttribute('aria-controls')
      expect(await body.getAttribute('id')).toBe(controls)
      await button.click()
      await expect(button).toHaveText('Show less')
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      expect((await body.boundingBox())!.height).toBeGreaterThan(clamped)
      await button.click()
      await expect(button).toHaveText('Show more')
      expect((await body.boundingBox())!.height).toBe(clamped)
    })

    test('the button goes away when the text is made to fit, and returns when it is cut again', async ({ page }) => {
      const root = page.getByTestId('show-more-long')
      await page.getByTestId('show-more').evaluate((el) => (el.style.width = '1200px'))
      await expect(root.getByRole('button')).toHaveCount(0)
      await page.getByTestId('show-more').evaluate((el) => (el.style.width = '300px'))
      await expect(root.getByRole('button')).toHaveCount(1)
    })
  })
})
