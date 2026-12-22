// @vitest-environment jsdom
// GraphCanvas's own Escape handler (handleCanvasKeyDown, #765): an Escape pressed inside the canvas closes a node popover,
// except one pressed during an IME composition (isComposing), which cancels the composition and keeps the popover.
import { act, createElement as h } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GraphCanvas, type GraphNodeData } from '../GraphCanvas'
import { click, mount, unmountAll } from './domHelpers'

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  // The canvas sizes itself from a ResizeObserver, which jsdom lacks: report an 800 x 600 container at once.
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

const nodes: GraphNodeData[] = [
  { id: 'cell', label: 'Cell', x: 100, y: 100 },
  { id: 'organ', label: 'Organ', x: 300, y: 100 },
]

const canvas = () =>
  h(GraphCanvas, {
    nodes,
    edges: [],
    nodePopover: (node: GraphNodeData) => h('input', { 'data-testid': 'popover-field', 'aria-label': `Rename ${node.label}` }),
    style: { height: 480 },
  })

const popoverField = () => document.querySelector<HTMLInputElement>('[data-testid="popover-field"]')

function openPopover() {
  mount(canvas())
  click(document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')!)
  expect(popoverField()).not.toBeNull()
}

/** An Escape on `target` that bubbles, so React's handler on the canvas root sees it. */
function escape(target: Element, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init })
  act(() => void target.dispatchEvent(event))
  return event
}

describe('GraphCanvas Escape (#765)', () => {
  it('an Escape during a composition in a popover field keeps the popover', () => {
    openPopover()
    const event = escape(popoverField()!, { isComposing: true })
    expect(popoverField()).not.toBeNull()
    expect(event.defaultPrevented).toBe(false)
    // The next Escape, with no composition open, closes it.
    escape(popoverField()!)
    expect(popoverField()).toBeNull()
  })

  it('a plain Escape in the canvas still closes the popover', () => {
    openPopover()
    const event = escape(popoverField()!)
    expect(popoverField()).toBeNull()
    expect(event.defaultPrevented).toBe(true)
  })
})
