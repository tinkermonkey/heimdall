import React, { useRef, useEffect, useState } from 'react'
import '../styles/utilities.css'
import './Table.css'
import { Icon } from './Icon'
import { Skeleton } from './Skeleton'
import { useControllable } from '../hooks/useControllable'
import { isModifiedClick } from '../utils/linkClick'

export interface Column<T> {
  key: keyof T
  label: string
  sortable?: boolean
  width?: string
  render?: (value: T[keyof T], row: T, index: number) => React.ReactNode
}

/** A table's sort: the column `key` and its `direction`. `null` is no sort. */
export interface TableSort {
  key: string
  direction: 'asc' | 'desc'
}

/**
 * What `rowProps` can give a row: a `className`, `style`, `id`, `title`, `data-*`, `aria-*` and the
 * other attributes of a `<tr>`. The table keeps `onClick`, `onKeyDown` and `tabIndex` (they come from
 * `onRowClick` and `rowHref`), `data-row-key` and its own classes; a `className` is added to them.
 */
export type TableRowAttributes = Omit<
  React.HTMLAttributes<HTMLTableRowElement>,
  'children' | 'dangerouslySetInnerHTML' | 'onClick' | 'onKeyDown' | 'tabIndex'
> & { [attribute: `data-${string}`]: string | number | boolean | undefined }

/** How many skeleton rows `loading` draws when `loadingRows` is not given. */
const DEFAULT_LOADING_ROWS = 5

/** Widths (%) of the skeleton blocks, by column then row, so the rows do not read as one stamped block. */
const SKELETON_WIDTHS = [62, 44, 78, 54, 36, 70]

export interface TableProps<T extends Record<string, any>> extends Omit<React.TableHTMLAttributes<HTMLTableElement>, 'children'> {
  columns: Column<T>[]
  data: T[]
  rowKey: keyof T | ((row: T, index: number) => string | number)
  selectable?: boolean
  /** Selected row keys (controlled). Keys of rows that are not in `data` (another page, a filtered-out
   *  row) stay in the selection: select-all adds or removes only the rendered rows' keys. */
  selectedRows?: (string | number)[]
  onSelectRows?: (rowKeys: (string | number)[]) => void
  /** Called when a row is activated. For a row with `rowHref`, plain clicks only (a modifier or
   *  middle click opens the link in a new tab); a link row's click also gives the `event`, and
   *  `event.preventDefault()` stops the browser following the link, e.g. to route client-side. */
  onRowClick?: (row: T, rowKey: string | number, event?: React.MouseEvent<HTMLElement>) => void
  /** Make a row a link: an `<a href>` in its first cell that covers the whole row, in place of the
   *  row's own tab stop. Return `undefined` for a row with no link. */
  rowHref?: (row: T, index: number) => string | undefined
  /** Per-row attributes: a `className`, `data-*`, `aria-*` and the like on the row's `<tr>`. */
  rowProps?: (row: T, index: number) => TableRowAttributes | undefined
  /** The sort (controlled): the sorted column and direction, or `null` for none. Without it the table
   *  holds the sort itself, starting from `defaultSort`. The table never reorders `data`. */
  sort?: TableSort | null
  /** The sort the table starts with when `sort` is not given. */
  defaultSort?: TableSort | null
  /** Called when a sortable header is activated, with the next sort (`null` once the same header
   *  has gone asc, desc and back). */
  onSortChange?: (sort: TableSort | null) => void
  /** @deprecated Use `onSortChange`. Still called with `(key, direction)`, `direction` `null` when the sort clears. */
  onSort?: (key: string, direction: 'asc' | 'desc' | null) => void
  /** Draw `loadingRows` skeleton rows in place of the rows and set `aria-busy`. `emptyState` is not shown while loading.
   *  A screen reader hears "Loading" from a visually hidden status after the table; nothing more is drawn. */
  loading?: boolean
  /** Skeleton rows drawn while `loading`. Default 5. */
  loadingRows?: number
  emptyState?: React.ReactNode
  /** Drawn below the rows in a `<tfoot>` row that spans every column, e.g. a `Pagination`. The table
   *  owns the border between the rows and the footer. Nothing renders while this is empty (`null`,
   *  `false`, or a component that renders nothing). */
  footer?: React.ReactNode
  className?: string
}

