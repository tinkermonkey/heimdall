// @vitest-environment jsdom
// DropZone (#616): the overlay shows while a file is dragged over and hides after, a status region announces the
// label, element mode sits on the target's rectangle, and a disabled zone draws nothing.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement as h, createRef } from 'react'
import { DropZone, type DropZoneProps } from '../DropZone'
import { mount, unmountAll } from './domHelpers'

afterEach(() => {
  unmountAll()
  document.body.replaceChildren()
})

function drag(node: EventTarget, type: string, types = ['Files'], files: File[] = []) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: { types, files, dropEffect: 'none' } })
  act(() => {
    node.dispatchEvent(event)
  })
}

const overlay = () => document.querySelector<HTMLElement>('.drop-zone')
const status = () => document.querySelector<HTMLElement>('[role="status"]')

const zone = (props: Partial<DropZoneProps> = {}) => h(DropZone, { onFiles: () => {}, ...props })

describe('DropZone (window)', () => {
  it('draws no overlay until a file is dragged over, and an empty status region', () => {
    mount(zone())
    expect(overlay()).toBeNull()
    expect(status()).not.toBeNull()
    expect(status()!.textContent).toBe('')
  })

  it('shows the label on an overlay while a file is dragged over, then removes it on leave', () => {
    mount(zone({ label: 'Drop to find similar images' }))
    drag(document.body, 'dragenter')
    const el = overlay()!
    expect(el).not.toBeNull()
    expect(el.textContent).toBe('Drop to find similar images')
    expect(el.className).toBe('drop-zone')
    expect(el.parentElement).toBe(document.body)
    drag(document.body, 'dragleave')
    expect(overlay()).toBeNull()
  })

  it('uses "Drop files here" without a label', () => {
    mount(zone())
    drag(document.body, 'dragenter')
    expect(overlay()!.textContent).toBe('Drop files here')
  })

  it('announces the label in a polite status region that is there before the drag, and clears it after', () => {
    mount(zone({ label: 'Drop to add' }))
    const region = status()!
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(region.getAttribute('aria-atomic')).toBe('true')
    expect(region.className).toContain('heimdall-visually-hidden')
    drag(document.body, 'dragenter')
    expect(status()).toBe(region) // the same node, so the change is announced
    expect(region.textContent).toBe('Drop to add')
    drag(document.body, 'dragleave')
    expect(region.textContent).toBe('')
  })

  it('hides the overlay from assistive technology, since the status region says it', () => {
    mount(zone())
    drag(document.body, 'dragenter')
    expect(overlay()!.getAttribute('aria-hidden')).toBe('true')
  })

  it('stays away for a drag that carries no files', () => {
    mount(zone())
    drag(document.body, 'dragenter', ['text/plain'])
    expect(overlay()).toBeNull()
    expect(status()!.textContent).toBe('')
  })

  it('hides the overlay after a drop and passes the files on', () => {
    const onFiles = vi.fn()
    mount(zone({ onFiles }))
    drag(document.body, 'dragenter')
    const f = new File(['x'], 'a.png', { type: 'image/png' })
    drag(document.body, 'drop', ['Files'], [f])
    expect(overlay()).toBeNull()
    expect(onFiles).toHaveBeenCalledWith([f])
  })

  it('renders nothing while enabled is false, and nothing reacts', () => {
    mount(zone({ enabled: false }))
    drag(document.body, 'dragenter')
    expect(overlay()).toBeNull()
    expect(status()).toBeNull()
  })

  it('removes its overlay and status region on unmount', () => {
    const m = mount(zone())
    drag(document.body, 'dragenter')
    m.unmount()
    expect(overlay()).toBeNull()
    expect(status()).toBeNull()
  })
})

describe('DropZone (element)', () => {
  const setup = (props: Partial<DropZoneProps> = {}) => {
    const ref = createRef<HTMLDivElement>()
    const Page = () =>
      h('div', null, h('div', { id: 'target', ref }, h('span', { id: 'child' })), h('div', { id: 'outside' }), h(DropZone, { onFiles: () => {}, target: ref, ...props }))
    return mount(h(Page))
  }

  it('shows the overlay for a drag over the element, placed on its rectangle, and not for one outside it', () => {
    setup()
    const target = document.getElementById('target')!
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 40, left: 20, width: 300, height: 200 } as DOMRect)
    drag(document.getElementById('outside')!, 'dragenter')
    expect(overlay()).toBeNull()
    drag(document.getElementById('child')!, 'dragenter')
    const el = overlay()!
    expect(el.className).toBe('drop-zone drop-zone--element')
    expect(el.style.top).toBe('40px')
    expect(el.style.left).toBe('20px')
    expect(el.style.width).toBe('300px')
    expect(el.style.height).toBe('200px')
    drag(document.getElementById('child')!, 'dragleave')
    expect(overlay()).toBeNull()
  })

  it('follows the element when the page scrolls during the drag', () => {
    setup()
    const target = document.getElementById('target')!
    const rect = vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 40, left: 20, width: 300, height: 200 } as DOMRect)
    drag(target, 'dragenter')
    rect.mockReturnValue({ top: 10, left: 20, width: 300, height: 200 } as DOMRect)
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    expect(overlay()!.style.top).toBe('10px')
  })
})
