// Table `loading`, forwarded attributes and `rowProps`, controlled sort, and select-all over the
// rendered rows (#663). Markup by server render; interaction by rendering with react-test-renderer
// and calling the rendered handlers, as the other component tests do (no DOM is needed).
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestInstance } from 'react-test-renderer'
import type React from 'react'
import { Table, type TableSort } from '../Table'

type Row = { id: string; name: string; size: number }
const rows: Row[] = [
  { id: 'a', name: 'alpha', size: 3 },
  { id: 'b', name: 'beta', size: 1 },
  { id: 'c', name: 'gamma', size: 2 },
]
const columns = [
  { key: 'name' as const, label: 'Name', sortable: true },
  { key: 'size' as const, label: 'Size', sortable: true },
  { key: 'id' as const, label: 'Id' },
]
const base = { columns, data: rows, rowKey: 'id' as const }

const render = (el: React.ReactElement, createNodeMock?: (el: React.ReactElement) => unknown) => {
  let renderer!: ReturnType<typeof create>
  act(() => {
    renderer = create(el, createNodeMock ? { createNodeMock } : undefined)
  })
  return renderer
}
const byType = (root: ReactTestInstance, type: string) => root.findAll((n) => n.type === type)
const header = (root: ReactTestInstance, label: string) =>
  byType(root, 'th').find((th) => th.findAll((n) => n.children.includes(label)).length > 0)!
const clickHeader = (root: ReactTestInstance, label: string) =>
  act(() => {
    header(root, label).props.onClick()
  })
const selectAll = (root: ReactTestInstance) => byType(byType(root, 'thead')[0], 'input')[0]
const rowCheckbox = (root: ReactTestInstance, key: string) =>
  byType(root, 'tr').find((tr) => tr.props['data-row-key'] === key)!.findByType('input')

describe('Table loading', () => {
  it('draws 5 skeleton rows by default, in place of the data, with aria-busy', () => {
    const html = renderToStaticMarkup(<Table {...base} loading />)
    expect(html).toContain('aria-busy="true"')
    expect(html.match(/table__row--skeleton/g)).toHaveLength(5)
    expect(html).not.toContain('data-row-key')
    expect(html).not.toContain('alpha')
  })

  it('keeps the header while loading', () => {
    const html = renderToStaticMarkup(<Table {...base} loading />)
    expect(html).toContain('Name')
    expect(html).toContain('Size')
  })

  it('loadingRows sets how many rows, and one skeleton block fills each cell', () => {
    const html = renderToStaticMarkup(<Table {...base} loading loadingRows={2} />)
    expect(html.match(/table__row--skeleton/g)).toHaveLength(2)
    expect(html.match(/class="skeleton"/g)).toHaveLength(2 * columns.length)
    expect(renderToStaticMarkup(<Table {...base} loading loadingRows={0} />)).not.toContain('table__row--skeleton')
  })

  it('hides the skeleton rows from assistive technology, and gives selectable tables a cell for the checkbox column', () => {
    const html = renderToStaticMarkup(<Table {...base} loading selectable loadingRows={1} />)
    expect(html).toContain('<tr class="table__row table__row--skeleton" aria-hidden="true">')
    expect(html).toContain('table__cell--checkbox')
  })

  it('does not show emptyState while loading, and does when loading ends', () => {
    const empty = <Table {...base} data={[]} emptyState="Nothing here." />
    expect(renderToStaticMarkup(empty)).toContain('Nothing here.')
    const loading = renderToStaticMarkup(<Table {...base} data={[]} emptyState="Nothing here." loading />)
    expect(loading).not.toContain('Nothing here.')
    expect(loading).toContain('table__row--skeleton')
  })

  it('sets no aria-busy when not loading, and passes a caller aria-busy through', () => {
    expect(renderToStaticMarkup(<Table {...base} />)).not.toContain('aria-busy')
    expect(renderToStaticMarkup(<Table {...base} loading={false} />)).not.toContain('aria-busy')
    expect(renderToStaticMarkup(<Table {...base} aria-busy="true" />)).toContain('aria-busy="true"')
  })

  it('announces the load in a polite status after the table, only while loading', () => {
    const statusOf = (r: ReturnType<typeof render>) => r.root.findAll((n) => n.props?.role === 'status')
    const r = render(<Table {...base} loading />)
    // The status is a live region outside the busy table, which would hold the announcement back.
    expect(statusOf(r)).toHaveLength(1)
    expect(statusOf(r)[0].props.className).toBe('heimdall-visually-hidden')
    expect(byType(r.root, 'table')[0].findAll((n) => n.props?.role === 'status')).toHaveLength(0)
    // It is there before it says anything, then says "Loading".
    expect(statusOf(r)[0].children).toEqual(['Loading'])
    expect(renderToStaticMarkup(<Table {...base} loading />)).toMatch(/<\/table><span role="status" class="heimdall-visually-hidden"><\/span>$/)
    // Not loading: no status, and the table's own markup is as before.
    act(() => r.update(<Table {...base} />))
    expect(statusOf(r)).toHaveLength(0)
    expect(renderToStaticMarkup(<Table {...base} />)).not.toContain('role="status"')
    act(() => r.update(<Table {...base} loading />))
    expect(statusOf(r)[0].children).toEqual(['Loading'])
  })

  it('disables select-all while loading: there is nothing on screen to select', () => {
    const loading = render(<Table {...base} selectable loading />).root
    expect(selectAll(loading).props.disabled).toBe(true)
    const idle = render(<Table {...base} selectable />).root
    expect(selectAll(idle).props.disabled).toBe(false)
  })
})

