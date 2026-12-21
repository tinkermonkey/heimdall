// Toast (#637): an action slot, and an auto-dismiss timer that pauses on hover and on focus. Fake timers
// stand in for the clock; react-test-renderer calls the root's handlers as the browser would.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { Toast, type ToastProps } from '../Toast'

// React's act() wants this flag when it is not run by a test framework it knows.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rootOf = (r: ReactTestRenderer) => r.root.findAll((n) => n.type === 'div' && n.props.role !== undefined)[0]
const mount = (props: Partial<ToastProps> = {}, onClose = vi.fn()) => {
  let r!: ReactTestRenderer
  act(() => {
    r = create(<Toast isOpen onClose={onClose} title="Saved" {...props} />)
  })
  return { r, onClose }
}
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const outside = { currentTarget: { contains: () => false }, relatedTarget: null }
const inside = { currentTarget: { contains: () => true }, relatedTarget: {} }

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('Toast action', () => {
  it('draws one text button under the message and calls its onClick without closing', () => {
    const onClick = vi.fn()
    const { r, onClose } = mount({ subtitle: 'Gone.', action: { label: 'Undo', onClick } })
    const button = r.root.findByProps({ className: 'toast__action' })
    expect(button.props.type).toBe('button')
    expect(button.children).toEqual(['Undo'])
    act(() => button.props.onClick())
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('draws no action button without one', () => {
    const { r } = mount()
    expect(r.root.findAllByProps({ className: 'toast__action' })).toHaveLength(0)
  })
})

describe('Toast auto-dismiss', () => {
  it('closes after the duration, and never with duration 0', () => {
    const a = mount({ duration: 1000 })
    advance(999)
    expect(a.onClose).not.toHaveBeenCalled()
    advance(1)
    expect(a.onClose).toHaveBeenCalledTimes(1)
    const b = mount({ duration: 0 })
    advance(60_000)
    expect(b.onClose).not.toHaveBeenCalled()
  })

  it('pauses while hovered and resumes with the time that was left', () => {
    const { r, onClose } = mount({ duration: 4000 })
    advance(3000)
    act(() => rootOf(r).props.onMouseEnter({}))
    advance(60_000)
    expect(onClose).not.toHaveBeenCalled()
    act(() => rootOf(r).props.onMouseLeave({}))
    advance(999)
    expect(onClose).not.toHaveBeenCalled()
    advance(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('pauses while focus is inside, and resumes when it leaves the toast', () => {
    const { r, onClose } = mount({ duration: 4000, action: { label: 'Undo', onClick: () => undefined } })
    advance(1000)
    act(() => rootOf(r).props.onFocus({}))
    advance(60_000)
    expect(onClose).not.toHaveBeenCalled()
    // Focus moving between the toast's own buttons stays paused.
    act(() => rootOf(r).props.onBlur(inside))
    advance(60_000)
    expect(onClose).not.toHaveBeenCalled()
    act(() => rootOf(r).props.onBlur(outside))
    advance(2999)
    expect(onClose).not.toHaveBeenCalled()
    advance(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('stays paused while either the pointer or focus is in it', () => {
    const { r, onClose } = mount({ duration: 1000 })
    act(() => rootOf(r).props.onMouseEnter({}))
    act(() => rootOf(r).props.onFocus({}))
    act(() => rootOf(r).props.onMouseLeave({}))
    advance(60_000)
    expect(onClose).not.toHaveBeenCalled()
    act(() => rootOf(r).props.onBlur(outside))
    advance(1000)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('pauseOnInteraction={false} keeps the timer running', () => {
    const { r, onClose } = mount({ duration: 1000, pauseOnInteraction: false })
    act(() => rootOf(r).props.onMouseEnter({}))
    act(() => rootOf(r).props.onFocus({}))
    advance(1000)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a new onClose each render does not restart the timer', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { r } = mount({ duration: 1000 }, first)
    advance(600)
    act(() => r.update(<Toast isOpen onClose={second} title="Saved" duration={1000} />))
    advance(399)
    expect(second).not.toHaveBeenCalled()
    advance(1)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('opening again starts a full duration, even after a pause', () => {
    const { r, onClose } = mount({ duration: 1000 })
    advance(900)
    act(() => rootOf(r).props.onMouseEnter({}))
    act(() => r.update(<Toast isOpen={false} onClose={onClose} title="Saved" duration={1000} />))
    act(() => r.update(<Toast isOpen onClose={onClose} title="Saved" duration={1000} />))
    advance(999)
    expect(onClose).not.toHaveBeenCalled()
    advance(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('still calls the handlers the caller passed', () => {
    const onMouseEnter = vi.fn()
    const onBlur = vi.fn()
    const { r } = mount({ onMouseEnter, onBlur })
    act(() => rootOf(r).props.onMouseEnter({}))
    act(() => rootOf(r).props.onBlur(outside))
    expect(onMouseEnter).toHaveBeenCalledTimes(1)
    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})
