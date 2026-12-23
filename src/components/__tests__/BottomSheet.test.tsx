// @vitest-environment jsdom
// BottomSheet (#612): controlled and uncontrolled snap, the handle (click, Enter, Arrow Up and Down), a swipe
// choosing the nearest or the flung snap point, reduced motion, and the disclosure attributes.
import { act, createElement as h, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BottomSheet, type BottomSheetProps } from '../BottomSheet'
import { click, mount, unmountAll } from './domHelpers'

const CONTAINER = 800
const POINTS: BottomSheetProps['snapPoints'] = [56, '62%', '100%']

/** jsdom lays nothing out: the sheet's container is 800px tall and the sheet is as tall as its inline height says. */
const container = document.createElement('div')
Object.defineProperty(container, 'clientHeight', { configurable: true, get: () => CONTAINER })

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => container })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      const height = this.style.height
      if (height.endsWith('%')) return (parseFloat(height) / 100) * CONTAINER
      return parseFloat(height) || 0
    },
  })
})
afterEach(() => {
  unmountAll()
  vi.restoreAllMocks()
  delete (HTMLElement.prototype as { offsetParent?: unknown }).offsetParent
  delete (HTMLElement.prototype as { offsetHeight?: unknown }).offsetHeight
  delete (window as { matchMedia?: unknown }).matchMedia
})

const sheet = () => document.querySelector<HTMLElement>('.bottom-sheet')!
const handle = () => document.querySelector<HTMLButtonElement>('.bottom-sheet__handle')!
const head = () => document.querySelector<HTMLElement>('.bottom-sheet__head')!
const body = () => document.querySelector<HTMLElement>('.bottom-sheet__body') as HTMLElement & { inert: boolean }
const heightOf = () => sheet().style.height

const render = (props: Partial<BottomSheetProps> = {}) =>
  mount(h(BottomSheet, { snapPoints: POINTS, 'aria-label': 'Board', header: h('span', null, 'Board'), ...props }, h('button', { type: 'button' }, 'Inside')))

const key = (k: string, target: Element = handle()) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  })

/**
 * A pointer event at `y`, `t` ms into the gesture. The event's own timestamp is real time, which a test cannot hold still,
 * so it is replaced; it starts at 1000 because React reads a timestamp of 0 as none and uses the clock.
 */
const pointer = (type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', y: number, t: number, target: Element = head(), pointerId = 1) =>
  act(() => {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, clientY: y, pointerId, pointerType: 'touch', isPrimary: pointerId === 1 })
    Object.defineProperty(event, 'timeStamp', { value: 1000 + t })
    target.dispatchEvent(event)
  })

/** A swipe of `moves` ([y, t] steps) after a press at `[y0, 0]`, lifted at the last one. */
const swipe = (y0: number, moves: [number, number][], target: Element = head()) => {
  pointer('pointerdown', y0, 0, target)
  for (const [y, t] of moves) pointer('pointermove', y, t, target)
  const [y, t] = moves[moves.length - 1]
  pointer('pointerup', y, t, target)
}

describe('rendering', () => {
  it('starts at the first snap point, sized in px for a number and in percent for a string', () => {
    render()
    expect(heightOf()).toBe('56px')
    expect(sheet().getAttribute('role')).toBe('region')
    expect(sheet().getAttribute('aria-label')).toBe('Board')
    render({ defaultSnap: 1 })
    expect(document.querySelectorAll<HTMLElement>('.bottom-sheet')[1].style.height).toBe('62%')
  })
  it('shows the header beside the handle and the children in the body', () => {
    render()
    expect(head().textContent).toContain('Board')
    expect(body().textContent).toBe('Inside')
  })
  it('holds a snap that is out of range to the last snap point', () => {
    render({ snap: 9, onSnapChange: () => {} })
    expect(heightOf()).toBe('100%')
  })
  it('names the handle, by default and by handleLabel', () => {
    render()
    expect(handle().getAttribute('aria-label')).toBe('Resize sheet')
    render({ handleLabel: 'Hauteur' })
    expect(document.querySelectorAll('.bottom-sheet__handle')[1].getAttribute('aria-label')).toBe('Hauteur')
  })
  it('is not modal: no backdrop, no dialog role, no aria-modal, and the body does not lock scrolling', () => {
    render({ defaultSnap: 2 })
    expect(document.querySelector('[aria-modal]')).toBeNull()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })
})

