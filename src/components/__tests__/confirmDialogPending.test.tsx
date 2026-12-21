// @vitest-environment jsdom
// ConfirmDialog `loading`, `confirmDisabled` and `confirmText` (#668). Mounted in jsdom, so Escape, clicks and typing
// reach the component the way a browser's do; the default dialog's markup is compared with a plain render.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConfirmDialog } from '../ConfirmDialog'
import { click, mount, pressKey, typeInto, unmountAll } from './domHelpers'

afterEach(unmountAll)

const dialog = (props: Record<string, unknown> = {}) =>
  h(ConfirmDialog, {
    open: true,
    onClose: () => {},
    onConfirm: () => {},
    title: 'Delete class',
    message: 'Delete cls_organism? 47 individuals will be unlinked.',
    confirmLabel: 'Delete',
    ...props,
  } as never)

const buttons = () => {
  const [cancel, confirm] = Array.from(document.querySelectorAll<HTMLButtonElement>('.confirm-dialog__footer button'))
  return { cancel, confirm }
}
const input = () => document.querySelector<HTMLInputElement>('.confirm-dialog__typed input')
const root = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const pressEnter = (el: Element) => pressKey('Enter', el)

describe('ConfirmDialog pending state (#668)', () => {
  it('loading disables both buttons, spins Confirm, sets aria-busy and blocks closing', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    mount(dialog({ loading: true, onClose, onConfirm }))
    const { cancel, confirm } = buttons()
    expect(cancel.disabled).toBe(true)
    // Confirm is `loading` (aria-disabled, busy), not `disabled`, so it keeps focus; a click does nothing.
    expect(confirm.getAttribute('aria-disabled')).toBe('true')
    expect(confirm.getAttribute('aria-busy')).toBe('true')
    expect(confirm.querySelector('.btn__spinner')).not.toBeNull()
    expect(root().getAttribute('aria-busy')).toBe('true')
    click(cancel)
    click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
    // Escape, the backdrop and × do nothing; × is in place, disabled.
    pressKey('Escape')
    click(document.querySelector('.modal-backdrop')!)
    const close = document.querySelector<HTMLButtonElement>('.modal__close')!
    expect(close.disabled).toBe(true)
    click(close)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('hands focus to Confirm when loading disables the input that held it', () => {
    const view = mount(dialog({ confirmText: 'cls_organism' }))
    input()!.focus()
    expect(document.activeElement).toBe(input())
    view.render(dialog({ confirmText: 'cls_organism', loading: true }))
    expect(document.activeElement).toBe(buttons().confirm)
  })

  it('closes again, with the spinner gone, once loading clears', () => {
    const onClose = vi.fn()
    const view = mount(dialog({ loading: true, onClose }))
    view.render(dialog({ loading: false, onClose }))
    const { cancel, confirm } = buttons()
    expect(cancel.disabled).toBe(false)
    expect(confirm.disabled).toBe(false)
    expect(confirm.querySelector('.btn__spinner')).toBeNull()
    expect(root().hasAttribute('aria-busy')).toBe(false)
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('confirmDisabled disables Confirm and leaves Cancel', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    mount(dialog({ confirmDisabled: true, onClose, onConfirm }))
    const { cancel, confirm } = buttons()
    expect(confirm.disabled).toBe(true)
    expect(cancel.disabled).toBe(false)
    click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
    click(cancel)
    expect(onClose).toHaveBeenCalledTimes(1)
    // It is not a pending state: no spinner, no aria-busy, and Escape still closes.
    expect(root().hasAttribute('aria-busy')).toBe(false)
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('confirmText gates Confirm and Enter on an exact match', () => {
    const onConfirm = vi.fn()
    mount(dialog({ confirmText: 'cls_organism', onConfirm }))
    const field = input()!
    const label = document.querySelector('.confirm-dialog__typed label')!
    expect(label.textContent).toBe('Type cls_organism to confirm')
    expect(label.querySelector('code')!.textContent).toBe('cls_organism')
    expect(label.getAttribute('for')).toBe(field.id)
    expect(field.classList.contains('text-input--mono')).toBe(true)
    expect(buttons().confirm.disabled).toBe(true)

    // Enter on an empty or partial input confirms nothing.
    pressEnter(field)
    typeInto(field, 'cls_organ')
    expect(buttons().confirm.disabled).toBe(true)
    pressEnter(field)
    // Case and spaces count.
    for (const wrong of ['CLS_ORGANISM', 'cls_organism ', ' cls_organism']) {
      typeInto(field, wrong)
      expect(buttons().confirm.disabled).toBe(true)
      pressEnter(field)
    }
    expect(onConfirm).not.toHaveBeenCalled()

    typeInto(field, 'cls_organism')
    expect(buttons().confirm.disabled).toBe(false)
    click(buttons().confirm)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    pressEnter(field)
    expect(onConfirm).toHaveBeenCalledTimes(2)
  })

  it('confirmText stays gated by confirmDisabled and by loading, Enter included', () => {
    const onConfirm = vi.fn()
    const view = mount(dialog({ confirmText: 'x', confirmDisabled: true, onConfirm }))
    typeInto(input()!, 'x')
    expect(buttons().confirm.disabled).toBe(true)
    pressEnter(input()!)
    view.render(dialog({ confirmText: 'x', loading: true, onConfirm }))
    expect(input()!.disabled).toBe(true)
    pressEnter(input()!)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('confirmText clears when the dialog closes', () => {
    const view = mount(dialog({ confirmText: 'cls_organism' }))
    typeInto(input()!, 'cls_organism')
    expect(buttons().confirm.disabled).toBe(false)
    view.render(dialog({ confirmText: 'cls_organism', open: false }))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    view.render(dialog({ confirmText: 'cls_organism', open: true }))
    expect(input()!.value).toBe('')
    expect(buttons().confirm.disabled).toBe(true)
  })

  it('an empty confirmText gates nothing', () => {
    mount(dialog({ confirmText: '' }))
    expect(input()).toBeNull()
    expect(buttons().confirm.disabled).toBe(false)
  })

  it('the default dialog has no input, no aria-busy and enabled buttons', () => {
    const html = renderToStaticMarkup(dialog())
    expect(html).not.toContain('<input')
    expect(html).not.toContain('aria-busy')
    expect(html).not.toContain('disabled')
    expect(html).not.toContain('btn--loading')
    expect(html).not.toContain('confirm-dialog__typed')
    // Spelling the new props out at their defaults changes nothing.
    expect(renderToStaticMarkup(dialog({ loading: false, confirmDisabled: false, confirmText: undefined }))).toBe(html)
  })
})
