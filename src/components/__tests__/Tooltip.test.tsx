// @vitest-environment jsdom
// Tooltip (#665): the card renders in a portal by default, is placed by computeTooltipPosition, can be reached with the
// pointer, hides on Escape without moving focus, and keeps the trigger's own aria-describedby (WCAG 1.4.13).
import { act, createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { containsAcrossPortals } from '../../hooks/useDropdownPortal'
import { Modal } from '../Modal'
import { Tooltip, type TooltipProps } from '../Tooltip'
import { mount, pressKey, unmountAll } from './domHelpers'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  unmountAll()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

// React derives pointerenter / pointerleave from pointerover / pointerout and their relatedTarget.
const over = (el: Element, from: Element | null = document.body) =>
  act(() => void el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, relatedTarget: from })))
const out = (el: Element, to: Element | null = document.body) =>
  act(() => void el.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: to })))

const tip = (props: Partial<TooltipProps> = {}, trigger: Record<string, unknown> = {}) =>
  h(Tooltip, { content: 'Reload schema', delay: 0, ...props } as TooltipProps, h('button', { type: 'button', ...trigger }, 'Reload'))

const button = () => document.querySelector('button')!
const wrapper = () => document.querySelector('.tooltip-wrapper')!
const card = () => document.querySelector<HTMLElement>('[role="tooltip"]')

/** Hovers the trigger and runs the show delay. */
function hover() {
  over(button())
  advance(0)
}

describe('Tooltip portal', () => {
  it('renders the card in document.body, outside the wrapper and an overflow:hidden container', () => {
    mount(h('div', { id: 'clip', style: { overflow: 'hidden' } }, tip()))
    hover()
    const el = card()!
    expect(el.parentElement).toBe(document.body)
    expect(el.closest('#clip')).toBeNull()
    expect(wrapper().contains(el)).toBe(false)
    expect(el.classList.contains('tooltip--portal')).toBe(true)
    expect(el.textContent).toBe('Reload schema')
  })

  it('keeps the .tooltip-wrapper span around the trigger', () => {
    mount(tip())
    expect(wrapper().tagName).toBe('SPAN')
    expect(wrapper().contains(button())).toBe(true)
  })

  it('removes the card from the body when it hides', () => {
    mount(tip())
    hover()
    out(button())
    advance(100)
    expect(card()).toBeNull()
    expect(document.body.querySelectorAll('[role="tooltip"]')).toHaveLength(0)
  })

  it('places the card from the trigger rect: above when there is room, flipped below when there is not', () => {
    const rects = new Map<string, Partial<DOMRect>>()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const r = (this.classList.contains('tooltip-wrapper') ? rects.get('anchor') : this.getAttribute('role') === 'tooltip' ? rects.get('card') : undefined) ?? {}
      const { top = 0, left = 0, width = 0, height = 0 } = r
      return { top, left, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect
    })
    rects.set('card', { width: 100, height: 30 })

    rects.set('anchor', { top: 200, left: 300, width: 60, height: 20 })
    mount(tip())
    hover()
    expect(card()!.style.top).toBe('164px') // 200 - 6 offset - 30 card height
    expect(card()!.style.left).toBe('280px') // centred on the trigger: 330 - 50
    expect(card()!.dataset.placement).toBe('top')
    out(button())
    advance(100)

    rects.set('anchor', { top: 2, left: 300, width: 60, height: 20 })
    hover()
    expect(card()!.style.top).toBe('28px') // 22 + 6
    expect(card()!.dataset.placement).toBe('bottom')
  })

  it('keeps the card inside the viewport at a horizontal edge', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const card = this.getAttribute('role') === 'tooltip'
      const r = card ? { top: 0, left: 0, width: 100, height: 30 } : { top: 200, left: 0, width: 20, height: 20 }
      return { ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() {} } as DOMRect
    })
    mount(tip())
    hover()
    expect(card()!.style.left).toBe('4px') // clamped by the 4px margin, not -30
  })

  it('re-measures on scroll and resize while open', () => {
    let top = 300
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const isCard = this.getAttribute('role') === 'tooltip'
      const r = isCard ? { top: 0, left: 0, width: 100, height: 30 } : { top, left: 300, width: 60, height: 20 }
      return { ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() {} } as DOMRect
    })
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    mount(tip())
    hover()
    expect(card()!.style.top).toBe('264px')
    top = 400
    act(() => void window.dispatchEvent(new Event('scroll')))
    act(() => frames.splice(0).forEach((cb) => cb(0)))
    expect(card()!.style.top).toBe('364px')
    top = 150
    act(() => void window.dispatchEvent(new Event('resize')))
    act(() => frames.splice(0).forEach((cb) => cb(0)))
    expect(card()!.style.top).toBe('114px')
    vi.unstubAllGlobals()
  })
})

