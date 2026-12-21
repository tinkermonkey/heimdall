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

// The chrome's heights, in px, as drawn by Titlebar, Topbar (and the mobile header) and Statusbar.
const TITLEBAR_HEIGHT = 48
const TOPBAR_HEIGHT = 48
const MOBILE_HEADER_HEIGHT = 56
const STATUSBAR_HEIGHT = 27

// What `--shell-height` is in ShellLayout.css when the app does not set it: the shell fills the window.
const FULL_WINDOW_HEIGHTS = new Set(['100dvh', '100vh'])

// The frames after focus moves into the chrome in which the window's scroll is held where it was.
const GUARD_FRAMES = 4

// The shell's sticky parts. Focus moving into one of them while the page is scrolled is kept from scrolling the window.
const STICKY_CHROME = '.titlebar, .statusbar, .topbar, .shell-layout__mobile-header, .shell-layout__sidebar-col'

// What a page-level shell sets on the page's root: scroll-padding for its sticky chrome, and its colours
// for the window (overscroll, the area past a short page, the scrollbar). The values are numbers and
// design tokens, so the string is safe as the <style>'s text.
function rootRules(stickyTop: string, statusbarHeight: number): string {
  return (
    `:root{scroll-padding-top:${stickyTop};scroll-padding-bottom:${statusbarHeight}px;` +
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
    // and the viewport, so they are the same in server HTML and need no :has() on the page.
    const showMobileHeader = !renderTopbar && isMobile && renderSidebar
    const titlebarHeight = renderTitlebar ? TITLEBAR_HEIGHT : 0
    const topbarHeight = renderTopbar ? TOPBAR_HEIGHT : showMobileHeader ? MOBILE_HEADER_HEIGHT : 0
    const statusbarHeight = renderStatusbar ? STATUSBAR_HEIGHT : 0
    const stickyTop = `calc(${titlebarHeight}px + ${topbarHeight}px)`
    const chromeVars = {
      '--shell-titlebar-h': `${titlebarHeight}px`,
      '--shell-topbar-h': `${topbarHeight}px`,
      '--shell-statusbar-h': `${statusbarHeight}px`,
      '--shell-sticky-top': stickyTop,
    } as React.CSSProperties

    // A shell that fills the window (no `--shell-height`) is the page: it keeps scroll anchors clear of
    // its sticky chrome and styles the window, with a <style> it renders (so the rules are in server
    // HTML, #715). One given a height (embedded in a box, nested in another shell) leaves the page
    // around it alone. The `style` prop says so on the server; a `--shell-height` from a class is
    // only known once the shell is in the browser, so it is read then and the <style> comes out.
    const heightOverride = (style as Record<string, unknown> | undefined)?.['--shell-height']
    const [heightFromClass, setHeightFromClass] = useState(false)
    useEffect(() => {
      const height = getComputedStyle(shellRef.current as HTMLDivElement).getPropertyValue('--shell-height').trim()
      // Empty: ShellLayout.css is not applied (yet), so nothing says the shell is embedded.
      setHeightFromClass(height !== '' && !FULL_WINDOW_HEIGHTS.has(height))
    }, [heightOverride, className])
    const isPageShell = heightOverride === undefined && !heightFromClass

    // The root's scroll-padding (above) makes the browser see the sticky chrome, stuck at the window's
    // edge, as inside the padded edge and out of view: focus that moves into it (Tab, Shift+Tab,
    // `element.focus()`) scrolls the window to the top (#713). No CSS on the chrome undoes that
    // (`scroll-margin` on it changes nothing in Chromium or WebKit), and the padding is needed for the
    // content, so the scroll is put back. Chromium scrolls before `focusin`, WebKit after it, so the
    // position is remembered from the last scroll, restored in `focusin` and again in the scrolls that
    // follow it, for a few frames.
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
      const onFocusIn = (event: FocusEvent) => {
        const target = event.target
        if (!(target instanceof Element) || !target.closest(STICKY_CHROME)) return
        const wasGuarding = guardFrames > 0
        guardFrames = GUARD_FRAMES
        if (window.scrollY !== settled) restore()
        if (wasGuarding) return
        const tick = () => {
          guardFrames--
          if (guardFrames > 0) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }
      window.addEventListener('scroll', onScroll, { passive: true })
      shell.addEventListener('focusin', onFocusIn)
      return () => {
        window.removeEventListener('scroll', onScroll)
        shell.removeEventListener('focusin', onFocusIn)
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
          <style data-shell-root="" dangerouslySetInnerHTML={{ __html: rootRules(stickyTop, statusbarHeight) }} />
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
