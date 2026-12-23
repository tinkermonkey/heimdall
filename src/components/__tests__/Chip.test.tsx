// Chip (#617): a <span> as ever, and a pressable <button> when it is given onClick. react-test-renderer
// drives the props, as in the other component tests.
import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { Chip } from '../Chip'

function render(element: React.ReactElement): ReactTestRenderer {
  let r!: ReactTestRenderer
  act(() => {
    r = create(element)
  })
  return r
}

describe('Chip', () => {
  it('renders a span without onClick, as before', () => {
    const html = renderToStaticMarkup(<Chip variant="emerald">running</Chip>)
    expect(html).toBe('<span class="chip chip--default chip--emerald"><span class="chip__dot"></span>running</span>')
    // A disabled flag means nothing on a span and is not written to the markup.
    const withDisabled = renderToStaticMarkup(<Chip disabled>running</Chip>)
    expect(withDisabled).toMatch(/^<span /)
    expect(withDisabled).not.toContain('disabled')
    expect(withDisabled).not.toContain('chip--pressable')
  })

  it('renders a button of type button with onClick and calls it', () => {
    const onClick = vi.fn()
    const html = renderToStaticMarkup(<Chip onClick={onClick}>ocean</Chip>)
    expect(html).toMatch(/^<button type="button" class="chip chip--default chip--neutral chip--pressable"/)
    expect(html).not.toContain('disabled')

    const r = render(<Chip onClick={onClick} data-testid="c">ocean</Chip>)
    const button = r.root.findByType('button')
    expect(button.props['data-testid']).toBe('c')
    button.props.onClick({})
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('a disabled pressable chip renders the disabled attribute', () => {
    const onClick = vi.fn()
    const html = renderToStaticMarkup(<Chip onClick={onClick} disabled>ocean</Chip>)
    expect(html).toMatch(/^<button type="button" [^>]*disabled=""/)
    // A disabled <button> takes no click from the browser: the attribute is what blocks it. The
    // click itself is asserted in tests/primitives.spec.ts, where a real browser drops it.
    const r = render(<Chip onClick={onClick} disabled>ocean</Chip>)
    expect(r.root.findByType('button').props.disabled).toBe(true)
  })

  it('accent adds chip--accent to either form', () => {
    expect(renderToStaticMarkup(<Chip accent>maybe</Chip>)).toMatch(/^<span class="[^"]*\bchip--accent\b/)
    expect(renderToStaticMarkup(<Chip accent onClick={() => {}}>maybe</Chip>)).toMatch(/^<button [^>]*\bchip--accent\b/)
    expect(renderToStaticMarkup(<Chip>maybe</Chip>)).not.toContain('chip--accent')
  })

  it('forwards the ref to the span or the button', () => {
    const spanRef = createRef<HTMLElement>()
    const buttonRef = createRef<HTMLElement>()
    const node = (type: string) => ({ type })
    act(() => {
      create(<Chip ref={spanRef}>a</Chip>, { createNodeMock: (el) => node(String(el.type)) })
      create(<Chip ref={buttonRef} onClick={() => {}}>a</Chip>, { createNodeMock: (el) => node(String(el.type)) })
    })
    expect(spanRef.current).toEqual({ type: 'span' })
    expect(buttonRef.current).toEqual({ type: 'button' })
  })
})
