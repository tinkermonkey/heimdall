// @vitest-environment jsdom
// Pagination (#664): the range and page labels, the live region, previous and next with their disabled
// ends and the focus handoff, the "Rows" size picker, compact, nothing for a total of 0, and Table's
// `footer` slot. Markup by server render; behaviour mounted in jsdom and driven the way a browser would
// (real clicks, focus and key events on the rendered buttons and Select). A real Tab key and the Select
// panel's placement are in tests/pagination.spec.ts.
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Pagination } from '../Pagination'
import { Table } from '../Table'
import { click, mount, pressKey, unmountAll } from './domHelpers'

afterEach(unmountAll)

const base = { page: 2, pageSize: 50, total: 208, onPageChange: () => {} }

const nav = () => document.querySelector<HTMLElement>('nav')!
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const live = () => document.querySelector<HTMLElement>('[aria-live="polite"]')!
const trigger = () => document.querySelector<HTMLButtonElement>('.select__trigger')
const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))

/** The owner a real page has: it holds `page` and `pageSize` and resets the page when the size changes. */
function Owner({ total = 208, sizes = true, compact = false }: { total?: number; sizes?: boolean; compact?: boolean }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  return (
    <Pagination
      page={page}
      pageSize={pageSize}
      total={total}
      onPageChange={setPage}
      compact={compact}
      {...(sizes ? { pageSizes: [25, 50, 100], onPageSizeChange: (size: number) => { setPageSize(size); setPage(1) } } : {})}
    />
  )
}

describe('Pagination labels', () => {
  it('reads "51–100 of 208", then "Page 2 of 5"', () => {
    const html = renderToStaticMarkup(<Pagination {...base} />)
    expect(html).toContain('51–100 of 208')
    expect(html).toContain('Page 2 of 5')
    expect(html.indexOf('51–100 of 208')).toBeLessThan(html.indexOf('Page 2 of 5'))
  })

  it('ends the range at the total on the last page', () => {
    const html = renderToStaticMarkup(<Pagination {...base} page={5} />)
    expect(html).toContain('201–208 of 208')
    expect(html).toContain('Page 5 of 5')
  })

  it('starts at 1 on the first page and reads "1–1 of 1" for a single row', () => {
    expect(renderToStaticMarkup(<Pagination {...base} page={1} />)).toContain('1–50 of 208')
    expect(renderToStaticMarkup(<Pagination {...base} page={1} total={1} />)).toContain('1–1 of 1')
  })

  it('shows a page past the last as the last, and a page below 1 as the first', () => {
    expect(renderToStaticMarkup(<Pagination {...base} page={9} />)).toContain('201–208 of 208')
    expect(renderToStaticMarkup(<Pagination {...base} page={0} />)).toContain('1–50 of 208')
  })

  it('is one page when the total fits in a page', () => {
    const html = renderToStaticMarkup(<Pagination {...base} page={1} total={12} />)
    expect(html).toContain('1–12 of 12')
    expect(html).toContain('Page 1 of 1')
  })
})

