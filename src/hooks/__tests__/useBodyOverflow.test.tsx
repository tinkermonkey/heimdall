// useBodyOverflow (#707): hiding the window's overflow removes a classic scrollbar and the page would
// widen by its width, so the body takes that width as padding-right until the last lock lets go.
// A stand-in `document` models the scrollbar: it takes 15px of the viewport while the body scrolls.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { useBodyOverflow } from '../useBodyOverflow'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const Lock = ({ active }: { active: boolean }) => {
  useBodyOverflow(active)
  return null
}

let body: { style: { overflow: string; paddingRight: string }; computedPaddingRight: number }
let scrollbar: number

beforeEach(() => {
  scrollbar = 15
  body = { style: { overflow: '', paddingRight: '' }, computedPaddingRight: 0 }
  ;(globalThis as { document?: unknown }).document = {
    body,
    documentElement: {
      // The scrollbar is gone once the body does not scroll.
      get clientWidth() {
        return 1000 - (body.style.overflow === 'hidden' ? 0 : scrollbar)
      },
    },
  }
  ;(globalThis as { getComputedStyle?: unknown }).getComputedStyle = () => ({ paddingRight: `${body.computedPaddingRight}px` })
})
afterEach(() => {
  delete (globalThis as { document?: unknown }).document
  delete (globalThis as { getComputedStyle?: unknown }).getComputedStyle
})

const mount = (active: boolean) => {
  let r!: ReactTestRenderer
  act(() => {
    r = create(h(Lock, { active }))
  })
  return r
}
const set = (r: ReactTestRenderer, active: boolean) => act(() => r.update(h(Lock, { active })))

describe('useBodyOverflow', () => {
  it('hides the overflow and pads the body by the scrollbar it removed, then puts both back', () => {
    body.style.paddingRight = '4px'
    body.computedPaddingRight = 4
    const r = mount(true)
    expect(body.style.overflow).toBe('hidden')
    expect(body.style.paddingRight).toBe('19px')
    set(r, false)
    expect(body.style.overflow).toBe('')
    expect(body.style.paddingRight).toBe('4px')
  })

  it('adds no padding for an overlay scrollbar, which takes no width', () => {
    scrollbar = 0
    const r = mount(true)
    expect(body.style.overflow).toBe('hidden')
    expect(body.style.paddingRight).toBe('')
    set(r, false)
    expect(body.style.overflow).toBe('')
  })

  it('pads once for locks that overlap, and lets go with the last', () => {
    const a = mount(true)
    const b = mount(true)
    expect(body.style.paddingRight).toBe('15px')
    set(a, false)
    expect(body.style.overflow).toBe('hidden')
    expect(body.style.paddingRight).toBe('15px')
    set(b, false)
    expect(body.style.overflow).toBe('')
    expect(body.style.paddingRight).toBe('')
  })

  it('pads only for the width the lock released: none when the window keeps its scrollbar', () => {
    // The app scrolls the window with overflow on <html>: hiding the body's does not remove the bar.
    Object.defineProperty((document as unknown as { documentElement: object }).documentElement, 'clientWidth', { get: () => 985 })
    const r = mount(true)
    expect(body.style.paddingRight).toBe('')
    set(r, false)
  })
})
