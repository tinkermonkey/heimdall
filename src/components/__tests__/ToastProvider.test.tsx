// ToastProvider and useToast (#671): the stack, the default durations, dismiss, the pause from #637
// and the live regions. Fake timers stand in for the clock; react-test-renderer calls the toast's
// handlers as the browser would.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer'
import { ToastProvider, useToast, type ToastApi } from '../ToastProvider'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let api: ToastApi
let probeRenders = 0
function Probe() {
  api = useToast()
  probeRenders++
  return null
}

const mount = () => {
  let r!: ReactTestRenderer
  act(() => {
    r = create(
      <ToastProvider>
        <Probe />
      </ToastProvider>
    )
  })
  return r
}
const show = (...args: Parameters<ToastApi['toast']>) => {
  let id = ''
  act(() => {
    id = api.toast(...args)
  })
  return id
}
const toasts = (r: ReactTestRenderer) => r.root.findAll((n) => n.type === 'div' && String(n.props.className).startsWith('toast toast--'))
const titles = (r: ReactTestRenderer) => toasts(r).map((t) => t.findByProps({ className: 'toast__title' }).children.join(''))
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const outside = { currentTarget: { contains: () => false }, relatedTarget: null }

beforeEach(() => {
  vi.useFakeTimers()
  probeRenders = 0
})
afterEach(() => vi.useRealTimers())

describe('ToastProvider viewport', () => {
  it('is a labelled region that is there before any toast and holds them in the order they were shown', () => {
    const r = mount()
    const region = r.root.findByProps({ className: 'toast-viewport' })
    expect(region.props.role).toBe('region')
    expect(region.props['aria-label']).toBe('Notifications')
    expect(toasts(r)).toHaveLength(0)
    show({ title: 'First' })
    show({ title: 'Second' })
    show({ title: 'Third' })
    expect(titles(r)).toEqual(['First', 'Second', 'Third'])
    expect(region.findAll((n) => n === toasts(r)[0])).toHaveLength(1)
  })

  it('draws the variant, title, subtitle and action through Toast', () => {
    const r = mount()
    const onClick = vi.fn()
    show({ variant: 'success', title: 'Saved', subtitle: 'cls_organism', action: { label: 'Undo', onClick } })
    expect(toasts(r)[0].props.className).toContain('toast--success')
    expect(r.root.findByProps({ className: 'toast__subtitle' }).children).toEqual(['cls_organism'])
    act(() => r.root.findByProps({ className: 'toast__action' }).props.onClick())
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(toasts(r)).toHaveLength(1)
  })

  it('does not render the components that call useToast when toasts come and go', () => {
    mount()
    const before = probeRenders
    const id = show({ title: 'One' })
    act(() => api.dismiss(id))
    expect(probeRenders).toBe(before)
  })
})

describe('useToast', () => {
  it('returns an id for each toast, and dismiss removes that toast only', () => {
    const r = mount()
    const a = show({ title: 'A', duration: 0 })
    const b = show({ title: 'B', duration: 0 })
    expect(a).not.toBe(b)
    act(() => api.dismiss(a))
    expect(titles(r)).toEqual(['B'])
  })

  it('treats an id that is gone as nothing to do', () => {
    const r = mount()
    const id = show({ title: 'A', duration: 0 })
    act(() => api.dismiss(id))
    act(() => api.dismiss(id))
    act(() => api.dismiss('toast-999'))
    expect(toasts(r)).toHaveLength(0)
  })

  it("closes a toast from its own dismiss button", () => {
    const r = mount()
    show({ title: 'A', duration: 0 })
    act(() => r.root.findByProps({ className: 'toast__close' }).props.onClick())
    expect(toasts(r)).toHaveLength(0)
  })

  it('lets an action dismiss its own toast by the id toast() returned', () => {
    const r = mount()
    const id: string = show({ title: 'Deleted', action: { label: 'Undo', onClick: () => api.dismiss(id) } })
    act(() => r.root.findByProps({ className: 'toast__action' }).props.onClick())
    expect(toasts(r)).toHaveLength(0)
  })

  it('throws outside a ToastProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => act(() => void create(<Probe />))).toThrow(/ToastProvider/)
    spy.mockRestore()
  })
})