describe('Table attributes and rowProps', () => {
  it('puts the table attributes on the <table>, beside the classes', () => {
    const html = renderToStaticMarkup(
      <Table {...base} data-testid="files" aria-label="Files" id="files-table" className="mine" />,
    )
    expect(html).toMatch(/<table[^>]*class="table mine"/)
    expect(html).toContain('data-testid="files"')
    expect(html).toContain('aria-label="Files"')
    expect(html).toContain('id="files-table"')
  })

  it('puts the className, data-* and aria-* rowProps gives on each row, with the row index', () => {
    const rowProps = vi.fn((row: Row, index: number) => ({
      className: row.size > 1 ? 'big' : 'small',
      'data-testid': `row-${row.id}`,
      'data-index': index,
      'aria-label': `File ${row.name}`,
    }))
    const html = renderToStaticMarkup(<Table {...base} rowProps={rowProps} />)
    expect(rowProps).toHaveBeenCalledWith(rows[1], 1)
    expect(html).toContain('data-testid="row-a"')
    expect(html).toContain('data-index="2"')
    expect(html).toContain('aria-label="File beta"')
    expect(html).toMatch(/<tr[^>]*class="table__row big"[^>]*data-row-key="a"|<tr[^>]*data-row-key="a"[^>]*class="table__row big"/)
    expect(html).toContain('table__row small')
  })

  it('adds a rowProps className to the row classes, and leaves the table\'s own attributes alone', () => {
    const root = render(
      <Table
        {...base}
        selectedRows={['a']}
        selectable
        onRowClick={() => {}}
        rowProps={() => ({ className: 'extra', 'data-row-key': 'hijack', style: { opacity: 0.5 } })}
      />,
    ).root
    const row = byType(root, 'tr').find((tr) => tr.props['data-row-key'] === 'a')!
    expect(row.props.className).toBe('table__row table__row--selected table__row--clickable extra')
    expect(row.props.style).toEqual({ opacity: 0.5 })
    expect(byType(root, 'tr').some((tr) => tr.props['data-row-key'] === 'hijack')).toBe(false)
  })

  it('rowProps cannot take a row\'s click or tab stop from onRowClick', () => {
    const onRowClick = vi.fn()
    const props = { onClick: vi.fn(), tabIndex: 3 } as unknown as Record<string, never>
    const root = render(<Table {...base} onRowClick={onRowClick} rowProps={() => props} />).root
    const row = byType(root, 'tr').find((tr) => tr.props['data-row-key'] === 'a')!
    expect(row.props.tabIndex).toBe(0)
    row.props.onClick({ target: null })
    expect(onRowClick).toHaveBeenCalledWith(rows[0], 'a')
    expect(props.onClick).not.toHaveBeenCalled()
  })

  it('takes no rowProps as before, and an undefined result as no attributes', () => {
    const plain = renderToStaticMarkup(<Table {...base} />)
    expect(renderToStaticMarkup(<Table {...base} rowProps={() => undefined} />)).toBe(plain)
  })
})

