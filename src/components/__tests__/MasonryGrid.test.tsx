// MasonryGrid (#614): a <ul> of <li> in item order, positioned from the items' ratios once the grid's own
// width is known. react-test-renderer drives it, with the grid's width given through createNodeMock.
import { describe, expect, it } from 'vitest'
import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { MasonryGrid } from '../MasonryGrid'

interface Tile {
  id: string
  ratio?: number | null
}

const tiles: Tile[] = [
  { id: 'a', ratio: 1 },
  { id: 'b', ratio: 0.5 },
  { id: 'c', ratio: 2 },
  { id: 'd', ratio: 1 },
  { id: 'e' },
]

const grid = (props: Partial<React.ComponentProps<typeof MasonryGrid<Tile>>> = {}) => (
  <MasonryGrid<Tile>
    items={tiles}
    getKey={(t) => t.id}
    getAspectRatio={(t) => t.ratio}
    renderItem={(t) => <div data-tile={t.id}>{t.id}</div>}
    aria-label="Tiles"
    {...props}
  />
)

function renderAt(width: number, element: React.ReactElement): ReactTestRenderer {
  let r!: ReactTestRenderer
  act(() => {
    r = create(element, { createNodeMock: () => ({ getBoundingClientRect: () => ({ width }) }) })
  })
  return r
}

const items = (r: ReactTestRenderer) => r.root.findAll((n) => n.type === 'li')
const styleOf = (r: ReactTestRenderer, i: number) => items(r)[i]!.props.style as Record<string, number>

describe('MasonryGrid', () => {
  it('renders a list with one item per entry, in item order, before it is measured', () => {
    const html = renderToStaticMarkup(grid())
    expect(html).toMatch(/^<ul role="list" aria-label="Tiles" class="masonry-grid"/)
    expect(html.match(/<li /g)).toHaveLength(5)
    expect([...html.matchAll(/data-tile="(\w)"/g)].map((m) => m[1])).toEqual(['a', 'b', 'c', 'd', 'e'])
    // Unplaced: no position styles and no column.
    expect(html).not.toContain('data-column')
    expect(html).not.toContain('masonry-grid--placed')
  })

  it('keeps the DOM order as the item order once placed, and places by shortest column', () => {
    // 3 columns of 100px at 324px wide with a 12px gap.
    const r = renderAt(324, grid({ columns: 3 }))
    const lis = items(r)
    expect(lis.map((li) => li.findByType('div').props['data-tile'])).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(lis.map((li) => li.props['data-column'])).toEqual([0, 1, 2, 2, 0])
    expect(styleOf(r, 0)).toEqual({ left: 0, top: 0, width: 100, height: 100 })
    expect(styleOf(r, 1)).toEqual({ left: 112, top: 0, width: 100, height: 200 })
    expect(styleOf(r, 2)).toEqual({ left: 224, top: 0, width: 100, height: 50 })
    // d joins the shortest column (c's, 50 tall) under the gap.
    expect(styleOf(r, 3)).toEqual({ left: 224, top: 62, width: 100, height: 100 })
    // e has no ratio: the default 4 / 3, and the shortest column is now a's (100).
    expect(styleOf(r, 4).left).toBe(0)
    expect(styleOf(r, 4).height).toBeCloseTo(75)
    const ul = r.root.findByType('ul')
    expect(ul.props.className).toContain('masonry-grid--placed')
    // Column a is 100 + 12 + 75 = 187, b is 200, c is 162: the grid is as tall as b.
    expect(ul.props.style.height).toBe(200)
  })

  it('counts columns from the grid\'s own width through the breakpoint map', () => {
    const cols = (w: number) => new Set(items(renderAt(w, grid())).map((li) => li.props['data-column'])).size
    // Five tiles: as many columns as there are tiles up to the count.
    expect(cols(500)).toBe(2)
    expect(cols(800)).toBe(3)
    expect(cols(1200)).toBe(4)
    expect(cols(1500)).toBe(5)
  })

  it('uses a gap and an extra height, and takes the ratio fallback and a custom map', () => {
    const r = renderAt(
      200,
      grid({ columns: { 0: 1 }, gap: 20, extraHeight: 30, defaultAspectRatio: 2, items: [{ id: 'x' }, { id: 'y' }] })
    )
    expect(styleOf(r, 0)).toEqual({ left: 0, top: 0, width: 200, height: 130 })
    expect(styleOf(r, 1)).toEqual({ left: 0, top: 150, width: 200, height: 130 })
  })

  it('stays unplaced while the grid has no width, and renders an empty list', () => {
    const hidden = renderAt(0, grid())
    expect(hidden.root.findByType('ul').props.className).not.toContain('placed')
    const empty = renderAt(400, grid({ items: [] }))
    expect(items(empty)).toHaveLength(0)
    expect(empty.root.findByType('ul').props.style.height).toBe(0)
  })

  it('passes list attributes and the ref to the <ul>', () => {
    const ref = createRef<HTMLUListElement>()
    const r = renderAt(300, grid({ ref, className: 'results', id: 'g' }))
    const ul = r.root.findByType('ul')
    expect(ul.props.id).toBe('g')
    expect(ul.props.className).toContain('results')
    expect(ul.props['aria-label']).toBe('Tiles')
    expect(ref.current).not.toBeNull()
  })
})
