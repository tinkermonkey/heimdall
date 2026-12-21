import { test, expect } from '@playwright/test'
import { freezeAnimations, loadSelfHostedFonts, assertFontsLoaded, applyDarkCanvasMode, settleShellHeight } from './utils/test-helpers'

test.describe('integration: Shell Framework Components', () => {
  test.describe('Topbar and TabBar Components - Visual Regression', () => {
    test.beforeEach(async ({ page }) => {
      // Navigate to the shell-framework test page which renders actual React components
      await page.goto('/?example=shell-framework')
      await page.waitForLoadState('networkidle')

      // Load self-hosted fonts from /fonts directory instead of Google Fonts CDN
      await loadSelfHostedFonts(page)

      // Verify fonts are loaded from the app's CSS pipeline
      await assertFontsLoaded(page)
    })

    test('Topbar component renders with breadcrumbs and search', async ({ page }) => {
      // Verify topbar exists
      const topbar = page.locator('[class*="topbar"]').first()
      await expect(topbar).toBeVisible()

      // Verify breadcrumbs are rendered (nav with breadcrumbs class)
      const breadcrumbs = page.locator('nav.breadcrumbs').first()
      await expect(breadcrumbs).toBeVisible()

      // Verify search input exists
      const searchInput = page.locator('input[placeholder*="Search"]')
      await expect(searchInput).toBeVisible()
    })

    test('Topbar breadcrumb navigation is interactive', async ({ page }) => {
      // Find breadcrumb links
      const breadcrumbLinks = page.locator('[class*="breadcrumbs"] button, [class*="breadcrumbs"] a')
      const linkCount = await breadcrumbLinks.count()
      expect(linkCount).toBeGreaterThan(0)

      // Verify first breadcrumb is clickable
      const firstLink = breadcrumbLinks.first()
      await expect(firstLink).toBeVisible()
    })

    test('Topbar search input is functional', async ({ page }) => {
      // Find search input
      const searchInput = page.locator('input[placeholder*="Search"]')

      // Type in the search input
      await searchInput.click()
      await searchInput.type('test query')

      // Verify text was entered
      const value = await searchInput.inputValue()
      expect(value).toBe('test query')
    })

    test('TabBar component renders tabs with active state', async ({ page }) => {
      // Verify tab bar exists
      const tabBar = page.locator('[class*="tab-bar"]').first()
      await expect(tabBar).toBeVisible()

      // Verify tabs are rendered
      const tabs = page.locator('button[class*="tab-bar__tab"]')
      const tabCount = await tabs.count()
      expect(tabCount).toBeGreaterThan(0)
    })

    test('TabBar tab selection changes active tab', async ({ page }) => {
      // Get all tabs
      const tabs = page.locator('button[class*="tab-bar__tab"]')

      // Click the second tab
      const secondTab = tabs.nth(1)
      await secondTab.click()

      // Verify it's now marked as active
      const activeClass = await secondTab.getAttribute('class')
      expect(activeClass).toContain('active')
    })

    test('TabBar displays tab counts when provided', async ({ page }) => {
      // Counts are now rendered as Chip components inside tabs
      const countEls = page.locator('.tab-bar__tab .chip')
      const countCount = await countEls.count()
      expect(countCount).toBeGreaterThan(0)
    })

    test('Topbar and TabBar visual snapshot', async ({ page }) => {
      await freezeAnimations(page)
      await expect(page).toHaveScreenshot('topbar-tabbar-full.png', {
        maxDiffPixelRatio: 0.01,
      })
    })

    test('Topbar with breadcrumbs visual snapshot', async ({ page }) => {
      const topbar = page.locator('[class*="topbar"]').first()
      await freezeAnimations(page)
      await expect(topbar).toHaveScreenshot('topbar-breadcrumbs.png', {
        maxDiffPixelRatio: 0.01,
      })
    })

    test('TabBar with all variants visual snapshot', async ({ page }) => {
      const tabBar = page.locator('[class*="tab-bar"]').first()
      await freezeAnimations(page)
      await expect(tabBar).toHaveScreenshot('tabbar-variants.png', {
        maxDiffPixelRatio: 0.01,
      })
    })

    test('Statusbar component visual snapshot', async ({ page }) => {
      // Statusbar is part of ShellLayout at the bottom of the shell
      const statusbar = page.locator('.statusbar').first()
      await settleShellHeight(page)
      await expect(statusbar).toHaveScreenshot('statusbar-light.png')
    })

    test('Statusbar with structured items displays left and right sections', async ({ page }) => {
      const statusbar = page.locator('.statusbar').first()
      await expect(statusbar).toBeVisible()

      const leftSection = statusbar.locator('[class*="statusbar__left"], .statusbar-left')
      const rightSection = statusbar.locator('[class*="statusbar__right"], .statusbar-right')

      // At least one section should be present
      const leftVisible = await leftSection.isVisible().catch(() => false)
      const rightVisible = await rightSection.isVisible().catch(() => false)
      expect(leftVisible || rightVisible).toBe(true)
    })

    test('Statusbar structured items snapshot', async ({ page }) => {
      const statusbar = page.locator('.statusbar').first()
      await settleShellHeight(page)
      await expect(statusbar).toHaveScreenshot('statusbar-structured-items.png')
    })

    test.describe('dark canvas', () => {
      test.beforeEach(async ({ page }) => {
        await applyDarkCanvasMode(page)
      })

      test('Topbar and TabBar dark snapshot', async ({ page }) => {
        await freezeAnimations(page)
        await expect(page).toHaveScreenshot('topbar-tabbar-full-dark.png', {
          maxDiffPixelRatio: 0.01,
        })
      })

      test('Topbar with breadcrumbs dark snapshot', async ({ page }) => {
        const topbar = page.locator('[class*="topbar"]').first()
        await freezeAnimations(page)
        await expect(topbar).toHaveScreenshot('topbar-breadcrumbs-dark.png', {
          maxDiffPixelRatio: 0.01,
        })
      })

      test('TabBar dark snapshot', async ({ page }) => {
        const tabBar = page.locator('[class*="tab-bar"]').first()
        await freezeAnimations(page)
        await expect(tabBar).toHaveScreenshot('tabbar-variants-dark.png', {
          maxDiffPixelRatio: 0.01,
        })
      })

      test('Statusbar dark snapshot', async ({ page }) => {
        const statusbar = page.locator('.statusbar').first()
        await settleShellHeight(page)
        await expect(statusbar).toHaveScreenshot('statusbar-dark.png')
      })

      // The active tab's count chip stays amber; Chip's dark-canvas id-tag rule must not win.
      test('active tab count chip keeps its amber on dark canvas', async ({ page }) => {
        await page.getByRole('tab', { name: /Metrics/ }).first().click()
        const chip = page.locator('.tab-bar__tab--active .chip--id-tag').first()
        await expect(chip).toHaveCSS('color', 'rgb(251, 191, 36)')
        await expect(chip).toHaveCSS('background-color', 'rgba(251, 191, 36, 0.1)')
      })
    })
  })
})