describe('Table sort', () => {
  const sorts = (root: ReactTestInstance) => byType(root, 'th').map((th) => th.props['aria-sort'])

  it('holds its own sort without `sort`, as before: asc, desc, then none', () => {
    const onSort = vi.fn()
    const onSortChange = vi.fn()
    const root = render(<Table {...base} onSort={onSort} onSortChange={onSortChange} />).root
    expect(sorts(root)).toEqual(['none', 'none', undefined])
    clickHeader(root, 'Name')
    expect(sorts(root)).toEqual(['ascending', 'none', undefined])
    clickHeader(root, 'Name')
    expect(sorts(root)).toEqual(['descending', 'none', undefined])
    clickHeader(root, 'Name')
    expect(sorts(root)).toEqual(['none', 'none', undefined])
    expect(onSortChange.mock.calls).toEqual([
      [{ key: 'name', direction: 'asc' }],
      [{ key: 'name', direction: 'desc' }],
      [null],
    ])
    expect(onSort.mock.calls).toEqual([['name', 'asc'], ['name', 'desc'], ['name', null]])
  })

  it('another header starts at asc', () => {
    const onSortChange = vi.fn()
    const root = render(<Table {...base} onSortChange={onSortChange} />).root
    clickHeader(root, 'Name')
    clickHeader(root, 'Size')
    expect(sorts(root)).toEqual(['none', 'ascending', undefined])
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'size', direction: 'asc' })
  })

  it('defaultSort starts the table sorted, and the table goes on from there', () => {
    const root = render(<Table {...base} defaultSort={{ key: 'size', direction: 'desc' }} />).root
    expect(sorts(root)).toEqual(['none', 'descending', undefined])
    clickHeader(root, 'Size')
    expect(sorts(root)).toEqual(['none', 'none', undefined])
  })

  it('with `sort`, shows that sort and changes only when the owner does', () => {
    const onSortChange = vi.fn()
    const sort: TableSort = { key: 'name', direction: 'asc' }
    const renderer = render(<Table {...base} sort={sort} onSortChange={onSortChange} />)
    expect(sorts(renderer.root)).toEqual(['ascending', 'none', undefined])
    clickHeader(renderer.root, 'Name')
    expect(onSortChange).toHaveBeenCalledWith({ key: 'name', direction: 'desc' })
    // The owner did not accept it: still asc.
    expect(sorts(renderer.root)).toEqual(['ascending', 'none', undefined])
    act(() => {
      renderer.update(<Table {...base} sort={{ key: 'name', direction: 'desc' }} onSortChange={onSortChange} />)
    })
    expect(sorts(renderer.root)).toEqual(['descending', 'none', undefined])
  })

  it('`sort` wins over defaultSort, and the owner can reset it with null', () => {
    const renderer = render(
      <Table {...base} sort={{ key: 'size', direction: 'asc' }} defaultSort={{ key: 'name', direction: 'asc' }} />,
    )
    expect(sorts(renderer.root)).toEqual(['none', 'ascending', undefined])
    act(() => {
      renderer.update(<Table {...base} sort={null} defaultSort={{ key: 'name', direction: 'asc' }} />)
    })
    expect(sorts(renderer.root)).toEqual(['none', 'none', undefined])
    clickHeader(renderer.root, 'Name')
    // sort={null} is controlled: the click is reported, not applied.
    expect(sorts(renderer.root)).toEqual(['none', 'none', undefined])
  })

  it('a controlled table follows its owner through a click', () => {
    function Owner() {
      const [sort, setSort] = useState<TableSort | null>(null)
      return <Table {...base} sort={sort} onSortChange={setSort} />
    }
    const root = render(<Owner />).root
    clickHeader(root, 'Size')
    expect(sorts(root)).toEqual(['none', 'ascending', undefined])
    clickHeader(root, 'Size')
    clickHeader(root, 'Size')
    expect(sorts(root)).toEqual(['none', 'none', undefined])
  })

  it('onSort alone keeps working, with the key and the direction', () => {
    const onSort = vi.fn()
    const root = render(<Table {...base} onSort={onSort} />).root
    clickHeader(root, 'Size')
    expect(onSort).toHaveBeenCalledWith('size', 'asc')
  })

  it('Enter and Space on a sortable header sort it; a column that is not sortable has no tab stop', () => {
    const onSortChange = vi.fn()
    const root = render(<Table {...base} onSortChange={onSortChange} />).root
    const preventDefault = vi.fn()
    act(() => {
      header(root, 'Name').props.onKeyDown({ key: 'Enter', preventDefault })
    })
    act(() => {
      header(root, 'Size').props.onKeyDown({ key: ' ', preventDefault })
    })
    expect(onSortChange).toHaveBeenCalledTimes(2)
    expect(header(root, 'Id').props.tabIndex).toBeUndefined()
  })
})

