import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { FilterBar } from '../FilterBar'

type Props = React.ComponentProps<typeof FilterBar>

const inputTag = (html: string) => html.match(/<input[^>]*>/)![0]

describe('FilterBar', () => {
  it('names the search input "Search" by default', () => {
    const input = inputTag(renderToString(h(FilterBar, {})))
    expect(input).toContain('aria-label="Search"')
  })

  it('names the search input from searchAriaLabel', () => {
    const input = inputTag(renderToString(h(FilterBar, { searchAriaLabel: 'Search entities' })))
    expect(input).toContain('aria-label="Search entities"')
    expect(input).not.toContain('aria-label="Search"')
  })

  it('keeps passing aria-label and other props to the root div, not the input', () => {
    const html = renderToString(
      h(FilterBar, { 'aria-label': 'Entity filters', id: 'entity-filters' } as Props)
    )
    const root = html.match(/^<div[^>]*>/)![0]
    expect(root).toContain('aria-label="Entity filters"')
    expect(root).toContain('id="entity-filters"')
    const input = inputTag(html)
    expect(input).toContain('aria-label="Search"')
    expect(input).not.toContain('Entity filters')
  })
})
