import React, { useEffect, useId, useRef } from 'react'
import './Pagination.css'
import { Button } from './Button'
import { Icon } from './Icon'
import { Select } from './Select'

export interface PaginationProps
  extends Omit<React.HTMLAttributes<HTMLElement>, 'children' | 'onChange'> {
  /** The current page, counting from 1. A page past the last one is shown as the last. */
  page: number
  /** Rows on a page. */
  pageSize: number
  /** Rows in all, across every page. With 0 the component renders nothing. */
  total: number
  /** Called with the page (from 1) that previous or next asks for. The owner holds `page`. */
  onPageChange: (page: number) => void
  /** The sizes the "Rows" picker offers. The picker shows only with `onPageSizeChange` too, and not
   *  with `compact`. The current `pageSize` is offered even when it is not listed. */
  pageSizes?: number[]
  /** Called with the size the "Rows" picker chose. A new size changes the page count, so the owner
   *  usually sets `page` back to 1 here. */
  onPageSizeChange?: (pageSize: number) => void
  /** For a narrow card: drops "Page X of Y" and the "Rows" picker, keeping the range and the buttons. */
  compact?: boolean
}

/**
 * A pager for a list that is shown a page at a time: "51–100 of 208", "Page 2 of 5", previous and next
 * buttons and, optionally, a "Rows" size picker. A `<nav>` labelled "Pagination" (`aria-label` replaces
 * the name when a page holds more than one pager). The range is a polite live region, so a screen
 * reader hears it change as the page does. Previous and next are disabled at the ends; when the one
 * that was just used becomes disabled, focus moves to the other, so a keyboard user is not dropped.
 * It holds no state: `page` and `pageSize` are the owner's. It draws no border and no padding of its
 * own; give it to `Table` as `footer`, or place it in a card.
 */
export const Pagination = React.forwardRef<HTMLElement, PaginationProps>(
  (
    {
      page,
      pageSize,
      total,
      onPageChange,
      pageSizes,
      onPageSizeChange,
      compact = false,
      className = '',
      'aria-label': ariaLabel = 'Pagination',
      ...props
    },
    ref,
  ) => {
    const rowsLabelId = useId()
    const previousRef = useRef<HTMLButtonElement>(null)
    const nextRef = useRef<HTMLButtonElement>(null)

    const size = Math.max(1, Math.floor(pageSize) || 1)
    const rows = Math.max(0, Math.floor(total) || 0)
    const pageCount = Math.max(1, Math.ceil(rows / size))
    const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount)
    const atStart = current <= 1
    const atEnd = current >= pageCount

    // The button just used and the page it asked for. When the page gets there, and that button comes out
    // disabled, a browser drops its focus to the page; hand focus to the other button, unless the user
    // has moved on. The owner may render first (a loading state, a route change) and set the page later,
    // so the request waits for its page, and it is dropped when focus leaves the button or the page goes
    // somewhere else.
    const pending = useRef<{ button: 'previous' | 'next'; target: number } | null>(null)
    useEffect(() => {
      const request = pending.current
      if (!request) return
      if (current !== request.target) {
        pending.current = null
        return
      }
      pending.current = null
      const active = document.activeElement
      const lost = !active || active === document.body || active === (request.button === 'previous' ? previousRef : nextRef).current
      if (!lost) return
      if (request.button === 'previous' && atStart) nextRef.current?.focus()
      if (request.button === 'next' && atEnd) previousRef.current?.focus()
    }, [current])

    // A button that loses focus while still enabled has been left by the user: forget the request.
    const forgetRequest = (event: React.FocusEvent<HTMLButtonElement>) => {
      if (!event.currentTarget.disabled) pending.current = null
    }

    if (rows === 0) return null

    const first = (current - 1) * size + 1
    const last = Math.min(current * size, rows)

    const showSizes = !compact && !!pageSizes && pageSizes.length > 0 && !!onPageSizeChange
    const sizes = showSizes
      ? Array.from(new Set([...pageSizes!, size])).sort((a, b) => a - b)
      : []

    return (
      <nav
        ref={ref}
        {...props}
        aria-label={ariaLabel}
        className={['pagination', compact ? 'pagination--compact' : '', className].filter(Boolean).join(' ')}
      >
        <div className="pagination__summary">
          <span className="pagination__range" aria-live="polite" aria-atomic="true">
            {`${first}–${last} of ${rows}`}
          </span>
          {!compact && <span className="pagination__page">{`Page ${current} of ${pageCount}`}</span>}
        </div>
        <div className="pagination__controls">
          {showSizes && (
            <div className="pagination__sizes">
              <span id={rowsLabelId} className="pagination__sizes-label">Rows</span>
              <Select
                className="pagination__size-select"
                aria-labelledby={rowsLabelId}
                placement="top-end"
                value={String(size)}
                onChange={(value) => onPageSizeChange!(Number(value))}
              >
                {sizes.map((option) => (
                  <Select.Item key={option} value={String(option)}>{option}</Select.Item>
                ))}
              </Select>
            </div>
          )}
          <div className="pagination__buttons">
            <Button
              ref={previousRef as React.Ref<HTMLButtonElement | HTMLAnchorElement>}
              variant="ghost"
              size="sm"
              icon
              aria-label="Previous page"
              disabled={atStart}
              onBlur={forgetRequest}
              onClick={() => {
                pending.current = { button: 'previous', target: current - 1 }
                onPageChange(current - 1)
              }}
            >
              <Icon name="chevronLeft" size={14} />
            </Button>
            <Button
              ref={nextRef as React.Ref<HTMLButtonElement | HTMLAnchorElement>}
              variant="ghost"
              size="sm"
              icon
              aria-label="Next page"
              disabled={atEnd}
              onBlur={forgetRequest}
              onClick={() => {
                pending.current = { button: 'next', target: current + 1 }
                onPageChange(current + 1)
              }}
            >
              <Icon name="chevronRight" size={14} />
            </Button>
          </div>
        </div>
      </nav>
    )
  },
)

Pagination.displayName = 'Pagination'

export default Pagination
