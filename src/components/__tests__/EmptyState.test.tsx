// EmptyState (#674): icon, title, description, action, compact; role="status" where it replaces content.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EmptyState } from '../EmptyState'

describe('EmptyState', () => {
  it('draws the title, description and action in that order, with role status', () => {
    const html = renderToStaticMarkup(
      <EmptyState
        title="No individuals match these filters."
        description={<span>Clear a filter.</span>}
        action={<a href="#clear">Clear filters</a>}
      />
    )
    expect(html).toContain('role="status"')
    const at = (s: string) => html.indexOf(s)
    expect(at('empty-state__title')).toBeGreaterThan(-1)
    expect(at('empty-state__title')).toBeLessThan(at('empty-state__description'))
    expect(at('empty-state__description')).toBeLessThan(at('empty-state__action'))
    expect(html).toContain('<div class="empty-state__title">No individuals match these filters.</div>')
    expect(html).toContain('<span>Clear a filter.</span>')
    expect(html).toContain('<a href="#clear">Clear filters</a>')
  })

  it('draws only the parts it is given', () => {
    const html = renderToStaticMarkup(<EmptyState title="No runs." />)
    expect(html).toContain('empty-state__title')
    for (const part of ['empty-state__icon', 'empty-state__description', 'empty-state__action']) {
      expect(html).not.toContain(part)
    }
  })

  it('icon is a name or an element, hidden from assistive technology', () => {
    const named = renderToStaticMarkup(<EmptyState icon="search" title="No results." />)
    expect(named).toContain('<div class="empty-state__icon" aria-hidden="true"><svg')
    const element = renderToStaticMarkup(<EmptyState icon={<i data-mark="x" />} title="No results." />)
    expect(element).toContain('<div class="empty-state__icon" aria-hidden="true"><i data-mark="x"></i></div>')
  })

  it('compact is a class, and the icon is drawn smaller', () => {
    const full = renderToStaticMarkup(<EmptyState icon="search" title="No results." />)
    const compact = renderToStaticMarkup(<EmptyState compact icon="search" title="No results." />)
    expect(full).toContain('class="empty-state"')
    expect(compact).toContain('class="empty-state empty-state--compact"')
    expect(full).toContain('width="20"')
    expect(compact).toContain('width="16"')
  })

  it('role, class names and other props reach the root', () => {
    const html = renderToStaticMarkup(<EmptyState role="note" className="mine" data-testid="e" title="No results." />)
    expect(html).toContain('role="note"')
    expect(html).not.toContain('role="status"')
    expect(html).toContain('class="empty-state mine"')
    expect(html).toContain('data-testid="e"')
  })
})
