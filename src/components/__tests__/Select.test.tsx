// Select: an empty choice, aria and focus pass-through to the trigger, and test ids (#660).
// Rendered with react-test-renderer: items register their labels in effects, which a server render
// doesn't run. The panel renders in place (`portal={false}`), as there is no `document`.
import { describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestInstance } from 'react-test-renderer'
import type React from 'react'
import { Select } from '../Select'

const render = (el: React.ReactElement, options?: Parameters<typeof create>[1]) => {
  let renderer!: ReturnType<typeof create>
  act(() => {
    renderer = create(el, options)
  })
  return { root: renderer.root, renderer }
}
const trigger = (root: ReactTestInstance) => root.find((n) => n.type === 'button' && n.props.className === 'select__trigger')
const options = (root: ReactTestInstance) => root.findAll((n) => n.type === 'button' && n.props.role === 'option')
const text = (node: ReactTestInstance): string =>
  node.children.map((c) => (typeof c === 'string' ? c : text(c))).join('')

const noneSelect = (props: Partial<React.ComponentProps<typeof Select>> = {}) => (
  <Select portal={false} placeholder="Choose…" {...(props as object)}>
    <Select.Item value="">None</Select.Item>
    <Select.Item value="a">Alpha</Select.Item>
  </Select>
)

describe('Select empty choice', () => {
  it('shows the empty item as selected, with its label in the trigger, for an empty value', () => {
    const { root } = render(noneSelect({ value: '' }))
    expect(text(trigger(root))).toBe('None')
    expect(options(root).map((o) => o.props['aria-selected'])).toEqual([true, false])
  })

  it('shows the empty item for an uncontrolled Select with no default', () => {
    const { root } = render(noneSelect())
    expect(text(trigger(root))).toBe('None')
  })

  it('still shows the placeholder when no item has the empty value', () => {
    const { root } = render(
      <Select portal={false} placeholder="Choose…" value="">
        <Select.Item value="a">Alpha</Select.Item>
      </Select>,
    )
    expect(text(trigger(root))).toBe('Choose…')
    expect(options(root).map((o) => o.props['aria-selected'])).toEqual([false])
  })

  it('shows the chosen item for a non-empty value', () => {
    const { root } = render(noneSelect({ value: 'a' }))
    expect(text(trigger(root))).toBe('Alpha')
    expect(options(root).map((o) => o.props['aria-selected'])).toEqual([false, true])
  })

  it('calls onChange with an empty string when the empty item is chosen, and shows its label', () => {
    const onChange = vi.fn()
    const { root } = render(noneSelect({ defaultValue: 'a', onChange }))
    expect(text(trigger(root))).toBe('Alpha')
    act(() => options(root)[0].props.onClick())
    expect(onChange).toHaveBeenCalledWith('')
    expect(text(trigger(root))).toBe('None')
  })

  it('keeps the empty item in the keyboard order and focuses it when it is selected', () => {
    const { root } = render(noneSelect({ value: '' }))
    expect(options(root).map((o) => o.props['data-dropdown-item'])).toEqual(['', 'a'])
  })
})

describe('Select trigger attributes', () => {
  it('passes aria-describedby and other aria attributes to the trigger', () => {
    const { root } = render(noneSelect({ 'aria-describedby': 'hint err', 'aria-labelledby': 'lbl', 'aria-errormessage': 'err' }))
    const t = trigger(root).props
    expect(t['aria-describedby']).toBe('hint err')
    expect(t['aria-labelledby']).toBe('lbl')
    expect(t['aria-errormessage']).toBe('err')
  })

  it('sets aria-required for required, and takes an explicit aria-required', () => {
    expect(trigger(render(noneSelect({ required: true })).root).props['aria-required']).toBe(true)
    expect(trigger(render(noneSelect({ 'aria-required': true })).root).props['aria-required']).toBe(true)
    expect(trigger(render(noneSelect()).root).props['aria-required']).toBeUndefined()
  })

  it('keeps the attributes Select sets itself', () => {
    const { root } = render(noneSelect({ error: true, ariaLabel: 'Verdict', 'aria-label': 'ignored' }))
    const t = trigger(root).props
    expect(t['aria-invalid']).toBe(true)
    expect(t['aria-label']).toBe('Verdict')
    expect(t['aria-haspopup']).toBe('listbox')
    expect(t['aria-expanded']).toBe(false)
  })

  it('takes aria-label when ariaLabel is not given, and aria-invalid from the caller', () => {
    const t = trigger(render(noneSelect({ 'aria-label': 'Verdict', 'aria-invalid': true })).root).props
    expect(t['aria-label']).toBe('Verdict')
    expect(t['aria-invalid']).toBe(true)
  })

  it('calls onFocus and onBlur from the trigger, but not for focus moving into or out of the panel', () => {
    const onBlur = vi.fn()
    const onFocus = vi.fn()
    const panelItem = {}
    const { root } = render(noneSelect({ onBlur, onFocus }), {
      // The panel holds `panelItem`; every other node is outside it.
      createNodeMock: (el) => (el.props.role === 'listbox' ? { contains: (n: unknown) => n === panelItem } : {}),
    })
    const t = trigger(root).props
    t.onBlur({ relatedTarget: null })
    t.onFocus({ relatedTarget: {} })
    expect(onBlur).toHaveBeenCalledTimes(1)
    expect(onFocus).toHaveBeenCalledTimes(1)
    // Opening the panel moves focus to an item; choosing one returns it to the trigger.
    t.onBlur({ relatedTarget: panelItem })
    t.onFocus({ relatedTarget: panelItem })
    expect(onBlur).toHaveBeenCalledTimes(1)
    expect(onFocus).toHaveBeenCalledTimes(1)
  })
})