describe('Table select-all', () => {
  const checked = (root: ReactTestInstance) => selectAll(root).props.checked

  it('adds only the rendered rows\' keys and leaves the other selected keys alone', () => {
    const onSelectRows = vi.fn()
    const root = render(
      <Table {...base} selectable selectedRows={['other-page', 'b']} onSelectRows={onSelectRows} />,
    ).root
    act(() => {
      selectAll(root).props.onChange()
    })
    expect(onSelectRows).toHaveBeenCalledWith(['other-page', 'b', 'a', 'c'])
  })

  it('removes only the rendered rows\' keys when all of them are selected', () => {
    const onSelectRows = vi.fn()
    const root = render(
      <Table {...base} selectable selectedRows={['a', 'other-page', 'b', 'c', 'z']} onSelectRows={onSelectRows} />,
    ).root
    expect(checked(root)).toBe(true)
    act(() => {
      selectAll(root).props.onChange()
    })
    expect(onSelectRows).toHaveBeenCalledWith(['other-page', 'z'])
  })

  it('selects every rendered row from an empty selection, and clears it again', () => {
    const onSelectRows = vi.fn()
    const root = render(<Table {...base} selectable selectedRows={[]} onSelectRows={onSelectRows} />).root
    act(() => {
      selectAll(root).props.onChange()
    })
    expect(onSelectRows).toHaveBeenCalledWith(['a', 'b', 'c'])
    const all = render(<Table {...base} selectable selectedRows={['a', 'b', 'c']} onSelectRows={onSelectRows} />).root
    act(() => {
      selectAll(all).props.onChange()
    })
    expect(onSelectRows).toHaveBeenLastCalledWith([])
  })

  it('is checked when every rendered row is selected, even with other keys selected', () => {
    expect(checked(render(<Table {...base} selectable selectedRows={['a', 'b', 'c', 'x']} />).root)).toBe(true)
    expect(checked(render(<Table {...base} selectable selectedRows={['a', 'b']} />).root)).toBe(false)
    expect(checked(render(<Table {...base} selectable data={[]} selectedRows={[]} />).root)).toBe(false)
  })

  // The header checkbox's `indeterminate` is a DOM property, set from a ref: give the ref a stand-in.
  const indeterminateOf = (selectedRows: (string | number)[]) => {
    const inputs: { indeterminate: boolean }[] = []
    render(<Table {...base} selectable selectedRows={selectedRows} />, (el) => {
      const input = { indeterminate: false }
      if (el.type === 'input') inputs.push(input)
      return input
    })
    return inputs[0].indeterminate
  }

  it('is indeterminate when only some rendered rows are selected, and not for keys that are not on screen', () => {
    expect(indeterminateOf(['a'])).toBe(true)
    expect(indeterminateOf(['a', 'x'])).toBe(true)
    expect(indeterminateOf(['x', 'y'])).toBe(false)
    expect(indeterminateOf([])).toBe(false)
    expect(indeterminateOf(['a', 'b', 'c'])).toBe(false)
    expect(indeterminateOf(['a', 'b', 'c', 'x'])).toBe(false)
  })

  it('a row checkbox adds or removes its own key and keeps the rest', () => {
    const onSelectRows = vi.fn()
    const root = render(
      <Table {...base} selectable selectedRows={['x', 'a']} onSelectRows={onSelectRows} />,
    ).root
    act(() => {
      rowCheckbox(root, 'b').props.onChange()
    })
    expect(onSelectRows).toHaveBeenLastCalledWith(['x', 'a', 'b'])
    act(() => {
      rowCheckbox(root, 'a').props.onChange()
    })
    expect(onSelectRows).toHaveBeenLastCalledWith(['x'])
  })

  it('follows the rows on screen: a new page selects its own rows and keeps the first page\'s', () => {
    const page1 = rows.slice(0, 2)
    const page2: Row[] = [{ id: 'd', name: 'delta', size: 9 }, { id: 'e', name: 'epsilon', size: 8 }]
    function Paged() {
      const [page, setPage] = useState(1)
      const [selected, setSelected] = useState<(string | number)[]>([])
      return (
        <>
          <button type="button" onClick={() => setPage(2)}>next</button>
          <output>{selected.join(',')}</output>
          <Table {...base} data={page === 1 ? page1 : page2} selectable selectedRows={selected} onSelectRows={setSelected} />
        </>
      )
    }
    const root = render(<Paged />).root
    act(() => {
      selectAll(root).props.onChange()
    })
    expect(byType(root, 'output')[0].children).toEqual(['a,b'])
    act(() => {
      byType(root, 'button')[0].props.onClick()
    })
    expect(checked(root)).toBe(false)
    act(() => {
      selectAll(root).props.onChange()
    })
    expect(byType(root, 'output')[0].children).toEqual(['a,b,d,e'])
    act(() => {
      selectAll(root).props.onChange()
    })
    expect(byType(root, 'output')[0].children).toEqual(['a,b'])
  })
})
