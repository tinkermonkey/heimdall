// @vitest-environment jsdom
// Disclosure and ShowMore (#675). Disclosure is native <details>: jsdom does not fire `toggle` by
// itself, so the tests set `open` and dispatch the event the way a browser does. ShowMore measures
// with scrollHeight/clientHeight and a ResizeObserver, neither of which jsdom has, so both are faked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Disclosure } from '../Disclosure'
import { ShowMore } from '../ShowMore'
import { mount, unmountAll } from './domHelpers'

const render = mount
afterEach(() => {
  unmountAll()
  vi.restoreAllMocks()
})

// What a browser does when the user (or a find-in-page match) opens or closes a details element.
const browserToggles = (el: HTMLDetailsElement, open: boolean) =>
  act(() => {
    el.open = open
    el.dispatchEvent(new Event('toggle'))
  })

describe('Disclosure', () => {
  it('is a details with the summary first, closed by default', () => {
    const html = renderToStaticMarkup(<Disclosure summary="Steps" count="7">body</Disclosure>)
    expect(html).toMatch(/^<details class="disclosure"><summary class="disclosure__summary">/)
    expect(html).toContain('<span class="disclosure__count">7</span>')
    expect(html).not.toContain(' open')
  })

  it('defaultOpen opens it; variant quiet adds the class; no count draws none', () => {
    const html = renderToStaticMarkup(<Disclosure summary="Id" defaultOpen variant="quiet">x</Disclosure>)
    expect(html).toContain('<details class="disclosure disclosure--quiet" open="">')
    expect(html).not.toContain('disclosure__count')
  })

  it('reports onOpenChange when the browser toggles it, uncontrolled', () => {
    const onOpenChange = vi.fn()
    const { container } = render(<Disclosure summary="Steps" onOpenChange={onOpenChange}>body</Disclosure>)
    const details = container.querySelector('details')!
    browserToggles(details, true)
    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    expect(details.open).toBe(true)
    browserToggles(details, false)
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(onOpenChange).toHaveBeenCalledTimes(2)
  })

  it('does not report the change React makes itself when `open` changes', () => {
    const onOpenChange = vi.fn()
    const m = render(<Disclosure summary="Steps" open={false} onOpenChange={onOpenChange}>body</Disclosure>)
    m.render(<Disclosure summary="Steps" open onOpenChange={onOpenChange}>body</Disclosure>)
    const details = m.container.querySelector('details')!
    expect(details.open).toBe(true)
    act(() => {
      details.dispatchEvent(new Event('toggle'))
    })
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('controlled: follows the prop, and asks the parent when the browser toggles it', () => {
    const onOpenChange = vi.fn()
    const m = render(<Disclosure summary="Steps" open={false} onOpenChange={onOpenChange}>body</Disclosure>)
    const details = m.container.querySelector('details')!
    browserToggles(details, true)
    expect(onOpenChange).toHaveBeenCalledWith(true)
    m.render(<Disclosure summary="Steps" open onOpenChange={onOpenChange}>body</Disclosure>)
    expect(details.open).toBe(true)
  })

  it('controlled: a parent that does not accept the change keeps it closed', async () => {
    const onOpenChange = vi.fn()
    const { container } = render(<Disclosure summary="Steps" open={false} onOpenChange={onOpenChange}>body</Disclosure>)
    const details = container.querySelector('details')!
    browserToggles(details, true)
    await act(async () => {
      await Promise.resolve()
    })
    expect(onOpenChange).toHaveBeenCalledWith(true)
    expect(details.open).toBe(false)
  })

  it('controlled: a parent that accepts the change sees the element open once, never closed again in between', async () => {
    const onToggle = vi.fn()
    const Parent = () => {
      const [open, setOpen] = useState(false)
      return (
        <Disclosure summary="Steps" open={open} onOpenChange={setOpen} onToggle={onToggle}>
          body
        </Disclosure>
      )
    }
    const { container } = render(<Parent />)
    const details = container.querySelector('details')!
    const seen: boolean[] = []
    const observer = new MutationObserver(() => seen.push(details.open))
    observer.observe(details, { attributes: true, attributeFilter: ['open'] })
    browserToggles(details, true)
    await act(async () => {
      await Promise.resolve()
    })
    observer.disconnect()
    expect(details.open).toBe(true)
    expect(seen.every(Boolean)).toBe(true)
    expect(onToggle).toHaveBeenCalled()
  })

  it('lazy: the children render only while open', () => {
    const closed = renderToStaticMarkup(<Disclosure summary="Reply" lazy><b>child</b></Disclosure>)
    expect(closed).not.toContain('child')
    const opened = renderToStaticMarkup(<Disclosure summary="Reply" lazy defaultOpen><b>child</b></Disclosure>)
    expect(opened).toContain('child')

    const { container } = render(<Disclosure summary="Reply" lazy><b>child</b></Disclosure>)
    const details = container.querySelector('details')!
    expect(container.textContent).not.toContain('child')
    browserToggles(details, true)
    expect(container.textContent).toContain('child')
    browserToggles(details, false)
    expect(container.textContent).not.toContain('child')
  })

  it('without lazy the children are in the document while closed (find-in-page can open it)', () => {
    expect(renderToStaticMarkup(<Disclosure summary="Reply"><b>child</b></Disclosure>)).toContain('child')
  })

  it('keeps the caller\'s own onToggle, className and attributes', () => {
    const onToggle = vi.fn()
    const { container } = render(<Disclosure summary="Steps" className="mine" onToggle={onToggle} data-testid="d">body</Disclosure>)
    const details = container.querySelector('details')!
    expect(details.className).toBe('disclosure mine')
    expect(details.getAttribute('data-testid')).toBe('d')
    browserToggles(details, true)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})

describe('ShowMore', () => {
  let cut: boolean
  let observed: Array<() => void>

  beforeEach(() => {
    cut = true
    observed = []
    // Cut off: the content is taller than the clamped box. Fits: the same height.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => (cut ? 120 : 40))
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 40)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          observed.push(cb)
        }
        observe() {}
        disconnect() {}
      },
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  const button = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('button.show-more__toggle')

  it('shows Show more when the content is cut off, with aria-expanded and aria-controls', () => {
    const { container } = render(<ShowMore lines={2}>long text</ShowMore>)
    const b = button(container)!
    const body = container.querySelector('.show-more__body')!
    expect(b.textContent).toBe('Show more')
    expect(b.getAttribute('aria-expanded')).toBe('false')
    expect(b.getAttribute('aria-controls')).toBe(body.id)
    expect(body.id).not.toBe('')
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--show-more-lines')).toBe('2')
    expect(body.className).toContain('show-more__body--clamped')
  })

  it('hides the button when nothing is clipped', () => {
    cut = false
    const { container } = render(<ShowMore>short</ShowMore>)
    expect(button(container)).toBeNull()
    expect(container.querySelector('.show-more__body')!.className).toContain('clamped')
  })

  it('the button toggles to Show less and back, reporting onExpandedChange', () => {
    const onExpandedChange = vi.fn()
    const { container } = render(<ShowMore onExpandedChange={onExpandedChange}>long text</ShowMore>)
    act(() => button(container)!.click())
    expect(button(container)!.textContent).toBe('Show less')
    expect(button(container)!.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('.show-more__body')!.className).not.toContain('clamped')
    expect(onExpandedChange).toHaveBeenLastCalledWith(true)
    act(() => button(container)!.click())
    expect(button(container)!.textContent).toBe('Show more')
    expect(onExpandedChange).toHaveBeenLastCalledWith(false)
  })

  it('expanded: Show less stays while the content is still taller than the clamp, and no button once it fits', () => {
    const { container } = render(<ShowMore defaultExpanded>long text</ShowMore>)
    expect(button(container)!.textContent).toBe('Show less')
    cut = false
    act(() => observed.forEach((cb) => cb()))
    expect(button(container)).toBeNull()
  })

  it('expanded content that fits has no button from the start', () => {
    cut = false
    const { container } = render(<ShowMore defaultExpanded>short</ShowMore>)
    expect(button(container)).toBeNull()
  })

  it('measures the expanded content clamped, and leaves it unclamped', () => {
    const { container } = render(<ShowMore defaultExpanded>long text</ShowMore>)
    expect(container.querySelector('.show-more__body')!.className).not.toContain('clamped')
  })

  it('follows a resize: the button goes when the content comes to fit, and returns when cut again', () => {
    const { container } = render(<ShowMore>text</ShowMore>)
    expect(button(container)).not.toBeNull()
    cut = false
    act(() => observed.forEach((cb) => cb()))
    expect(button(container)).toBeNull()
    cut = true
    act(() => observed.forEach((cb) => cb()))
    expect(button(container)).not.toBeNull()
  })

  it('controlled: `expanded` decides', () => {
    const m = render(<ShowMore expanded={false}>long text</ShowMore>)
    act(() => button(m.container)!.click())
    expect(button(m.container)!.textContent).toBe('Show more')
    m.render(<ShowMore expanded>long text</ShowMore>)
    expect(button(m.container)!.textContent).toBe('Show less')
  })

  it('renders on the server without a button (nothing is measured yet)', () => {
    const html = renderToStaticMarkup(<ShowMore lines={4}>text</ShowMore>)
    expect(html).not.toContain('<button')
    expect(html).toContain('--show-more-lines:4')
  })
})
