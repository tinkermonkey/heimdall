// `open` on the six overlays (#684): the only open-state prop, since `isOpen` was removed in 0.27.0 (#711).
// Server rendered, so no window is needed: a closed overlay renders nothing, an open one renders its dialog or alert.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Modal } from '../Modal'
import { ConfirmDialog } from '../ConfirmDialog'
import { Drawer } from '../Drawer'
import { CommandPalette } from '../CommandPalette'
import { Toast } from '../Toast'
import { WorkspaceSwitcherDialog } from '../WorkspaceSwitcherDialog'

const noop = () => {}

const overlays: Array<[string, ComponentType<never>, Record<string, unknown>]> = [
  ['Modal', Modal as never, { onClose: noop, title: 'Modal title', children: 'body' }],
  ['ConfirmDialog', ConfirmDialog as never, { onClose: noop, onConfirm: noop, title: 'Confirm title', message: 'Sure?' }],
  ['Drawer', Drawer as never, { onClose: noop, title: 'Drawer title', children: 'body' }],
  ['CommandPalette', CommandPalette as never, { onClose: noop, commands: [] }],
  ['Toast', Toast as never, { onClose: noop, title: 'Toast title' }],
  ['WorkspaceSwitcherDialog', WorkspaceSwitcherDialog as never, { onClose: noop, onPickRecent: noop, title: 'Workspace title' }],
]

const render = (Component: ComponentType<never>, props: Record<string, unknown>) =>
  renderToStaticMarkup(h(Component as ComponentType<Record<string, unknown>>, props))

afterEach(() => vi.restoreAllMocks())

describe.each(overlays)('%s open state (#684)', (_name, Component, base) => {
  it('is shown by `open`', () => {
    expect(render(Component, { ...base, open: true })).not.toBe('')
  })

  it('is hidden by `open={false}` and by leaving it out', () => {
    expect(render(Component, { ...base, open: false })).toBe('')
    expect(render(Component, { ...base })).toBe('')
  })

  it('warns about nothing and leaves `open` off the DOM', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const html = render(Component, { ...base, open: true })
    expect(error).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
    expect(html).not.toMatch(/\sopen=/i)
  })
})
