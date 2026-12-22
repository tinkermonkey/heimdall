// Helpers for the unit tests that need a DOM (jsdom, set per file with `// @vitest-environment jsdom`):
// mount a component with react-dom/client and drive it the way a browser would.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// React's act() wants this flag when it is not run by a test framework it knows.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface Mounted {
  container: HTMLElement
  render: (node: ReactNode) => void
  unmount: () => void
}

const mounted: Mounted[] = []

/** Mounts `node` in a fresh container on `document.body`; `unmountAll` (afterEach) removes every one. */
export function mount(node: ReactNode): Mounted {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const handle: Mounted = {
    container,
    render: (next) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
  handle.render(node)
  mounted.push(handle)
  return handle
}

export function unmountAll() {
  for (const handle of mounted.splice(0)) {
    if (handle.container.isConnected) handle.unmount()
  }
}

/**
 * A key pressed on `target` (the document by default, where the overlay Escape stack listens).
 * `init` adds KeyboardEvent fields, such as `isComposing: true` for a key an IME is handling.
 */
export function pressKey(key: string, target: EventTarget = document, init: KeyboardEventInit = {}) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  })
}

export function click(el: Element) {
  act(() => (el as HTMLElement).click())
}

/** Sets a controlled input's value the way typing does, so React's onChange sees it. */
export function typeInto(input: HTMLInputElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
