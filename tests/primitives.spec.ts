import { test, expect, type Page } from '@playwright/test'
import { loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode, expectFocusRing, freezeAnimations } from './utils/test-helpers'

test.describe('integration: Primitive Components', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the primitives test page which renders actual React components
    await page.goto('/?example=primitives')
    await page.waitForLoadState('networkidle')

    // Load self-hosted fonts from /fonts directory instead of Google Fonts CDN
    await loadSelfHostedFonts(page)

    // Verify fonts are loaded
    await assertFontsLoaded(page)
  })

  test('Icon component renders correctly', async ({ page }) => {
    // Verify icons are rendered
    const iconElements = page.locator('svg')
    const count = await iconElements.count()
    expect(count).toBeGreaterThan(0)
  })

  test('Button component - primary variant', async ({ page }) => {
    // Find primary button by content
    const primaryButton = page.locator('button:has-text("Primary")').first()
    await expect(primaryButton).toBeVisible()

    // Check it has the correct styling
    const computedStyle = await primaryButton.evaluate((el) => {
      return window.getComputedStyle(el)
    })
    expect(computedStyle.backgroundColor).toBeTruthy()
  })

  test('Button component - all variants', async ({ page }) => {
    // Verify all button variants are rendered
    const primaryBtn = page.locator('button:has-text("Primary")').first()
    const secondaryBtn = page.locator('button:has-text("Secondary")').first()
    const ghostBtn = page.locator('button:has-text("Ghost")').first()
    const dangerBtn = page.locator('button:has-text("Danger")').first()

    await expect(primaryBtn).toBeVisible()
    await expect(secondaryBtn).toBeVisible()
    await expect(ghostBtn).toBeVisible()
    await expect(dangerBtn).toBeVisible()
  })

  test('Button component - hover state', async ({ page }) => {
    const primaryButton = page.locator('button:has-text("Primary")').first()
    await primaryButton.hover()

    const bgColor = await primaryButton.evaluate((el) => {
      return window.getComputedStyle(el).backgroundColor
    })
    expect(bgColor).toBeTruthy()
  })

  test('Button component - disabled state', async ({ page }) => {
    const disabledButton = page.locator('button:has-text("Disabled")').first()
    await expect(disabledButton).toBeDisabled()

    const isDisabled = await disabledButton.evaluate((el) => {
      return (el as HTMLButtonElement).disabled
    })
    expect(isDisabled).toBe(true)
  })

  test('Chip component - semantic color variants', async ({ page }) => {
    // Verify all chip variants are rendered
    const chips = page.locator('span').filter({ hasText: /^(cyan|amber|violet|emerald|rose|gray)$/ })
    const count = await chips.count()
    expect(count).toBeGreaterThanOrEqual(6)
  })

  test('Chip component - forms', async ({ page }) => {
    // Verify all chip forms are rendered
    const chipForms = page.locator('[class*="chip--"]')
    const count = await chipForms.count()
    expect(count).toBeGreaterThan(0)

    // Verify inferred form exists
    const inferredChips = chipForms.filter({ hasText: 'inferred' })
    const inferredCount = await inferredChips.count()
    expect(inferredCount).toBeGreaterThan(0)
  })

  test('Badge component - status dots', async ({ page }) => {
    // Verify badges are rendered
    const badges = page.locator('[class*="badge"]')
    const count = await badges.count()
    expect(count).toBeGreaterThan(0)
  })

  test('TextInput component - default, focus, error states', async ({ page }) => {
    // Verify all input variants exist
    const inputs = page.locator('input[type="text"]')
    const count = await inputs.count()
    expect(count).toBeGreaterThan(0)

    // Test focus state
    const firstInput = inputs.first()
    await firstInput.focus()
    await expectFocusRing(firstInput)
  })

  test('TextArea component - default, focus, error states', async ({ page }) => {
    // Verify textareas exist
    const textareas = page.locator('textarea')
    const count = await textareas.count()
    expect(count).toBeGreaterThan(0)

    // Verify content is rendered
    const firstTextarea = textareas.first()
    const textContent = await firstTextarea.inputValue()
    expect(textContent).toBeTruthy()
  })

  test('NumberInput component - default, focus, error states', async ({ page }) => {
    // Verify number inputs exist
    const numberInputs = page.locator('input[type="number"]')
    const count = await numberInputs.count()
    expect(count).toBeGreaterThan(0)

    // Verify values
    const firstInput = numberInputs.first()
    const value = await firstInput.inputValue()
    expect(value).toMatch(/^\d+$/)
  })

  test('Select component - default, focus, error states', async ({ page }) => {
    // Custom Select renders its trigger as a button inside .select wrappers.
    const triggers = page.locator('.select .select__trigger')
    const count = await triggers.count()
    expect(count).toBeGreaterThan(0)

    // First demo Select has defaultValue="2" and should show "Option 2" in trigger.
    const firstTrigger = triggers.first()
    const triggerText = await firstTrigger.textContent()
    expect(triggerText).toContain('Option 2')

    // Focus on the trigger draws the focus ring.
    await firstTrigger.focus()
    await expectFocusRing(firstTrigger)
  })

  test('TriState checkbox component - checked, unchecked, indeterminate states', async ({ page }) => {
    // Verify checkboxes exist
    const checkboxes = page.locator('input[type="checkbox"]')
    const count = await checkboxes.count()
    expect(count).toBeGreaterThan(0)
  })

  test('Field wrapper component - label, required indicator, error message', async ({ page }) => {
    // Verify field wrappers with labels exist
    const fieldLabels = page.locator('label, [class*="label"]')
    const count = await fieldLabels.count()
    expect(count).toBeGreaterThan(0)

    // Verify required indicator appears
    const requiredIndicators = page.locator('text="*"')
    const requiredCount = await requiredIndicators.count()
    expect(requiredCount).toBeGreaterThan(0)
  })

  test('TextInput component - keyboard interaction', async ({ page }) => {
    const firstInput = page.locator('input[type="text"]').first()
    await firstInput.focus()
    await firstInput.type('test input')

    const value = await firstInput.inputValue()
    expect(value).toContain('test input')
  })

  test('Button component - keyboard focus draws the focus ring', async ({ page }) => {
    const primaryButton = page.locator('button:has-text("Primary")').first()
    await primaryButton.focus()
    await expectFocusRing(primaryButton)
  })

  test('Button component - click interaction', async ({ page }) => {
    const primaryButton = page.locator('button:has-text("Primary")').first()

    await primaryButton.click()
    // Button click should be possible
    expect(await primaryButton.isVisible()).toBe(true)
  })

  test('Select component - option selection', async ({ page }) => {
    const firstSelect = page.locator('.select').first()
    const trigger = firstSelect.locator('.select__trigger')

    await trigger.click()
    // Panel should open and expose options. It renders in a portal on
    // document.body, so find it through the trigger's aria-controls.
    const panelId = await trigger.getAttribute('aria-controls')
    const option3 = page.locator(`[id="${panelId}"] [role="option"]`, { hasText: 'Option 3' })
    await option3.click()

    // Trigger label should now reflect the new selection.
    await expect(trigger).toContainText('Option 3')
  })

  test('VersionPill component renders', async ({ page }) => {
    // Verify VersionPill elements exist
    const versionPills = page.locator('[class*="version-pill"]')
    const count = await versionPills.count()
    expect(count).toBeGreaterThan(0)

    // Verify version text is present
    const pillText = await versionPills.first().textContent()
    expect(pillText).toMatch(/v\d+/i)
  })

  test('VersionPill component visual snapshot', async ({ page }) => {
    const versionPill = page.locator('[class*="version-pill"]').first()
    await expect(versionPill).toHaveScreenshot('version-pill.png')
  })

  test('Chip component - forms visual snapshot', async ({ page }) => {
    // Find the "Chip Component · Forms" section and take a snapshot
    const formSection = page.locator('section:has-text("Chip Component · Forms") div').last()
    await expect(formSection).toHaveScreenshot('chip-forms.png')
  })

  test('Chip component - pressable form takes the focus ring and blocks a press when disabled', async ({ page }) => {
    const row = page.getByTestId('chip-pressable')
    const ocean = row.getByTestId('chip-press-ocean')

    // onClick makes a button; without it the chip is still a span.
    expect(await ocean.evaluate((el) => el.tagName)).toBe('BUTTON')
    await expect(ocean).toHaveAttribute('type', 'button')
    expect(await row.getByTestId('chip-static-accent').evaluate((el) => el.tagName)).toBe('SPAN')

    // A press calls onClick.
    await ocean.click()
    await expect(row.getByTestId('chip-pressed')).toHaveText('ocean')

    // Keyboard focus draws the --focus-ring token.
    // (The click focused it; Tab away and Shift+Tab back so the browser's focus-visible heuristic
    // sees the keyboard.)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expectFocusRing(ocean)

    // Hover lifts the fill one neutral step.
    const fill = (loc: typeof ocean) => loc.evaluate((el) => getComputedStyle(el).backgroundImage)
    await page.mouse.move(0, 0)
    expect(await fill(ocean)).toBe('none')
    await ocean.hover()
    expect(await fill(ocean)).toContain('linear-gradient')

    // Accent is an amber border on the accent chip only.
    const border = (loc: typeof ocean) => loc.evaluate((el) => getComputedStyle(el).borderTopColor)
    const amber = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.cssText = 'position:absolute;visibility:hidden;color:rgb(var(--accent-primary))'
      document.body.appendChild(probe)
      const c = getComputedStyle(probe).color
      probe.remove()
      return c
    })
    expect(await border(row.getByTestId('chip-press-accent'))).toBe(amber)
    expect(await border(row.getByTestId('chip-static-accent'))).toBe(amber)
    expect(await border(ocean)).not.toBe(amber)

    // Disabled: the button is disabled, takes no click and is not lifted by hover.
    const disabled = row.getByTestId('chip-press-disabled')
    await expect(disabled).toBeDisabled()
    await disabled.click({ force: true })
    await expect(row.getByTestId('chip-pressed')).toHaveText('ocean')
    await expect(disabled).toHaveCSS('cursor', 'not-allowed')
    await expect(disabled).toHaveCSS('opacity', '0.5')
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`Chip component - pressable form visual snapshot, ${theme} canvas`, async ({ page }) => {
      if (theme === 'dark') await applyDarkCanvasMode(page)
      await freezeAnimations(page)
      const row = page.getByTestId('chip-pressable')
      await page.mouse.move(0, 0)
      await expect(row).toHaveScreenshot(`chip-pressable-${theme}.png`)

      await row.getByTestId('chip-press-ocean').hover()
      await expect(row).toHaveScreenshot(`chip-pressable-hover-${theme}.png`)

      // Keyboard focus on the accent chip: Tab from the page start lands on the first chip, then the next.
      await page.mouse.move(0, 0)
      await page.getByTestId('chip-press-ocean').focus()
      await page.keyboard.press('Tab')
      await expectFocusRing(row.getByTestId('chip-press-accent'))
      await expect(row).toHaveScreenshot(`chip-pressable-focus-${theme}.png`)
    })
  }

  test('Chip component - inferred form ignores variant', async ({ page }) => {
    // Verify that inferred form renders with fixed styling regardless of variant
    const inferredChips = page.locator('.chip--inferred')
    const count = await inferredChips.count()
    expect(count).toBeGreaterThanOrEqual(2)

    // Get computed color for both inferred chips (one without variant, one with variant)
    const chip1Color = await inferredChips.nth(0).evaluate(el => window.getComputedStyle(el).color)
    const chip1Border = await inferredChips.nth(0).evaluate(
      el => window.getComputedStyle(el).borderColor
    )

    const chip2Color = await inferredChips.nth(1).evaluate(el => window.getComputedStyle(el).color)
    const chip2Border = await inferredChips.nth(1).evaluate(
      el => window.getComputedStyle(el).borderColor
    )

    // Both should have identical styling (variant ignored)
    expect(chip1Color).toBe(chip2Color)
    expect(chip1Border).toBe(chip2Border)

    // Verify no variant-specific classes are applied to inferred chips
    const inferredChipsWithVariant = page.locator('.chip--inferred.chip--cyan, .chip--inferred.chip--amber, .chip--inferred.chip--violet, .chip--inferred.chip--emerald, .chip--inferred.chip--rose, .chip--inferred.chip--neutral')
    const variantCount = await inferredChipsWithVariant.count()
    expect(variantCount).toBe(0)
  })

  test('SegmentedControl component renders and is interactive', async ({ page }) => {
    // Find SegmentedControl elements
    const segmentedControls = page.locator('[class*="segmented-control"]')
    const count = await segmentedControls.count()
    expect(count).toBeGreaterThan(0)

    // Verify it has options/buttons
    const options = page.locator('[class*="segmented-control"] button, [class*="segmented-control"] [role="button"]')
    const optionCount = await options.count()
    expect(optionCount).toBeGreaterThan(0)
  })

  test('SegmentedControl component visual snapshot', async ({ page }) => {
    const segmentedControl = page.locator('[class*="segmented-control"]').first()
    await expect(segmentedControl).toHaveScreenshot('segmented-control.png')
  })

  test.describe('dark canvas', () => {
    test.beforeEach(async ({ page }) => {
      await applyDarkCanvasMode(page)
      await freezeAnimations(page)
    })

    test('VersionPill dark snapshot', async ({ page }) => {
      const versionPill = page.locator('[class*="version-pill"]').first()
      await expect(versionPill).toHaveScreenshot('version-pill-dark.png')
    })

    test('Chip forms dark snapshot', async ({ page }) => {
      const formSection = page.locator('section:has-text("Chip Component · Forms") div').last()
      await expect(formSection).toHaveScreenshot('chip-forms-dark.png')
    })

    test('SegmentedControl dark snapshot', async ({ page }) => {
      const segmentedControl = page.locator('[class*="segmented-control"]').first()
      await expect(segmentedControl).toHaveScreenshot('segmented-control-dark.png')
    })
  })

  test.describe('SegmentedControl surface="shell"', () => {
    const shell = (page: Page) => page.getByTestId('segmented-control-shell')

    test('reads the shell tokens in both canvas themes', async ({ page }) => {
      const colors = async () =>
        shell(page).locator('.segmented-control').first().evaluate((el) => {
          const active = el.querySelector('.segmented-control__segment--active') as HTMLElement
          const idle = el.querySelector('.segmented-control__segment:not(.segmented-control__segment--active)') as HTMLElement
          return [getComputedStyle(el).backgroundColor, getComputedStyle(active).backgroundColor, getComputedStyle(idle).color]
        })
      const light = await colors()
      // --shell-bg-2, --shell-surface, --shell-fg-2
      expect(light).toEqual(['rgb(19, 32, 58)', 'rgb(27, 41, 73)', 'rgb(166, 177, 189)'])
      await applyDarkCanvasMode(page)
      expect(await colors()).toEqual(light)
    })

    for (const theme of ['light', 'dark'] as const) {
      test(`states, ${theme} canvas`, async ({ page }) => {
        if (theme === 'dark') await applyDarkCanvasMode(page)
        await freezeAnimations(page)
        await expect(shell(page)).toHaveScreenshot(`segmented-control-shell-${theme}.png`)

        const group = shell(page).getByRole('radiogroup', { name: 'Shell scope' })
        await group.getByRole('radio', { name: 'Active' }).hover()
        await expect(shell(page)).toHaveScreenshot(`segmented-control-shell-hover-${theme}.png`)

        // Keyboard focus lands on the checked segment and shows the focus ring.
        await page.mouse.move(0, 0)
        await group.getByRole('radio', { name: 'All' }).focus()
        await expect(group.getByRole('radio', { name: 'All' })).toBeFocused()
        await expect(shell(page)).toHaveScreenshot(`segmented-control-shell-focus-${theme}.png`)
      })
    }

    test('arrow keys skip a disabled segment; a disabled control does not change', async ({ page }) => {
      const group = shell(page).getByRole('radiogroup', { name: 'Shell scope' })
      await group.getByRole('radio', { name: 'All' }).focus()
      await page.keyboard.press('ArrowRight')
      await expect(group.getByRole('radio', { name: 'Active' })).toHaveAttribute('aria-checked', 'true')
      await page.keyboard.press('ArrowRight')
      await expect(group.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true')
      const disabled = shell(page).getByRole('radiogroup', { name: 'Shell disabled' })
      await expect(disabled.getByRole('radio', { name: 'Active' })).toBeDisabled()
    })
  })

  test('SegmentedControl component - ARIA accessibility attributes', async ({ page }) => {
    const segmentedControl = page.locator('[class*="segmented-control"]').first()

    // Verify the container has role="radiogroup"
    const role = await segmentedControl.getAttribute('role')
    expect(role).toBe('radiogroup')

    // Verify each button has role="radio" and aria-checked attribute
    const buttons = segmentedControl.locator('button')
    const buttonCount = await buttons.count()
    expect(buttonCount).toBeGreaterThan(0)

    for (let i = 0; i < buttonCount; i++) {
      const button = buttons.nth(i)
      const buttonRole = await button.getAttribute('role')
      const ariaChecked = await button.getAttribute('aria-checked')

      expect(buttonRole).toBe('radio')
      expect(ariaChecked).toMatch(/^(true|false)$/)
    }

    // Verify that exactly one button has aria-checked="true"
    const checkedButtons = segmentedControl.locator('button[aria-checked="true"]')
    const checkedCount = await checkedButtons.count()
    expect(checkedCount).toBe(1)
  })
})
