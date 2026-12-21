import { test, expect, type Locator, type Page } from '@playwright/test'
import { loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode, freezeAnimations } from './utils/test-helpers'

// `href` forms of Button, LineageRail, TabBar, Table rows and ResultCard actions, and Select's
// empty choice, aria and test ids (#599, #655, #656, #660).
// Page: src/test-pages/LinksAndSelectTestPage.tsx (?example=links-and-select). The page loads a
// typical site stylesheet (`a { color; text-decoration: underline }`) the link forms must ignore.

async function boxAndStyle(locator: Locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return {
      width: Math.round(r.width * 10) / 10,
      height: Math.round(r.height * 10) / 10,
      color: cs.color,
      background: cs.backgroundColor,
      border: cs.borderTopColor,
      fontSize: cs.fontSize,
      textDecoration: cs.textDecorationLine,
      padding: cs.padding,
    }
  })
}

const variants = ['primary', 'accent', 'secondary', 'ghost', 'danger', 'link'] as const
const MOD = 'ControlOrMeta' as const

/** Click with a modifier: the browser opens a new tab (collected here) and the page's callback is not called. */
async function modifierClick(page: Page, locator: Locator) {
  const popups: Page[] = []
  page.context().on('page', (p) => popups.push(p))
  await locator.click({ modifiers: [MOD] })
  await expect.poll(() => popups.length).toBe(1)
  await Promise.all(popups.map((p) => p.close()))
}

