import React from 'react'
import {
  DEFAULT_MASONRY_ASPECT_RATIO,
  DEFAULT_MASONRY_COLUMNS,
  masonryLengthCss,
  placeMasonry,
  placeMasonryFallback,
  resolveMasonryColumns,
  stickyMasonryColumns,
  type MasonryColumns,
} from '../utils/masonryLayout'
import './MasonryGrid.css'

export interface MasonryGridProps<T> extends Omit<React.HTMLAttributes<HTMLUListElement>, 'children'> {
  /** The tiles' data, in the order they read: the first `columns` items are the top row. */
  items: readonly T[]
  /** A stable key per item. */
  getKey: (item: T, index: number) => React.Key
  /** The tile for an item. It fills its slot (`width: 100%; height: 100%`); the grid sets the slot's size. */
  renderItem: (item: T, index: number) => React.ReactNode
  /** The item's width / height, from the record, so the tile is placed before its image loads. */
  getAspectRatio?: (item: T) => number | null | undefined
  /** Ratio for an item `getAspectRatio` gives nothing for. Default 4 / 3. */
  defaultAspectRatio?: number
  /**
   * Columns: a number, or a map of min-width (px) to count, matched against the grid's own width (not
   * the viewport), so a gallery beside a side panel counts the room it has. Default
   * `{ 0: 2, 768: 3, 1100: 4, 1400: 5 }`. The count follows the width only once it is more than 24px
   * past a breakpoint, so a scrollbar showing or hiding at the edge cannot flip it back and forth.
   * Before the grid is measured (server render) the tiles use the smallest breakpoint's count.
   */
  columns?: MasonryColumns
  /** Px between tiles, across and down. Default 12. */
  gap?: number
  /** Px added under every tile's image-shaped box, for a caption of fixed height. Default 0. */
  extraHeight?: number
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect

function MasonryGridInner<T>(
  {
    items,
    getKey,
    renderItem,
    getAspectRatio,
    defaultAspectRatio = DEFAULT_MASONRY_ASPECT_RATIO,
    columns = DEFAULT_MASONRY_COLUMNS,
    gap = 12,
    extraHeight = 0,
    className = '',
    style,
    ...props
  }: MasonryGridProps<T>,
  ref: React.ForwardedRef<HTMLUListElement>
) {
  const listRef = React.useRef<HTMLUListElement | null>(null)
  // The grid's own width in px; null until it has been measured (and while it is hidden).
  const [width, setWidth] = React.useState<number | null>(null)

  const setRefs = React.useCallback(
    (node: HTMLUListElement | null) => {
      listRef.current = node
      if (typeof ref === 'function') ref(node)
      else if (ref) ref.current = node
    },
    [ref]
  )

  useIsomorphicLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    // The same measure each time, so the first layout and the observed ones agree. The tiles are
    // positioned from the list's own box, so the list takes no padding or border: pad a wrapper instead.
    const measure = () => {
      const w = el.getBoundingClientRect().width
      setWidth(w > 0 ? w : null)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The column count in use. Once measured it follows the width with hysteresis (see
  // `stickyMasonryColumns`), which needs the count it had; set here, while rendering, from the width and
  // the previous count only, so a render that repeats gives the same answer.
  const [count, setCount] = React.useState<number | null>(null)
  const columnCount = width === null ? null : stickyMasonryColumns(columns, width, count)
  if (columnCount !== count) setCount(columnCount)

  const layout = React.useMemo(
    () =>
      width === null || columnCount === null
        ? null
        : placeMasonry({
            ratios: items.map((item) => getAspectRatio?.(item)),
            columns: columnCount,
            width,
            gap,
            extraHeight,
            defaultRatio: defaultAspectRatio,
          }),
    [items, getAspectRatio, columnCount, width, gap, extraHeight, defaultAspectRatio]
  )

  // Before the first measure (server render, a hidden grid) there is no width, so each tile is placed in
  // CSS from the grid's own width, at the smallest breakpoint's count: it has a height from the start.
  const fallback = React.useMemo(
    () =>
      layout
        ? null
        : placeMasonryFallback({
            ratios: items.map((item) => getAspectRatio?.(item)),
            columns: resolveMasonryColumns(columns, 0),
            gap,
            extraHeight,
            defaultRatio: defaultAspectRatio,
          }),
    [layout, items, getAspectRatio, columns, gap, extraHeight, defaultAspectRatio]
  )

  const classNames = ['masonry-grid', layout ? 'masonry-grid--placed' : '', className].filter(Boolean).join(' ')
  const css = (length: Parameters<typeof masonryLengthCss>[0]) =>
    masonryLengthCss(length, fallback!.columns, gap)

  return (
    <ul
      role="list"
      {...props}
      ref={setRefs}
      className={classNames}
      style={{
        ...style,
        height: layout ? layout.height : undefined,
        ...(fallback ? { ['--masonry-fallback-height' as string]: `max(${fallback.columnHeights.map(css).join(', ')})` } : null),
      }}
    >
      {items.map((item, index) => {
        const place = layout?.placements[index]
        const guess = fallback?.placements[index]
        return (
          <li
            key={getKey(item, index)}
            className="masonry-grid__item"
            data-column={place?.column}
            style={
              place
                ? { left: place.left, top: place.top, width: place.width, height: place.height }
                : guess && {
                    left: css(guess.left),
                    top: css(guess.top),
                    width: css(guess.width),
                    height: css(guess.height),
                  }
            }
          >
            {renderItem(item, index)}
          </li>
        )
      })}
    </ul>
  )
}

export const MasonryGrid = React.forwardRef(MasonryGridInner) as <T>(
  props: MasonryGridProps<T> & React.RefAttributes<HTMLUListElement>
) => React.ReactElement | null
;(MasonryGrid as { displayName?: string }).displayName = 'MasonryGrid'

export default MasonryGrid
