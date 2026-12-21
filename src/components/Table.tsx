import React, { useState, useRef, useEffect } from 'react'
import './Table.css'
import { Icon } from './Icon'
import { isModifiedClick } from '../utils/linkClick'

export interface Column<T> {
  key: keyof T
  label: string
  sortable?: boolean
  width?: string
  render?: (value: T[keyof T], row: T, index: number) => React.ReactNode
}

export interface TableProps<T extends Record<string, any>> {
  columns: Column<T>[]
  data: T[]
  rowKey: keyof T | ((row: T, index: number) => string | number)
  selectable?: boolean
  selectedRows?: (string | number)[]
  onSelectRows?: (rowKeys: (string | number)[]) => void
  /** Called when a row is activated. For a row with `rowHref`, plain clicks only (a modifier or
   *  middle click opens the link in a new tab); a link row's click also gives the `event`, and
   *  `event.preventDefault()` stops the browser following the link, e.g. to route client-side. */
  onRowClick?: (row: T, rowKey: string | number, event?: React.MouseEvent<HTMLElement>) => void
  /** Make a row a link: an `<a href>` in its first cell that covers the whole row, in place of the
   *  row's own tab stop. Return `undefined` for a row with no link. */
  rowHref?: (row: T, index: number) => string | undefined
  onSort?: (key: string, direction: 'asc' | 'desc' | null) => void
  emptyState?: React.ReactNode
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
      onSort,
      emptyState,
      className = '',
      ...props
    }: TableProps<T>,
    ref: React.Ref<HTMLTableElement>,
  ) => {
    const [sortKey, setSortKey] = useState<string | null>(null)
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
    const selectAllRef = useRef<HTMLInputElement>(null)

    const allSelected = data.length > 0 && selectedRows.length === data.length
    const someSelected = selectedRows.length > 0 && selectedRows.length < data.length

    useEffect(() => {
      if (selectAllRef.current) {
        selectAllRef.current.indeterminate = someSelected
      }
    }, [someSelected])

    const getRowKey = (row: T, index: number) => {
      if (typeof rowKey === 'function') {
        return rowKey(row, index)
      }
      return row[rowKey as keyof T]
    }

    const handleSelectAll = () => {
      if (allSelected) {
        onSelectRows?.([])
      } else {
        onSelectRows?.(data.map((row, idx) => getRowKey(row, idx)))
      }
    }

    const handleSelectRow = (rowKeyValue: string | number) => {
      if (selectedRows.includes(rowKeyValue)) {
        onSelectRows?.(selectedRows.filter(k => k !== rowKeyValue))
      } else {
        onSelectRows?.([...selectedRows, rowKeyValue])
      }
    }

    const handleSort = (key: string) => {
      if (sortKey === key) {
        if (sortDirection === 'asc') {
          setSortDirection('desc')
          onSort?.(key, 'desc')
        } else {
          setSortKey(null)
          onSort?.(key, null)
        }
      } else {
        setSortKey(key)
        setSortDirection('asc')
        onSort?.(key, 'asc')
      }
    }

    const handleSortKeyDown = (e: React.KeyboardEvent, key: string) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleSort(key)
      }
    }

    const classNames = ['table', className].filter(Boolean).join(' ')

    return (
      <table ref={ref} className={classNames} {...props}>
        <thead className="table__head">
          <tr className="table__row">
            {selectable && (
              <th className="table__header table__header--checkbox" style={{ width: '30px' }}>
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  className="table__checkbox"
                  checked={allSelected}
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
          {data.length === 0 && emptyState ? (
            <tr className="table__row">
              <td
                className="table__cell table__cell--empty"
                colSpan={columns.length + (selectable ? 1 : 0)}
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
              return (
                <tr
                  key={rowKeyValue}
                  data-row-key={rowKeyValue}
                  className={[
                    'table__row',
                    isSelected ? 'table__row--selected' : '',
                    isClickable ? 'table__row--clickable' : '',
                    isLink ? 'table__row--linked' : '',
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
      </table>
    )
  }
)

TableInner.displayName = 'Table'

export const Table = TableInner as <T extends Record<string, any>>(
  props: TableProps<T> & React.RefAttributes<HTMLTableElement>
) => React.ReactElement | null

export default Table