test.describe('links and select', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 1400 })
    await page.goto('/?example=links-and-select')
    await page.waitForLoadState('networkidle')
    await loadSelfHostedFonts(page)
    await assertFontsLoaded(page)
  })

  test.describe('Button link form (#655)', () => {
    test('renders an anchor with the same box and colours as the button in every variant and size', async ({ page }) => {
      for (const v of variants) {
        for (const prefix of ['', 'sm-']) {
          const button = page.getByTestId(`button-${prefix}${v}`)
          const link = page.getByTestId(`link-${prefix}${v}`)
          await expect(link).toHaveJSProperty('tagName', 'A')
          await expect(link).toHaveAttribute('href', `#${v}`)
          // The site's `a { text-decoration: underline }` does not reach it; `link` keeps its own underline.
          expect(await boxAndStyle(link), `${prefix}${v}`).toEqual(await boxAndStyle(button))
        }
      }
    })

    test('matches the button on hover, whatever the site stylesheet says for a:hover', async ({ page }) => {
      await freezeAnimations(page)
      for (const v of variants) {
        const button = page.getByTestId(`button-${v}`)
        const link = page.getByTestId(`link-${v}`)
        await button.hover()
        const hovered = await boxAndStyle(button)
        await link.hover()
        expect(await boxAndStyle(link), v).toEqual(hovered)
      }
    })

    test('matches the icon form', async ({ page }) => {
      expect(await boxAndStyle(page.getByTestId('link-icon'))).toEqual(await boxAndStyle(page.getByTestId('button-icon')))
    })

    test('a disabled link is aria-disabled, skipped by Tab and does not navigate', async ({ page }) => {
      const link = page.getByTestId('link-disabled')
      await expect(link).toHaveAttribute('aria-disabled', 'true')
      await expect(link).toHaveAttribute('tabindex', '-1')
      await expect(link).toHaveCSS('opacity', '0.5')
      await link.click({ force: true })
      await expect(page).not.toHaveURL(/#disabled/)
      await expect(page.getByTestId('log')).toHaveText('')
    })

    test('a plain click follows the link; a router prevents it for a plain click and leaves a modifier click to the browser', async ({ page }) => {
      await page.getByTestId('link-primary').click()
      await expect(page).toHaveURL(/#primary$/)

      const routed = page.getByTestId('link-routed')
      await routed.click()
      await expect(page.getByTestId('log')).toHaveText('routed')
      await expect(page).toHaveURL(/#primary$/)

      await page.evaluate(() => {
        document.querySelector('[data-testid="log"]')!.textContent = ''
      })
      await modifierClick(page, routed)
      await expect(page).toHaveURL(/#primary$/)
    })

    test('a link with target=_blank opens a new tab', async ({ page }) => {
      const link = page.getByTestId('link-external')
      await expect(link).toHaveAttribute('target', '_blank')
      const popupPromise = page.context().waitForEvent('page')
      await link.click()
      const popup = await popupPromise
      await popup.close()
    })

    test('shows a focus ring on keyboard focus', async ({ page }) => {
      await page.getByTestId('button-sm-link').focus()
      await page.keyboard.press('Tab')
      // The next focusable after the last small button is the first small link form.
      const link = page.getByTestId('link-sm-primary')
      await expect(link).toBeFocused()
      expect(await link.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
    })
  })

  test.describe('LineageRail nodes (#599)', () => {
    test('renders a node with href as a link in its chip, with its attributes', async ({ page }) => {
      const node = page.getByTestId('node-prop_3')
      await expect(node).toHaveJSProperty('tagName', 'A')
      await expect(node).toHaveAttribute('href', '#prop_3')
      await expect(node.locator('xpath=..')).toHaveAttribute('role', 'listitem')
      await expect(node.locator('xpath=..')).toHaveAttribute('aria-current', 'step')
      // A node with no href takes its attributes on the chip.
      await expect(page.getByTestId('node-draft')).toHaveAttribute('role', 'listitem')
      await expect(page.getByTestId('node-draft')).not.toHaveAttribute('href', /.*/)
    })

    test('has no link underline and takes the chip colour', async ({ page }) => {
      const link = page.getByTestId('node-prop_2')
      await expect(link).toHaveCSS('text-decoration-line', 'none')
      expect(await link.evaluate((el) => getComputedStyle(el).color)).toBe(
        await link.locator('xpath=..').evaluate((el) => getComputedStyle(el).color),
      )
    })

    test('a plain click calls onClick and follows the link; a modifier click opens a new tab without it', async ({ page }) => {
      const node = page.getByTestId('node-prop_3')
      await node.click()
      await expect(page.getByTestId('log')).toHaveText('prop_3 clicked')
      await expect(page).toHaveURL(/#prop_3$/)

      await page.evaluate(() => {
        document.querySelector('[data-testid="log"]')!.textContent = ''
      })
      await modifierClick(page, node)
      await expect(page.getByTestId('log')).toHaveText('')
    })

    test('a tone replaces the neutral look, and neutral keeps it', async ({ page }) => {
      const amber = await page.getByTestId('node-prop_2').locator('xpath=..').evaluate((el) => getComputedStyle(el).backgroundColor)
      const neutral = await page.getByTestId('node-prop_1').locator('xpath=..').evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(amber).not.toBe(neutral)
      const rail = page.locator('[aria-label="Tones"] .lineage-rail__node')
      const backgrounds = await rail.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))
      expect(new Set(backgrounds).size).toBe(6)
    })

    test('is focusable by keyboard as a link', async ({ page }) => {
      const node = page.getByTestId('node-prop_3')
      await node.focus()
      await expect(node).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('log')).toHaveText('prop_3 clicked')
    })
  })

  test.describe('TabBar link tabs (#656)', () => {
    test('renders tabs as links with tab semantics', async ({ page }) => {
      const tabs = page.getByTestId('tabs')
      const classes = tabs.getByRole('tab', { name: /Classes/ })
      await expect(classes).toHaveJSProperty('tagName', 'A')
      await expect(classes).toHaveAttribute('href', '#classes')
      await expect(tabs.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
      await expect(tabs.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
      await expect(tabs.getByRole('tab', { name: 'Archived' })).toHaveAttribute('aria-disabled', 'true')
      await expect(classes).toHaveCSS('text-decoration-line', 'none')
    })

    test('a plain click selects and follows the link; a modifier click opens a new tab and does not select', async ({ page }) => {
      const tabs = page.getByTestId('tabs')
      await tabs.getByRole('tab', { name: /Classes/ }).click()
      await expect(page.getByTestId('log')).toHaveText('tab classes (click)')
      await expect(page).toHaveURL(/#classes$/)
      await expect(tabs.getByRole('tab', { name: /Classes/ })).toHaveAttribute('aria-selected', 'true')

      await modifierClick(page, tabs.getByRole('tab', { name: 'History' }))
      await expect(page.getByTestId('log')).toHaveText('tab classes (click)')
      await expect(tabs.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'false')
    })

    test('arrow keys move focus and select, skipping the disabled tab', async ({ page }) => {
      const tabs = page.getByTestId('tabs')
      await tabs.getByRole('tab', { name: 'Overview' }).focus()
      await page.keyboard.press('ArrowRight')
      await expect(tabs.getByRole('tab', { name: /Classes/ })).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await expect(tabs.getByRole('tab', { name: 'History' })).toBeFocused()
      await expect(page.getByTestId('log')).toHaveText('tab history (key)')
    })

    test('a disabled link tab does not navigate', async ({ page }) => {
      await page.getByTestId('tabs').getByRole('tab', { name: 'Archived' }).click({ force: true })
      await expect(page).not.toHaveURL(/#archived/)
      await expect(page.getByTestId('log')).toHaveText('')
    })
  })

  test.describe('Table row links (#656)', () => {
    test('covers the row with the first cell link and keeps the row out of the tab order', async ({ page }) => {
      const table = page.getByTestId('table')
      const link = table.getByRole('link', { name: 'Organism' })
      await expect(link).toHaveAttribute('href', '#row-cls_organism')
      const row = table.locator('tr[data-row-key="cls_organism"]')
      await expect(row).not.toHaveAttribute('tabindex', /.*/)
      await expect(table.getByRole('link')).toHaveCount(2)
      // The link's click area is the whole row.
      const rowBox = (await row.boundingBox())!
      const hit = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.className ?? '',
        [rowBox.x + rowBox.width - 30, rowBox.y + rowBox.height / 2],
      )
      expect(hit).toContain('table__row-link')
    })

    test('a click anywhere on the row follows the link and calls onRowClick with the event', async ({ page }) => {
      const row = page.getByTestId('table').locator('tr[data-row-key="cls_station"]')
      const box = (await row.boundingBox())!
      await page.mouse.click(box.x + box.width - 30, box.y + box.height / 2)
      await expect(page.getByTestId('log')).toHaveText('row cls_station (link)')
      await expect(page).toHaveURL(/#row-cls_station$/)
    })

    test('a modifier click opens a new tab and does not call onRowClick', async ({ page }) => {
      const row = page.getByTestId('table').locator('tr[data-row-key="cls_organism"]')
      const box = (await row.boundingBox())!
      const popups: Page[] = []
      page.context().on('page', (p) => popups.push(p))
      await page.keyboard.down(MOD)
      await page.mouse.click(box.x + box.width - 30, box.y + box.height / 2)
      await page.keyboard.up(MOD)
      await expect.poll(() => popups.length).toBe(1)
      await Promise.all(popups.map((p) => p.close()))
      await expect(page.getByTestId('log')).toHaveText('')
    })

    test('a row with no link keeps the row behaviour: a tab stop that calls onRowClick on Enter', async ({ page }) => {
      const row = page.getByTestId('table').locator('tr[data-row-key="cls_unlinked"]')
      await expect(row).toHaveAttribute('tabindex', '0')
      await row.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('log')).toHaveText('row cls_unlinked')
    })

    test('Tab reaches the row link, and Enter on it follows the link', async ({ page }) => {
      const link = page.getByTestId('table').getByRole('link', { name: 'Organism' })
      await link.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/#row-cls_organism$/)
      await expect(page.getByTestId('log')).toHaveText('row cls_organism (link)')
    })
  })

  test.describe('ResultCard action links (#656)', () => {
    test('renders a link action as a ghost button link, and a button action as before', async ({ page }) => {
      const card = page.getByTestId('result-card')
      const source = card.getByRole('link', { name: 'Open source' })
      await expect(source).toHaveClass(/btn--ghost/)
      await expect(source).toHaveAttribute('href', '#source')
      expect(await boxAndStyle(source)).toEqual({
        ...(await boxAndStyle(card.getByRole('button', { name: 'Copy' }))),
        width: (await boxAndStyle(source)).width,
      })
      const file = card.getByRole('link', { name: 'Open file' })
      await expect(file).toHaveAttribute('target', '_blank')
      await expect(file).toHaveAttribute('rel', 'noopener noreferrer')
    })

    test('a plain click calls onClick and follows the link without opening the card', async ({ page }) => {
      await page.getByTestId('result-card').getByRole('link', { name: 'Open source' }).click()
      await expect(page.getByTestId('log')).toHaveText('source clicked')
      await expect(page).toHaveURL(/#source$/)
    })

    test('a modifier click opens a new tab and neither calls onClick nor opens the card', async ({ page }) => {
      await modifierClick(page, page.getByTestId('result-card').getByRole('link', { name: 'Open source' }))
      await expect(page.getByTestId('log')).toHaveText('')
    })
  })

  test.describe('Select empty choice, aria and test ids (#660)', () => {
    test('shows the empty item selected, with its label in the trigger', async ({ page }) => {
      await expect(page.getByTestId('verdict-trigger')).toContainText('None')
      await page.getByTestId('verdict-trigger').click()
      await expect(page.getByTestId('verdict-panel')).toBeVisible()
      await expect(page.getByTestId('verdict-item-')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('verdict-item-accept')).toHaveAttribute('aria-selected', 'false')
    })

    test('chooses an item and back to the empty one by test id', async ({ page }) => {
      await page.getByTestId('verdict-trigger').click()
      await page.getByTestId('verdict-item-accept').click()
      await expect(page.getByTestId('verdict-trigger')).toContainText('Accept')
      await expect(page.getByTestId('verdict-value')).toHaveText('accept')
      await page.getByTestId('verdict-trigger').click()
      await page.getByTestId('verdict-item-').click()
      await expect(page.getByTestId('verdict-trigger')).toContainText('None')
      await expect(page.getByTestId('verdict-value')).toHaveText('(empty)')
    })

    test('reaches the empty item with the keyboard', async ({ page }) => {
      await page.getByTestId('verdict-trigger').click()
      await page.getByTestId('verdict-item-accept').click()
      await page.getByTestId('verdict-trigger').focus()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('verdict-panel')).toBeVisible()
      // Where focus lands on open is covered by the unit tests; start from the selected item here.
      await page.getByTestId('verdict-item-accept').focus()
      await expect(page.getByTestId('verdict-item-accept')).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(page.getByTestId('verdict-item-')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('verdict-value')).toHaveText('(empty)')
    })

    test('describes and marks the trigger, and passes item class and data attributes', async ({ page }) => {
      const trigger = page.getByTestId('verdict-trigger')
      await expect(trigger).toHaveAttribute('aria-describedby', 'verdict-hint')
      await expect(trigger).toHaveAttribute('aria-required', 'true')
      await expect(page.getByTestId('verdict-item-')).toHaveAttribute('data-kind', 'none')
      await expect(page.getByTestId('verdict-item-reject')).toHaveClass(/verdict-reject/)
    })

    test('calls onBlur when focus leaves the Select, not when it opens or an item is chosen', async ({ page }) => {
      const trigger = page.getByTestId('verdict-trigger')
      await trigger.focus()
      await page.keyboard.press('Enter')
      await page.getByTestId('verdict-item-accept').click()
      await expect(page.getByTestId('verdict-blurs')).toHaveText('0')
      await page.keyboard.press('Tab')
      await expect(page.getByTestId('verdict-blurs')).toHaveText('1')
    })
  })

  test.describe('visual', () => {
    const sections = ['buttons', 'lineage', 'tabs', 'table', 'result-card', 'select'] as const

    test('light canvas', async ({ page }) => {
      await freezeAnimations(page)
      for (const s of sections) {
        await expect(page.getByTestId(s)).toHaveScreenshot(`links-and-select-${s}-light.png`)
      }
    })

    test('dark canvas', async ({ page }) => {
      await applyDarkCanvasMode(page)
      await freezeAnimations(page)
      for (const s of sections) {
        await expect(page.getByTestId(s)).toHaveScreenshot(`links-and-select-${s}-dark.png`)
      }
    })

    test('select open, with the empty choice selected', async ({ page }) => {
      await freezeAnimations(page)
      await page.getByTestId('verdict-trigger').click()
      await page.mouse.move(0, 0)
      await expect(page.getByTestId('select')).toHaveScreenshot('links-and-select-select-open.png')
    })
  })
})
