// @vitest-environment jsdom
// GraphCanvas's in-canvas key handler (handleCanvasKeyDown, #768): a key whose target is an editable element or sits inside the
// popover layer is left to that element, so a popover field keeps its arrows, + and - (an IME composition's keys included) instead of
// the canvas panning or zooming. A key on the canvas itself still pans and zooms.
import { act, createElement as h } from 'react'
import { createPortal } from 'react-dom'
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

const popoverContent = () =>
  h('div', null, h('input', { 'data-testid': 'popover-field', 'aria-label': 'Rename' }), h('button', { 'data-testid': 'popover-button' }, 'Apply'))

const canvas = (extra: Record<string, unknown> = {}) =>
  h(GraphCanvas, { nodes, edges: [], nodePopover: popoverContent, style: { height: 480 }, ...extra })

const root = () => document.querySelector<HTMLElement>('.graph-canvas')!
const field = () => document.querySelector<HTMLInputElement>('[data-testid="popover-field"]')!
const popoverButton = () => document.querySelector<HTMLElement>('[data-testid="popover-button"]')!
const viewportTransform = () => document.querySelector('[data-testid="graph-viewport"]')!.getAttribute('transform')

function openPopover() {
  mount(canvas())
  click(document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')!)
  expect(field()).not.toBeNull()
}

/** A key on `target` that bubbles, so React's handler on the canvas root sees it; waits for the pan/zoom frame to land. */
async function press(target: Element, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  await act(async () => {
    target.dispatchEvent(event)
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
  })
  return event
}

describe('GraphCanvas popover field keys (#768)', () => {
  it('ArrowLeft, - and + typed in a popover field are not prevented and do not pan or zoom', async () => {
    openPopover()
    const before = viewportTransform()
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '-', '+', '=', '_']) {
      const event = await press(field(), key)
      expect(event.defaultPrevented, key).toBe(false)
    }
    expect(viewportTransform()).toBe(before)
  })

  it('a composing ArrowDown in a popover field is not prevented and does not pan', async () => {
    openPopover()
    const before = viewportTransform()
    const event = await press(field(), 'ArrowDown', { isComposing: true })
    expect(event.defaultPrevented).toBe(false)
    expect(viewportTransform()).toBe(before)
  })

  it('keys on the canvas itself still pan and zoom', async () => {
    mount(canvas())
    const before = viewportTransform()
    const left = await press(root(), 'ArrowLeft')
    expect(left.defaultPrevented).toBe(true)
    const panned = viewportTransform()
    expect(panned).not.toBe(before)
    const plus = await press(root(), '+')
    expect(plus.defaultPrevented).toBe(true)
    expect(viewportTransform()).not.toBe(panned)
  })

  it('a key on a button in the popover layer does not pan or zoom', async () => {
    openPopover()
    const before = viewportTransform()
    const event = await press(popoverButton(), 'ArrowRight')
    expect(event.defaultPrevented).toBe(false)
    expect(viewportTransform()).toBe(before)
  })

  it('a key in content a popover portals to the body does not pan or zoom either', async () => {
    mount(
      canvas({
        nodePopover: () => h('div', null, h('input', { 'data-testid': 'popover-field' }), createPortal(h('button', { 'data-testid': 'portaled-button' }, 'Option'), document.body)),
      }),
    )
    click(document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')!)
    const portaled = document.querySelector<HTMLElement>('[data-testid="portaled-button"]')!
    expect(portaled.closest('.graph-canvas')).toBeNull()
    const before = viewportTransform()
    for (const key of ['ArrowDown', '-', '+']) {
      const event = await press(portaled, key)
      expect(event.defaultPrevented, key).toBe(false)
    }
    expect(viewportTransform()).toBe(before)
  })

  it('a field inside a custom node keeps its arrow keys, + and -', async () => {
    mount(
      h(GraphCanvas, {
        nodes,
        edges: [],
        style: { height: 480 },
        renderNode: (node: GraphNodeData) => h('input', { 'data-testid': `node-field-${node.id}`, 'aria-label': node.label }),
      }),
    )
    const nodeField = document.querySelector<HTMLInputElement>('[data-testid="node-field-cell"]')!
    expect(nodeField).not.toBeNull()
    const before = viewportTransform()
    for (const key of ['ArrowLeft', '-', '+']) {
      const event = await press(nodeField, key)
      expect(event.defaultPrevented, key).toBe(false)
    }
    expect(viewportTransform()).toBe(before)
  })
})
