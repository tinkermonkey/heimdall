import { test, expect, type Page } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts } from './utils/test-helpers'

// Slots, alignment and icons (#666, #667, #669, #673, #677, #678). Page:
// src/test-pages/SlotsAlignmentIconsTestPage.tsx (?example=slots-alignment-icons).

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/?example=slots-alignment-icons')
  await page.waitForLoadState('networkidle')
  await loadSelfHostedFonts(page)
  await freezeAnimations(page)
}

const rect = (locator: ReturnType<Page['locator']>) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect()
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
})

test.describe('integration: Slots, alignment and icons', () => {
  test("Popover align lines the panel up with the trigger's start or end edge", async ({ page }) => {
    await open(page)

    const edges = async (testId: string) => {
      const box = page.getByTestId(testId)
      const trigger = await rect(box.getByRole('button'))
      const panel = await rect(box.getByRole('dialog'))
      return { trigger, panel }
    }

    // end: the panel's right edge is the trigger's, so a trigger at the end of a column keeps the panel inside it.
    const end = await edges('popover-end-right')
    expect(end.panel.right).toBeCloseTo(end.trigger.right, 0)
    expect(end.panel.left).toBeLessThan(end.trigger.left)

    // start: the left edge is the trigger's.
    const start = await edges('popover-start-left')
    expect(start.panel.left).toBeCloseTo(start.trigger.left, 0)
    expect(start.panel.right).toBeGreaterThan(start.trigger.right)

    // center (the default) is still centred on the trigger.
    const center = await edges('popover-center-right')
    expect((center.panel.left + center.panel.right) / 2).toBeCloseTo((center.trigger.left + center.trigger.right) / 2, 0)

    // An end-aligned panel whose trigger is at the viewport's left edge swaps to start rather than leave the viewport.
    const flipped = await edges('popover-end-left')
    expect(flipped.panel.left).toBeGreaterThanOrEqual(0)
    expect(flipped.panel.left).toBeCloseTo(flipped.trigger.left, 0)

    // The arrangement of each state is a baseline.
    await expect(page.getByTestId('popover-end-right')).toHaveScreenshot('popover-align-end.png')
    await expect(page.getByTestId('popover-start-left')).toHaveScreenshot('popover-align-start.png')
    await expect(page.getByTestId('popover-end-left')).toHaveScreenshot('popover-align-end-flipped.png')
  })

  test('Drawer renders header actions, a node title and a footer, and names itself by the title', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Open slots drawer' }).click()

    // The page's popovers are open dialogs too, so the drawer is picked by its class.
    const drawer = page.locator('.drawer')
    await expect(drawer).toBeVisible()
    // The title is a node; the dialog's name is its text.
    await expect(drawer).toHaveAccessibleName('Edit cls_organism')
    await expect(drawer.locator('.drawer__title').getByTestId('drawer-title-node')).toHaveText('Edit')

    // Header actions come before the close button; the footer sits below the body.
    const order = await drawer.locator('.drawer__header > *').evaluateAll((els) => els.map((el) => el.className))
    expect(order).toEqual(['drawer__title', 'drawer__header-action', 'drawer__close'])
    await expect(drawer.locator('.drawer__header-action').getByRole('button', { name: 'Revert' })).toBeVisible()
    const body = await rect(drawer.locator('.drawer__body'))
    const footer = await rect(drawer.locator('.drawer__footer'))
    expect(footer.top).toBeGreaterThanOrEqual(body.bottom - 1)
    await expect(drawer.locator('.drawer__footer').getByRole('button', { name: 'Save' })).toBeVisible()

    await expect(drawer).toHaveScreenshot('drawer-slots.png')
    await page.getByRole('button', { name: 'Close drawer' }).click()
    await expect(drawer).toHaveCount(0)

    // hideClose leaves out the close button; Escape still closes the drawer.
    await page.getByRole('button', { name: 'Open drawer without close' }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Close drawer' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.drawer')).toHaveCount(0)
  })

  test('ChatComposer turns the attach button off and focuses through inputRef', async ({ page }) => {
    await open(page)

    // Default: the attach button and file input are there.
    const withAttach = page.getByTestId('composer-default')
    await expect(withAttach.getByRole('button', { name: 'Attach files' })).toHaveCount(1)
    await expect(withAttach.locator('input[type="file"]')).toHaveCount(1)

    // allowAttachments={false}: neither is rendered.
    const noAttach = page.getByTestId('composer-no-attach')
    await expect(noAttach.getByRole('button', { name: 'Attach files' })).toHaveCount(0)
    await expect(noAttach.locator('input[type="file"]')).toHaveCount(0)
    await expect(noAttach.getByRole('button', { name: /send/i })).toBeVisible()
    await expect(noAttach).toHaveScreenshot('chat-composer-no-attach.png')

    // inputRef reaches the textarea.
    await expect(noAttach.getByRole('textbox')).not.toBeFocused()
    await page.getByRole('button', { name: 'Focus composer' }).click()
    await expect(noAttach.getByRole('textbox')).toBeFocused()
  })

  test('Icon renders the glyphs apps import from other libraries', async ({ page }) => {
    await open(page)
    const names = [
      'externalLink', 'arrowUpRight', 'checkCircle', 'alertCircle', 'crosshair', 'globe', 'network',
      'gitMerge', 'cpu', 'mapPin', 'grid', 'pin', 'bookmark', 'wand',
    ]
    for (const name of names) {
      const path = page.getByTestId(`icon-${name}`).locator('svg path')
      await expect(path).toHaveCount(1)
      expect(await path.getAttribute('d')).toBeTruthy()
    }
    await expect(page.getByTestId('new-icons')).toHaveScreenshot('icons-from-other-libraries.png')
  })

  test('ChatMarkdownContent keeps a link in the page and forwards attributes to its root', async ({ page }) => {
    await open(page)

    // Default: an internal link stays in the tab (no target, no rel), an external one opens a new tab.
    const defaults = page.getByTestId('md-default')
    expect(await defaults.getByRole('link', { name: 'internal' }).getAttribute('target')).toBeNull()
    expect(await defaults.getByRole('link', { name: 'internal' }).getAttribute('rel')).toBeNull()
    await expect(defaults.getByRole('link', { name: 'external' })).toHaveAttribute('target', '_blank')
    await expect(defaults.getByRole('link', { name: 'external' })).toHaveAttribute('rel', 'noopener noreferrer')

    // linkTarget as a function of the href replaces the default.
    const byHref = page.getByTestId('md-by-href')
    await expect(byHref.getByRole('link', { name: 'internal' })).toHaveAttribute('target', '_self')
    expect(await byHref.getByRole('link', { name: 'internal' }).getAttribute('rel')).toBeNull()
    await expect(byHref.getByRole('link', { name: 'external' })).toHaveAttribute('target', '_blank')

    // linkTarget="_self" applies to every link.
    await expect(page.getByTestId('md-self').getByRole('link', { name: 'both stay' })).toHaveAttribute('target', '_self')

    // Attributes land on the root, with no wrapper.
    await expect(byHref).toHaveAttribute('id', 'note-body')
    await expect(byHref).toHaveAttribute('aria-label', 'Note')
    await expect(byHref).toHaveClass(/chat-markdown/)
  })

  test('PageHeader wraps its actions under the title on a narrow canvas', async ({ page }) => {
    await open(page)

    // 480px: the whole title shows, and the actions sit on the next row, right-aligned.
    const narrow = page.getByTestId('page-header-narrow')
    const textBlock = await rect(narrow.locator('.page-header__text'))
    const actions = await rect(narrow.getByTestId('page-header-actions'))
    const header = await rect(narrow.locator('.page-header'))
    expect(actions.top).toBeGreaterThanOrEqual(textBlock.bottom)
    expect(actions.right).toBeCloseTo(header.right, 0)
    const text = narrow.getByTestId('page-header-title')
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(textBlock.right - textBlock.left).toBeGreaterThanOrEqual(240)
    await expect(narrow).toHaveScreenshot('page-header-narrow.png')

    // Wide: the actions stay on the title's row, at the right.
    const wide = page.getByTestId('page-header-wide')
    const wideText = await rect(wide.locator('.page-header__text'))
    const wideActions = await rect(wide.getByTestId('page-header-actions'))
    const wideHeader = await rect(wide.locator('.page-header'))
    expect(wideActions.top).toBeLessThan(wideText.bottom)
    expect(wideActions.right).toBeCloseTo(wideHeader.right, 0)
    await expect(wide).toHaveScreenshot('page-header-wide.png')
  })
})