const TableInner = React.forwardRef(
  <T extends Record<string, any>,>(
    {
      columns,
      data,
      rowKey,
      selectable = false,
      selectedRows = [],
      onSelectRows,
      onRowClick,
      rowHref,
      rowProps,
      sort: sortProp,
      defaultSort = null,
      onSortChange,
      onSort,
      loading = false,
      loadingRows = DEFAULT_LOADING_ROWS,
      emptyState,
      footer,
      className = '',
      'aria-busy': ariaBusy,
      ...props
    }: TableProps<T>,
    ref: React.Ref<HTMLTableElement>,
  ) => {
    const [sort, setSort] = useControllable<TableSort | null>(sortProp, defaultSort, onSortChange)
    const sortKey = sort?.key ?? null
    const sortDirection = sort?.direction ?? 'asc'
    const selectAllRef = useRef<HTMLInputElement>(null)

    const getRowKey = (row: T, index: number) => {
      if (typeof rowKey === 'function') {
        return rowKey(row, index)
      }
      return row[rowKey as keyof T]
    }

    // Select-all is about the rows on screen: a selection can hold keys of rows that are not here
    // (another page, a filtered-out row), and those are neither counted nor touched.
    const renderedKeys = loading ? [] : data.map((row, index) => getRowKey(row, index))
    const selectedSet = new Set(selectedRows)
    const renderedSelected = renderedKeys.filter(key => selectedSet.has(key)).length
    const allSelected = renderedKeys.length > 0 && renderedSelected === renderedKeys.length
    const someSelected = renderedSelected > 0 && renderedSelected < renderedKeys.length

    // The status after the table says "Loading" a render after it appears: a live region announces
    // text that changes in it, not always text that arrives with it. It sits outside the table
    // because `aria-busy` holds back announcements from inside the busy element.
    const [announceLoading, setAnnounceLoading] = useState(false)
    useEffect(() => {
      setAnnounceLoading(loading)
    }, [loading])

    useEffect(() => {
      if (selectAllRef.current) {
        selectAllRef.current.indeterminate = someSelected
      }
    }, [someSelected, selectable])

    const handleSelectAll = () => {
      if (allSelected) {
        const rendered = new Set(renderedKeys)
        onSelectRows?.(selectedRows.filter(k => !rendered.has(k)))
      } else {
        onSelectRows?.([...selectedRows, ...renderedKeys.filter(k => !selectedSet.has(k))])
      }
    }

    const handleSelectRow = (rowKeyValue: string | number) => {
      if (selectedRows.includes(rowKeyValue)) {
        onSelectRows?.(selectedRows.filter(k => k !== rowKeyValue))
      } else {
        onSelectRows?.([...selectedRows, rowKeyValue])
      }
    }

    // asc, then desc, then none; another column starts at asc.
    const handleSort = (key: string) => {
      const next: TableSort | null = sortKey !== key
        ? { key, direction: 'asc' }
        : sortDirection === 'asc' ? { key, direction: 'desc' } : null
      setSort(next)
      onSort?.(key, next ? next.direction : null)
    }

    const handleSortKeyDown = (e: React.KeyboardEvent, key: string) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleSort(key)
      }
    }

    const classNames = ['table', className].filter(Boolean).join(' ')
    // The body and the header span this many columns; so would a footer row.
    const columnCount = columns.length + (selectable ? 1 : 0)

    return (
      <>
      <table ref={ref} className={classNames} aria-busy={loading ? true : ariaBusy} {...props}>
        <thead className="table__head">
          <tr className="table__row">
            {selectable && (
              <th className="table__header table__header--checkbox" style={{ width: '30px' }}>
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  className="table__checkbox"
                  checked={allSelected}
                  disabled={loading}
                  onChange={handleSelectAll}
                  aria-label="Select all rows"
                />
              </th>
            )}
            {columns.map(column => {
              const colKey = String(column.key)
              const isSorted = sortKey === colKey
              const ariaSortValue = isSorted
                ? (sortDirection === 'asc' ? 'ascending' : 'descending')
                : (column.sortable ? 'none' : undefined)
              return (
                <th
                  key={colKey}
                  className={`table__header ${column.sortable ? 'table__header--sortable' : ''}`}
                  style={{ width: column.width }}
                  aria-sort={ariaSortValue}
                  tabIndex={column.sortable ? 0 : undefined}
                  onClick={() => column.sortable && handleSort(colKey)}
                  onKeyDown={column.sortable ? (e) => handleSortKeyDown(e, colKey) : undefined}
                >
                  <div className="table__header-content">
                    {column.label}
                    {isSorted && (
                      <Icon
                        name={sortDirection === 'asc' ? 'chevronUp' : 'chevronDown'}
                        size={14}
                        className="table__sort-icon"
                      />
                    )}
                  </div>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className="table__body">
          {loading ? (
            Array.from({ length: Math.max(0, Math.floor(loadingRows)) }, (_, rowIndex) => (
              <tr key={rowIndex} className="table__row table__row--skeleton" aria-hidden="true">
                {selectable && (
                  <td className="table__cell table__cell--checkbox">
                    <div className="table__skeleton-line">
                      <Skeleton width={14} height={14} radius={2} />
                    </div>
                  </td>
                )}
                {columns.map((column, columnIndex) => (
                  <td key={String(column.key)} className="table__cell">
                    <div className="table__skeleton-line">
                      <Skeleton
                        width={`${SKELETON_WIDTHS[(columnIndex + rowIndex * 2) % SKELETON_WIDTHS.length]}%`}
                        height={12}
                      />
                    </div>
                  </td>
                ))}
              </tr>
            ))
          ) : data.length === 0 && emptyState ? (
            <tr className="table__row">
              <td
                className="table__cell table__cell--empty"
                colSpan={columnCount}
              >
                {emptyState}
              </td>
            </tr>
          ) : (
            data.map((row, index) => {
              const rowKeyValue = getRowKey(row, index)
              const isSelected = selectedRows.includes(rowKeyValue)
              const href = rowHref?.(row, index)
              const isLink = href !== undefined
              const isClickable = !!onRowClick || isLink
              // A link row's anchor is its tab stop and takes Enter itself; its click bubbles here.
              const ownsKeyboard = !!onRowClick && !isLink
              const { className: rowClassName, ...rowAttributes } = rowProps?.(row, index) ?? {}
              return (
                <tr
                  {...rowAttributes}
                  key={rowKeyValue}
                  data-row-key={rowKeyValue}
                  className={[
                    'table__row',
                    isSelected ? 'table__row--selected' : '',
                    isClickable ? 'table__row--clickable' : '',
                    isLink ? 'table__row--linked' : '',
                    rowClassName,
                  ].filter(Boolean).join(' ')}
                  onClick={onRowClick ? (e) => {
                    const onLink = isLink && (e.target as Element | null)?.closest?.('.table__row-link')
                    if (onLink && isModifiedClick(e)) return
                    if (isLink) onRowClick(row, rowKeyValue, e)
                    else onRowClick(row, rowKeyValue)
                  } : undefined}
                  onKeyDown={ownsKeyboard ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick(row, rowKeyValue) } } : undefined}
                  tabIndex={ownsKeyboard ? 0 : undefined}
                >
                  {selectable && (
                    <td className="table__cell table__cell--checkbox">
                      <input
                        type="checkbox"
                        className="table__checkbox"
                        checked={isSelected}
                        aria-label={`Select row ${rowKeyValue}`}
                        onChange={() => handleSelectRow(rowKeyValue)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </td>
                  )}
                  {columns.map((column, columnIndex) => {
                    const cell = column.render ? column.render(row[column.key as keyof T], row, index) : row[column.key as keyof T]
                    return (
                      <td key={`${rowKeyValue}-${String(column.key)}`} className="table__cell">
                        {isLink && columnIndex === 0 ? (
                          <a className="table__row-link" href={href}>{cell}</a>
                        ) : cell}
                      </td>
                    )
                  })}
                </tr>
              )
            })
          )}
        </tbody>
        {footer !== undefined && footer !== null && footer !== false && (
          <tfoot className="table__foot">
            <tr>
              <td className="table__footer-cell" colSpan={columnCount}>
                {footer}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
      {loading && (
        <span role="status" className="heimdall-visually-hidden">
          {announceLoading ? 'Loading' : ''}
        </span>
      )}
      </>
    )
  }
)

TableInner.displayName = 'Table'

export const Table = TableInner as <T extends Record<string, any>>(
  props: TableProps<T> & React.RefAttributes<HTMLTableElement>
) => React.ReactElement | null

export default Table
