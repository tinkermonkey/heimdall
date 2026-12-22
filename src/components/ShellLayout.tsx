import React, { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { AppTitleMark, AppTitleProps } from './AppTitle'
import { Titlebar, TitlebarProps } from './Titlebar'
import { Statusbar, StatusbarProps } from './Statusbar'
import { Sidebar, SidebarProps } from './Sidebar'
import { Topbar, TopbarProps } from './Topbar'
import { Drawer } from './Drawer'
import { Icon } from './Icon'
import { useMediaQueryMatch } from '../hooks/useMediaQuery'
import { isModifiedClick } from '../utils/linkClick'
import './ShellLayout.css'

// Link targets that still open in this tab (or its frame tree).
const SAME_TAB_TARGETS = new Set(['_self', '_parent', '_top'])

// Each bar's own height, without the safe-area inset: an app's CSS variable, else the height Titlebar,
// Topbar (and the mobile header) and Statusbar are drawn at. An app sets them on `:root` (#752).
const TITLEBAR_HEIGHT = 'var(--shell-titlebar-height, 48px)'
const TOPBAR_HEIGHT = 'var(--shell-topbar-height, 48px)'
const MOBILE_HEADER_HEIGHT = 'var(--shell-mobile-header-height, 56px)'
const STATUSBAR_HEIGHT = 'var(--shell-statusbar-height, 27px)'

// The device's safe-area insets (a notch, the home indicator): 0 unless the page sets `viewport-fit=cover`.
// The bar at the top edge and the statusbar at the bottom edge add them to their heights, so every
// consumer of those heights (the sidebar column, `--shell-sticky-top`, the root's scroll-padding) follows
// the bars (#743).
const SAFE_AREA_TOP = 'env(safe-area-inset-top, 0px)'
const SAFE_AREA_BOTTOM = 'env(safe-area-inset-bottom, 0px)'
// A landscape phone's side notch and rounded corners. The bars' backgrounds still reach the screen's
// edge; their content, the sidebar column and the canvas move in (#746).
const SAFE_AREA_LEFT = 'env(safe-area-inset-left, 0px)'
const SAFE_AREA_RIGHT = 'env(safe-area-inset-right, 0px)'

// What `--shell-height` is in ShellLayout.css when the app does not set it: the shell fills the window.
const FULL_WINDOW_HEIGHTS = new Set(['100dvh', '100vh'])

// The frames after focus moves into the chrome in which the window's scroll is held where it was,
// for a browser that scrolls after `focusin` (WebKit).
const GUARD_FRAMES = 4

// The shell's own sticky parts: not a nested shell's, nor a Topbar, Titlebar or Statusbar the app puts in
// the canvas. Focus moving into one of them while the page is scrolled is kept from scrolling the window.
const OWN_STICKY_CHROME = [
  ':scope > .titlebar',
  ':scope > .statusbar',
  ':scope > .shell-layout__main > .shell-layout__sidebar-col',
  ':scope > .shell-layout__main > .shell-layout__content > .topbar',
  ':scope > .shell-layout__main > .shell-layout__content > .shell-layout__mobile-header',
].join(', ')

// What the user does that can scroll the window on purpose; the held scroll is let go at each.
const INTENT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'click'] as const

// What a page-level shell sets on the page's root: scroll-padding for its sticky chrome, and its colours
// for the window (overscroll, the area past a short page, the scrollbar). The values are bar-height
// variables with their defaults, safe-area insets and design tokens, so the string is safe as the
// <style>'s text. The root cannot see a variable an app sets on `.shell-layout`, so scroll-padding follows
// the bar-height variables only where the app sets them on `:root` (#752).
function rootRules(stickyTop: string, statusbarHeight: string): string {
  return (
    `:root{scroll-padding-top:${stickyTop};scroll-padding-bottom:${statusbarHeight};` +
    // Overscroll and the area past a short page show the shell, never white. The scrollbar is the
    // shell's colours on the root's background; `body` resets it, so the canvas's own scrollers and
    // the overlays in portals keep the platform's.
    'background:rgb(var(--shell-bg));scrollbar-color:rgb(var(--shell-border-2)) transparent}' +
    ':root:has(> body.dark-canvas){background:rgb(var(--shell-bg-2))}' +
    ':where(:root) body{scrollbar-color:auto}'
  )
}

