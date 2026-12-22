// ShellLayout slots: a sidebar left out, `false` or hidden without `sections` (#608), and no app
// title rail without a sidebar, only its mark in the topbar (#609). Server render, so no window is needed.
// The types are checked by `tsc --noEmit`: a line that must not compile carries @ts-expect-error.
import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToString } from 'react-dom/server'
import { ShellLayout, type ShellLayoutProps } from '../ShellLayout'

const sections = [{ items: [{ id: 'home', label: 'Home' }] }]
// The device's safe-area insets, as ShellLayout writes them into its heights (0 without `viewport-fit=cover`).
const TOP = 'env(safe-area-inset-top, 0px)'
const BOTTOM = 'env(safe-area-inset-bottom, 0px)'
const LEFT = 'env(safe-area-inset-left, 0px)'
const RIGHT = 'env(safe-area-inset-right, 0px)'
// Each bar's own height, as ShellLayout writes it: the app's variable, else the bar's drawn height (#752).
const TITLEBAR = 'var(--shell-titlebar-height, 48px)'
const TOPBAR = 'var(--shell-topbar-height, 48px)'
const STATUSBAR = 'var(--shell-statusbar-height, 27px)'
const render = (props: ShellLayoutProps) => renderToString(h(ShellLayout, props, h('p', null, 'page')))

describe('ShellLayout slots', () => {
  it('a hidden sidebar needs no sections and draws no app title rail', () => {
    const hidden = render({ sidebar: { hide: true }, appTitle: { title: 'Image board' } })
    const hiddenTitle = render({ sidebar: { hide: true }, appTitle: { hide: true } })
    const sidebarFalse = render({ sidebar: false, appTitle: { title: 'Image board' } })
    const noSidebar = render({ appTitle: { title: 'Image board' } })
    const bare = render({})
    for (const html of [hidden, hiddenTitle, sidebarFalse, noSidebar, bare]) {
      expect(html).not.toContain('shell-layout__sidebar-col')
      expect(html).not.toContain('class="app-title')
      expect(html).not.toContain('Image board</div>')
      expect(html).toContain('<p>page</p>')
    }

    // The app's mark leads the topbar instead, named for the app; with no title given or no topbar, nothing.
    const withTopbar = (props: ShellLayoutProps) => render({ topbar: { breadcrumbs: [{ label: 'Board' }] }, ...props })
    for (const html of [
      withTopbar({ sidebar: { hide: true }, appTitle: { title: 'Image board' } }),
      withTopbar({ sidebar: false, appTitle: { title: 'Image board' } }),
      withTopbar({ appTitle: { title: 'Image board' } }),
    ]) {
      expect(html).toContain('<div class="shell-layout__app-mark" role="img" aria-label="Image board">')
      expect(html).toContain('app-title__mark')
    }
    expect(withTopbar({ sidebar: { hide: true }, appTitle: { hide: true } })).not.toContain('shell-layout__app-mark')
    expect(withTopbar({ sidebar: { hide: true } })).not.toContain('shell-layout__app-mark')
    expect(render({ sidebar: { hide: true }, appTitle: { title: 'Image board' } })).not.toContain('shell-layout__app-mark')

    // A sidebar that is shown keeps the title in its header, and `hide: false` still needs sections.
    const shown = render({ sidebar: { sections }, appTitle: { title: 'Image board' } })
    expect(shown).toContain('shell-layout__sidebar-col')
    expect(shown).toContain('class="app-title')
    expect(shown).toContain('Image board')
    expect(shown).not.toContain('shell-layout__app-mark')
    const hideFalse = render({ sidebar: { hide: false, sections }, appTitle: { hide: true, title: 'Image board' } })
    expect(hideFalse).toContain('shell-layout__sidebar-col')
    expect(hideFalse).not.toContain('class="app-title')

    // @ts-expect-error a sidebar that is not hidden still needs its sections
    const needsSections: ShellLayoutProps = { sidebar: { hide: false } }
    // @ts-expect-error an app title that is not hidden still needs its title
    const needsTitle: ShellLayoutProps = { appTitle: { version: 'v1' } }
    expect([needsSections, needsTitle]).toHaveLength(2)
  })
})