describe('default durations', () => {
  it('closes a plain toast after 4 s', () => {
    const r = mount()
    show({ title: 'A' })
    advance(3999)
    expect(toasts(r)).toHaveLength(1)
    advance(1)
    expect(toasts(r)).toHaveLength(0)
  })

  it('keeps an error until it is dismissed', () => {
    const r = mount()
    const id = show({ variant: 'error', title: 'Apply failed' })
    advance(10 * 60_000)
    expect(toasts(r)).toHaveLength(1)
    act(() => api.dismiss(id))
    expect(toasts(r)).toHaveLength(0)
  })

  it('keeps an error that has an action until it is dismissed too', () => {
    const r = mount()
    show({ variant: 'error', title: 'Apply failed', action: { label: 'Retry', onClick: () => {} } })
    advance(60_000)
    expect(toasts(r)).toHaveLength(1)
  })

  it('gives a toast with an action 8 s', () => {
    const r = mount()
    show({ title: 'Deleted', action: { label: 'Undo', onClick: () => {} } })
    advance(7999)
    expect(toasts(r)).toHaveLength(1)
    advance(1)
    expect(toasts(r)).toHaveLength(0)
  })

  it('lets an explicit duration win, 0 included', () => {
    const r = mount()
    show({ title: 'Short', duration: 1000 })
    show({ variant: 'error', title: 'Brief error', duration: 1500 })
    show({ title: 'Stays', duration: 0, action: { label: 'Undo', onClick: () => {} } })
    show({ title: 'Long action', duration: 12_000, action: { label: 'Undo', onClick: () => {} } })
    advance(1000)
    expect(titles(r)).toEqual(['Brief error', 'Stays', 'Long action'])
    advance(500)
    expect(titles(r)).toEqual(['Stays', 'Long action'])
    advance(60_000)
    expect(titles(r)).toEqual(['Stays'])
  })

  it('times each toast from its own start', () => {
    const r = mount()
    show({ title: 'A' })
    advance(3000)
    show({ title: 'B' })
    advance(1000)
    expect(titles(r)).toEqual(['B'])
    advance(3000)
    expect(titles(r)).toEqual([])
  })
})

describe('pause on hover and focus', () => {
  const root = (r: ReactTestRenderer, index = 0): ReactTestInstance => toasts(r)[index]

  it('holds a toast while the pointer is over it and resumes with the time that was left', () => {
    const r = mount()
    show({ title: 'A' })
    advance(3000)
    act(() => root(r).props.onMouseEnter({}))
    advance(60_000)
    expect(toasts(r)).toHaveLength(1)
    act(() => root(r).props.onMouseLeave({}))
    advance(999)
    expect(toasts(r)).toHaveLength(1)
    advance(1)
    expect(toasts(r)).toHaveLength(0)
  })

  it('holds a toast with an action while focus is inside it', () => {
    const r = mount()
    show({ title: 'Deleted', action: { label: 'Undo', onClick: () => {} } })
    advance(5000)
    act(() => root(r).props.onFocus({}))
    advance(60_000)
    expect(toasts(r)).toHaveLength(1)
    act(() => root(r).props.onBlur(outside))
    advance(2999)
    expect(toasts(r)).toHaveLength(1)
    advance(1)
    expect(toasts(r)).toHaveLength(0)
  })

  it('pauses one toast without holding the others', () => {
    const r = mount()
    show({ title: 'A' })
    show({ title: 'B' })
    act(() => root(r, 0).props.onMouseEnter({}))
    advance(4000)
    expect(titles(r)).toEqual(['A'])
  })
})

describe('live regions', () => {
  it('announces a toast politely as a status', () => {
    const r = mount()
    show({ variant: 'success', title: 'Saved' })
    show({ variant: 'info', title: 'Pulling' })
    show({ title: 'Plain' })
    for (const t of toasts(r)) {
      expect(t.props.role).toBe('status')
      expect(t.props['aria-live']).toBe('polite')
      expect(t.props['aria-atomic']).toBe('true')
    }
  })

  it('announces a warning politely', () => {
    const r = mount()
    show({ variant: 'warning', title: 'Slow' })
    expect(toasts(r)[0].props.role).toBe('status')
    expect(toasts(r)[0].props['aria-live']).toBe('polite')
  })

  it('announces an error assertively as an alert', () => {
    const r = mount()
    show({ variant: 'error', title: 'Apply failed' })
    expect(toasts(r)[0].props.role).toBe('alert')
    expect(toasts(r)[0].props['aria-live']).toBe('assertive')
  })
})