// A slot's props, or `{ hide: true }` alone: a hidden slot needs none of its required props.
type ShellSlot<P> = (P & { hide?: boolean }) | (Partial<P> & { hide: true })

export interface ShellLayoutProps extends React.HTMLAttributes<HTMLDivElement> {
  titlebar?: TitlebarProps & { hide?: boolean }
  /** Brand row at the top of the sidebar column. With no sidebar only its mark is drawn, at the start of the topbar. */
  appTitle?: ShellSlot<AppTitleProps>
  topbar?: TopbarProps & { hide?: boolean }
  /** Left navigation. Left out, `false` or `{ hide: true }` means no sidebar (and no app title); `sections` is not needed then. */
  sidebar?: ShellSlot<SidebarProps> | false
  statusbar?: StatusbarProps & { hide?: boolean }
  /** Mobile breakpoint in pixels (default: 768, matching Topbar/Statusbar and ADR-2/ADR-4). Set to false to disable mobile sidebar overlay behavior. */
  mobileBreakpoint?: number | false
  /** CSP nonce for the `<style>` a page-level shell renders for the window's scroll-padding and colours. */
  nonce?: string
}

export const ShellLayout = React.forwardRef<HTMLDivElement, ShellLayoutProps>(
  (
    {
      titlebar,
      appTitle,
      topbar,
      sidebar,
      statusbar,
      children,
      className = '',
      style,
      mobileBreakpoint = 768,
      nonce,
      ...props
    },
    ref
  ) => {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
    const shellRef = useRef<HTMLDivElement>(null)
    useImperativeHandle(ref, () => shellRef.current as HTMLDivElement)

    // undefined until the client knows (server render, hydration). The server HTML is the desktop
    // layout with data-mobile off, so ShellLayout.css's @media (max-width: 768px) rules hide the
    // sidebar column on a phone until hydration swaps in the mobile layout.
    const mobileMatch = useMediaQueryMatch(
      mobileBreakpoint !== false ? `(max-width: ${mobileBreakpoint}px)` : '(max-width: 0px)'
    )
    const isMobile = mobileMatch === true

    useEffect(() => {
      if (!isMobile) {
        setMobileMenuOpen(false)
      }
    }, [isMobile])

    const classNames = ['shell-layout', className].filter(Boolean).join(' ')

    const { hide: _titlebarHide, ...titlebarProps } = titlebar ?? {} as TitlebarProps & { hide?: boolean }
    const renderTitlebar = titlebar && !titlebar.hide

    // The app title is the sidebar's header: it is drawn only inside a sidebar.
    const { hide: _appTitleHide, ...appTitleProps } = (appTitle || {}) as AppTitleProps & { hide?: boolean }
    const renderAppTitle = !!appTitle && !appTitle.hide && !!appTitleProps.title

    const { hide: _topbarHide, ...topbarProps } = topbar ?? {} as TopbarProps & { hide?: boolean }
    const renderTopbar = topbar && !topbar.hide

    const { hide: _sidebarHide, ...sidebarProps } = (sidebar || {}) as SidebarProps & { hide?: boolean }
    const renderSidebar = !!sidebar && !sidebar.hide

    const { hide: _statusbarHide, ...statusbarProps } = statusbar ?? {} as StatusbarProps & { hide?: boolean }
    const renderStatusbar = statusbar && !statusbar.hide

    // This shell's own chrome heights, on its own element (see ShellLayout.css): known from the props
    // and the viewport, so they are the same in server HTML and need no :has() on the page. They are
    // worked out below, once it is known whether the shell is the page.
    // Each is the bar's own height (a length: its variable or `0px` when the bar is absent), without the inset.
    const showMobileHeader = !renderTopbar && isMobile && renderSidebar
    const hasTitlebar = !!renderTitlebar
    const hasTopbar = !!renderTopbar || showMobileHeader
    const hasStatusbar = !!renderStatusbar
    const titlebarHeight = hasTitlebar ? TITLEBAR_HEIGHT : '0px'
    const topbarHeight = renderTopbar ? TOPBAR_HEIGHT : showMobileHeader ? MOBILE_HEADER_HEIGHT : '0px'
    const statusbarHeight = hasStatusbar ? STATUSBAR_HEIGHT : '0px'

    // A shell that fills the window (no `--shell-height`) is the page: it keeps scroll anchors clear of
    // its sticky chrome and styles the window, with a <style> it renders (so the rules are in server
    // HTML, #715). One given a height (embedded in a box, nested in another shell) leaves the page
    // around it alone. The `style` prop says so on the server; a `--shell-height` from a class is
    // only known once the shell is in the browser, so it is read then and the <style> comes out.
    const heightOverride = (style as Record<string, unknown> | undefined)?.['--shell-height']
    const [heightFromClass, setHeightFromClass] = useState(false)
    // Not a layout effect: it warns when a page is rendered to a string in the browser (a hydration
    // test, a static site), and the first paint of a shell sized by a class is the rare case.
    useEffect(() => {
      const height = getComputedStyle(shellRef.current as HTMLDivElement).getPropertyValue('--shell-height').trim()
      // Empty: ShellLayout.css is not applied (yet), so nothing says the shell is embedded.
      setHeightFromClass(height !== '' && !FULL_WINDOW_HEIGHTS.has(height))
    }, [heightOverride, className])
    const isPageShell =
      (heightOverride === undefined || FULL_WINDOW_HEIGHTS.has(String(heightOverride).trim())) && !heightFromClass

    // Only a shell that fills the window is at the screen's edges: one embedded in a box, or nested in
    // another shell, keeps its plain heights. The top inset goes to the bar at the top edge: the titlebar,
    // else the topbar (or mobile header).
    const titlebarAtEdge = isPageShell && hasTitlebar
    const topbarAtEdge = isPageShell && !hasTitlebar && hasTopbar
    const statusbarAtEdge = isPageShell && hasStatusbar
    const titlebarInset = titlebarAtEdge ? SAFE_AREA_TOP : '0px'
    const topbarInset = topbarAtEdge ? SAFE_AREA_TOP : '0px'
    const statusbarInset = statusbarAtEdge ? SAFE_AREA_BOTTOM : '0px'
    const barHeight = (height: string, inset: string) => (inset === '0px' ? height : `calc(${height} + ${inset})`)
    const statusbarSize = barHeight(statusbarHeight, statusbarInset)
    // The side insets. The titlebar and statusbar span the screen, so they take both; the sidebar column
    // is at the left edge when it is drawn (on a phone the sidebar is the drawer, which pads itself), so
    // the topbar, mobile header and canvas take the left inset only when it is not. The right inset is
    // always theirs. The sidebar column, the first thing under a titlebar-less shell's top edge or above
    // a statusbar-less shell's bottom edge, takes the top and bottom insets no bar does (#746).
    // `--shell-content-inset-left` is what the browser knows here: false on the server and before
    // hydration, so on a phone narrower than the CSS's 768px it is wrong in the server HTML. ShellLayout.css
    // decides it for the content, in the media query that hides the sidebar column, until `data-mobile` is
    // set (#750).
    const hasSidebarColumn = renderSidebar && !isMobile
    const insetLeft = isPageShell ? SAFE_AREA_LEFT : '0px'
    const insetRight = isPageShell ? SAFE_AREA_RIGHT : '0px'
    const contentInsetLeft = hasSidebarColumn ? '0px' : insetLeft
    const mainInsetTop = isPageShell && !hasTitlebar ? SAFE_AREA_TOP : '0px'
    const mainInsetBottom = isPageShell && !hasStatusbar ? SAFE_AREA_BOTTOM : '0px'
    // With no bar at the top edge (no titlebar, no topbar, no mobile header) the canvas is the first thing
    // under the notch, and pads itself by the top inset (#750).
    const noBarAtTop = isPageShell && !hasTitlebar && !hasTopbar
    const canvasInsetTop = noBarAtTop ? SAFE_AREA_TOP : '0px'
    // The offset an app's own sticky elements sit at, and the root's scroll-padding-top: the bars above the
    // page, with the inset on the bar at the top edge. With no bar there the offset is the inset itself, the
    // notch the canvas's content starts under (#755); an embedded shell has no inset to clear.
    const stickyInset = titlebarAtEdge || topbarAtEdge ? ' + ' + SAFE_AREA_TOP : ''
    const stickyTop = noBarAtTop ? SAFE_AREA_TOP : `calc(${titlebarHeight} + ${topbarHeight}${stickyInset})`
    const chromeVars = {
      '--shell-titlebar-h': barHeight(titlebarHeight, titlebarInset),
      '--shell-topbar-h': barHeight(topbarHeight, topbarInset),
      '--shell-statusbar-h': statusbarSize,
      '--shell-sticky-top': stickyTop,
      // The part of each height that is the device's safe area, which ShellLayout.css pads the bar by.
      '--shell-titlebar-inset': titlebarInset,
      '--shell-topbar-inset': topbarInset,
      '--shell-statusbar-inset': statusbarInset,
      '--shell-inset-left': insetLeft,
      '--shell-inset-right': insetRight,
      '--shell-content-inset-left': contentInsetLeft,
      '--shell-main-inset-top': mainInsetTop,
      '--shell-main-inset-bottom': mainInsetBottom,
      '--shell-canvas-inset-top': canvasInsetTop,
    } as React.CSSProperties

    // The root's scroll-padding (above) makes the browser see the sticky chrome, stuck at the window's
    // edge, as inside the padded edge and out of view: focus that moves into it (Tab, Shift+Tab,
    // `element.focus()`) scrolls the window to the top (#713). No CSS on the chrome undoes that
    // (`scroll-margin` on it changes nothing in Chromium or WebKit), and the padding is needed for the
    // content, so the scroll is put back.
    //   - Chromium (and Firefox, if it follows) scroll before `focusin`: the position is remembered from
    //     the last scroll and restored in `focusin`.
    //   - WebKit scrolls after `focusin`, over a few frames: when `focusin` finds the window not yet
    //     moved, the scrolls of the next few frames are put back, until the user scrolls, presses a key
    //     or clicks.
    // `settled` follows scroll events, which arrive a frame after the scroll: a `scrollTo()` made in the
    // same task as the `focus()` into the chrome is not seen yet, and is undone.
    useEffect(() => {
      if (!isPageShell) return
      const shell = shellRef.current as HTMLDivElement
      let settled = window.scrollY
      let guardFrames = 0
      const restore = () => window.scrollTo({ left: window.scrollX, top: settled, behavior: 'instant' })
      const onScroll = () => {
        if (guardFrames === 0) settled = window.scrollY
        else if (window.scrollY !== settled) restore()
      }
      const onIntent = () => {
        if (guardFrames === 0) return
        guardFrames = 0
        settled = window.scrollY
      }
      const onFocusIn = (event: FocusEvent) => {
        const target = event.target
        if (!(target instanceof Element)) return
        const own = shell.querySelectorAll(OWN_STICKY_CHROME)
        if (!Array.from(own).some((el) => el.contains(target))) return
        if (window.scrollY !== settled) {
          // Already scrolled by the focus: put it back, nothing more is coming.
          restore()
          return
        }
        if (settled === 0 || guardFrames > 0) return
        guardFrames = GUARD_FRAMES
        const tick = () => {
          guardFrames = Math.max(0, guardFrames - 1)
          if (guardFrames > 0) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }
      window.addEventListener('scroll', onScroll, { passive: true })
      shell.addEventListener('focusin', onFocusIn)
      for (const type of INTENT_EVENTS) window.addEventListener(type, onIntent, { capture: true, passive: true })
      return () => {
        window.removeEventListener('scroll', onScroll)
        shell.removeEventListener('focusin', onFocusIn)
        for (const type of INTENT_EVENTS) window.removeEventListener(type, onIntent, { capture: true })
      }
    }, [isPageShell])

    const handleSidebarSelect = (itemId: string, event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => {
      try {
        sidebarProps?.onSelectItem?.(itemId, event)
      } finally {
        setMobileMenuOpen(false)
      }
    }

    // A link in the mobile sidebar (an item with `href`, or one in the footer) navigates this tab,
    // so close the drawer behind it. Not for a modifier or middle click, or a link with a target
    // like _blank: those open elsewhere and the drawer stays. A preventDefault()ed click still
    // closes it, since a client-side router prevents the default to navigate itself.
    const handleSidebarClick = (event: React.MouseEvent<HTMLDivElement>) => {
      sidebarProps?.onClick?.(event)
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      const target = link?.getAttribute('target')
      if (link && !isModifiedClick(event) && (!target || SAME_TAB_TARGETS.has(target))) {
        setMobileMenuOpen(false)
      }
    }

    const sidebarPropsWithMobileOverrides = isMobile
      ? {
          ...sidebarProps,
          collapsed: false,
          showCollapseToggle: false,
          onSelectItem: handleSidebarSelect,
          onClick: handleSidebarClick,
        }
      : sidebarProps

    // Without a sidebar the brand row has no column to sit in: its mark leads the topbar instead,
    // named for the app. The name and version are not drawn.
    const appMark =
      !renderSidebar && renderAppTitle ? (
        <div className="shell-layout__app-mark" role="img" aria-label={appTitleProps.title}>
          <AppTitleMark mark={appTitleProps.mark} />
        </div>
      ) : null

    const mobileMenuToggle = isMobile && renderSidebar && (
      <button
        type="button"
        className="shell-layout__mobile-menu-toggle"
        onClick={() => setMobileMenuOpen(true)}
        aria-label="Open sidebar menu"
      >
        <Icon name="menu" size={20} />
      </button>
    )

    const topbarPropsWithMobileMenu = renderTopbar
      ? {
          ...topbarProps,
          mobileBreakpoint: topbarProps.mobileBreakpoint ?? mobileBreakpoint,
          leadingContent: (
            <>
              {appMark}
              {isMobile && mobileMenuToggle}
              {topbarProps?.leadingContent}
            </>
          ),
        }
      : topbarProps

    return (
      <div
        ref={shellRef}
        className={classNames}
        style={{ ...chromeVars, ...style }}
        data-mobile={mobileMatch}
        {...props}
      >
        {renderTitlebar && <Titlebar {...titlebarProps} />}
        <div className="shell-layout__main">
          {renderSidebar && !isMobile && (
            <div className="shell-layout__sidebar-col">
              <Sidebar
                {...sidebarPropsWithMobileOverrides}
                appTitle={renderAppTitle ? appTitleProps : sidebarPropsWithMobileOverrides.appTitle}
              />
            </div>
          )}
          <div className="shell-layout__content">
            {renderTopbar && <Topbar {...topbarPropsWithMobileMenu} />}
            {!renderTopbar && isMobile && mobileMenuToggle && (
              <div className="shell-layout__mobile-header">
                {mobileMenuToggle}
              </div>
            )}
            <main className="shell-layout__canvas">{children}</main>
          </div>
        </div>
        {renderStatusbar && (
          <Statusbar
            {...statusbarProps}
            mobileBreakpoint={statusbarProps.mobileBreakpoint ?? mobileBreakpoint}
          />
        )}
        {isPageShell && (
          <style data-shell-root="" nonce={nonce} dangerouslySetInnerHTML={{ __html: rootRules(stickyTop, hasStatusbar ? statusbarSize : mainInsetBottom) }} />
        )}

        {isMobile && renderSidebar && (
          <Drawer
            open={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
            position="left"
            width="280px"
            keepMounted={true}
            className="shell-layout__drawer"
          >
            <Sidebar
              {...sidebarPropsWithMobileOverrides}
              appTitle={renderAppTitle ? appTitleProps : sidebarPropsWithMobileOverrides.appTitle}
            />
          </Drawer>
        )}
      </div>
    )
  }
)

ShellLayout.displayName = 'ShellLayout'

export default ShellLayout