describe('Pagination screen reader behaviour', () => {
  it('is a nav labelled "Pagination"', () => {
    const html = renderToStaticMarkup(<Pagination {...base} />)
    expect(html).toMatch(/^<nav [^>]*aria-label="Pagination"/)
  })

  it('takes another name when a page holds more than one pager', () => {
    const html = renderToStaticMarkup(<Pagination {...base} aria-label="Results pages" />)
    expect(html).toContain('aria-label="Results pages"')
    expect(html).not.toContain('aria-label="Pagination"')
  })

  it('puts the range, and only the range, in a polite live region that is read whole', () => {
    mount(<Pagination {...base} />)
    const regions = document.querySelectorAll('[aria-live]')
    expect(regions).toHaveLength(1)
    expect(live().getAttribute('aria-atomic')).toBe('true')
    expect(live().textContent).toBe('51–100 of 208')
  })

  it('keeps the same live region element as the page changes, so the change is announced', () => {
    const m = mount(<Pagination {...base} page={1} />)
    const region = live()
    expect(region.textContent).toBe('1–50 of 208')
    m.render(<Pagination {...base} page={2} />)
    expect(live()).toBe(region)
    expect(region.textContent).toBe('51–100 of 208')
  })

  it('names the buttons "Previous page" and "Next page" and hides their icons', () => {
    mount(<Pagination {...base} />)
    for (const label of ['Previous page', 'Next page']) {
      expect(button(label).getAttribute('type')).toBe('button')
      expect(button(label).textContent).toBe('')
      expect(button(label).querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('has no first or last button', () => {
    mount(<Pagination {...base} />)
    expect(nav().querySelectorAll('button')).toHaveLength(2)
  })
})

describe('Pagination previous and next', () => {
  it('asks for the page before and the page after', () => {
    const onPageChange = vi.fn()
    mount(<Pagination {...base} onPageChange={onPageChange} />)
    click(button('Previous page'))
    click(button('Next page'))
    expect(onPageChange.mock.calls).toEqual([[1], [3]])
  })

  it('disables previous on the first page and leaves next enabled', () => {
    mount(<Pagination {...base} page={1} />)
    expect(button('Previous page').disabled).toBe(true)
    expect(button('Next page').disabled).toBe(false)
  })

  it('disables next on the last page and leaves previous enabled', () => {
    mount(<Pagination {...base} page={5} />)
    expect(button('Next page').disabled).toBe(true)
    expect(button('Previous page').disabled).toBe(false)
  })

  it('does nothing when a disabled end is clicked', () => {
    const onPageChange = vi.fn()
    mount(<Pagination {...base} page={1} onPageChange={onPageChange} />)
    click(button('Previous page'))
    expect(onPageChange).not.toHaveBeenCalled()
  })

  it('disables both with one page', () => {
    mount(<Pagination {...base} page={1} total={20} />)
    expect(button('Previous page').disabled).toBe(true)
    expect(button('Next page').disabled).toBe(true)
  })

  it('leaves both enabled in the middle', () => {
    mount(<Pagination {...base} page={3} />)
    expect(button('Previous page').disabled).toBe(false)
    expect(button('Next page').disabled).toBe(false)
  })

  it('steps from the page it shows, not from one past the end', () => {
    const onPageChange = vi.fn()
    mount(<Pagination {...base} page={9} onPageChange={onPageChange} />)
    expect(button('Next page').disabled).toBe(true)
    click(button('Previous page'))
    expect(onPageChange).toHaveBeenCalledWith(4)
  })

  it('is controlled: it shows the page it is given until the owner changes it', () => {
    mount(<Pagination {...base} onPageChange={() => {}} />)
    click(button('Next page'))
    expect(live().textContent).toBe('51–100 of 208')
  })

  it('walks the whole list under an owner, and both ends read as disabled', () => {
    mount(<Owner total={120} sizes={false} />)
    expect(live().textContent).toBe('1–50 of 120')
    expect(button('Previous page').disabled).toBe(true)
    click(button('Next page'))
    expect(live().textContent).toBe('51–100 of 120')
    click(button('Next page'))
    expect(live().textContent).toBe('101–120 of 120')
    expect(button('Next page').disabled).toBe(true)
    expect(button('Previous page').disabled).toBe(false)
  })
})

describe('Pagination focus at the ends', () => {
  it('moves focus to the other button when next is used and becomes disabled', () => {
    mount(<Owner total={120} sizes={false} />)
    act(() => button('Next page').focus())
    click(button('Next page'))
    expect(button('Next page').disabled).toBe(false)
    act(() => button('Next page').focus())
    click(button('Next page'))
    expect(button('Next page').disabled).toBe(true)
    expect(document.activeElement).toBe(button('Previous page'))
  })

  it('moves focus to next when previous is used and becomes disabled', () => {
    mount(<Owner total={120} sizes={false} />)
    click(button('Next page'))
    act(() => button('Previous page').focus())
    click(button('Previous page'))
    expect(button('Previous page').disabled).toBe(true)
    expect(document.activeElement).toBe(button('Next page'))
  })

  it('leaves focus alone when the button is still enabled', () => {
    mount(<Owner total={208} sizes={false} />)
    act(() => button('Next page').focus())
    click(button('Next page'))
    expect(document.activeElement).toBe(button('Next page'))
  })

  it('does not take focus from somewhere else when the owner moves the page', () => {
    const outside = document.createElement('input')
    document.body.appendChild(outside)
    const m = mount(<Pagination {...base} page={4} />)
    click(button('Next page'))
    act(() => outside.focus())
    m.render(<Pagination {...base} page={5} />)
    expect(document.activeElement).toBe(outside)
    outside.remove()
  })
})

describe('Pagination focus when the owner is slow to move the page', () => {
  it('still hands focus over when the owner renders something before it sets the page', () => {
    const m = mount(<Pagination {...base} page={4} />)
    act(() => button('Next page').focus())
    click(button('Next page'))
    // A loading state, a router transition: a commit with the same page.
    m.render(<Pagination {...base} page={4} className="loading" />)
    expect(document.activeElement).toBe(button('Next page'))
    m.render(<Pagination {...base} page={5} className="loading" />)
    expect(button('Next page').disabled).toBe(true)
    expect(document.activeElement).toBe(button('Previous page'))
  })

  it('does not take focus from the body when an ignored click is followed by the last page for another reason', () => {
    const m = mount(<Pagination {...base} page={4} />)
    act(() => button('Next page').focus())
    click(button('Next page'))
    act(() => button('Next page').blur())
    expect(document.activeElement).toBe(document.body)
    m.render(<Pagination {...base} page={5} />)
    expect(button('Next page').disabled).toBe(true)
    expect(document.activeElement).toBe(document.body)
  })

  it('drops the request when the page goes somewhere other than the one asked for', () => {
    const m = mount(<Pagination {...base} page={3} />)
    act(() => button('Next page').focus())
    click(button('Next page'))
    m.render(<Pagination {...base} page={1} />)
    m.render(<Pagination {...base} page={4} />)
    m.render(<Pagination {...base} page={5} />)
    expect(document.activeElement).toBe(button('Next page'))
  })
})

describe('Pagination size picker', () => {
  const sizes = { pageSizes: [25, 50, 100], onPageSizeChange: () => {} }
  const openPicker = () => {
    pressKey('ArrowDown', trigger()!)
  }

  it('renders a Select whose name is "Rows"', () => {
    mount(<Pagination {...base} {...sizes} />)
    const labelId = trigger()!.getAttribute('aria-labelledby')!
    expect(document.getElementById(labelId)!.textContent).toBe('Rows')
    expect(trigger()!.getAttribute('role')).toBe('combobox')
  })

  it('shows the current size and offers the sizes, ascending', () => {
    mount(<Pagination {...base} {...sizes} pageSizes={[100, 25, 50]} />)
    expect(trigger()!.textContent).toBe('50')
    openPicker()
    expect(options().map((o) => o.textContent)).toEqual(['25', '50', '100'])
    expect(options().map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
  })

  it('offers the current size even when it is not listed', () => {
    mount(<Pagination {...base} {...sizes} pageSize={40} />)
    expect(trigger()!.textContent).toBe('40')
    openPicker()
    expect(options().map((o) => o.textContent)).toEqual(['25', '40', '50', '100'])
  })

  it('opens from the keyboard and calls onPageSizeChange with the size as a number', () => {
    const onPageSizeChange = vi.fn()
    mount(<Pagination {...base} pageSizes={[25, 50]} onPageSizeChange={onPageSizeChange} />)
    openPicker()
    expect(trigger()!.getAttribute('aria-expanded')).toBe('true')
    click(options()[0])
    expect(onPageSizeChange).toHaveBeenCalledWith(25)
  })

  it('does not call onPageChange itself: the owner decides where the page goes', () => {
    const onPageChange = vi.fn()
    mount(<Pagination {...base} {...sizes} onPageChange={onPageChange} />)
    openPicker()
    click(options()[0])
    expect(onPageChange).not.toHaveBeenCalled()
  })

  it('works under an owner: a new size starts again at page 1 and changes the range and the page count', () => {
    mount(<Owner />)
    click(button('Next page'))
    expect(live().textContent).toBe('51–100 of 208')
    openPicker()
    click(options()[0])
    expect(trigger()!.textContent).toBe('25')
    expect(live().textContent).toBe('1–25 of 208')
    expect(nav().textContent).toContain('Page 1 of 9')
  })

  it('shows no picker with pageSizes alone or onPageSizeChange alone', () => {
    mount(<Pagination {...base} pageSizes={[25, 50]} />)
    expect(trigger()).toBeNull()
    unmountAll()
    mount(<Pagination {...base} onPageSizeChange={() => {}} />)
    expect(trigger()).toBeNull()
    unmountAll()
    mount(<Pagination {...base} pageSizes={[]} onPageSizeChange={() => {}} />)
    expect(trigger()).toBeNull()
  })
})

describe('Pagination compact', () => {
  it('drops "Page X of Y" and the picker, and keeps the range and the buttons', () => {
    mount(<Pagination {...base} compact pageSizes={[25, 50]} onPageSizeChange={() => {}} />)
    expect(nav().textContent).toContain('51–100 of 208')
    expect(nav().textContent).not.toContain('Page 2 of 5')
    expect(nav().textContent).not.toContain('Rows')
    expect(trigger()).toBeNull()
    expect(button('Previous page')).not.toBeNull()
    expect(button('Next page')).not.toBeNull()
  })

  it('keeps the live region, the end states and the nav name', () => {
    mount(<Pagination {...base} compact page={5} />)
    expect(live().textContent).toBe('201–208 of 208')
    expect(button('Next page').disabled).toBe(true)
    expect(nav().getAttribute('aria-label')).toBe('Pagination')
  })

  it('pages under an owner', () => {
    mount(<Owner compact sizes={false} />)
    click(button('Next page'))
    expect(live().textContent).toBe('51–100 of 208')
    expect(nav().textContent).not.toContain('Page')
  })

  it('marks the nav for its own styling', () => {
    expect(renderToStaticMarkup(<Pagination {...base} compact />)).toContain('pagination--compact')
    expect(renderToStaticMarkup(<Pagination {...base} />)).not.toContain('pagination--compact')
  })
})

describe('Pagination with no rows', () => {
  it('renders nothing when total is 0, whatever else it is given', () => {
    expect(renderToStaticMarkup(<Pagination {...base} total={0} />)).toBe('')
    expect(renderToStaticMarkup(<Pagination {...base} total={0} compact />)).toBe('')
    expect(renderToStaticMarkup(<Pagination {...base} total={0} pageSizes={[25]} onPageSizeChange={() => {}} />)).toBe('')
  })

  it('renders again once rows arrive', () => {
    const m = mount(<Pagination {...base} total={0} />)
    expect(document.querySelector('nav')).toBeNull()
    m.render(<Pagination {...base} total={10} page={1} />)
    expect(live().textContent).toBe('1–10 of 10')
  })

  it('renders nothing for a negative total, and shows a zero page size as one row per page', () => {
    expect(renderToStaticMarkup(<Pagination {...base} total={-4} />)).toBe('')
    expect(renderToStaticMarkup(<Pagination {...base} page={1} pageSize={0} total={3} />)).toContain('1–1 of 3')
  })
})

describe('Pagination attributes', () => {
  it('adds a class name and other attributes to the nav and forwards the ref', () => {
    const ref = { current: null as HTMLElement | null }
    const html = renderToStaticMarkup(<Pagination {...base} className="mine" data-testid="pager" id="p" ref={ref} />)
    expect(html).toContain('class="pagination mine"')
    expect(html).toContain('data-testid="pager"')
    expect(html).toContain('id="p"')
  })
})

describe('Table footer', () => {
  type Row = { id: string; name: string }
  const columns = [
    { key: 'name' as const, label: 'Name' },
    { key: 'id' as const, label: 'Id' },
  ]
  const data: Row[] = [{ id: 'a', name: 'alpha' }]
  const props = { columns, data, rowKey: 'id' as const }

  it('draws no footer without one', () => {
    expect(renderToStaticMarkup(<Table {...props} />)).not.toContain('<tfoot')
  })

  it('draws the footer in a <tfoot> row after the body, spanning every column', () => {
    const html = renderToStaticMarkup(<Table {...props} footer={<span>foot</span>} />)
    expect(html).toMatch(/<\/tbody><tfoot class="table__foot"><tr><td class="table__footer-cell" colSpan="2"><span>foot<\/span><\/td><\/tr><\/tfoot><\/table>/i)
  })

  it('spans the select column too', () => {
    const html = renderToStaticMarkup(<Table {...props} selectable footer="foot" />)
    expect(html).toContain('colSpan="3"')
  })

  it('shows a Pagination in the footer, under loading and under the empty state', () => {
    const footer = <Pagination {...base} />
    expect(renderToStaticMarkup(<Table {...props} loading footer={footer} />)).toContain('51–100 of 208')
    expect(renderToStaticMarkup(<Table {...props} data={[]} emptyState="None" footer={footer} />)).toContain('51–100 of 208')
  })

  it('draws nothing for a null or false footer', () => {
    expect(renderToStaticMarkup(<Table {...props} footer={null} />)).not.toContain('<tfoot')
    expect(renderToStaticMarkup(<Table {...props} footer={false} />)).not.toContain('<tfoot')
  })

  it('keeps the footer row out of the data rows', () => {
    const html = renderToStaticMarkup(<Table {...props} footer="foot" />)
    expect(html.match(/data-row-key/g)).toHaveLength(1)
    expect(html.match(/<tr/g)).toHaveLength(3)
  })
})
