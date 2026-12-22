// @vitest-environment jsdom
// The overlay Escape stack's document listener (#744, #757, #765): an Escape, Enter or palette arrow pressed during an IME composition goes
// to the composition, and the listener's life cycle: an overlay that unmounts hands Escape back, nothing leaks, StrictMode
// registers once, overlays opened in one commit take the order they sit in, and an ancestor's stopPropagation() wins.
import { act, createElement as h, Fragment, StrictMode, useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Popover } from '../Popover'
import { Modal } from '../Modal'
import { CommandPalette, type Command } from '../CommandPalette'
import { MapCanvas } from '../MapCanvas'
import { click, mount, pressKey, unmountAll } from './domHelpers'

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  // MapCanvas sizes itself from a ResizeObserver, which jsdom lacks: report an 800 x 600 container at once.
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(private cb: (entries: unknown[]) => void) {}
    observe() {
      this.cb([{ contentRect: { width: 800, height: 600 } }])
    }
    unobserve() {}
    disconnect() {}
  }
})
afterEach(() => {
  unmountAll()
  vi.restoreAllMocks()
  delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
})

const composing = { isComposing: true }
const panel = () => document.querySelector('.popover-panel')
const trigger = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!
const paletteEl = () => document.querySelector('[data-testid="command-palette"]')

const inModal = (onClose: () => void, node: ReactNode) => h(Modal, { open: true, onClose, title: 'Edit', children: node })

const popover = (props: Record<string, unknown> = {}): ReactNode =>
  h(
    Popover,
    props as never,
    h(Popover.Trigger, null, h('button', { type: 'button' }, 'Open')),
    h(Popover.Panel, { 'aria-label': 'Details', children: h('button', { type: 'button' }, 'Inside') }),
  )

const commands = (onSelect: () => void): Command[] => [{ id: 'go', label: 'Go somewhere', onSelect }]

/** The keydown listeners added to `document` while `run` goes, and which of them are still there after. */
function trackDocumentKeydown() {
  const live = new Set<EventListenerOrEventListenerObject>()
  const add = document.addEventListener.bind(document)
  const remove = document.removeEventListener.bind(document)
  vi.spyOn(document, 'addEventListener').mockImplementation(((type: string, fn: EventListenerOrEventListenerObject, opts?: unknown) => {
    if (type === 'keydown') live.add(fn)
    return add(type, fn, opts as never)
  }) as never)
  vi.spyOn(document, 'removeEventListener').mockImplementation(((type: string, fn: EventListenerOrEventListenerObject, opts?: unknown) => {
    if (type === 'keydown') live.delete(fn)
    return remove(type, fn, opts as never)
  }) as never)
  return live
}