// The chrome's heights are set by each shell on its own element (#705): they are in the server's HTML,
// per shell, and no stylesheet rule reaches for the page's root with :has().
describe('ShellLayout chrome variables', () => {
  const shellStyle = (html: string) => /<div class="shell-layout[^"]*"[^>]*style="([^"]*)"/.exec(html)?.[1] ?? ''
  const full = {
    titlebar: { title: 'App' },
    topbar: { breadcrumbs: [{ label: 'Board' }] },
    statusbar: { left: 'ok' },
  } as ShellLayoutProps

  it('sets the heights of the parts present, and 0px for the parts absent, on the shell itself', () => {
    const style = shellStyle(render(full))
    expect(style).toContain(`--shell-titlebar-h:calc(${TITLEBAR} + ${TOP});`)
    expect(style).toContain(`--shell-topbar-h:${TOPBAR};`)
    expect(style).toContain(`--shell-statusbar-h:calc(${STATUSBAR} + ${BOTTOM});`)
    expect(style).toContain(`--shell-sticky-top:calc(${TITLEBAR} + ${TOPBAR} + ${TOP})`)

    const bare = shellStyle(render({ topbar: full.topbar }))
    expect(bare).toContain('--shell-titlebar-h:0px')
    expect(bare).toContain(`--shell-topbar-h:calc(${TOPBAR} + ${TOP});`)
    expect(bare).toContain('--shell-statusbar-h:0px')
    expect(bare).toContain(`--shell-sticky-top:calc(0px + ${TOPBAR} + ${TOP})`)

    const none = shellStyle(render({}))
    expect(none).toContain('--shell-topbar-h:0px')
    expect(none).toContain(`--shell-sticky-top:${TOP};`) // no bar at the top edge: the inset itself (#755)
  })

  // The device's safe-area insets (#743): the bar at the top edge and the statusbar add them to their
  // heights, and the variables the layout is sized by follow. 0 unless the page sets `viewport-fit=cover`.
  it('adds the safe-area insets to the bars at the screen\'s edges, and to what is sized by them', () => {
    const style = shellStyle(render(full))
    // The titlebar takes the top inset, so the topbar under it does not.
    expect(style).toContain(`--shell-titlebar-inset:${TOP}`)
    expect(style).toContain('--shell-topbar-inset:0px')
    expect(style).toContain(`--shell-statusbar-inset:${BOTTOM}`)
    // Without a titlebar the topbar is the bar at the top edge.
    const bare = shellStyle(render({ topbar: full.topbar }))
    expect(bare).toContain('--shell-titlebar-inset:0px')
    expect(bare).toContain(`--shell-topbar-inset:${TOP}`)
    // Nothing drawn at an edge adds nothing.
    const none = shellStyle(render({}))
    expect(none).toContain('--shell-titlebar-inset:0px')
    expect(none).toContain('--shell-topbar-inset:0px')
    expect(none).toContain('--shell-statusbar-inset:0px')
    // The root's scroll-padding is the same sum as the bars, so anchors clear them.
    const css = /<style data-shell-root="">([^<]*)<\/style>/.exec(render(full))?.[1]
    expect(css).toContain(`scroll-padding-top:calc(${TITLEBAR} + ${TOPBAR} + ${TOP})`)
    expect(css).toContain(`scroll-padding-bottom:calc(${STATUSBAR} + ${BOTTOM})`)
  })

  // The bars' own heights are the app's variables (#752): ShellLayout builds the `-h` variables, the sticky
  // offset and the root's scroll-padding from them, with the bar's drawn height as the default, and adds the
  // inset on top. A bar that is absent is `0px`, not a variable.
  it('builds the heights from the bar-height variables, adds the insets on top, and keeps an absent bar at 0px', () => {
    const style = shellStyle(render(full))
    expect(style).toContain(`--shell-titlebar-h:calc(${TITLEBAR} + ${TOP});`)
    expect(style).toContain(`--shell-topbar-h:${TOPBAR};`)
    expect(style).toContain(`--shell-statusbar-h:calc(${STATUSBAR} + ${BOTTOM});`)
    expect(style).toContain(`--shell-sticky-top:calc(${TITLEBAR} + ${TOPBAR} + ${TOP})`)
    // The variables are not set by the shell: an app's, set on the root or above the shell, are the ones read.
    expect(style).not.toMatch(/--shell-(titlebar|topbar|mobile-header|statusbar)-height:/)

    // Without a titlebar the topbar is the bar at the top edge, and takes the inset on top of its own height.
    const bare = shellStyle(render({ topbar: full.topbar }))
    expect(bare).toContain(`--shell-titlebar-h:0px;`)
    expect(bare).toContain(`--shell-topbar-h:calc(${TOPBAR} + ${TOP});`)
    expect(bare).toContain('--shell-statusbar-h:0px;')
    expect(bare).toContain(`--shell-sticky-top:calc(0px + ${TOPBAR} + ${TOP})`)

    // The mobile header (its own variable) is drawn only once the client knows the viewport: the server's
    // HTML has none, and tests/shell-scroll.spec.ts sets the variable on a phone.
    expect(shellStyle(render({ sidebar: { sections } }))).toContain('--shell-topbar-h:0px;')

    // Nothing drawn, nothing to follow.
    const none = shellStyle(render({}))
    expect(none).toContain('--shell-titlebar-h:0px;')
    expect(none).toContain('--shell-topbar-h:0px;')
    expect(none).toContain('--shell-statusbar-h:0px;')
    expect(none).toContain(`--shell-sticky-top:${TOP};`) // no bar at the top edge: the inset itself (#755)

    // The root's scroll-padding reads the same variables, so a variable set on :root moves it with the bars.
    const css = /<style data-shell-root="">([^<]*)<\/style>/.exec(render(full))?.[1]
    expect(css).toContain(`scroll-padding-top:calc(${TITLEBAR} + ${TOPBAR} + ${TOP})`)
    expect(css).toContain(`scroll-padding-bottom:calc(${STATUSBAR} + ${BOTTOM})`)
    const topbarOnly = /<style data-shell-root="">([^<]*)<\/style>/.exec(render({ topbar: full.topbar }))?.[1]
    expect(topbarOnly).toContain(`scroll-padding-top:calc(0px + ${TOPBAR} + ${TOP});scroll-padding-bottom:${BOTTOM}`)

    // A shell that is not the page adds no inset, and follows the variables just the same.
    const embedded = shellStyle(render({ ...full, style: { '--shell-height': '300px' } as React.CSSProperties }))
    expect(embedded).toContain(`--shell-titlebar-h:${TITLEBAR};`)
    expect(embedded).toContain(`--shell-statusbar-h:${STATUSBAR};`)
    expect(embedded).toContain(`--shell-sticky-top:calc(${TITLEBAR} + ${TOPBAR})`)
  })

  it('leaves the insets out of a shell that is not the page: one embedded in a box or nested in another', () => {
    const embedded = shellStyle(render({ ...full, style: { '--shell-height': '300px' } as React.CSSProperties }))
    expect(embedded).toContain(`--shell-titlebar-h:${TITLEBAR};`)
    expect(embedded).toContain(`--shell-statusbar-h:${STATUSBAR};`)
    expect(embedded).toContain(`--shell-sticky-top:calc(${TITLEBAR} + ${TOPBAR})`)
    expect(embedded).toContain('--shell-titlebar-inset:0px')
    expect(embedded).toContain('--shell-statusbar-inset:0px')
  })

  // The side insets (#746): the bars' content, the sidebar column and the canvas move in; the sidebar column
  // also takes the top and bottom insets no bar does.
  it('sets the side insets and the sidebar column\'s insets for a shell that is the page, and 0px for one that is not', () => {
    const sidebar = { sections, activeItemId: 'home' }
    const withSidebar = shellStyle(render({ ...full, sidebar }))
    expect(withSidebar).toContain(`--shell-inset-left:${LEFT}`)
    expect(withSidebar).toContain(`--shell-inset-right:${RIGHT}`)
    // The sidebar column is at the left edge, so the topbar and canvas take none of it.
    expect(withSidebar).toContain('--shell-content-inset-left:0px')
    // A titlebar and a statusbar take the top and bottom insets, so the column takes none.
    expect(withSidebar).toContain('--shell-main-inset-top:0px')
    expect(withSidebar).toContain('--shell-main-inset-bottom:0px')

    // No sidebar column: the topbar and canvas are at the left edge.
    expect(shellStyle(render(full))).toContain(`--shell-content-inset-left:${LEFT}`)

    // No titlebar and no statusbar: the sidebar column reaches the notch and the home indicator.
    const bare = shellStyle(render({ topbar: full.topbar, sidebar }))
    expect(bare).toContain(`--shell-main-inset-top:${TOP}`)
    expect(bare).toContain(`--shell-main-inset-bottom:${BOTTOM}`)

    // A shell that is not the page (embedded in a box, nested in another) is at no edge.
    const embedded = shellStyle(render({ topbar: full.topbar, sidebar, style: { '--shell-height': '300px' } as React.CSSProperties }))
    for (const name of ['inset-left', 'inset-right', 'content-inset-left', 'main-inset-top', 'main-inset-bottom']) {
      expect(embedded).toContain(`--shell-${name}:0px`)
    }
  })

  // A page shell with no bar at the top edge has nothing else to take the top inset (#750): its canvas does.
  it('sets the canvas\'s top inset only for a page shell with nothing at the top edge', () => {
    const canvasTop = (props: ShellLayoutProps) => /--shell-canvas-inset-top:([^;"]*)/.exec(shellStyle(render(props)))?.[1]
    expect(canvasTop({})).toBe(TOP)
    expect(canvasTop({ statusbar: full.statusbar })).toBe(TOP)
    expect(canvasTop({ sidebar: { sections }, statusbar: full.statusbar })).toBe(TOP)
    // A titlebar or a topbar is the bar at the top edge.
    expect(canvasTop({ titlebar: full.titlebar })).toBe('0px')
    expect(canvasTop({ topbar: full.topbar })).toBe('0px')
    expect(canvasTop(full)).toBe('0px')
    // Hidden slots are not drawn.
    expect(canvasTop({ topbar: { ...full.topbar, hide: true } as ShellLayoutProps['topbar'] })).toBe(TOP)
    // A shell that is not the page is at no edge.
    expect(canvasTop({ style: { '--shell-height': '300px' } as React.CSSProperties })).toBe('0px')
  })

  // With no bar at the top edge the sticky offset and the root's scroll-padding-top are the inset too (#755),
  // so an app's own sticky element at `top: var(--shell-sticky-top)` sticks under the notch and an anchor
  // lands clear of it. Every other shell keeps the sum of its bars.
  it('takes the top inset for the sticky offset and the root\'s scroll-padding only for a page shell with nothing at the top edge', () => {
    const sticky = (props: ShellLayoutProps) => /--shell-sticky-top:([^;"]*)/.exec(shellStyle(render(props)))?.[1]
    const rootCss = (props: ShellLayoutProps) => /<style data-shell-root="">([^<]*)<\/style>/.exec(render(props))?.[1]
    const padding = (props: ShellLayoutProps) => /scroll-padding-top:([^;]*);/.exec(rootCss(props) ?? '')?.[1]
    const embedded = { style: { '--shell-height': '300px' } as React.CSSProperties }

    // Nothing at the top edge: no titlebar, no topbar (and no mobile header, which the server HTML never draws).
    for (const props of [
      {},
      { statusbar: full.statusbar },
      { sidebar: { sections }, statusbar: full.statusbar },
      { topbar: { ...full.topbar, hide: true } as ShellLayoutProps['topbar'] },
    ] as ShellLayoutProps[]) {
      expect(sticky(props)).toBe(TOP)
      expect(padding(props)).toBe(TOP)
    }

    // A bar at the top edge: the sum of the bars, the inset added once, on the bar at the edge.
    expect(sticky({ titlebar: full.titlebar })).toBe(`calc(${TITLEBAR} + 0px + ${TOP})`)
    expect(sticky({ topbar: full.topbar })).toBe(`calc(0px + ${TOPBAR} + ${TOP})`)
    expect(sticky(full)).toBe(`calc(${TITLEBAR} + ${TOPBAR} + ${TOP})`)
    expect(padding(full)).toBe(`calc(${TITLEBAR} + ${TOPBAR} + ${TOP})`)

    // A shell that is not the page has no inset to clear: bars or no bars. (It renders no root rules.)
    expect(sticky(embedded)).toBe('calc(0px + 0px)')
    expect(sticky({ ...embedded, titlebar: full.titlebar, topbar: full.topbar })).toBe(`calc(${TITLEBAR} + ${TOPBAR})`)
    expect(rootCss(embedded)).toBeUndefined()
  })

  it('keeps the app\'s own style, which wins over the variables, and an embedded height', () => {
    const embedded = render({
      ...full,
      style: { '--shell-height': '420px', '--shell-sticky-top': '10px', color: 'red' } as React.CSSProperties,
    })
    const style = shellStyle(embedded)
    expect(style).toContain('--shell-height:420px')
    expect(style).toContain('color:red')
    // Later in the style attribute, so it is the one the browser takes.
    expect(style.lastIndexOf('--shell-sticky-top:10px')).toBeGreaterThan(style.indexOf('--shell-sticky-top:calc'))
    expect(style).toContain(`--shell-titlebar-h:${TITLEBAR}`)
  })

  it('gives each shell its own, a nested one included', () => {
    const inner = renderToString(
      h(ShellLayout, { topbar: full.topbar }, h(ShellLayout, { ...full, style: { '--shell-height': '300px' } as React.CSSProperties }, 'inner'))
    )
    const styles = [...inner.matchAll(/<div class="shell-layout[^"]*"[^>]*style="([^"]*)"/g)].map((m) => m[1])
    expect(styles).toHaveLength(2)
    expect(styles[0]).toContain('--shell-titlebar-h:0px')
    expect(styles[1]).toContain(`--shell-titlebar-h:${TITLEBAR}`)
  })

  it('has no stylesheet rule that sets them on the page\'s root with :has()', () => {
    const css = readFileSync(resolve(__dirname, '../ShellLayout.css'), 'utf8')
    expect(css).not.toMatch(/:root:has\(/)
    expect(css).not.toMatch(/^:root[^{]*\{[^}]*--shell-(titlebar|topbar|statusbar)-h/m)
  })
})

// A page-level shell's rules for the page's root are in the server's HTML (#715): a <style> it renders, so
// `page#section` has its scroll-padding at the first paint and the window is the shell's colours before
// hydration. An embedded shell, given a `--shell-height`, renders none.
describe('ShellLayout root styling in server HTML', () => {
  const rootStyle = (html: string) => /<style data-shell-root="">([^<]*)<\/style>/.exec(html)?.[1]
  const full = {
    titlebar: { title: 'App' },
    topbar: { breadcrumbs: [{ label: 'Board' }] },
    statusbar: { left: 'ok' },
  } as ShellLayoutProps

  it('puts the nonce on the <style>', () => {
    expect(render({ ...full, nonce: 'abc123' } as ShellLayoutProps)).toContain('<style data-shell-root="" nonce="abc123">')
  })

  it('renders the root rules in the HTML a page-level shell serves', () => {
    const css = rootStyle(render(full))
    expect(css).toContain(`:root{scroll-padding-top:calc(${TITLEBAR} + ${TOPBAR} + ${TOP});scroll-padding-bottom:calc(${STATUSBAR} + ${BOTTOM});`)
    expect(css).toContain('background:rgb(var(--shell-bg))')
    expect(css).toContain('scrollbar-color:rgb(var(--shell-border-2)) transparent')
    // The dark canvas's background, and `body` taking the platform's scrollbar back, as written (not HTML-escaped).
    expect(css).toContain(':root:has(> body.dark-canvas){background:rgb(var(--shell-bg-2))}')
    expect(css).toContain(':where(:root) body{scrollbar-color:auto}')
  })

  it('sets the padding from the chrome the shell draws', () => {
    expect(rootStyle(render({ topbar: full.topbar }))).toContain(`scroll-padding-top:calc(0px + ${TOPBAR} + ${TOP});scroll-padding-bottom:${BOTTOM}`)
    expect(rootStyle(render({}))).toContain(`scroll-padding-top:${TOP};scroll-padding-bottom:${BOTTOM}`) // nothing at the top edge: the inset (#755)
  })

  it('renders none for a shell given a height, and none from a nested shell of one', () => {
    const embedded = render({ ...full, style: { '--shell-height': '300px' } as React.CSSProperties })
    expect(embedded).not.toContain('data-shell-root')

    const nested = renderToString(
      h(ShellLayout, full, h(ShellLayout, { ...full, style: { '--shell-height': '300px' } as React.CSSProperties }, 'inner'))
    )
    expect(nested.match(/data-shell-root/g)).toHaveLength(1)
  })

  it('leaves the colours and the padding out of the stylesheet, which has no rule for the root', () => {
    const css = readFileSync(resolve(__dirname, '../ShellLayout.css'), 'utf8')
    expect(css).not.toMatch(/^:root/m)
    expect(css).not.toContain('data-shell-page')
  })
})
