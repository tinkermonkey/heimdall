import { test, expect, type Page } from '@playwright/test'
import { applyDarkCanvasMode, assertFontsLoaded, expectFocusRing, freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// RadioGroup and Radio (#662): native radio inputs in a fieldset. The browser does the keyboard work
// (Tab enters at the selected option, the arrow keys move and select), so the keyboard tests press real
// keys. States are screenshotted on the light and the dark canvas.

test.describe('RadioGroup and Radio', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=radio-group')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
    await freezeAnimations(page)
  })

  const bothCanvases = async (page: Page, selector: string, name: string) => {
    const target = page.locator(selector)
    await expect(target).toHaveScreenshot(`${name}-light.png`, { maxDiffPixelRatio: 0.01 })
    await applyDarkCanvasMode(page)
    await expect(target).toHaveScreenshot(`${name}-dark.png`, { maxDiffPixelRatio: 0.01 })
  }

  test('states: selected, disabled and error match the snapshot in both canvases', async ({ page }) => {
    await bothCanvases(page, '#radio-states', 'radio-states')
  })

  test('horizontal group matches the snapshot in both canvases', async ({ page }) => {
    await bothCanvases(page, '#radio-horizontal', 'radio-horizontal')
  })

  test('card variant matches the snapshot in both canvases', async ({ page }) => {
    await bothCanvases(page, '#radio-card', 'radio-card')
  })

  test('focus ring: Tab onto the selected option draws it, in both canvases', async ({ page }) => {
    await page.keyboard.press('Tab')
    await expectFocusRing(page.getByTestId('rg-plan'))
    await bothCanvases(page, '#radio-states', 'radio-focus')
  })

  test('keys: Tab enters at the selected option; arrows move and select, skipping a disabled one', async ({ page }) => {
    const value = page.getByTestId('rg-policy-value')
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('rg-plan')).toBeFocused()
    await expect(value).toHaveText('policy: plan')

    // plan -> (ask is disabled) -> wraps to model
    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('rg-model')).toBeFocused()
    await expect(page.getByTestId('rg-model')).toBeChecked()
    await expect(value).toHaveText('policy: model')

    await page.keyboard.press('ArrowRight')
    await expect(page.getByTestId('rg-plan')).toBeChecked()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByTestId('rg-model')).toBeChecked()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByTestId('rg-plan')).toBeChecked()
    await expect(value).toHaveText('policy: plan')

    // One tab stop: Tab leaves the group, and Shift+Tab comes back to the selected option.
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('rg-policy').locator('input:focus')).toHaveCount(0)
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByTestId('rg-plan')).toBeFocused()
  })

  test('keys: with nothing selected Tab enters at the first option, and an arrow selects', async ({ page }) => {
    // The Density group is the tab stop before the unselected group: Tab goes on into it.
    await page.getByTestId('rg-density').locator('input:checked').focus()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('rg-a')).toBeFocused()
    await expect(page.getByTestId('rg-a')).not.toBeChecked()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('rg-b')).toBeChecked()
    await expect(page.getByTestId('rg-picked')).toHaveText('picked: b')
    await page.keyboard.press('Space')
    await expect(page.getByTestId('rg-b')).toBeChecked()
  })

  test('keys: with nothing selected Shift+Tab enters at the last option', async ({ page }) => {
    // The selected card is the tab stop after the unselected group: Shift+Tab comes back into it.
    await page.getByTestId('rg-c1').focus()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByTestId('rg-c')).toBeFocused()
    await expect(page.getByTestId('rg-c')).not.toBeChecked()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByTestId('rg-b')).toBeChecked()
  })

  test('an ancestor fieldset that is disabled dims the legend, the label and the card like the disabled prop', async ({ page }) => {
    const look = (testId: string) =>
      page.getByTestId(testId).evaluate((input) => {
        const label = input.closest('label') as HTMLElement
        const text = label.querySelector('.radio__label') as HTMLElement
        const legend = input.closest('fieldset')!.querySelector('legend') as HTMLElement
        const style = (el: Element) => getComputedStyle(el)
        return {
          // `:disabled`, not the `disabled` property: the fieldset disables the input without its attribute.
          disabled: input.matches(':disabled'),
          cursor: style(label).cursor,
          legendColor: style(legend).color,
          labelColor: style(text).color,
          cardBackground: style(label).backgroundColor,
          inputOpacity: style(input).opacity,
        }
      })
    const enabled = () =>
      page.getByTestId('rg-c1').evaluate((input) => {
        const label = input.closest('label') as HTMLElement
        return {
          legendColor: getComputedStyle(input.closest('fieldset')!.querySelector('legend')!).color,
          labelColor: getComputedStyle(label.querySelector('.radio__label')!).color,
          cardBackground: getComputedStyle(label).backgroundColor,
        }
      })

    // On the dark canvas the card and the canvas differ, so the card's drop to the canvas background shows too.
    for (const dark of [false, true]) {
      if (dark) await applyDarkCanvasMode(page)
      const reference = await enabled()
      for (const [fieldset, prop] of [['rg-fs-plain-a', 'rg-prop-plain-a'], ['rg-fs-card-a', 'rg-prop-card-a']]) {
        const byFieldset = await look(fieldset)
        expect(byFieldset.disabled).toBe(true)
        expect(byFieldset).toEqual(await look(prop))
        expect(byFieldset.cursor).toBe('not-allowed')
        expect(byFieldset.labelColor).not.toBe(reference.labelColor)
        expect(byFieldset.legendColor).not.toBe(reference.legendColor)
      }
      if (dark) expect((await look('rg-fs-card-a')).cardBackground).not.toBe(reference.cardBackground)
    }
  })

  test('onValueChange: a click on the label text selects, and a disabled option does not', async ({ page }) => {
    await page.getByText('Keep the model\'s version').click()
    await expect(page.getByTestId('rg-policy-value')).toHaveText('policy: model')
    await page.getByText('Ask each time').click({ force: true })
    await expect(page.getByTestId('rg-ask')).not.toBeChecked()
    await expect(page.getByTestId('rg-policy-value')).toHaveText('policy: model')
    await expect(page.getByTestId('rg-ask')).toBeDisabled()
  })

  test('the options share one name, so a plain form submits the choice', async ({ page }) => {
    const names = await page.getByTestId('rg-density').locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).name))
    expect(names).toEqual(['density', 'density', 'density'])
    await page.getByTestId('rg-c').check()
    const entries = await page.getByTestId('rg-form').evaluate((form) => [...new FormData(form as HTMLFormElement).values()])
    expect(entries).toEqual(['c'])
  })

  test('disabled group: every option is disabled', async ({ page }) => {
    const group = page.locator('#radio-states fieldset[disabled]')
    await expect(group).toHaveCount(1)
    for (const input of await group.locator('input').all()) await expect(input).toBeDisabled()
    await expect(group.getByLabel('Option B')).toBeChecked()
  })

  test('error: the group is invalid and its message is linked', async ({ page }) => {
    const group = page.getByTestId('rg-error')
    await expect(group).toHaveAttribute('role', 'radiogroup')
    await expect(group).toHaveAttribute('aria-invalid', 'true')
    const id = await group.getAttribute('aria-describedby')
    await expect(page.locator(`[id="${id}"]`)).toHaveText('Choose one before landing.')
    const border = await group.locator('input').first().evaluate((el) => getComputedStyle(el).borderTopColor)
    expect(border).toBe('rgb(244, 63, 94)')
  })

  test('card: a click anywhere in the card selects it and gives it the amber border', async ({ page }) => {
    await expect(page.getByTestId('rg-c1')).toBeChecked()
    await page.getByText('A form of life considered as an entity').click()
    await expect(page.getByTestId('rg-c2')).toBeChecked()
    await expect(page.getByTestId('rg-c1')).not.toBeChecked()
    const border = await page.locator('.radio--on').filter({ has: page.getByTestId('rg-c2') }).evaluate((el) => getComputedStyle(el).borderTopColor)
    expect(border).toBe('rgb(251, 191, 36)')
    await page.getByText('Not available for this class.').click({ force: true })
    await expect(page.getByTestId('rg-c3')).not.toBeChecked()
  })

  test('each option names itself and its description for assistive tech', async ({ page }) => {
    await expect(page.getByRole('radio', { name: 'Take the plan\'s version' })).toHaveAccessibleDescription('The model is overwritten on landing.')
    await expect(page.getByRole('radiogroup', { name: 'When a change conflicts' })).toBeVisible()
  })
})
