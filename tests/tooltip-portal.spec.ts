import { test, expect } from '@playwright/test'

// Tooltip (#665) in a real browser: no screenshots, so no baselines. Geometry and focus only.
test.describe('integration: Tooltip portal', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?example=tooltip-portal')
    await page.waitForLoadState('networkidle')
  })

  test('shows in full from inside an overflow: hidden container', async ({ page }) => {
    await page.getByRole('button', { name: 'Clipped' }).hover()
    const card = page.getByTestId('clipped-card')
    await expect(card).toBeVisible()
    const clip = (await page.getByTestId('clip').boundingBox())!
    const box = (await card.boundingBox())!
    // The card sits above the trigger, which is near the top of a 60px-high clip box: it has to be outside it.
    expect(box.y < clip.y || box.y + box.height > clip.y + clip.height).toBe(true)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    // The topmost element at the card's centre is the card, so nothing clipped or covered it.
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="tooltip"]')?.getAttribute('data-testid'), [box.x + box.width / 2, box.y + box.height / 2])
    expect(hit).toBe('clipped-card')
  })

  test('portal={false} keeps the card inside the clipping container', async ({ page }) => {
    await page.getByRole('button', { name: 'Inline' }).hover()
    const card = page.getByTestId('inline-card')
    await expect(card).toBeAttached()
    expect(await card.evaluate((el) => !!el.closest('[data-testid="inline-clip"]'))).toBe(true)
    await expect(page.locator('body > [data-testid="inline-card"]')).toHaveCount(0)
  })

  test('stays inside the viewport at the corner', async ({ page }) => {
    await page.getByRole('button', { name: 'Corner' }).hover()
    const card = page.getByTestId('corner-card')
    await expect(card).toBeVisible()
    const box = (await card.boundingBox())!
    const viewport = page.viewportSize()!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
  })

  test('follows the trigger when its scroll container scrolls', async ({ page }) => {
    await page.getByRole('button', { name: 'Scrolling' }).hover()
    const card = page.getByTestId('scroll-card')
    await expect(card).toBeVisible()
    const before = (await card.boundingBox())!
    // Small enough that the pointer, which stays put, is still over the trigger afterwards.
    await page.getByTestId('scroller').evaluate((el) => (el.scrollTop = 8))
    await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(before.y - 5)
  })

  test('Escape hides the card and focus stays on the trigger', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Described' })
    await trigger.focus()
    const card = page.getByTestId('described-card')
    await expect(card).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(card).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('keeps the trigger\'s own aria-describedby and appends the tooltip id', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Described' })
    await trigger.hover()
    const card = page.getByTestId('described-card')
    await expect(card).toBeVisible()
    const id = await card.getAttribute('id')
    expect(await trigger.getAttribute('aria-describedby')).toBe(`own-hint ${id}`)
  })

  test('the pointer can move onto the card without hiding it', async ({ page }) => {
    await page.getByRole('button', { name: 'Described' }).hover()
    const card = page.getByTestId('described-card')
    await expect(card).toBeVisible()
    await card.hover()
    await page.waitForTimeout(300)
    await expect(card).toBeVisible()
    await page.mouse.move(600, 500)
    await expect(card).toHaveCount(0)
  })

  test('the card can be pressed and its text selected while the trigger holds focus', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Pressable' })
    await trigger.click()
    await expect(trigger).toBeFocused()
    const card = page.getByTestId('press-card')
    await expect(card).toBeVisible()

    // A press on the card's text takes focus off the trigger: the card stays, and double-clicking the text selects it.
    await page.getByTestId('press-text').dblclick()
    await expect(card).toBeVisible()
    expect(await page.evaluate(() => window.getSelection()?.toString().trim())).not.toBe('')

    // So does a press on a link in the card, and the link takes the click.
    await page.getByTestId('press-link').click()
    await expect(page).toHaveURL(/#pressed$/)
    await expect(card).toBeVisible()

    // Focus and the pointer then leave for the page: the card goes.
    await page.mouse.click(700, 500)
    await expect(card).toHaveCount(0)
  })

  // WCAG 1.4.13 persistent (#765): the card stays while the trigger holds keyboard focus; the focus a mouse click gives a
  // button is not keyboard focus, so there the card still goes when the pointer does.
  test('a card opened with Tab stays when the pointer passes over the trigger and off, and Escape hides it', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Described' })
    const card = page.getByTestId('described-card')
    await page.keyboard.press('Tab') // keyboard modality: the next focus is :focus-visible
    await trigger.focus()
    await expect(card).toBeVisible()
    expect(await trigger.evaluate((el) => el.matches(':focus-visible'))).toBe(true)

    await trigger.hover()
    await page.mouse.move(600, 500)
    await page.waitForTimeout(400)
    await expect(card).toBeVisible()
    await expect(trigger).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(card).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('a card opened with Tab hides on blur after the pointer has passed', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Described' })
    const card = page.getByTestId('described-card')
    await page.keyboard.press('Tab')
    await trigger.focus()
    await trigger.hover()
    await page.mouse.move(600, 500)
    await page.waitForTimeout(400)
    await expect(card).toBeVisible()
    await trigger.blur()
    await expect(card).toHaveCount(0)
  })

  test('a trigger focused by a mouse click does not hold the card: it hides when the pointer leaves', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Described' })
    const card = page.getByTestId('described-card')
    await trigger.click()
    await expect(trigger).toBeFocused()
    expect(await trigger.evaluate((el) => el.matches(':focus-visible'))).toBe(false)
    await expect(card).toBeVisible()
    await page.mouse.move(600, 500)
    await expect(card).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('draws above a portalled panel the trigger sits in (z-index 1000)', async ({ page }) => {
    await page.getByRole('button', { name: 'Layered' }).hover()
    const card = page.getByTestId('layered-card')
    await expect(card).toBeVisible()
    const box = (await card.boundingBox())!
    const panel = (await page.getByTestId('layered').boundingBox())!
    // The card overlaps the panel (it opens below the trigger, inside the panel's 60px of free space) and is on top of it.
    expect(box.y + box.height).toBeGreaterThan(panel.y)
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="tooltip"]')?.getAttribute('data-testid'), [box.x + box.width / 2, box.y + box.height / 2])
    expect(hit).toBe('layered-card')
  })
})
