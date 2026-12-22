// @vitest-environment jsdom
// Lightbox (#676): the keys, the swipe and the filmstrip, Escape with a nested overlay open, and focus.
import { act, createElement as h, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Lightbox, type LightboxProps } from '../Lightbox'
import { RowMenu } from '../RowMenu'
import { Modal } from '../Modal'
import { EntityPicker } from '../EntityPicker'
import { keyBelongsToControl, lightboxMove, swipeStep, SWIPE_MIN } from '../../utils/lightboxNavigation'
import { click, mount, pressKey, typeInto, unmountAll } from './domHelpers'

const scrollIntoView = vi.fn()

beforeEach(() => {
  scrollIntoView.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  unmountAll()
  vi.restoreAllMocks()
  delete (window as { matchMedia?: unknown }).matchMedia
})

const thumbs = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, src: `data:image/gif;base64,R0lGOD${i}`, alt: `Image ${i + 1}` }))

const lightbox = (props: Partial<LightboxProps> = {}) =>
  h(Lightbox, {
    open: true,
    onClose: () => {},
    label: 'Image viewer',
    index: 1,
    count: 4,
    onIndexChange: () => {},
    stage: h('div', { 'data-testid': 'stage' }, 'The image'),
    details: h('div', { 'data-testid': 'details' }, h('input', { 'aria-label': 'Caption' }), h('button', { type: 'button' }, 'Save')),
    thumbs: thumbs(4),
    ...props,
  } as LightboxProps)

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
const strip = () => document.querySelector<HTMLElement>('.lightbox__strip')
const thumbButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button.lightbox__thumb'))
const prev = () => document.querySelector<HTMLButtonElement>('[aria-label="Previous image"]')!
const next = () => document.querySelector<HTMLButtonElement>('[aria-label="Next image"]')!

/** A key pressed on `target`, which bubbles to the dialog's handler the way a real one does. */
const key = (k: string, target: Element = dialog(), init: KeyboardEventInit = {}) => {
  let event!: KeyboardEvent
  act(() => {
    event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
  })
  return event
}

/** A pointer event; jsdom has no PointerEvent constructor everywhere, so a MouseEvent carries the pointer fields. */
const pointer = (type: 'pointerdown' | 'pointerup', target: Element, x: number, y: number, pointerType = 'touch', pointerId = 1) => {
  act(() => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y })
    Object.defineProperties(e, { pointerType: { value: pointerType }, pointerId: { value: pointerId } })
    target.dispatchEvent(e)
  })
}
const swipe = (dx: number, dy = 0, pointerType = 'touch') => {
  const image = document.querySelector('.lightbox__image')!
  pointer('pointerdown', image, 200, 200, pointerType)
  pointer('pointerup', image, 200 + dx, 200 + dy, pointerType)
}

const frame = () => act(async () => void (await new Promise((r) => requestAnimationFrame(() => r(null)))))