describe('Tooltip host and containment', () => {
  it('renders in the nearest [data-overlay-root] instead of document.body', () => {
    mount(h('div', { id: 'root', 'data-overlay-root': '' }, tip()))
    hover()
    expect(document.getElementById('root')!.contains(card())).toBe(true)
    expect(card()!.parentElement).not.toBe(document.body)
  })

  it('counts a click on the portalled card as inside the surface that holds the trigger', () => {
    const m = mount(h('div', { id: 'panel' }, tip()))
    hover()
    const panel = document.getElementById('panel')!
    expect(panel.contains(card())).toBe(false)
    expect(containsAcrossPortals(panel, card())).toBe(true)
    expect(containsAcrossPortals(document.createElement('div'), card())).toBe(false)
    m.unmount()
  })

  it('draws nothing for an open portalled tooltip on the server, and does not touch document', () => {
    const html = renderToString(tip({ open: true }))
    expect(html).toContain('tooltip-wrapper')
    expect(html).not.toContain('role="tooltip"')
  })

  it('draws a portal={false} open tooltip inline on the server', () => {
    expect(renderToString(tip({ open: true, portal: false }))).toContain('role="tooltip"')
  })
})

describe('Tooltip portal={false}', () => {
  it('keeps the card inside the wrapper, placed with CSS, as before', () => {
    mount(tip({ portal: false, placement: 'bottom' }))
    hover()
    const el = card()!
    expect(el.parentElement).toBe(wrapper())
    expect(el.className).toBe('tooltip tooltip--bottom')
    expect(el.style.top).toBe('')
  })

  it('still hides on Escape and keeps aria-describedby', () => {
    mount(tip({ portal: false }, { 'aria-describedby': 'hint' }))
    hover()
    expect(button().getAttribute('aria-describedby')).toMatch(/^hint .+/)
    pressKey('Escape')
    expect(card()).toBeNull()
  })
})

