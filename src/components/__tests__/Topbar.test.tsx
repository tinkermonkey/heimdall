// Topbar search (#658): a controlled or default value, Enter to submit, a ref to focus the input, and
// attributes for it. The media query hook has no window in these tests, so the desktop layout renders.
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { Topbar, type TopbarProps } from '../Topbar'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const inputTag = (html: string) => html.match(/<input[^>]*>/)![0]
const mount = (props: TopbarProps, node: unknown = { focus: vi.fn() }) => {
  let r!: ReactTestRenderer
  act(() => {
    r = create(<Topbar {...props} />, { createNodeMock: (el) => (el.type === 'input' ? node : null) })
  })
  return r
}
const inputOf = (r: ReactTestRenderer) => r.root.findByType('input')
const enter = (value: string, extra: object = {}) => ({
  key: 'Enter',
  defaultPrevented: false,
  nativeEvent: { isComposing: false },
  currentTarget: { value },
  ...extra,
})

describe('Topbar search', () => {
  it('draws no search box without a search prop, and draws it for any of them', () => {
    expect(renderToStaticMarkup(<Topbar />)).not.toContain('<input')
    expect(renderToStaticMarkup(<Topbar onSearch={() => {}} />)).toContain('<input')
    expect(renderToStaticMarkup(<Topbar onSearchSubmit={() => {}} />)).toContain('<input')
    expect(renderToStaticMarkup(<Topbar searchValue="" />)).toContain('<input')
    expect(renderToStaticMarkup(<Topbar defaultSearchValue="" />)).toContain('<input')
  })

  it('shows searchValue and defaultSearchValue', () => {
    expect(inputTag(renderToStaticMarkup(<Topbar searchValue="abc" onSearch={() => {}} />))).toContain('value="abc"')
    expect(inputTag(renderToStaticMarkup(<Topbar defaultSearchValue="start" />))).toContain('value="start"')
    // A controlled value wins over a default.
    const both = inputTag(renderToStaticMarkup(<Topbar searchValue="a" defaultSearchValue="b" />))
    expect(both).toContain('value="a"')
    expect(both).not.toContain('value="b"')
  })

  it('reports each change to onSearch, and a controlled field shows what the app passes back', () => {
    const onSearch = vi.fn()
    const r = mount({ searchValue: 'one', onSearch })
    expect(inputOf(r).props.value).toBe('one')
    act(() => inputOf(r).props.onChange({ target: { value: 'one2' } }))
    expect(onSearch).toHaveBeenCalledWith('one2')
    expect(inputOf(r).props.value).toBe('one') // not stored here
    act(() => r.update(<Topbar searchValue="" onSearch={onSearch} />)) // the app clears it
    expect(inputOf(r).props.value).toBe('')
  })

  it('leaves an uncontrolled input to the browser: a default value, no value prop', () => {
    const r = mount({ defaultSearchValue: 'start' })
    expect(inputOf(r).props.value).toBeUndefined()
    expect(inputOf(r).props.defaultValue).toBe('start')
    // A change with no onSearch is not an error.
    expect(() => act(() => inputOf(r).props.onChange({ target: { value: 'x' } }))).not.toThrow()
  })

  it('submits the typed text on Enter, not on other keys or while an IME composes', () => {
    const onSearchSubmit = vi.fn()
    const r = mount({ onSearchSubmit })
    act(() => inputOf(r).props.onKeyDown({ ...enter('q'), key: 'a' }))
    act(() => inputOf(r).props.onKeyDown(enter('q', { nativeEvent: { isComposing: true } })))
    expect(onSearchSubmit).not.toHaveBeenCalled()
    act(() => inputOf(r).props.onKeyDown(enter('find me')))
    expect(onSearchSubmit).toHaveBeenCalledWith('find me')
  })

  it('runs searchInputProps.onKeyDown first, and its preventDefault cancels the submit', () => {
    const onSearchSubmit = vi.fn()
    const onKeyDown = vi.fn((e: { defaultPrevented: boolean }) => {
      e.defaultPrevented = true
    })
    const r = mount({ onSearchSubmit, searchInputProps: { onKeyDown } })
    act(() => inputOf(r).props.onKeyDown(enter('q')))
    expect(onKeyDown).toHaveBeenCalledTimes(1)
    expect(onSearchSubmit).not.toHaveBeenCalled()
  })

  it('searchRef reaches the input, so it can be focused', () => {
    const node = { focus: vi.fn() }
    const ref = createRef<HTMLInputElement>()
    mount({ onSearch: () => {}, searchRef: ref }, node)
    ref.current!.focus()
    expect(node.focus).toHaveBeenCalledTimes(1)
    // A callback ref works the same.
    const seen = vi.fn()
    mount({ onSearch: () => {}, searchRef: seen }, node)
    expect(seen).toHaveBeenCalledWith(node)
  })

  it('carries a default test id and takes attributes through searchInputProps', () => {
    expect(inputTag(renderToStaticMarkup(<Topbar onSearch={() => {}} />))).toContain('data-testid="topbar-search"')
    const tag = inputTag(
      renderToStaticMarkup(
        <Topbar
          onSearch={() => {}}
          searchInputProps={{ 'data-testid': 'studio-search', name: 'q', 'aria-label': 'Find entities', className: 'extra' }}
        />
      )
    )
    expect(tag).toContain('data-testid="studio-search"')
    expect(tag).toContain('name="q"')
    expect(tag).toContain('aria-label="Find entities"')
    expect(tag).toContain('class="topbar__search extra"')
    expect(tag).toContain('type="search"')
  })

  it('keeps the placeholder as the accessible name by default', () => {
    const tag = inputTag(renderToStaticMarkup(<Topbar onSearch={() => {}} searchPlaceholder="Find…" />))
    expect(tag).toContain('placeholder="Find…"')
    expect(tag).toContain('aria-label="Find…"')
  })
})
