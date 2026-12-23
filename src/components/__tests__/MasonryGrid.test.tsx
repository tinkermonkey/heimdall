// MasonryGrid (#614): a <ul> of <li> in item order, positioned from the items' ratios once the grid's own
// width is known. react-test-renderer drives it, with the grid's width given through createNodeMock.
import { describe, expect, it } from 'vitest'
import { createRef, StrictMode } from 'react'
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
    // Unplaced: no measured column.
    expect(html).not.toContain('data-column')
    expect(html).not.toContain('masonry-grid--placed')
  })

  it('gives every tile a position and a height before it is measured, at the smallest breakpoint\'s count (#811)', () => {
    const html = renderToStaticMarkup(grid())
    const styles = [...html.matchAll(/<li [^>]*style="([^"]*)"/g)].map((m) => m[1]!)
    expect(styles).toHaveLength(5)
    for (const style of styles) {
      for (const property of ['left', 'top', 'width', 'height']) expect(style).toMatch(new RegExp(`${property}:calc\\(`))
      expect(style).toContain('cqw')
    }
    // The default map starts at 2 columns: tiles a and b lead, each half the width less half the gap.
    expect(styles[0]).toContain('width:calc(0.5 * (100cqw - 12px) + 0px)')
    expect(styles[1]).toContain('left:calc(0.5 * (100cqw - 12px) + 12px)')
    expect(styles[0]).toContain('left:calc(0 * (100cqw - 12px) + 0px)')
    // The list takes the tiles' height from a spacer, so the page does not start at zero.
    expect(html).toMatch(/--masonry-fallback-height:max\(calc\(/)
  })

  it('survives a gap that is not a usable number, before it is measured', () => {
    const html = renderToStaticMarkup(grid({ gap: NaN }))
    expect(html).not.toContain('NaN')
    expect(html).toContain('calc(')
  })

  it('renders the same under StrictMode, measured and not', () => {
    const html = renderToStaticMarkup(<StrictMode>{grid()}</StrictMode>)
    expect(html).toBe(renderToStaticMarkup(grid()))
    let r!: ReactTestRenderer
    act(() => {
      r = create(<StrictMode>{grid({ columns: 3 })}</StrictMode>, {
        createNodeMock: () => ({ getBoundingClientRect: () => ({ width: 324 }) }),
      })
    })
    expect(items(r).map((li) => li.props['data-column'])).toEqual([0, 1, 2, 2, 0])
  })

  it('uses a fixed column count, or the narrowest entry of a map that starts above 0, as the fallback', () => {
    const lefts = (columns: React.ComponentProps<typeof MasonryGrid<Tile>>['columns']) =>
      [...renderToStaticMarkup(grid({ columns })).matchAll(/left:calc\(([\d.]+) \*/g)].map((m) => Number(m[1]))
    // 3 columns, five tiles: a, b, c across, then d under the shortest (c), e under a.
    expect(lefts(3)).toEqual([0, 1 / 3, 2 / 3, 2 / 3, 0])
    // 4 columns, five tiles: the fifth goes under the shortest (the third, ratio 2), in the last column.
    expect(lefts({ 600: 4, 900: 5 })).toEqual([0, 0.25, 0.5, 0.75, 0.5])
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

  // A classic scrollbar takes about 15px from the grid when the page grows tall enough to scroll, and
  // gives it back when it does not (#811). Here 3 columns make the page tall (scrollbar, 760px wide) and
  // 2 columns do not (no scrollbar, 775px wide), across the 768px breakpoint: without a margin the
  // count flips for ever.
  it('settles on one column count when its own width depends on the count, at a breakpoint edge', () => {
    let notify: () => void = () => {}
    let columnsNow = 0
    const widthFor = (count: number) => (count === 3 ? 760 : 775)
    class FakeObserver {
      constructor(cb: () => void) {
        notify = cb
      }
      observe() {}
      disconnect() {}
    }
    const original = globalThis.ResizeObserver
    globalThis.ResizeObserver = FakeObserver as unknown as typeof ResizeObserver
    try {
      let r!: ReactTestRenderer
      act(() => {
        r = create(grid(), {
          createNodeMock: () => ({ getBoundingClientRect: () => ({ width: widthFor(columnsNow) }) }),
        })
      })
      const seen: number[] = []
      for (let step = 0; step < 12; step++) {
        const used = new Set(items(r).map((li) => li.props['data-column'])).size
        seen.push(used)
        columnsNow = used
        act(() => notify())
      }
      // Five tiles, so as many columns as the count; once it has settled it must not change again.
      expect(new Set(seen.slice(2)).size).toBe(1)
    } finally {
      globalThis.ResizeObserver = original
    }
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