describe('Tooltip Escape (WCAG 1.4.13 dismissible)', () => {
  it('hides the card and leaves focus on the trigger', () => {
    mount(tip())
    act(() => button().focus())
    advance(0)
    expect(card()).not.toBeNull()
    pressKey('Escape')
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(button())
  })

  it('does not come back until the pointer or focus enters again', () => {
    mount(tip())
    hover()
    pressKey('Escape')
    advance(1000)
    expect(card()).toBeNull()
    out(button())
    advance(100)
    hover()
    expect(card()).not.toBeNull()
  })

  it('ignores other keys', () => {
    mount(tip())
    hover()
    pressKey('Enter')
    expect(card()).not.toBeNull()
  })

  it('inside a Modal: the first Escape hides the tooltip, the second closes the Modal', () => {
    const onClose = vi.fn()
    mount(h(Modal, { open: true, onClose, title: 'Rename' } as never, tip({}, { className: 'inside' })))
    over(document.querySelector('.inside')!)
    advance(0)
    expect(card()).not.toBeNull()
    pressKey('Escape')
    expect(card()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not hide a controlled tooltip and does not swallow Escape for an overlay below it', () => {
    const onClose = vi.fn()
    mount(h(Modal, { open: true, onClose, title: 'Rename' } as never, tip({ open: true })))
    expect(card()).not.toBeNull()
    pressKey('Escape')
    expect(card()).not.toBeNull()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('Tooltip aria-describedby', () => {
  it("appends the tooltip's id to the trigger's own aria-describedby while shown", () => {
    mount(tip({ id: 'tip-1' }, { 'aria-describedby': 'hint other' }))
    expect(button().getAttribute('aria-describedby')).toBe('hint other')
    hover()
    expect(button().getAttribute('aria-describedby')).toBe('hint other tip-1')
    expect(card()!.id).toBe('tip-1')
  })

  it('sets just the tooltip id when the trigger has none, and restores the trigger when hidden', () => {
    mount(tip({ id: 'tip-1' }))
    expect(button().hasAttribute('aria-describedby')).toBe(false)
    hover()
    expect(button().getAttribute('aria-describedby')).toBe('tip-1')
    pressKey('Escape')
    expect(button().hasAttribute('aria-describedby')).toBe(false)
  })

  it('does not repeat the id when the trigger already lists it', () => {
    mount(tip({ id: 'tip-1' }, { 'aria-describedby': 'tip-1' }))
    hover()
    expect(button().getAttribute('aria-describedby')).toBe('tip-1')
  })
})

describe('Tooltip hoverable (WCAG 1.4.13 hoverable, persistent)', () => {
  it('stays open while the pointer crosses the gap onto the card, and hides after it leaves', () => {
    mount(tip())
    hover()
    out(button()) // into the gap between trigger and card
    advance(50)
    expect(card()).not.toBeNull()
    over(card()!) // onto the card
    advance(500)
    expect(card()).not.toBeNull()
    out(card()!)
    advance(99)
    expect(card()).not.toBeNull()
    advance(1)
    expect(card()).toBeNull()
  })

  it('hides a short time after the pointer leaves the trigger without reaching the card', () => {
    mount(tip())
    hover()
    out(button())
    advance(99)
    expect(card()).not.toBeNull()
    advance(1)
    expect(card()).toBeNull()
  })

  it('stays open while the pointer returns to the trigger', () => {
    mount(tip())
    hover()
    out(button())
    advance(60)
    over(button())
    advance(500)
    expect(card()).not.toBeNull()
  })

  it('hides at once when focus leaves the trigger', () => {
    mount(tip())
    act(() => button().focus())
    advance(0)
    act(() => button().blur())
    expect(card()).toBeNull()
  })
})

describe('Tooltip props', () => {
  it('forwards ref to the .tooltip-wrapper span', () => {
    const ref = createRef<HTMLSpanElement>()
    mount(h(Tooltip, { content: 'x', ref } as never, h('button', { type: 'button' }, 'a')))
    expect(ref.current).toBe(wrapper())
  })

  it('forwards a callback ref', () => {
    const ref = vi.fn()
    mount(h(Tooltip, { content: 'x', ref } as never, h('button', { type: 'button' }, 'a')))
    expect(ref).toHaveBeenCalledWith(wrapper())
  })

  it('puts data-testid, aria-* and style on the card, not the wrapper', () => {
    mount(tip({ 'data-testid': 'tip', 'aria-label': 'Hint', style: { color: 'red' }, className: 'extra' } as never))
    hover()
    expect(card()!.getAttribute('data-testid')).toBe('tip')
    expect(card()!.getAttribute('aria-label')).toBe('Hint')
    expect(card()!.style.color).toBe('red')
    expect(card()!.classList.contains('extra')).toBe(true)
    expect(card()!.getAttribute('role')).toBe('tooltip')
    expect(wrapper().hasAttribute('data-testid')).toBe(false)
  })

  it('shows nothing for null content or when disabled', () => {
    mount(tip({ content: null }))
    hover()
    expect(card()).toBeNull()
    unmountAll()
    mount(tip({ disabled: true }))
    hover()
    expect(card()).toBeNull()
  })

  it('follows `open` when controlled, in the portal', () => {
    const m = mount(tip({ open: false }))
    expect(card()).toBeNull()
    m.render(tip({ open: true }))
    expect(card()!.parentElement).toBe(document.body)
    m.render(tip({ open: false }))
    expect(card()).toBeNull()
  })
})