describe('the handle as a disclosure button', () => {
  it('is a button with aria-expanded false at the peek and true above it, and aria-controls naming the body', () => {
    render()
    expect(handle().tagName).toBe('BUTTON')
    expect(handle().getAttribute('aria-expanded')).toBe('false')
    expect(handle().getAttribute('aria-controls')).toBe(body().id)
    expect(body().id).not.toBe('')
    click(handle())
    expect(handle().getAttribute('aria-expanded')).toBe('true')
    click(handle())
    click(handle())
    expect(handle().getAttribute('aria-expanded')).toBe('false')
  })
  it('makes the body inert at the peek and live above it, keeping it mounted', () => {
    render()
    expect(body().inert).toBe(true)
    expect(body().textContent).toBe('Inside')
    click(handle())
    expect(body().inert).toBe(false)
  })
  it('moves to the next snap point on a click and wraps from the last to the first', () => {
    render()
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      seen.push(heightOf())
      click(handle())
    }
    expect(seen).toEqual(['56px', '62%', '100%', '56px'])
  })
  it('toggles between two snap points', () => {
    render({ snapPoints: [56, '50%'] })
    click(handle())
    expect(heightOf()).toBe('50%')
    click(handle())
    expect(heightOf()).toBe('56px')
  })
  it('is a native button, so Enter and Space reach the same click (the Playwright spec presses the keys)', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    // A browser turns Enter on a focused button into a click; jsdom does not, so the click stands in.
    expect(handle().type).toBe('button')
    click(handle())
    expect(onSnapChange).toHaveBeenCalledWith(1)
  })
  it('moves up on Arrow Up and down on Arrow Down, and stops at the ends', () => {
    render()
    key('ArrowDown')
    expect(heightOf()).toBe('56px')
    key('ArrowUp')
    expect(heightOf()).toBe('62%')
    key('ArrowUp')
    expect(heightOf()).toBe('100%')
    key('ArrowUp')
    expect(heightOf()).toBe('100%')
    key('ArrowDown')
    expect(heightOf()).toBe('62%')
  })
  it('cancels the arrow keys it takes, and leaves the others', () => {
    render()
    const up = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    act(() => {
      handle().dispatchEvent(up)
      handle().dispatchEvent(tab)
    })
    expect(up.defaultPrevented).toBe(true)
    expect(tab.defaultPrevented).toBe(false)
  })
  it('is disabled with a single snap point, since there is nowhere to go', () => {
    render({ snapPoints: [56] })
    expect(handle().disabled).toBe(true)
  })
})

describe('uncontrolled', () => {
  it('holds its own snap, starting at defaultSnap, and reports each change', () => {
    const onSnapChange = vi.fn()
    render({ defaultSnap: 1, onSnapChange })
    expect(heightOf()).toBe('62%')
    click(handle())
    expect(heightOf()).toBe('100%')
    key('ArrowDown')
    expect(heightOf()).toBe('62%')
    expect(onSnapChange.mock.calls).toEqual([[2], [1]])
  })
  it('does not call onSnapChange when nothing moved', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    key('ArrowDown')
    expect(onSnapChange).not.toHaveBeenCalled()
  })
})

