import { test, expect, type Locator, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, loadSelfHostedFonts } from './utils/test-helpers'

// Icon `spin`, Skeleton and Button `loading` (#672); Field linking its label, hint and error to the
// control inside it (#661). Page: src/test-pages/LoadingAndFieldLinkingTestPage.tsx
// (?example=loading-and-field-linking). Screenshots are taken with reduced motion, so the spinner
// and the sweep sit still; the motion tests turn it off.

async function open(page: Page) {
  await page.setViewportSize({ width: 800, height: 1500 })
  await page.goto('/?example=loading-and-field-linking')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await assertFontsLoaded(page)
}

const width = async (locator: Locator) => (await locator.boundingBox())!.width

test.describe('loading states and field linking', () => {
  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })
    test.beforeEach(async ({ page }) => open(page))

    for (const section of ['icon-spin', 'skeleton', 'button-loading', 'field-linking']) {
      test(`${section} matches the snapshot in both canvases`, async ({ page }) => {
        const target = page.getByTestId(section)
        await expect(target).toHaveScreenshot(`loading-${section}-light.png`)
        await applyDarkCanvasMode(page)
        await expect(target).toHaveScreenshot(`loading-${section}-dark.png`)
      })
    }

    test('nothing turns or sweeps', async ({ page }) => {
      await expect(page.getByTestId('spin-24')).toHaveCSS('animation-name', 'none')
      expect(await page.getByTestId('skeleton-line').evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('none')
    })
  })

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' })
    test.beforeEach(async ({ page }) => open(page))

    test('the spinner turns and the skeleton sweeps; an icon without `spin` is still', async ({ page }) => {
      await expect(page.getByTestId('spin-24')).toHaveCSS('animation-name', 'icon-spin')
      await expect(page.getByTestId('spin-24')).toHaveCSS('animation-iteration-count', 'infinite')
      await expect(page.getByTestId('spin-off')).toHaveCSS('animation-name', 'none')
      expect(await page.getByTestId('skeleton-line').evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('skeleton-sweep')
      // The sweep is a slow one, and the easing is not a bounce.
      const timing = await page.getByTestId('skeleton-line').evaluate((el) => {
        const cs = getComputedStyle(el, '::after')
        return { duration: cs.animationDuration, easing: cs.animationTimingFunction }
      })
      expect(timing.duration).toBe('1.8s')
      expect(timing.easing).toBe('ease-in-out')
      // The spinner really turns: its transform changes between two frames.
      const first = await page.getByTestId('spin-24').evaluate((el) => getComputedStyle(el).transform)
      await page.waitForTimeout(250)
      const second = await page.getByTestId('spin-24').evaluate((el) => getComputedStyle(el).transform)
      expect(second).not.toBe(first)
    })
  })

  test.describe('Skeleton', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('is hidden from assistive technology and takes its size from the props', async ({ page }) => {
      await expect(page.getByTestId('skeleton-circle')).toHaveAttribute('aria-hidden', 'true')
      const circle = await page.getByTestId('skeleton-circle').boundingBox()
      expect(circle).toMatchObject({ width: 48, height: 48 })
      await expect(page.getByTestId('skeleton-circle')).toHaveCSS('border-radius', '50%')
      const ratio = await page.getByTestId('skeleton-ratio').boundingBox()
      expect(ratio!.width).toBe(160)
      expect(Math.abs(ratio!.height - 90)).toBeLessThan(0.5)
      const square = await page.getByTestId('skeleton-square').boundingBox()
      expect(square).toMatchObject({ width: 96, height: 96 })
    })
  })

  test.describe('Button loading', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('keeps the width of the idle button, in every variant and size', async ({ page }) => {
      const pairs = [
        ...(['primary', 'accent', 'secondary', 'ghost', 'danger', 'link'] as const).map((v) => [`loading-${v}`, `idle-${v}`]),
        ['loading-sm', 'idle-sm'],
        ['loading-icon', 'idle-icon'],
        ['loading-with-icon', 'idle-with-icon'],
      ]
      for (const [loading, idle] of pairs) {
        expect(await width(page.getByTestId(loading)), loading).toBe(await width(page.getByTestId(idle)))
      }
    })

    test('is busy and aria-disabled, and still named by its label', async ({ page }) => {
      const button = page.getByTestId('loading-primary')
      await expect(button).toHaveAttribute('aria-busy', 'true')
      await expect(button).toHaveAttribute('aria-disabled', 'true')
      await expect(button).not.toHaveAttribute('disabled', /.*/)
      await expect(page.getByRole('button', { name: 'primary' }).first()).toBeVisible()
      await expect(page.getByTestId('idle-primary')).not.toHaveAttribute('aria-busy', /.*/)
    })

    test('does not take a click, from the pointer or the keyboard, and keeps focus', async ({ page }) => {
      const button = page.getByTestId('loading-click')
      await button.focus()
      await expect(button).toBeFocused()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Space')
      await expect(page.getByTestId('log')).toHaveText('')
      await expect(button).toBeFocused()
      // A pointer click lands on whatever is under the button (it takes no pointer events).
      await button.click({ force: true })
      await expect(page.getByTestId('log')).toHaveText('')
    })

    test('a loading link has no href to follow and does not navigate', async ({ page }) => {
      const link = page.getByTestId('link-loading')
      await expect(link).not.toHaveAttribute('href', /.*/)
      await expect(link).toHaveAttribute('role', 'link')
      await expect(link).toHaveAttribute('aria-busy', 'true')
      await expect(link).toHaveAttribute('aria-disabled', 'true')
      await expect(link).toHaveAttribute('tabindex', '-1')
      await link.click({ force: true })
      await expect(page).not.toHaveURL(/#go/)
      await expect(page.getByTestId('log')).toHaveText('')
      // The idle link is still a link.
      await expect(page.getByTestId('link-idle')).toHaveAttribute('href', '#go')
    })

    test('turns loading on from a click and off again', async ({ page }) => {
      const save = page.getByTestId('save')
      await expect(save).not.toHaveAttribute('aria-busy', /.*/)
      await save.click()
      await expect(save).toHaveAttribute('aria-busy', 'true')
      await save.click({ force: true })
      await expect(page.getByTestId('log')).toHaveText(/^save\s*$/)
      await page.getByTestId('save-done').click()
      await expect(save).not.toHaveAttribute('aria-busy', /.*/)
      await save.click()
      await expect(page.getByTestId('log')).toHaveText(/save save/)
    })
  })

  test.describe('Field linking', () => {
    test.beforeEach(async ({ page }) => open(page))

    test('the input is labelled, described by the hint and the error, and invalid', async ({ page }) => {
      const input = page.getByRole('textbox', { name: 'Name', exact: true })
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      await expect(input).toHaveAttribute('aria-required', 'true')
      await expect(input).toHaveAccessibleDescription('40 characters Required')
    })

    test('the label does not carry the hint', async ({ page }) => {
      await expect(page.getByTestId('field-text').locator('label')).toHaveText('Name*')
      await expect(page.getByTestId('field-text').locator('label')).not.toContainText('40 characters')
    })

    test('TextArea and NumberInput pick it up', async ({ page }) => {
      const area = page.getByRole('textbox', { name: 'Description' })
      await expect(area).toHaveAccessibleDescription('optional')
      await expect(area).not.toHaveAttribute('aria-invalid', /.*/)
      const number = page.getByRole('spinbutton', { name: 'Retries' })
      await expect(number).toHaveAccessibleDescription('Must be 0 or more')
      await expect(number).toHaveAttribute('aria-invalid', 'true')
    })

    test('a Select trigger is labelled, described and invalid', async ({ page }) => {
      const field = page.getByTestId('field-select')
      const trigger = field.locator('.select__trigger')
      const id = await trigger.getAttribute('id')
      expect(id).toBeTruthy()
      await expect(field.locator('label')).toHaveAttribute('for', id!)
      await expect(trigger).toHaveAccessibleDescription('pick one Choose a verdict')
      await expect(trigger).toHaveAttribute('role', 'combobox')
      await expect(trigger).toHaveAttribute('aria-invalid', 'true')
    })

    test('the error is a polite live region', async ({ page }) => {
      await expect(page.getByTestId('field-text').locator('.field__error')).toHaveAttribute('aria-live', 'polite')
    })

    test('clicking the label focuses the control', async ({ page }) => {
      await page.getByTestId('field-text').locator('label').click()
      await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused()
    })
  })
})
