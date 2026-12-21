// Checkbox (#637): a native checkbox in a label, styled by TriState's box. react-test-renderer drives
// the props; a node mock stands in for the <input> so the `indeterminate` DOM flag can be read.
import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { Checkbox } from '../Checkbox'

const inputOf = (r: ReactTestRenderer) => r.root.findByType('input')

describe('Checkbox', () => {
  it('draws a native checkbox inside a label that holds the label text', () => {
    const html = renderToStaticMarkup(<Checkbox label="Notify on failure" />)
    expect(html).toMatch(/^<label class="checkbox"><input type="checkbox" class="tri-state"/)
    expect(html).toContain('<span class="checkbox__label">Notify on failure</span>')
    // No label, no text: the box alone, named by the caller's aria-label.
    const bare = renderToStaticMarkup(<Checkbox aria-label="Select row" />)
    expect(bare).not.toContain('checkbox__label')
    expect(bare).toContain('aria-label="Select row"')
  })

  it('checked and onChange are the native ones: the change event is passed on', () => {
    const onChange = vi.fn()
    let r!: ReactTestRenderer
    act(() => {
      r = create(<Checkbox label="A" checked={false} onChange={onChange} />)
    })
    expect(inputOf(r).props.checked).toBe(false)
    expect(inputOf(r).props['aria-checked']).toBe(false)
    const event = { target: { checked: true } }
    act(() => inputOf(r).props.onChange(event))
    expect(onChange).toHaveBeenCalledWith(event)

    act(() => r.update(<Checkbox label="A" checked onChange={onChange} />))
    expect(inputOf(r).props.checked).toBe(true)
    expect(inputOf(r).props['aria-checked']).toBe(true)
  })

  it('defaultChecked leaves the state to the browser', () => {
    const html = renderToStaticMarkup(<Checkbox label="A" defaultChecked />)
    expect(html).toContain('checked=""')
    const unchecked = renderToStaticMarkup(<Checkbox label="A" />)
    expect(unchecked).not.toContain('checked')
    expect(unchecked).not.toContain('aria-checked')
  })

  it('disabled disables the box and marks the label', () => {
    const html = renderToStaticMarkup(<Checkbox label="A" disabled />)
    expect(html).toContain('class="checkbox checkbox--disabled"')
    expect(html).toContain('disabled=""')
  })

  it('indeterminate shows the dash: aria-checked mixed and the DOM flag', () => {
    const node = { indeterminate: false }
    let r!: ReactTestRenderer
    act(() => {
      r = create(<Checkbox label="A" indeterminate />, { createNodeMock: () => node })
    })
    expect(node.indeterminate).toBe(true)
    expect(inputOf(r).props['aria-checked']).toBe('mixed')
    expect(inputOf(r).props.className).toContain('tri-state--indeterminate')
    act(() => r.update(<Checkbox label="A" indeterminate={false} />))
    expect(node.indeterminate).toBe(false)
    expect(inputOf(r).props['aria-checked']).toBeUndefined()
  })

  it('className goes on the label; the ref, name and value go on the input', () => {
    const ref = createRef<HTMLInputElement>()
    const node = { indeterminate: false }
    act(() => {
      create(<Checkbox ref={ref} className="mine" name="archive" value="yes" label="A" />, { createNodeMock: () => node })
    })
    expect(ref.current).toBe(node)
    const html = renderToStaticMarkup(<Checkbox className="mine" name="archive" value="yes" label="A" />)
    expect(html).toContain('<label class="checkbox mine">')
    expect(html).toMatch(/<input type="checkbox"[^>]*name="archive"[^>]*value="yes"/)
  })
})
