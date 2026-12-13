import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { FilterDropdown } from '../FilterDropdown'
import { matchesQuery, nodeText } from '../filterDropdownSearch'

const dropdown = (props: Partial<React.ComponentProps<typeof FilterDropdown>> = {}) =>
  renderToString(
    h(FilterDropdown, {
      portal: false,
      defaultValue: ['b'],
      ...props,
      children: [
        h(FilterDropdown.Trigger, { key: 't', label: 'Layers', summary: 'All' }),
        h(FilterDropdown.Panel, {
          key: 'p',
          children: h(FilterDropdown.Section, {
            title: 'Core',
            children: [
              h(FilterDropdown.Checkbox, { key: 'a', value: 'a', label: 'Alpha' }),
              h(FilterDropdown.Checkbox, { key: 'b', value: 'b', label: 'Beta' }),
            ],
          }),
        }),
      ],
    })
  )

describe('FilterDropdown search matcher', () => {
  it('reads the text out of a ReactNode label', () => {
    expect(nodeText('Alpha')).toBe('Alpha')
    expect(nodeText(['Layer ', 3])).toBe('Layer 3')
    expect(nodeText(h('span', null, 'Be', h('b', null, 'ta')))).toBe('Beta')
    expect(nodeText(null)).toBe('')
    expect(nodeText(false)).toBe('')
  })

  it('matches a case-insensitive substring of the label', () => {
    expect(matchesQuery('ALP', 'Alpha', 'a')).toBe(true)
    expect(matchesQuery('lph', 'Alpha', 'a')).toBe(true)
    expect(matchesQuery('beta', 'Alpha', 'a')).toBe(false)
    expect(matchesQuery(' alpha ', 'Alpha', 'a')).toBe(true)
  })

  it('matches everything for a blank query', () => {
    expect(matchesQuery('', 'Alpha', 'a')).toBe(true)
    expect(matchesQuery('   ', 'Alpha', 'a')).toBe(true)
  })

  it('matches the label, not the value', () => {
    expect(matchesQuery('cls_', 'Alpha', 'cls_4f3a')).toBe(false)
  })

  it('falls back to the value when the label has no text', () => {
    expect(matchesQuery('cls_4f', h('svg'), 'cls_4f3a')).toBe(true)
    expect(matchesQuery('nope', null, 'cls_4f3a')).toBe(false)
  })
})

describe('FilterDropdown searchable', () => {
  it('has no search input by default, and the panel stays a listbox', () => {
    const html = dropdown()
    expect(html).not.toContain('<input type="text"')
    expect(html).toContain('role="listbox"')
    expect(html).toContain('aria-haspopup="listbox"')
  })

  it('renders a named search input at the top of the panel', () => {
    const html = dropdown({ searchable: true })
    const input = html.match(/<input type="text"[^>]*>/)![0]
    expect(input).toContain('aria-label="Search options"')
    expect(input).toContain('placeholder="Search..."')
    expect(input).toContain('data-dropdown-search')
    expect(html.indexOf('filter-dropdown__search')).toBeLessThan(html.indexOf('dropdown-section'))
  })

  it('takes the input label and placeholder from props', () => {
    const html = dropdown({ searchable: true, searchAriaLabel: 'Search layers', searchPlaceholder: 'Find a layer' })
    const input = html.match(/<input type="text"[^>]*>/)![0]
    expect(input).toContain('aria-label="Search layers"')
    expect(input).toContain('placeholder="Find a layer"')
  })

  it('makes the panel a dialog named by the trigger, with the listbox inside, since an input cannot sit in a listbox', () => {
    const html = dropdown({ searchable: true })
    const panel = html.match(/<div[^>]*filter-dropdown__panel[^>]*>/)![0]
    expect(panel).toContain('role="dialog"')
    expect(panel).toContain('aria-labelledby=')
    expect(panel).not.toContain('role="listbox"')
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toMatch(/<div class="filter-dropdown__options"[^>]*role="listbox"/)
  })

  it('renders every option and the selection before anything is typed', () => {
    const html = dropdown({ searchable: true })
    expect(html).toContain('data-dropdown-item="a"')
    expect(html).toContain('data-dropdown-item="b"')
    expect(html).toMatch(/data-dropdown-item="b"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-dropdown-item="b"/)
    expect(html).not.toContain('No options match.')
  })
})
