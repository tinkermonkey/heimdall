// ShellLayout slots: a sidebar left out, `false` or hidden without `sections` (#608), and no app
// title rail without a sidebar, only its mark in the topbar (#609). Server render, so no window is needed.
// The types are checked by `tsc --noEmit`: a line that must not compile carries @ts-expect-error.
import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { ShellLayout, type ShellLayoutProps } from '../ShellLayout'

const sections = [{ items: [{ id: 'home', label: 'Home' }] }]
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