describe('Lightbox frame', () => {
  it('renders a modal dialog named by label, with the stage, details and a default counter', () => {
    mount(lightbox())
    expect(dialog().getAttribute('aria-modal')).toBe('true')
    expect(dialog().getAttribute('aria-label')).toBe('Image viewer')
    expect(document.querySelector('[data-testid="stage"]')!.textContent).toBe('The image')
    expect(document.querySelector('[data-testid="details"]')).not.toBeNull()
    const counter = document.querySelector('.lightbox__counter')!
    expect(counter.getAttribute('aria-live')).toBe('polite')
    expect(counter.textContent).toBe('2 / 4')
  })

  it('takes the counter as given', () => {
    mount(lightbox({ counter: '2 / 4 · All' }))
    expect(document.querySelector('.lightbox__counter')!.textContent).toBe('2 / 4 · All')
  })

  it('renders nothing while closed', () => {
    mount(lightbox({ open: false }))
    expect(dialog()).toBeNull()
  })

  it('leaves the details column out when there are no details', () => {
    mount(lightbox({ details: undefined }))
    expect(document.querySelector('.lightbox__details')).toBeNull()
  })

  it('passes other props to the dialog and runs the caller\'s onKeyDown first', () => {
    const onKeyDown = vi.fn()
    mount(lightbox({ onKeyDown, 'data-testid': 'lb', className: 'mine' } as Partial<LightboxProps>))
    expect(dialog().getAttribute('data-testid')).toBe('lb')
    expect(dialog().classList.contains('mine')).toBe(true)
    key('x')
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })

  it('closes from the close button and from a click on the scrim, not from a click inside', () => {
    const onClose = vi.fn()
    mount(lightbox({ onClose }))
    click(document.querySelector('[data-testid="stage"]')!)
    expect(onClose).not.toHaveBeenCalled()
    click(document.querySelector('[aria-label="Close"]')!)
    expect(onClose).toHaveBeenCalledTimes(1)
    click(document.querySelector('.lightbox-backdrop')!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('Lightbox previous and next', () => {
  it('moves one image and stops at the ends without calling out', () => {
    const onIndexChange = vi.fn()
    const m = mount(lightbox({ onIndexChange, index: 1 }))
    click(next())
    expect(onIndexChange).toHaveBeenLastCalledWith(2)
    click(prev())
    expect(onIndexChange).toHaveBeenLastCalledWith(0)
    onIndexChange.mockClear()

    m.render(lightbox({ onIndexChange, index: 0 }))
    expect(prev().getAttribute('aria-disabled')).toBe('true')
    expect(next().getAttribute('aria-disabled')).toBe('false')
    click(prev())
    m.render(lightbox({ onIndexChange, index: 3 }))
    expect(next().getAttribute('aria-disabled')).toBe('true')
    click(next())
    expect(onIndexChange).not.toHaveBeenCalled()
  })
})

describe('Lightbox keys', () => {
  it('ArrowLeft and ArrowRight move one, Home and End jump to the ends', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange, index: 1 }))
    key('ArrowRight')
    expect(onIndexChange).toHaveBeenLastCalledWith(2)
    key('ArrowLeft')
    expect(onIndexChange).toHaveBeenLastCalledWith(0)
    key('End')
    expect(onIndexChange).toHaveBeenLastCalledWith(3)
    key('Home')
    expect(onIndexChange).toHaveBeenLastCalledWith(0)
  })

  it('stops at the ends: no wrap-around, and no call for a key that goes nowhere', () => {
    const onIndexChange = vi.fn()
    const m = mount(lightbox({ onIndexChange, index: 0 }))
    key('ArrowLeft')
    key('Home')
    m.render(lightbox({ onIndexChange, index: 3 }))
    key('ArrowRight')
    key('End')
    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it('claims the key it moves with and leaves the others alone', () => {
    mount(lightbox({ onIndexChange: vi.fn() }))
    expect(key('ArrowRight').defaultPrevented).toBe(true)
    expect(key('ArrowDown').defaultPrevented).toBe(false)
    expect(key('a').defaultPrevented).toBe(false)
  })

  it('ignores a key with a modifier held', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    key('ArrowRight', dialog(), { metaKey: true })
    key('ArrowRight', dialog(), { ctrlKey: true })
    key('ArrowRight', dialog(), { altKey: true })
    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it('leaves the keys to a field in the details', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    const input = document.querySelector('input')!
    const e = key('ArrowRight', input)
    key('Home', input)
    expect(onIndexChange).not.toHaveBeenCalled()
    expect(e.defaultPrevented).toBe(false)
  })

  it('leaves the keys to a menu and a listbox in the dialog', () => {
    const onIndexChange = vi.fn()
    mount(
      lightbox({
        onIndexChange,
        details: h('div', null, h('div', { role: 'listbox' }, h('div', { role: 'option', id: 'opt' }, 'One')), h('div', { role: 'menu' }, h('button', { role: 'menuitem', id: 'item' }, 'Do'))),
      })
    )
    key('ArrowRight', document.getElementById('opt')!)
    key('ArrowRight', document.getElementById('item')!)
    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it('runs a shortcut by its lower-case key and not while a field has the key', () => {
    const generate = vi.fn()
    mount(lightbox({ shortcuts: { g: generate } }))
    expect(key('G').defaultPrevented).toBe(true)
    expect(generate).toHaveBeenCalledTimes(1)
    key('g', document.querySelector('input')!)
    key('g', dialog(), { ctrlKey: true })
    expect(generate).toHaveBeenCalledTimes(1)
  })

  it('does not move on the keys while closed', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange, open: false }))
    pressKey('ArrowRight')
    expect(onIndexChange).not.toHaveBeenCalled()
  })
})

describe('Lightbox swipe', () => {
  it('a swipe left shows the next image, a swipe right the previous one', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange, index: 1 }))
    swipe(-SWIPE_MIN)
    expect(onIndexChange).toHaveBeenLastCalledWith(2)
    swipe(SWIPE_MIN)
    expect(onIndexChange).toHaveBeenLastCalledWith(0)
  })

  it('needs 48px: 47px does not move', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    swipe(-(SWIPE_MIN - 1))
    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it('is horizontal only: a mostly vertical drag does not move', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    swipe(-60, 80)
    swipe(-60, 60)
    expect(onIndexChange).not.toHaveBeenCalled()
    swipe(-60, 30)
    expect(onIndexChange).toHaveBeenCalledTimes(1)
  })

  it('is for touch: a mouse drag does not move', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    swipe(-100, 0, 'mouse')
    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it('stops at the ends', () => {
    const onIndexChange = vi.fn()
    const m = mount(lightbox({ onIndexChange, index: 0 }))
    swipe(100)
    m.render(lightbox({ onIndexChange, index: 3 }))
    swipe(-100)
    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it('ignores an up from a different pointer than the down', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    const image = document.querySelector('.lightbox__image')!
    pointer('pointerdown', image, 200, 200, 'touch', 1)
    pointer('pointerup', image, 100, 200, 'touch', 2)
    expect(onIndexChange).not.toHaveBeenCalled()
  })
})