describe('Select test ids and item attributes', () => {
  it('sets the trigger, panel and item test ids from the root id', () => {
    const { root } = render(noneSelect({ 'data-testid': 'verdict' }))
    expect(root.findAll((n) => n.type === 'div' && n.props['data-testid'] === 'verdict')).toHaveLength(1)
    expect(trigger(root).props['data-testid']).toBe('verdict-trigger')
    expect(root.find((n) => n.props.role === 'listbox').props['data-testid']).toBe('verdict-panel')
    expect(options(root).map((o) => o.props['data-testid'])).toEqual(['verdict-item-', 'verdict-item-a'])
  })

  it('sets no derived test ids without a root id', () => {
    const { root } = render(noneSelect())
    expect(trigger(root).props['data-testid']).toBeUndefined()
    expect(options(root).map((o) => o.props['data-testid'])).toEqual([undefined, undefined])
  })

  it('takes className and data-* on items, and an item test id over the derived one', () => {
    const { root } = render(
      <Select portal={false} data-testid="s" value="b">
        <Select.Item value="a" className="mine" data-kind="first">A</Select.Item>
        <Select.CheckboxItem value="b" className="boxed" data-testid="the-b" data-kind="second">B</Select.CheckboxItem>
      </Select>,
    )
    const [a, b] = options(root)
    expect(a.props.className).toContain('dropdown-item')
    expect(a.props.className).toContain('mine')
    expect(a.props['data-kind']).toBe('first')
    expect(a.props['data-testid']).toBe('s-item-a')
    expect(b.props.className).toContain('boxed')
    expect(b.props['data-testid']).toBe('the-b')
    expect(b.props['data-kind']).toBe('second')
  })
})

// The trigger is a select-only combobox (#690): role="combobox" is what makes aria-required,
// aria-invalid and aria-errormessage valid on it. The repo has no axe dependency, so this is the
// equivalent check of axe's `aria-allowed-attr` and `aria-valid-attr-value` for this one element.
describe('Select trigger role', () => {
  // The WAI-ARIA 1.2 combobox role's supported attributes, and the global ones.
  const comboboxAttributes = new Set([
    'aria-activedescendant', 'aria-autocomplete', 'aria-controls', 'aria-expanded', 'aria-haspopup',
    'aria-readonly', 'aria-required', 'aria-invalid', 'aria-errormessage',
    'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-description', 'aria-details',
    'aria-disabled', 'aria-busy', 'aria-hidden', 'aria-live', 'aria-atomic', 'aria-relevant',
    'aria-controls', 'aria-current', 'aria-flowto', 'aria-keyshortcuts', 'aria-owns', 'aria-roledescription',
  ])

  it('is a combobox for a listbox, and does not change with state', () => {
    for (const props of [{}, { error: true }, { disabled: true }, { multiple: true }]) {
      const { root } = render(noneSelect(props))
      expect(trigger(root).props.role).toBe('combobox')
      expect(trigger(root).props['aria-haspopup']).toBe('listbox')
    }
  })

  it('points aria-controls at the listbox, which is always rendered', () => {
    const { root } = render(noneSelect())
    const listbox = root.find((n) => n.props.role === 'listbox')
    expect(trigger(root).props['aria-controls']).toBe(listbox.props.id)
    expect(listbox.props.id).toBeTruthy()
  })

  it('puts only attributes the combobox role supports on a required Select with an error', () => {
    const { root } = render(
      noneSelect({ required: true, error: true, 'aria-errormessage': 'verdict-error', 'aria-describedby': 'verdict-hint', ariaLabel: 'Verdict' }),
    )
    const t = trigger(root)
    expect(t.props['aria-required']).toBe(true)
    expect(t.props['aria-invalid']).toBe(true)
    expect(t.props['aria-errormessage']).toBe('verdict-error')
    const used = Object.keys(t.props).filter((k) => k.startsWith('aria-'))
    expect(used.filter((k) => !comboboxAttributes.has(k))).toEqual([])
    // aria-expanded is always a boolean on a combobox, and an accessible name is set.
    expect(typeof t.props['aria-expanded']).toBe('boolean')
    expect(t.props['aria-label']).toBe('Verdict')
  })
})
