// @vitest-environment jsdom
// Modal `dismissible` (#668): false makes Escape and a backdrop click do nothing and leaves the close button
// in place, dimmed and disabled. Mounted in jsdom: Escape comes from the shared document listener.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Modal } from '../Modal'
import { click, mount, pressKey, unmountAll } from './domHelpers'

afterEach(unmountAll)

const modal = (props: Record<string, unknown> = {}) =>
  h(Modal, { open: true, onClose: () => {}, title: 'Delete class', children: 'body', ...props } as never)

const closeButton = () => document.querySelector<HTMLButtonElement>('.modal__close')!
const backdrop = () => document.querySelector<HTMLElement>('.modal-backdrop')!

describe('Modal dismissible (#668)', () => {
  it('closes on Escape, a backdrop click and the close button by default', () => {
    const onClose = vi.fn()
    mount(modal({ onClose }))
    expect(closeButton().disabled).toBe(false)
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    click(backdrop())
    expect(onClose).toHaveBeenCalledTimes(2)
    click(closeButton())
    expect(onClose).toHaveBeenCalledTimes(3)
    // `dismissible={true}` is the same as leaving it out.
    expect(renderToStaticMarkup(modal({ dismissible: true }))).toBe(renderToStaticMarkup(modal()))
  })

  it('Escape and a backdrop click do nothing with dismissible false', () => {
    const onClose = vi.fn()
    mount(modal({ onClose, dismissible: false }))
    pressKey('Escape')
    click(backdrop())
    // A click inside the dialog is no backdrop click either way.
    click(document.querySelector('.modal__body')!)
    expect(onClose).not.toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('a modal that cannot be dismissed still takes Escape, so an overlay under it stays open', () => {
    const under = vi.fn()
    const top = vi.fn()
    mount(h('div', null, modal({ onClose: under, title: 'Under' }), modal({ onClose: top, dismissible: false, title: 'Top' })))
    pressKey('Escape')
    expect(under).not.toHaveBeenCalled()
    expect(top).not.toHaveBeenCalled()
  })

  it('the close button stays, dimmed and disabled, with dismissible false', () => {
    const onClose = vi.fn()
    mount(modal({ onClose, dismissible: false }))
    const button = closeButton()
    expect(button).not.toBeNull()
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-label')).toBe('Close dialog')
    click(button)
    expect(onClose).not.toHaveBeenCalled()
    // The dimming is the stylesheet's (`.modal__close:disabled`); the markup is the one a default modal has plus `disabled`.
    expect(renderToStaticMarkup(modal({ dismissible: false }))).toBe(
      renderToStaticMarkup(modal()).replace('class="modal__close"', 'class="modal__close" disabled=""')
    )
  })

  it('dismisses again once dismissible turns back on', () => {
    const onClose = vi.fn()
    const view = mount(modal({ onClose, dismissible: false }))
    pressKey('Escape')
    expect(onClose).not.toHaveBeenCalled()
    view.render(modal({ onClose, dismissible: true }))
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(closeButton().disabled).toBe(false)
  })
})
