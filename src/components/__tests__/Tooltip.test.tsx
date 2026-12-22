// @vitest-environment jsdom
// Tooltip (#665, #757): the card renders in a portal by default, is placed by computeTooltipPosition, can be reached with the
// pointer and pressed while the trigger holds focus, hides on Escape without moving focus, keeps the trigger's own
// aria-describedby (WCAG 1.4.13), and reports every show and dismissal through onOpenChange.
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

  it('points aria-describedby at the card only where the card is in the document', () => {
    // Portalled: nothing is drawn on the server, so nothing may name its id.
    expect(renderToString(tip({ open: true, id: 'tip-1' }))).not.toContain('aria-describedby')
    // Inline: the card is in the markup, so the trigger names it.
    const inline = renderToString(tip({ open: true, portal: false, id: 'tip-1' }))
    expect(inline).toContain('aria-describedby="tip-1"')
    expect(inline).toContain('id="tip-1"')
  })

  it('names the card once it is drawn on the client', () => {
    mount(tip({ open: true, id: 'tip-1' }))
    expect(button().getAttribute('aria-describedby')).toBe('tip-1')
    expect(document.getElementById('tip-1')).toBe(card())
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

// A press on the card moves focus off the trigger before the press ends: to a link in the card, or to the body.
describe('Tooltip card press while the trigger holds focus (#757)', () => {
  const pointerDown = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
  const pointerUp = () => act(() => void window.dispatchEvent(new MouseEvent('pointerup')))
  const withLink = () => tip({ content: h('span', null, 'Docs: ', h('a', { href: '#docs', 'data-testid': 'docs' }, 'open the guide')) })
  const focusTrigger = () => {
    act(() => button().focus())
    advance(0)
  }

  it('stays open when a press on the card text takes focus off the trigger', () => {
    mount(tip())
    focusTrigger()
    pointerDown(card()!)
    act(() => button().blur()) // focus goes to the body: a blur with no relatedTarget
    expect(card()).not.toBeNull()
    pointerUp()
    advance(500)
    expect(card()).not.toBeNull()
  })

  it('does not keep ignoring blurs after a press that never got its pointerup (a context menu took it)', () => {
    mount(tip())
    focusTrigger()
    pointerDown(card()!)
    act(() => void window.dispatchEvent(new MouseEvent('contextmenu')))
    act(() => button().blur())
    expect(card()).toBeNull()
  })

  it('does not keep ignoring blurs once the card has gone', () => {
    mount(tip())
    focusTrigger()
    pointerDown(card()!)
    pressKey('Escape') // the card goes with the press still down and no pointerup coming
    expect(card()).toBeNull()
    act(() => button().blur())
    focusTrigger()
    expect(card()).not.toBeNull()
    act(() => button().blur())
    expect(card()).toBeNull()
  })

  it('hides on a blur once the press is over', () => {
    mount(tip())
    focusTrigger()
    pointerDown(card()!)
    pointerUp()
    act(() => button().blur())
    expect(card()).toBeNull()
  })

  it('stays open when focus moves from the trigger to a link in the card', () => {
    mount(withLink())
    focusTrigger()
    const link = document.querySelector<HTMLElement>('[data-testid="docs"]')!
    act(() => link.focus())
    expect(document.activeElement).toBe(link)
    expect(card()).not.toBeNull()
  })

  it('hides when focus leaves the card for somewhere else', () => {
    mount(withLink())
    focusTrigger()
    const link = document.querySelector<HTMLElement>('[data-testid="docs"]')!
    act(() => link.focus())
    act(() => link.blur())
    expect(card()).toBeNull()
  })

  it('stays open when focus moves from the card back to the trigger', () => {
    mount(withLink())
    focusTrigger()
    const link = document.querySelector<HTMLElement>('[data-testid="docs"]')!
    act(() => link.focus())
    act(() => button().focus())
    expect(card()).not.toBeNull()
  })

  it('stays open when focus moves to another element inside the wrapper', () => {
    mount(
      h(
        Tooltip,
        { content: 'Reload schema', delay: 0 } as TooltipProps,
        h('div', null, h('button', { type: 'button', id: 'one' }, 'One'), h('button', { type: 'button', id: 'two' }, 'Two')),
      ),
    )
    act(() => document.querySelector<HTMLElement>('#one')!.focus())
    advance(0)
    act(() => document.querySelector<HTMLElement>('#two')!.focus())
    expect(card()).not.toBeNull()
  })

  it('still hides at once when focus goes to an element outside the card and the wrapper', () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    mount(tip())
    focusTrigger()
    act(() => outside.focus())
    expect(card()).toBeNull()
    outside.remove()
  })

  it('passes a pointerdown on the card to the app handler', () => {
    const onPointerDown = vi.fn()
    mount(tip({ onPointerDown } as never))
    hover()
    pointerDown(card()!)
    expect(onPointerDown).toHaveBeenCalledTimes(1)
    pointerUp()
  })
})

// WCAG 1.4.13 persistent: the card stays until the hover or the focus that showed it is removed. While the trigger holds
// keyboard focus, the pointer passing over and off no longer hides it; blur and Escape still do (#765).
describe('Tooltip pointer leave while the trigger holds focus (#765)', () => {
  // jsdom's :focus-visible depends on the last input it saw, so these tests decide it themselves: the focused element
  // matches. What the browser counts as keyboard focus (Tab yes, a mouse click on a button no) is in tooltip-portal.spec.ts.
  beforeEach(() => {
    const matches = Element.prototype.matches
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' ? this === document.activeElement : matches.call(this, selector)
    })
  })

  const focusTrigger = () => {
    act(() => button().focus())
    advance(0)
  }

  it('a focus-opened tooltip stays when the pointer passes over the trigger and off', () => {
    mount(tip())
    focusTrigger()
    expect(card()).not.toBeNull()
    over(button())
    advance(300)
    out(button())
    advance(1000)
    expect(card()).not.toBeNull()
    expect(document.activeElement).toBe(button())
  })

  it('stays when the pointer crosses onto the card and off', () => {
    mount(tip())
    focusTrigger()
    out(button()) // starts toward the card
    over(card()!)
    advance(300)
    out(card()!)
    advance(1000)
    expect(card()).not.toBeNull()
  })

  it('hides on blur after the pointer has passed', () => {
    mount(tip())
    focusTrigger()
    over(button())
    out(button())
    advance(1000)
    expect(card()).not.toBeNull()
    act(() => button().blur())
    expect(card()).toBeNull()
  })

  it('hides on Escape after the pointer has passed, and focus stays on the trigger', () => {
    mount(tip())
    focusTrigger()
    over(button())
    out(button())
    advance(1000)
    expect(card()).not.toBeNull()
    pressKey('Escape')
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(button())
  })

  it('a hover-only open still hides after 100ms when the pointer leaves', () => {
    mount(tip())
    hover()
    out(button())
    advance(99)
    expect(card()).not.toBeNull()
    advance(1)
    expect(card()).toBeNull()
  })

  it('focus on another element does not hold the card', () => {
    mount(h('div', null, tip(), h('input', { 'aria-label': 'other' })))
    hover()
    act(() => document.querySelector<HTMLInputElement>('input')!.focus())
    out(button())
    advance(100)
    expect(card()).toBeNull()
  })

  it('focus arriving during the hide delay cancels the hide', () => {
    mount(tip())
    hover()
    out(button())
    advance(60)
    act(() => button().focus())
    advance(1000)
    expect(card()).not.toBeNull()
  })

  it('a hover after Escape does not bring back a card the pointer then keeps', () => {
    mount(tip())
    focusTrigger()
    pressKey('Escape')
    expect(card()).toBeNull()
    over(button())
    advance(300)
    expect(card()).not.toBeNull()
    out(button())
    advance(100)
    expect(card()).toBeNull()
  })

  it('a focus show still pending is not cancelled by the pointer passing over the trigger', () => {
    mount(tip({ delay: 200 }))
    act(() => button().focus())
    advance(50)
    over(button())
    out(button())
    advance(300)
    expect(card()).not.toBeNull()
  })

  it('focus the browser does not count as keyboard focus (a mouse click on a button) does not hold the card', () => {
    mount(tip())
    const matches = Element.prototype.matches as unknown as { mockImplementation: (f: () => boolean) => void }
    matches.mockImplementation(() => false)
    focusTrigger()
    expect(card()).not.toBeNull()
    out(button())
    advance(100)
    expect(card()).toBeNull()
  })

  it('where :focus-visible is not supported, focus on the trigger holds the card', () => {
    mount(tip())
    const matches = Element.prototype.matches as unknown as { mockImplementation: (f: () => boolean) => void }
    matches.mockImplementation(() => {
      throw new SyntaxError('not a valid selector')
    })
    focusTrigger()
    expect(card()).not.toBeNull()
    out(button())
    advance(1000)
    expect(card()).not.toBeNull()
  })

  it('a controlled tooltip is not asked to close by pointer leave while focused, and is asked on blur', () => {
    const onOpenChange = vi.fn()
    mount(tip({ open: true, onOpenChange }))
    act(() => button().focus())
    onOpenChange.mockClear()
    over(button())
    out(button())
    advance(1000)
    expect(onOpenChange).not.toHaveBeenCalled()
    act(() => button().blur())
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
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

describe('Tooltip onOpenChange and defaultOpen (#757)', () => {
  it('fires true on the delayed hover show and false on pointer leave, once each', () => {
    const onOpenChange = vi.fn()
    mount(tip({ delay: 200, onOpenChange }))
    over(button())
    advance(199)
    expect(onOpenChange).not.toHaveBeenCalled()
    advance(1)
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    out(button())
    advance(100)
    expect(onOpenChange).toHaveBeenCalledTimes(2)
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
  })

  it('fires true on focus and false on blur', () => {
    const onOpenChange = vi.fn()
    mount(tip({ onOpenChange }))
    act(() => button().focus())
    advance(0)
    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    act(() => button().blur())
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(onOpenChange).toHaveBeenCalledTimes(2)
  })

  it('fires false on Escape, once, and not again when the pointer then leaves', () => {
    const onOpenChange = vi.fn()
    mount(tip({ onOpenChange }))
    hover()
    onOpenChange.mockClear()
    pressKey('Escape')
    expect(card()).toBeNull()
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    out(button())
    advance(100)
    expect(onOpenChange).toHaveBeenCalledTimes(1)
  })

  it('does not fire for a state it is already in: hovering a tooltip that is shown', () => {
    const onOpenChange = vi.fn()
    mount(tip({ onOpenChange }))
    hover()
    onOpenChange.mockClear()
    over(button())
    advance(500)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('fires false when disabled turns on while it is shown', () => {
    const onOpenChange = vi.fn()
    const m = mount(tip({ onOpenChange }))
    hover()
    onOpenChange.mockClear()
    m.render(tip({ onOpenChange, disabled: true }))
    expect(card()).toBeNull()
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('a controlled tooltip asks to close when disabled turns on while it is shown', () => {
    const onOpenChange = vi.fn()
    const m = mount(tip({ open: true, onOpenChange }))
    m.render(tip({ open: true, onOpenChange, disabled: true }))
    expect(card()).toBeNull()
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('uses the latest callback', () => {
    const first = vi.fn()
    const second = vi.fn()
    const m = mount(tip({ onOpenChange: first }))
    hover()
    m.render(tip({ onOpenChange: second }))
    pressKey('Escape')
    expect(second).toHaveBeenCalledWith(false)
    expect(first).not.toHaveBeenCalledWith(false)
  })

  describe('controlled with onOpenChange', () => {
    it('is on the Escape stack while open: Escape asks to close it and does not reach the Modal under it', () => {
      const onClose = vi.fn()
      const onOpenChange = vi.fn()
      mount(h(Modal, { open: true, onClose, title: 'Rename' } as never, tip({ open: true, onOpenChange })))
      pressKey('Escape')
      expect(onOpenChange).toHaveBeenCalledTimes(1)
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(onClose).not.toHaveBeenCalled()
      expect(card()).not.toBeNull() // the app has not updated `open` yet
    })

    it('the app that follows the request closes it, and the next Escape closes the Modal', () => {
      const onClose = vi.fn()
      const view = (open: boolean, onOpenChange: (open: boolean) => void) =>
        h(Modal, { open: true, onClose, title: 'Rename' } as never, tip({ open, onOpenChange }))
      let open = true
      const onOpenChange = vi.fn((next: boolean) => {
        open = next
      })
      const m = mount(view(open, onOpenChange))
      pressKey('Escape')
      m.render(view(open, onOpenChange))
      expect(card()).toBeNull()
      pressKey('Escape')
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('is off the stack while closed: Escape goes to the Modal', () => {
      const onClose = vi.fn()
      const onOpenChange = vi.fn()
      mount(h(Modal, { open: true, onClose, title: 'Rename' } as never, tip({ open: false, onOpenChange })))
      pressKey('Escape')
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('asks to close on pointer leave and on blur, and to open on hover', () => {
      const onOpenChange = vi.fn()
      const m = mount(tip({ open: false, onOpenChange }))
      hover()
      expect(onOpenChange).toHaveBeenLastCalledWith(true)
      expect(card()).toBeNull() // `open` is the app's: nothing shows until it says so
      m.render(tip({ open: true, onOpenChange }))
      onOpenChange.mockClear()
      out(button())
      advance(100)
      expect(onOpenChange).toHaveBeenCalledWith(false)
      onOpenChange.mockClear()
      act(() => button().focus())
      act(() => button().blur())
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('does not ask to open while it is already open', () => {
      const onOpenChange = vi.fn()
      mount(tip({ open: true, onOpenChange }))
      hover()
      expect(onOpenChange).not.toHaveBeenCalled()
    })
  })

  describe('controlled with no onOpenChange (unchanged)', () => {
    it('is not on the Escape stack: Escape reaches the Modal and the card stays', () => {
      const onClose = vi.fn()
      mount(h(Modal, { open: true, onClose, title: 'Rename' } as never, tip({ open: true })))
      pressKey('Escape')
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(card()).not.toBeNull()
    })

    it('ignores hover, focus and blur', () => {
      mount(tip({ open: true }))
      out(button())
      advance(500)
      expect(card()).not.toBeNull()
      act(() => button().focus())
      act(() => button().blur())
      expect(card()).not.toBeNull()
    })
  })

  describe('defaultOpen', () => {
    it('starts shown, and Escape hides it and reports it', () => {
      const onOpenChange = vi.fn()
      mount(tip({ defaultOpen: true, onOpenChange }))
      expect(card()).not.toBeNull()
      expect(onOpenChange).not.toHaveBeenCalled()
      pressKey('Escape')
      expect(card()).toBeNull()
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('starts hidden by default', () => {
      mount(tip())
      expect(card()).toBeNull()
    })

    it('then follows hover and focus as an uncontrolled tooltip does', () => {
      mount(tip({ defaultOpen: true }))
      out(button())
      advance(100)
      expect(card()).toBeNull()
      hover()
      expect(card()).not.toBeNull()
    })

    it('is ignored when `open` is set', () => {
      mount(tip({ defaultOpen: true, open: false }))
      expect(card()).toBeNull()
    })
  })
})