describe('IME composition (#757)', () => {
  it('an Escape during a composition does not close a Modal; the next plain Escape does', () => {
    const onClose = vi.fn()
    mount(inModal(onClose, null))
    pressKey('Escape', document, composing)
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an Escape during a composition in a Popover field closes neither the Popover nor the Modal', () => {
    const onClose = vi.fn()
    mount(inModal(onClose, popover()))
    click(trigger())
    const field = document.querySelector<HTMLElement>('.popover-panel button')!
    pressKey('Escape', field, composing)
    expect(panel()).not.toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Escape', field)
    expect(panel()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('an Escape during a composition does not close the CommandPalette', () => {
    const onClose = vi.fn()
    mount(h(CommandPalette, { open: true, onClose, commands: commands(() => {}) }))
    const input = document.querySelector<HTMLInputElement>('input')!
    pressKey('Escape', input, composing)
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Escape', input)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an Enter during a composition does not run the highlighted command or close the palette', () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()
    mount(h(CommandPalette, { open: true, onClose, commands: commands(onSelect) }))
    const input = document.querySelector<HTMLInputElement>('input')!
    pressKey('Enter', input, composing)
    expect(onSelect).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Enter', input)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an Enter during a composition is not claimed: its default action is left to the IME', () => {
    mount(h(CommandPalette, { open: true, onClose: () => {}, commands: commands(() => {}) }))
    const input = document.querySelector<HTMLInputElement>('input')!
    const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

// The IME's candidate list uses the arrow keys: while a composition is open they are the composition's, so the
// palette's highlight stays put and the key is not claimed (#765).
describe('IME composition, palette arrows (#765)', () => {
  const threeCommands = (): Command[] => [
    { id: 'one', label: 'First', onSelect: () => {} },
    { id: 'two', label: 'Second', onSelect: () => {} },
    { id: 'three', label: 'Third', onSelect: () => {} },
  ]
  const highlighted = () => document.querySelector('[aria-selected="true"]')?.textContent ?? ''
  const open = () => {
    mount(h(CommandPalette, { open: true, onClose: () => {}, commands: threeCommands() }))
    return document.querySelector<HTMLInputElement>('input')!
  }

  it('an ArrowDown during a composition does not move the highlight and is not claimed', () => {
    const input = open()
    expect(highlighted()).toContain('First')
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', isComposing: true, bubbles: true, cancelable: true })
    act(() => void input.dispatchEvent(event))
    expect(highlighted()).toContain('First')
    expect(event.defaultPrevented).toBe(false)
  })

  it('an ArrowUp during a composition does not move the highlight and is not claimed', () => {
    const input = open()
    pressKey('ArrowDown', input)
    expect(highlighted()).toContain('Second')
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp', isComposing: true, bubbles: true, cancelable: true })
    act(() => void input.dispatchEvent(event))
    expect(highlighted()).toContain('Second')
    expect(event.defaultPrevented).toBe(false)
  })

  it('arrows outside a composition still move the highlight', () => {
    const input = open()
    pressKey('ArrowDown', input)
    pressKey('ArrowDown', input)
    expect(highlighted()).toContain('Third')
    pressKey('ArrowUp', input)
    expect(highlighted()).toContain('Second')
    pressKey('ArrowDown', input, composing)
    expect(highlighted()).toContain('Second')
  })
})

describe('unmounting an overlay hands Escape back', () => {
  it('an open Popover that unmounts: the next Escape closes the Modal and not the Popover', () => {
    const onClose = vi.fn()
    const onOpenChange = vi.fn()
    const view = (withPopover: boolean) => inModal(onClose, withPopover ? popover({ open: true, onOpenChange }) : null)
    const m = mount(view(true))
    expect(panel()).not.toBeNull()
    m.render(view(false))
    expect(panel()).toBeNull()
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('an open palette that unmounts: the next Escape closes the Modal and not the palette', () => {
    const onClose = vi.fn()
    const onPaletteClose = vi.fn()
    const view = (withPalette: boolean) =>
      inModal(onClose, withPalette ? h(CommandPalette, { open: true, onClose: onPaletteClose, commands: commands(() => {}) }) : null)
    const m = mount(view(true))
    expect(paletteEl()).not.toBeNull()
    m.render(view(false))
    expect(paletteEl()).toBeNull()
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onPaletteClose).not.toHaveBeenCalled()
  })

  describe("MapCanvas's pin popover", () => {
    /** A Modal over a map whose pin selection the app holds; "Clear" and "Remove map" are the app's two ways to lose the popover. */
    function App({ onClose }: { onClose: () => void }) {
      const [selected, setSelected] = useState<string | undefined>()
      const [showMap, setShowMap] = useState(true)
      return inModal(
        onClose,
        h(
          Fragment,
          null,
          h('button', { type: 'button', id: 'clear', onClick: () => setSelected(undefined) }, 'Clear'),
          h('button', { type: 'button', id: 'remove', onClick: () => setShowMap(false) }, 'Remove map'),
          showMap
            ? h(MapCanvas, {
                mode: 'pins',
                pins: [{ id: 'a', lat: 10, lng: 10, label: 'Alpha', detail: 'Detail' }],
                selectedPinId: selected,
                onSelectPin: (id: string | null) => setSelected(id ?? undefined),
              })
            : null,
        ),
      )
    }
    const openPin = () => click(document.querySelector('[data-testid="map-pin-a"]')!)

    it('closed by the app: the next Escape closes the Modal', () => {
      const onClose = vi.fn()
      mount(h(App, { onClose }))
      openPin()
      expect(document.querySelector('.map-popover')).not.toBeNull()
      click(document.querySelector('#clear')!)
      expect(document.querySelector('.map-popover')).toBeNull()
      pressKey('Escape')
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('unmounted with its map: the next Escape closes the Modal', () => {
      const onClose = vi.fn()
      mount(h(App, { onClose }))
      openPin()
      click(document.querySelector('#remove')!)
      expect(document.querySelector('.map-popover')).toBeNull()
      pressKey('Escape')
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  it('leaves no keydown listener on the document once every overlay is gone', () => {
    const live = trackDocumentKeydown()
    const onClose = vi.fn()
    const view = (withPopover: boolean) => inModal(onClose, withPopover ? popover({ open: true, onOpenChange: () => {} }) : null)
    const m = mount(view(true))
    expect(live.size).toBeGreaterThan(0)
    m.render(view(false))
    m.unmount()
    expect([...live]).toEqual([])
    pressKey('Escape')
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('StrictMode', () => {
  it('registers an overlay once: one Escape closes it once, from a single document listener', () => {
    const live = trackDocumentKeydown()
    const onClose = vi.fn()
    mount(h(StrictMode, null, inModal(onClose, null)))
    expect(live.size).toBe(1)
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the order: a Popover in a Modal closes first, the Modal on the second Escape', () => {
    const onClose = vi.fn()
    mount(h(StrictMode, null, inModal(onClose, popover())))
    click(trigger())
    pressKey('Escape')
    expect(panel()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves no keydown listener behind', () => {
    const live = trackDocumentKeydown()
    const m = mount(h(StrictMode, null, inModal(() => {}, null)))
    expect(live.size).toBe(1)
    m.unmount()
    expect([...live]).toEqual([])
  })
})

describe('two overlays opened in one commit', () => {
  it('two Modals: the later one in the tree is on top, and the first Escape closes only it', () => {
    const first = vi.fn()
    const second = vi.fn()
    mount(
      h(
        Fragment,
        null,
        h(Modal, { open: true, onClose: first, title: 'First', children: null }),
        h(Modal, { open: true, onClose: second, title: 'Second', children: null }),
      ),
    )
    pressKey('Escape')
    expect(second).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
  })

  it('a Modal and a palette: the later one in the tree is on top', () => {
    const onModalClose = vi.fn()
    const onPaletteClose = vi.fn()
    mount(
      h(
        Fragment,
        null,
        h(Modal, { open: true, onClose: onModalClose, title: 'Edit', children: null }),
        h(CommandPalette, { open: true, onClose: onPaletteClose, commands: commands(() => {}) }),
      ),
    )
    pressKey('Escape')
    expect(onPaletteClose).toHaveBeenCalledTimes(1)
    expect(onModalClose).not.toHaveBeenCalled()
  })
})

describe('an ancestor that stops Escape', () => {
  it('keeps a Popover open: the stack listens on document, so stopPropagation() on an ancestor runs first and wins', () => {
    mount(
      h(
        'div',
        {
          onKeyDown: (e: { key: string; stopPropagation: () => void }) => {
            if (e.key === 'Escape') e.stopPropagation()
          },
        },
        popover(),
      ),
    )
    click(trigger())
    pressKey('Escape', document.querySelector<HTMLElement>('.popover-panel button')!)
    expect(panel()).not.toBeNull()
    // Pressed outside the ancestor, Escape reaches the stack as usual.
    pressKey('Escape')
    expect(panel()).toBeNull()
  })
})