describe('Lightbox filmstrip', () => {
  it('is one roving tab stop: the current thumb is tabbable and marked aria-current', () => {
    mount(lightbox({ index: 2 }))
    expect(strip()!.getAttribute('role')).toBe('group')
    const cells = thumbButtons()
    expect(cells.map((c) => c.tabIndex)).toEqual([-1, -1, 0, -1])
    expect(cells.map((c) => c.getAttribute('aria-current'))).toEqual([null, null, 'true', null])
    expect(cells[0].getAttribute('aria-label')).toBe('Image 1')
    expect(cells[0].querySelector('img')!.getAttribute('alt')).toBe('')
  })

  it('moves to a thumb when it is clicked', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    click(thumbButtons()[3])
    expect(onIndexChange).toHaveBeenCalledWith(3)
  })

  it('scrolls the current thumb into view when the index changes', () => {
    const m = mount(lightbox({ index: 0 }))
    scrollIntoView.mockClear()
    m.render(lightbox({ index: 3 }))
    expect(scrollIntoView).toHaveBeenCalled()
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(thumbButtons()[3])
  })

  it('an arrow key on a thumb moves, and focus follows the current thumb', async () => {
    function Controlled() {
      const [index, setIndex] = useState(1)
      return lightbox({ index, onIndexChange: setIndex })
    }
    mount(h(Controlled))
    act(() => thumbButtons()[1].focus())
    key('ArrowRight', thumbButtons()[1])
    await frame()
    expect(document.activeElement).toBe(thumbButtons()[2])
    expect(thumbButtons()[2].tabIndex).toBe(0)
    expect(document.querySelector('.lightbox__counter')!.textContent).toBe('3 / 4')
  })

  it('draws the pending cell where `at` says, as an image with its label', () => {
    mount(lightbox({ pending: { at: 2, label: 'Generating image' } }))
    const cells = Array.from(strip()!.children)
    expect(cells).toHaveLength(5)
    expect(cells[2].getAttribute('role')).toBe('img')
    expect(cells[2].getAttribute('aria-label')).toBe('Generating image')
    expect(cells[2].classList.contains('lightbox__thumb--pending')).toBe(true)
    expect(thumbButtons()).toHaveLength(4)
  })

  it('puts the pending cell at the end when `at` is the number of thumbs, and not past it', () => {
    const m = mount(lightbox({ pending: { at: 4, label: 'Generating image' } }))
    expect(strip()!.lastElementChild!.getAttribute('aria-label')).toBe('Generating image')
    m.render(lightbox({ pending: { at: 9, label: 'Generating image' } }))
    expect(strip()!.children).toHaveLength(4)
  })

  it('is left out for a single image, and with no thumbs', () => {
    const m = mount(lightbox({ thumbs: thumbs(1), count: 1, index: 0 }))
    expect(strip()).toBeNull()
    m.render(lightbox({ thumbs: undefined }))
    expect(strip()).toBeNull()
  })

  it('is not drawn on a phone', () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('max-width: 768px'), addEventListener() {}, removeEventListener() {} })) as never
    mount(lightbox())
    expect(strip()).toBeNull()
    expect(document.querySelector('.lightbox__thumb')).toBeNull()
  })
})

