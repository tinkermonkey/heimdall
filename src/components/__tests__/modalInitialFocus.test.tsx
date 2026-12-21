// @vitest-environment jsdom
// Modal `initialFocus` and the typed ConfirmDialog's focus (#718). Mounted in jsdom, so the focus trap runs the way it
// does in a browser: it focuses an element when the modal opens and gives focus back when it closes.
import { afterEach, describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { ConfirmDialog } from '../ConfirmDialog'
import { Modal } from '../Modal'
import { mount, unmountAll } from './domHelpers'

afterEach(unmountAll)

const modal = (props: Record<string, unknown> = {}, open = true) =>
  h(
    Modal,
    { open, onClose: () => {}, title: 'Rename', ...props } as never,
    h('input', { className: 'name', defaultValue: 'a' }),
    h('input', { className: 'other', defaultValue: 'b' }),
    h('input', { className: 'locked', disabled: true }),
  )

const confirm = (props: Record<string, unknown> = {}) =>
  h(ConfirmDialog, {
    open: true,
    onClose: () => {},
    onConfirm: () => {},
    title: 'Delete class',
    message: 'Delete cls_organism? 47 individuals will be unlinked.',
    ...props,
  } as never)

const close = () => document.querySelector<HTMLButtonElement>('.modal__close')!
const el = (selector: string) => document.querySelector<HTMLElement>(selector)!

describe('Modal initialFocus (#718)', () => {
  it('focuses the first focusable element, the close button, by default', () => {
    mount(modal())
    expect(document.activeElement).toBe(close())
  })

  it('focuses the element a selector names', () => {
    mount(modal({ initialFocus: '.name' }))
    expect(document.activeElement).toBe(el('.name'))
  })

  it('falls back to the first focusable element when the selector matches nothing', () => {
    mount(modal({ initialFocus: '.missing' }))
    expect(document.activeElement).toBe(close())
  })

  it('falls back to the first focusable element when the selector is not valid CSS', () => {
    mount(modal({ initialFocus: '.name[' }))
    expect(document.activeElement).toBe(close())
  })

  it('falls back to the first focusable element when the match is disabled', () => {
    mount(modal({ initialFocus: '.locked' }))
    expect(document.activeElement).toBe(close())
  })

  it('gives focus back to the opener when the modal closes', () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const view = mount(modal({ initialFocus: '.name' }, false))
    view.render(modal({ initialFocus: '.name' }, true))
    expect(document.activeElement).toBe(el('.name'))
    view.render(modal({ initialFocus: '.name' }, false))
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })
})

describe('ConfirmDialog opening focus (#718)', () => {
  it('opens a typed dialog with focus in the input', () => {
    mount(confirm({ confirmText: 'cls_organism' }))
    expect(document.activeElement).toBe(el('.confirm-dialog__typed input'))
  })

  it('opens a dialog without confirmText as it always did, with focus on the close button', () => {
    mount(confirm())
    expect(document.activeElement).toBe(close())
  })

  it('falls back to the first focusable element when a typed dialog opens already loading', () => {
    mount(confirm({ confirmText: 'cls_organism', loading: true }))
    // The input and Cancel are disabled and the close button is locked, so Confirm (aria-disabled, focusable) is first.
    expect(document.activeElement).toBe(document.querySelector('.confirm-dialog__footer button:last-child'))
  })

  it('lets a caller aim initialFocus elsewhere', () => {
    mount(confirm({ confirmText: 'cls_organism', initialFocus: '.confirm-dialog__footer button:first-child' }))
    expect(document.activeElement).toBe(document.querySelector('.confirm-dialog__footer button:first-child'))
  })
})