describe('controlled', () => {
  it('shows the snap it is given and only asks for a change: the parent decides', () => {
    const onSnapChange = vi.fn()
    render({ snap: 1, onSnapChange })
    click(handle())
    expect(onSnapChange).toHaveBeenCalledWith(2)
    expect(heightOf()).toBe('62%')
  })
  it('follows the parent when it accepts the change and when it moves the sheet itself', () => {
    let setFromOutside!: (n: number) => void
    function Parent() {
      const [snap, setSnap] = useState(0)
      setFromOutside = setSnap
      return h(BottomSheet, { snapPoints: POINTS, snap, onSnapChange: setSnap, 'aria-label': 'Board' })
    }
    mount(h(Parent))
    click(handle())
    expect(heightOf()).toBe('62%')
    act(() => setFromOutside(2))
    expect(heightOf()).toBe('100%')
    expect(handle().getAttribute('aria-expanded')).toBe('true')
  })
  it('springs back to the controlled snap when a swipe is refused', () => {
    render({ snap: 0, onSnapChange: () => {} })
    swipe(700, [[600, 50], [400, 100], [300, 400]])
    expect(heightOf()).toBe('56px')
  })
})

describe('focus when the body goes inert', () => {
  it('moves focus from the body to the handle when the sheet collapses, so it is not dropped to the page', () => {
    render({ defaultSnap: 1 })
    const inside = body().querySelector<HTMLButtonElement>('button')!
    inside.focus()
    expect(document.activeElement).toBe(inside)
    swipe(300, [[500, 1000], [700, 2000]])
    expect(body().inert).toBe(true)
    expect(document.activeElement).toBe(handle())
  })
  it('leaves focus alone when it is outside the body', () => {
    render({ defaultSnap: 1 })
    handle().focus()
    key('ArrowDown')
    expect(document.activeElement).toBe(handle())
  })
})

