// @vitest-environment jsdom
// Popover, CommandPalette and MapCanvas's pin popover (#744): Escape goes through the shared overlay stack, so the
// topmost one closes alone and the next Escape reaches the Modal or Lightbox under it. Mounted in jsdom: Escape
// comes from the one document listener the stack adds.
import { createElement as h, useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Popover } from '../Popover'
import { Modal } from '../Modal'
import { Lightbox } from '../Lightbox'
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

const panel = () => document.querySelector('.popover-panel')
const trigger = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!

/** A Popover that keeps its own open state, uncontrolled unless `controlled` reports the change. */
const popover = (opts: { open?: boolean; onOpenChange?: (open: boolean) => void; withPanel?: boolean } = {}): ReactNode => {
  const { withPanel = true, ...state } = opts
  return h(
    Popover,
    state as never,
    h(Popover.Trigger, null, h('button', { type: 'button' }, 'Open')),
    withPanel ? h(Popover.Panel, { 'aria-label': 'Details', children: h('button', { type: 'button' }, 'Inside') }) : null,
  )
}

describe('Popover Escape on its own', () => {
  it('closes an open popover and returns focus to the trigger', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 0
    })
    mount(popover())
    const t = trigger()
    // jsdom does no layout: give the trigger a size, as the focus return skips a zero-size one.
    Object.defineProperty(t, 'offsetWidth', { value: 20 })
    Object.defineProperty(t, 'offsetHeight', { value: 20 })
    click(t)
    expect(panel()).not.toBeNull()
    pressKey('Escape')
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(t)
  })

  it('closes on Escape pressed on an element inside the panel', () => {
    mount(popover())
    click(trigger())
    pressKey('Escape', document.querySelector<HTMLElement>('.popover-panel button')!)
    expect(panel()).toBeNull()
  })

  it('reports Escape to a controlled popover, which stays open until the caller closes it', () => {
    const onOpenChange = vi.fn()
    mount(popover({ open: true, onOpenChange }))
    pressKey('Escape')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(panel()).not.toBeNull()
  })

  it('takes Escape wherever focus is, not only inside its wrapper', () => {
    const onOpenChange = vi.fn()
    mount(popover({ open: true, onOpenChange }))
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    pressKey('Escape', outside)
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    outside.remove()
  })

  it('ignores Escape while closed', () => {
    const onOpenChange = vi.fn()
    mount(popover({ open: false, onOpenChange }))
    pressKey('Escape')
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})

describe('Popover inside a Modal', () => {
  const inModal = (onClose: () => void, node: ReactNode) => h(Modal, { open: true, onClose, title: 'Edit', children: node })

  it('the first Escape closes only the popover, the second closes the Modal', () => {
    const onClose = vi.fn()
    mount(inModal(onClose, popover()))
    click(trigger())
    expect(panel()).not.toBeNull()

    pressKey('Escape')
    expect(panel()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a closed popover is not on the stack: one Escape closes the Modal', () => {
    const onClose = vi.fn()
    mount(inModal(onClose, popover()))
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an open popover with no panel drawn is not on the stack: one Escape closes the Modal', () => {
    const onClose = vi.fn()
    mount(inModal(onClose, popover({ open: true, onOpenChange: () => {}, withPanel: false })))
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('Popover inside a Lightbox', () => {
  it('the first Escape closes only the popover, the second closes the viewer', () => {
    const onClose = vi.fn()
    mount(
      h(Lightbox, {
        open: true,
        onClose,
        label: 'Image viewer',
        index: 0,
        count: 1,
        onIndexChange: () => {},
        stage: h('div', null, 'The image'),
        details: popover(),
      } as never),
    )
    click(trigger())
    expect(panel()).not.toBeNull()

    pressKey('Escape')
    expect(panel()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

const commands: Command[] = [{ id: 'go', label: 'Go somewhere', onSelect: () => {} }]
const palette = (open: boolean, onClose: () => void) => h(CommandPalette, { open, onClose, commands })

describe('CommandPalette Escape', () => {
  it('closes an open palette', () => {
    const onClose = vi.fn()
    mount(palette(true, onClose))
    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('takes Escape with focus outside the palette', () => {
    const onClose = vi.fn()
    mount(palette(true, onClose))
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    pressKey('Escape', outside)
    expect(onClose).toHaveBeenCalledTimes(1)
    outside.remove()
  })

  it('ignores Escape while closed', () => {
    const onClose = vi.fn()
    mount(palette(false, onClose))
    pressKey('Escape')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('over a Modal, the first Escape closes only the palette and the second closes the Modal', () => {
    const onModalClose = vi.fn()
    function App() {
      const [open, setOpen] = useState(true)
      return h(
        Modal,
        { open: true, onClose: onModalClose, title: 'Edit', children: null },
        h(CommandPalette, { open, onClose: () => setOpen(false), commands }),
      )
    }
    mount(h(App))
    expect(document.querySelector('[data-testid="command-palette"]')).not.toBeNull()

    pressKey('Escape')
    expect(document.querySelector('[data-testid="command-palette"]')).toBeNull()
    expect(onModalClose).not.toHaveBeenCalled()

    pressKey('Escape')
    expect(onModalClose).toHaveBeenCalledTimes(1)
  })

  it('opened later than a Modal that is already open, it sits above it', () => {
    const onModalClose = vi.fn()
    const onPaletteClose = vi.fn()
    const view = (open: boolean) =>
      h(Modal, { open: true, onClose: onModalClose, title: 'Edit', children: null }, h(CommandPalette, { open, onClose: onPaletteClose, commands }))
    const m = mount(view(false))
    m.render(view(true))
    pressKey('Escape')
    expect(onPaletteClose).toHaveBeenCalledTimes(1)
    expect(onModalClose).not.toHaveBeenCalled()
  })
})

describe('MapCanvas pin popover inside a Modal', () => {
  it('the first Escape closes only the pin popover, the second closes the Modal', () => {
    const onClose = vi.fn()
    function App() {
      const [selected, setSelected] = useState<string | undefined>()
      return h(Modal, {
        open: true,
        onClose,
        title: 'Map',
        children: h(MapCanvas, {
          mode: 'pins',
          pins: [{ id: 'a', lat: 10, lng: 10, label: 'Alpha', detail: 'Detail' }],
          selectedPinId: selected,
          onSelectPin: (id: string | null) => setSelected(id ?? undefined),
        }),
      })
    }
    mount(h(App))
    click(document.querySelector('[data-testid="map-pin-a"]')!)
    expect(document.querySelector('.map-popover')).not.toBeNull()

    pressKey('Escape')
    expect(document.querySelector('.map-popover')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    pressKey('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
