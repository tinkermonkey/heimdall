import { describe, expect, it, vi } from 'vitest'
import { createOverlayEscapeStack } from '../useOverlayEscape'

const escape = { key: 'Escape' }

describe('overlay escape stack', () => {
  it('closes only the topmost overlay on Escape', () => {
    const stack = createOverlayEscapeStack()
    const outer = vi.fn()
    const inner = vi.fn()
    stack.register(outer)
    stack.register(inner)
    expect(stack.handleKeyDown(escape)).toBe(true)
    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
  })

  it('hands Escape to the one underneath once the top is gone', () => {
    const stack = createOverlayEscapeStack()
    const outer = vi.fn()
    const inner = vi.fn()
    stack.register(outer)
    const unregisterInner = stack.register(inner)
    unregisterInner()
    stack.handleKeyDown(escape)
    expect(outer).toHaveBeenCalledTimes(1)
    expect(inner).not.toHaveBeenCalled()
  })

  it('keeps the order when a lower overlay is removed first', () => {
    const stack = createOverlayEscapeStack()
    const a = vi.fn()
    const b = vi.fn()
    const unregisterA = stack.register(a)
    stack.register(b)
    unregisterA()
    stack.handleKeyDown(escape)
    expect(b).toHaveBeenCalledTimes(1)
    expect(a).not.toHaveBeenCalled()
  })

  it('ignores other keys and an empty stack', () => {
    const stack = createOverlayEscapeStack()
    expect(stack.handleKeyDown(escape)).toBe(false)
    const fn = vi.fn()
    stack.register(fn)
    expect(stack.handleKeyDown({ key: 'Enter' })).toBe(false)
    expect(fn).not.toHaveBeenCalled()
  })

  it('leaves an Escape pressed during an IME composition to the composition', () => {
    const stack = createOverlayEscapeStack()
    const fn = vi.fn()
    stack.register(fn)
    expect(stack.handleKeyDown({ key: 'Escape', isComposing: true })).toBe(false)
    expect(fn).not.toHaveBeenCalled()
    expect(stack.handleKeyDown({ key: 'Escape', isComposing: false })).toBe(true)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('removing twice is harmless', () => {
    const stack = createOverlayEscapeStack()
    const unregister = stack.register(vi.fn())
    unregister()
    unregister()
    expect(stack.size()).toBe(0)
  })
})