describe('swipe', () => {
  it('follows the pointer while it moves, between the lowest and highest snap point', () => {
    render()
    pointer('pointerdown', 700, 0)
    pointer('pointermove', 600, 50)
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(true)
    expect(heightOf()).toBe('156px')
    pointer('pointermove', -500, 100)
    expect(heightOf()).toBe('800px')
    pointer('pointermove', 900, 150)
    expect(heightOf()).toBe('56px')
  })
  it('ignores a press that has not moved far enough to be a swipe', () => {
    render()
    pointer('pointerdown', 700, 0)
    pointer('pointermove', 697, 50)
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(false)
    pointer('pointerup', 697, 60)
    expect(heightOf()).toBe('56px')
  })
  it('settles on the nearest snap point when the pointer lifts slowly', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    // 56 + 400 = 456px: nearer the 62% (496px) than the peek or the top.
    swipe(700, [[500, 1000], [300, 2000]])
    expect(onSnapChange).toHaveBeenLastCalledWith(1)
    expect(heightOf()).toBe('62%')
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(false)
  })
  it('settles back on the peek when the drag was short', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    swipe(700, [[690, 1000], [660, 2000]])
    expect(onSnapChange).not.toHaveBeenCalled()
    expect(heightOf()).toBe('56px')
  })
  it('goes to the next snap point up on a fast flick, even from a short drag', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    // 30px up in 20ms is 1.5px/ms: a fling, though the sheet is only 86px tall when it lifts.
    swipe(700, [[690, 10], [670, 20]])
    expect(onSnapChange).toHaveBeenLastCalledWith(1)
    expect(heightOf()).toBe('62%')
  })
  it('goes to the next snap point down on a fast downward flick', () => {
    const onSnapChange = vi.fn()
    render({ defaultSnap: 2, onSnapChange })
    swipe(100, [[110, 10], [140, 20]])
    expect(onSnapChange).toHaveBeenLastCalledWith(1)
    expect(heightOf()).toBe('62%')
  })
  it('does not fling when the pointer slowed before it lifted', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    // Fast to begin with (10px a ms), then 0.1px a ms for the last 100ms: it lifts at 306px, nearest the 62%, and goes no further.
    swipe(700, [[600, 10], [500, 20], [460, 400], [450, 500]])
    expect(onSnapChange.mock.calls).toEqual([[1]])
  })
  it('works from the header as from the handle', () => {
    render()
    swipe(700, [[500, 1000], [300, 2000]], document.querySelector('.bottom-sheet__header')!)
    expect(heightOf()).toBe('62%')
  })
  it('does not treat the click that ends a drag on the handle as a press', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    swipe(700, [[500, 1000], [300, 2000]], handle())
    click(handle())
    expect(onSnapChange.mock.calls).toEqual([[1]])
  })
  it('takes the click of a plain tap on the handle', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    pointer('pointerdown', 700, 0, handle())
    pointer('pointerup', 700, 40, handle())
    click(handle())
    expect(onSnapChange).toHaveBeenCalledWith(1)
  })
  it('lets a press on a header button stay that button’s click until the pointer moves', () => {
    const onClick = vi.fn()
    render({ header: h('button', { type: 'button', className: 'in-header', onClick }, 'Rename') })
    const button = document.querySelector<HTMLElement>('.in-header')!
    pointer('pointerdown', 700, 0, button)
    pointer('pointerup', 700, 40, button)
    click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(heightOf()).toBe('56px')
  })
  it('drops the swipe when the browser cancels the pointer', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    pointer('pointerdown', 700, 0)
    pointer('pointermove', 400, 100)
    pointer('pointercancel', 400, 120)
    expect(onSnapChange).not.toHaveBeenCalled()
    expect(heightOf()).toBe('56px')
  })
  it('starts a new swipe after a press whose lift never came', () => {
    const onSnapChange = vi.fn()
    render({ onSnapChange })
    pointer('pointerdown', 700, 0)
    swipe(700, [[500, 1000], [300, 2000]])
    expect(onSnapChange).toHaveBeenLastCalledWith(1)
  })
  it('settles at the snap point when a press that moved and never lifted is followed by a tap', () => {
    render()
    pointer('pointerdown', 700, 0)
    pointer('pointermove', 500, 50)
    expect(heightOf()).toBe('256px')
    // The lift never came (the window lost focus). The next press ends that gesture and drops its drag height.
    pointer('pointerdown', 700, 5000, handle())
    pointer('pointerup', 700, 5040, handle())
    click(handle())
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(false)
    expect(heightOf()).toBe('62%')
  })
  it('leaves a press that a header control already handled to that control', () => {
    render({ header: h('input', { type: 'range', className: 'in-header', onPointerDown: (e: { preventDefault: () => void }) => e.preventDefault() }) })
    const control = document.querySelector<HTMLElement>('.in-header')!
    pointer('pointerdown', 700, 0, control)
    pointer('pointermove', 400, 100, control)
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(false)
    expect(heightOf()).toBe('56px')
  })
  it('takes no swipe with a single snap point', () => {
    render({ snapPoints: [56] })
    pointer('pointerdown', 700, 0)
    pointer('pointermove', 400, 100)
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(false)
  })
  it('keeps to the first pointer when a second finger comes down', () => {
    render()
    pointer('pointerdown', 700, 0, head(), 1)
    pointer('pointerdown', 300, 10, head(), 2)
    pointer('pointermove', 100, 20, head(), 2)
    expect(sheet().classList.contains('bottom-sheet--dragging')).toBe(false)
  })
})

describe('reduced motion', () => {
  const prefer = (reduce: boolean) => {
    window.matchMedia = ((query: string) => ({ matches: reduce && query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} })) as never
  }
  it('marks the sheet so its CSS drops the height transition, when the person asks for less motion', () => {
    prefer(true)
    render()
    expect(sheet().getAttribute('data-motion')).toBe('reduced')
  })
  it('keeps the transition otherwise', () => {
    prefer(false)
    render()
    expect(sheet().hasAttribute('data-motion')).toBe(false)
  })
})

describe('props', () => {
  it('passes className, style and other attributes to the sheet, and lets a consumer set z-index', () => {
    render({ className: 'mine', style: { zIndex: 30 }, id: 'board-sheet' })
    expect(sheet().classList.contains('mine')).toBe(true)
    expect(sheet().style.zIndex).toBe('30')
    expect(sheet().id).toBe('board-sheet')
  })
  it('forwards its ref to the sheet', () => {
    let got: HTMLDivElement | null = null
    render({ ref: (el: HTMLDivElement | null) => (got = el) } as never)
    expect(got).toBe(sheet())
  })
})