describe('Lightbox Escape', () => {
  const withMenu = (onClose: () => void): ReactNode =>
    lightbox({
      onClose,
      details: h(RowMenu, { actions: [{ id: 'delete', label: 'Delete' }], onAction: () => {}, triggerLabel: 'Image actions' }),
    })

  it('closes the viewer', () => {
    const onClose = vi.fn()
    mount(lightbox({ onClose }))
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('with a RowMenu open, the first Escape closes only the menu and the second closes the viewer', () => {
    const onClose = vi.fn()
    mount(withMenu(onClose))
    click(document.querySelector('[aria-label="Image actions"]')!)
    expect(document.querySelector('[role="menu"]')).not.toBeNull()

    pressKey('Escape')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(dialog()).not.toBeNull()

    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('arrow keys inside the open menu move the menu, not the viewer', () => {
    const onIndexChange = vi.fn()
    mount(
      lightbox({
        onIndexChange,
        details: h(RowMenu, { actions: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], onAction: () => {}, triggerLabel: 'Image actions' }),
      })
    )
    click(document.querySelector('[aria-label="Image actions"]')!)
    key('ArrowDown', document.querySelector('[role="menuitem"]')!)
    key('Home', document.querySelector('[role="menuitem"]')!)
    expect(onIndexChange).not.toHaveBeenCalled()
  })
})

describe('Lightbox focus', () => {
  it('moves focus into the dialog on open and gives it back on close', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const m = mount(lightbox())
    expect(document.activeElement).toBe(dialog())
    m.render(lightbox({ open: false }))
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it('wraps Shift+Tab from the dialog itself to the last control instead of leaving it', () => {
    mount(lightbox())
    expect(document.activeElement).toBe(dialog())
    const event = key('Tab', dialog(), { shiftKey: true })
    expect(event.defaultPrevented).toBe(true)
    const save = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Save')
    expect(document.activeElement).toBe(save)
  })

  it('takes focus back into the dialog when a move removes the focused control', async () => {
    function Controlled() {
      const [index, setIndex] = useState(0)
      const details = index === 0 ? h('button', { type: 'button', id: 'gone' }, 'Only on the first') : h('p', null, 'Other details')
      return lightbox({ index, onIndexChange: setIndex, details })
    }
    mount(h(Controlled))
    act(() => document.getElementById('gone')!.focus())
    expect(document.activeElement!.id).toBe('gone')
    key('ArrowRight', document.getElementById('gone')!)
    expect(document.getElementById('gone')).toBeNull()
    await frame()
    expect(document.activeElement).toBe(dialog())
  })

  it('leaves focus alone when it is still inside', async () => {
    mount(lightbox({ index: 1 }))
    const save = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Save')!
    act(() => save.focus())
    await frame()
    expect(document.activeElement).toBe(save)
  })
})

describe('Lightbox: a dialog on top, focus loss, pinch and odd sets', () => {
  it('does not move or run shortcuts for keys pressed in something portalled out of the details', () => {
    const onIndexChange = vi.fn()
    const shortcut = vi.fn()
    mount(
      lightbox({
        onIndexChange,
        shortcuts: { d: shortcut },
        details: h('div', null, createPortal(h('button', { type: 'button', id: 'on-top' }, 'Delete'), document.body)),
      })
    )
    const onTop = document.getElementById('on-top')!
    expect(dialog().contains(onTop)).toBe(false)
    key('ArrowRight', onTop)
    key('d', onTop)
    expect(onIndexChange).not.toHaveBeenCalled()
    expect(shortcut).not.toHaveBeenCalled()
  })

  it('scrolls the current thumb into view when it opens at a later image', () => {
    mount(lightbox({ index: 2 }))
    expect(scrollIntoView).toHaveBeenCalled()
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(thumbButtons()[2])
  })

  it('takes focus back when a control in the details removes itself, with no render of the viewer', async () => {
    function SelfRemoving() {
      const [gone, setGone] = useState(false)
      return gone ? h('p', null, 'Removed') : h('button', { type: 'button', id: 'self', onClick: () => setGone(true) }, 'Remove me')
    }
    mount(lightbox({ details: h(SelfRemoving) }))
    act(() => document.getElementById('self')!.focus())
    click(document.getElementById('self')!)
    expect(document.getElementById('self')).toBeNull()
    await frame()
    await frame()
    expect(document.activeElement).toBe(dialog())
  })

  it('does not count a pinch as a swipe', () => {
    const onIndexChange = vi.fn()
    mount(lightbox({ onIndexChange }))
    const image = document.querySelector('.lightbox__image')!
    const touch = (type: string, id: number, x: number, primary: boolean) =>
      act(() => {
        const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 200 })
        Object.defineProperties(e, { pointerType: { value: 'touch' }, pointerId: { value: id }, isPrimary: { value: primary } })
        image.dispatchEvent(e)
      })
    touch('pointerdown', 1, 200, true)
    touch('pointerdown', 2, 260, false)
    touch('pointerup', 2, 320, false)
    touch('pointerup', 1, 90, true)
    expect(onIndexChange).not.toHaveBeenCalled()
    // A single finger afterwards still swipes.
    touch('pointerdown', 3, 200, true)
    touch('pointerup', 3, 100, true)
    expect(onIndexChange).toHaveBeenCalledWith(2)
  })

  it('keeps one tab stop in the strip when the current image has no thumbnail', () => {
    mount(lightbox({ index: 3, count: 4, thumbs: thumbs(2) }))
    expect(thumbButtons().map((c) => c.tabIndex)).toEqual([0, -1])
  })

  it('draws no strip for one thumb and a pending cell that is out of range', () => {
    mount(lightbox({ thumbs: thumbs(1), pending: { at: 5, label: 'Making' } }))
    expect(strip()).toBeNull()
  })

  it('reads 0 / 0 with nothing in the set', () => {
    mount(lightbox({ index: 0, count: 0, thumbs: [] }))
    expect(document.querySelector('.lightbox__counter')!.textContent).toBe('0 / 0')
  })
})

describe('Escape with a dropdown inside a Modal', () => {
  it('an EntityPicker with a query and no results is not on the stack: one Escape closes the Modal', () => {
    const onClose = vi.fn()
    function Picker() {
      const [query, setQuery] = useState('')
      return h(EntityPicker, { query, onQueryChange: setQuery, results: [], onSelect: () => {}, onClear: () => setQuery(''), 'aria-label': 'Find' } as never)
    }
    mount(h(Modal, { open: true, onClose, title: 'Pick', children: h(Picker) }))
    typeInto(document.querySelector<HTMLInputElement>('input')!, 'zzz')
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an EntityPicker with results closes its panel first, then the Modal', () => {
    const onClose = vi.fn()
    function Picker() {
      const [query, setQuery] = useState('')
      return h(EntityPicker, {
        query,
        onQueryChange: setQuery,
        results: query ? [{ id: 'a', label: 'Alpha' } as never] : [],
        onSelect: () => {},
        onClear: () => setQuery(''),
        portal: false,
      })
    }
    mount(h(Modal, { open: true, onClose, title: 'Pick', children: h(Picker) }))
    typeInto(document.querySelector<HTMLInputElement>('input')!, 'a')
    expect(document.querySelector('[role="listbox"]')).not.toBeNull()
    pressKey('Escape')
    expect(document.querySelector('[role="listbox"]')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('lightboxMove', () => {
  it('maps the four keys and stops at the ends', () => {
    expect(lightboxMove(2, 'ArrowLeft', 5)).toBe(1)
    expect(lightboxMove(2, 'ArrowRight', 5)).toBe(3)
    expect(lightboxMove(2, 'Home', 5)).toBe(0)
    expect(lightboxMove(2, 'End', 5)).toBe(4)
    expect(lightboxMove(0, 'ArrowLeft', 5)).toBeNull()
    expect(lightboxMove(4, 'ArrowRight', 5)).toBeNull()
    expect(lightboxMove(0, 'Home', 5)).toBeNull()
    expect(lightboxMove(4, 'End', 5)).toBeNull()
  })

  it('has nowhere to go with nothing in the set, and ignores other keys', () => {
    expect(lightboxMove(0, 'ArrowRight', 0)).toBeNull()
    expect(lightboxMove(1, 'ArrowUp', 5)).toBeNull()
    expect(lightboxMove(1, 'a', 5)).toBeNull()
  })
})

describe('swipeStep', () => {
  it('is 1 for a swipe left and -1 for a swipe right of at least 48px', () => {
    expect(swipeStep(-48, 0)).toBe(1)
    expect(swipeStep(48, 0)).toBe(-1)
    expect(swipeStep(-47, 0)).toBe(0)
  })

  it('is 0 when the move is as vertical as it is horizontal', () => {
    expect(swipeStep(-80, 80)).toBe(0)
    expect(swipeStep(-80, 79)).toBe(1)
    expect(swipeStep(-60, -100)).toBe(0)
  })
})

describe('keyBelongsToControl', () => {
  const el = (html: string) => {
    const host = document.createElement('div')
    host.innerHTML = html
    return host.firstElementChild!.querySelector('[data-t]') ?? host.firstElementChild!
  }

  it('is true inside fields, menus and listboxes', () => {
    for (const html of [
      '<input>',
      '<textarea></textarea>',
      '<select></select>',
      '<div contenteditable="true"></div>',
      '<div role="menu"><button data-t></button></div>',
      '<div role="listbox"><div role="option" data-t></div></div>',
      '<div role="combobox"></div>',
      '<div role="slider"></div>',
      '<div role="tablist"><button data-t></button></div>',
      '<div role="toolbar"><button data-t></button></div>',
      '<video controls></video>',
    ]) {
      expect(keyBelongsToControl(el(html)), html).toBe(true)
    }
  })

  it('is false for a button, the dialog and a non-element', () => {
    expect(keyBelongsToControl(el('<button></button>'))).toBe(false)
    expect(keyBelongsToControl(el('<div role="dialog"></div>'))).toBe(false)
    expect(keyBelongsToControl(null)).toBe(false)
    expect(keyBelongsToControl(document)).toBe(false)
  })
})
