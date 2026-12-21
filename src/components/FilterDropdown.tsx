import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import './FilterDropdown.css'
import { Icon } from './Icon'
import { useDropdownMenu } from '../hooks/useDropdownMenu'
import { useDropdownPortal, type UseDropdownPortalReturn } from '../hooks/useDropdownPortal'
import { useControllableOpen } from '../hooks/useControllableOpen'
import type { DropdownPlacement } from './dropdownPlacement'
import { matchesQuery, useIsomorphicLayoutEffect } from './filterDropdownSearch'

interface FilterDropdownContextValue {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  mode: 'checkbox' | 'radio'
  selectedValues: Set<string>
  onValueChange: (value: string, selected: boolean) => void
  focusedValue: string | null
  setFocusedValue: (value: string | null) => void
  triggerRef: React.RefObject<HTMLButtonElement>
  panelRef: React.RefObject<HTMLDivElement>
  floating: UseDropdownPortalReturn
  searchable: boolean
  query: string
  setQuery: (query: string) => void
  searchPlaceholder: string
  searchAriaLabel: string
  emptyMessage: string
  labelId: string
}

const FilterDropdownContext = createContext<FilterDropdownContextValue | undefined>(undefined)

function useFilterDropdown() {
  const context = useContext(FilterDropdownContext)
  if (!context) {
    throw new Error('FilterDropdown components must be used within FilterDropdown')
  }
  return context
}

export interface FilterDropdownProps {
  mode?: 'checkbox' | 'radio'
  children: ReactNode
  onChange?: (selectedValues: string[]) => void
  className?: string
  defaultValue?: string[]
  value?: string[]
  /** Where the dropdown panel opens relative to the trigger. */
  placement?: DropdownPlacement
  /** Render the panel in a portal on `document.body` (`position: fixed`), so
   *  scrolling / overflow-hidden ancestors can't clip it. The panel flips when
   *  there's no room. Default `true`; `false` renders it in place. */
  portal?: boolean
  /** Put a search input at the top of the panel that filters the options by
   *  label as you type. Options that don't match are hidden but keep their
   *  selection; the query clears when the panel closes. Default `false`. */
  searchable?: boolean
  /** Placeholder of the search input. */
  searchPlaceholder?: string
  /** Accessible name of the search input. */
  searchAriaLabel?: string
  /** Shown in the panel when no option matches the query. */
  emptyMessage?: string
  /** Controlled open state. With it the caller owns whether the panel is open: the dropdown follows
   *  `open` and asks to change through `onOpenChange`. */
  open?: boolean
  /** Starting state when `open` is not given. Default `false`. */
  defaultOpen?: boolean
  /** Called with `true` or `false` when the trigger, Escape, an outside click or a radio pick asks to
   *  open or close the panel (also when `open` is controlled, where the panel waits for the new `open`). */
  onOpenChange?: (open: boolean) => void
}

const FilterDropdownComponent = React.forwardRef<HTMLDivElement, FilterDropdownProps>(
  (
    {
      mode = 'checkbox',
      children,
      onChange,
      className = '',
      defaultValue,
      value,
      placement = 'bottom-start',
      portal = true,
      searchable = false,
      searchPlaceholder = 'Search...',
      searchAriaLabel = 'Search options',
      emptyMessage = 'No options match.',
      open,
      defaultOpen,
      onOpenChange,
    },
    ref
  ) => {
    const [isOpen, setOpen] = useControllableOpen({ open, defaultOpen, onOpenChange })
    const [query, setQuery] = useState('')
    const labelId = useId()
    const isControlled = value !== undefined
    const [internalValues, setInternalValues] = useState<Set<string>>(new Set(defaultValue ?? []))
    const selectedValues = isControlled ? new Set(value) : internalValues
    const triggerRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const rootRef = useRef<HTMLDivElement>(null)

    const handleClose = useCallback(() => setOpen(false), [setOpen])

    // A search starts fresh each time the panel opens.
    useEffect(() => {
      if (!isOpen) setQuery('')
    }, [isOpen])

    const { focusedValue, setFocusedValue } = useDropdownMenu({
      triggerRef,
      panelRef,
      isOpen,
      onClose: handleClose,
    })

    const floating = useDropdownPortal({ anchorRef: rootRef, panelRef, isOpen, placement, portal })

    const handleOpenChange = setOpen

    const handleValueChange = useCallback(
      (itemValue: string, selected: boolean) => {
        const nextValues = new Set(selectedValues)

        if (selected) {
          if (mode === 'radio') nextValues.clear()
          nextValues.add(itemValue)
        } else {
          nextValues.delete(itemValue)
        }

        if (!isControlled) setInternalValues(nextValues)
        onChange?.(Array.from(nextValues))

        if (mode === 'radio' && selected) setOpen(false)
      },
      [selectedValues, mode, onChange, isControlled, setOpen]
    )

    const contextValue: FilterDropdownContextValue = {
      isOpen,
      onOpenChange: handleOpenChange,
      mode,
      selectedValues,
      onValueChange: handleValueChange,
      focusedValue,
      setFocusedValue,
      triggerRef,
      panelRef,
      floating,
      searchable,
      query,
      setQuery,
      searchPlaceholder,
      searchAriaLabel,
      emptyMessage,
      labelId,
    }

    return (
      <FilterDropdownContext.Provider value={contextValue}>
        <div
          ref={(node) => {
            ;(rootRef as React.MutableRefObject<HTMLDivElement | null>).current = node
            if (typeof ref === 'function') ref(node)
            else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node
          }}
          className={`filter-dropdown ${className}`.trim()}
        >
          {children}
        </div>
      </FilterDropdownContext.Provider>
    )
  }
)

FilterDropdownComponent.displayName = 'FilterDropdown'

export interface FilterDropdownTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  summary: ReactNode
}

function FilterDropdownTrigger({ label, summary, ...props }: FilterDropdownTriggerProps) {
  const { isOpen, onOpenChange, triggerRef, mode, searchable, labelId } = useFilterDropdown()

  return (
    <button
      ref={triggerRef}
      type="button"
      {...props}
      className="filter-dropdown__trigger"
      onClick={() => onOpenChange(!isOpen)}
      aria-haspopup={searchable || mode === 'radio' ? 'dialog' : 'listbox'}
      aria-expanded={isOpen}
    >
      <span id={labelId} className="filter-dropdown__label">{label}</span>
      <span className="filter-dropdown__summary">{summary}</span>
      <Icon
        name="chevronDown"
        size={14}
        className={`filter-dropdown__chevron ${isOpen ? 'filter-dropdown__chevron--open' : ''}`}
      />
    </button>
  )
}

export interface FilterDropdownPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  children: ReactNode
}

function FilterDropdownPanel({ children, className = '', style, ...restProps }: FilterDropdownPanelProps) {
  const {
    isOpen,
    mode,
    panelRef,
    floating,
    searchable,
    query,
    setQuery,
    setFocusedValue,
    searchPlaceholder,
    searchAriaLabel,
    emptyMessage,
    labelId,
  } = useFilterDropdown()
  const searchRef = useRef<HTMLInputElement>(null)
  const [noMatches, setNoMatches] = useState(false)

  // The search input takes focus as the panel opens.
  useEffect(() => {
    if (searchable && isOpen) searchRef.current?.focus({ preventScroll: true })
  }, [searchable, isOpen])

  // Options that don't match render nothing, so a query with no option left in
  // the panel is the empty state.
  useIsomorphicLayoutEffect(() => {
    const filtering = searchable && query.trim() !== ''
    setNoMatches(filtering && panelRef.current?.querySelector('[data-dropdown-item]') == null)
  })

  const listProps = {
    role: mode === 'checkbox' ? 'listbox' : 'radiogroup',
    'aria-multiselectable': mode === 'checkbox' ? true : undefined,
  } as const

  return floating.renderPanel(
    <div
      ref={panelRef}
      className={`dropdown-panel ${floating.className} filter-dropdown__panel ${className}`.trim()}
      {...(searchable ? { role: 'dialog', 'aria-labelledby': labelId } : listProps)}
      hidden={!isOpen}
      style={isOpen ? style : undefined}
      {...restProps}
      {...floating.panelProps}
    >
      {searchable ? (
        <>
          <div className="filter-dropdown__search" role="search">
            <Icon name="search" size={14} className="filter-dropdown__search-icon" />
            <input
              ref={searchRef}
              type="text"
              aria-label={searchAriaLabel}
              placeholder={searchPlaceholder}
              value={query}
              onFocus={() => setFocusedValue(null)}
              onChange={(e) => {
                setQuery(e.target.value)
                setFocusedValue(null)
              }}
              className="filter-dropdown__search-input"
              data-dropdown-search=""
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="filter-dropdown__options" hidden={noMatches} {...listProps}>
            {children}
          </div>
          {noMatches && (
            <div className="filter-dropdown__empty" role="status">
              {emptyMessage}
            </div>
          )}
        </>
      ) : (
        children
      )}
    </div>
  )
}

export interface FilterDropdownSectionProps {
  title?: string
  children: ReactNode
}

function FilterDropdownSection({ title, children }: FilterDropdownSectionProps) {
  const { searchable, query } = useFilterDropdown()
  const sectionRef = useRef<HTMLDivElement>(null)
  const [empty, setEmpty] = useState(false)

  // A section whose options were all filtered out hides, title and all.
  useIsomorphicLayoutEffect(() => {
    const filtering = searchable && query.trim() !== ''
    setEmpty(filtering && sectionRef.current?.querySelector('[data-dropdown-item]') == null)
  })

  return (
    <div ref={sectionRef} className="dropdown-section" hidden={empty}>
      {title && <div className="dropdown-section-title">{title}</div>}
      <div className="filter-dropdown__section-content">{children}</div>
    </div>
  )
}

/** Whether an option shows for the panel's search query (always, unless the
 *  dropdown is `searchable` and the query rules it out). */
function useMatchesSearch(label: ReactNode, value: string): boolean {
  const { searchable, query } = useFilterDropdown()
  return !searchable || matchesQuery(query, label, value)
}

export interface FilterDropdownCheckboxProps {
  value: string
  label: ReactNode
  description?: ReactNode
}

function FilterDropdownCheckbox({ value, label, description }: FilterDropdownCheckboxProps) {
  const { selectedValues, onValueChange, focusedValue, setFocusedValue, mode, searchable } = useFilterDropdown()
  const rowRef = useRef<HTMLButtonElement>(null)

  const isSelected = selectedValues.has(value)
  const isFocused = focusedValue === value
  const matchesSearch = useMatchesSearch(label, value)

  useEffect(() => {
    if (isFocused) rowRef.current?.focus()
  }, [isFocused])

  if (!matchesSearch) return null

  return (
    <button
      ref={rowRef}
      type="button"
      role={mode === 'checkbox' ? 'option' : undefined}
      aria-selected={isSelected}
      tabIndex={isFocused ? 0 : -1}
      data-dropdown-item={value}
      onClick={() => onValueChange(value, !isSelected)}
      // Hover moves focus to the row, which would pull it out of the search
      // input mid-word; a searchable panel leaves hover to CSS and follows focus.
      onMouseEnter={() => !searchable && setFocusedValue(value)}
      onFocus={() => searchable && setFocusedValue(value)}
      className={[
        'dropdown-item',
        isFocused && 'dropdown-item--focused',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="dropdown-item__leading">
        <input
          type="checkbox"
          className="dropdown-item__checkbox"
          checked={isSelected}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />
      </span>
      <span className="dropdown-item__body">
        <span className="dropdown-item__label">{label}</span>
        {description && <span className="dropdown-item__description">{description}</span>}
      </span>
    </button>
  )
}

export interface FilterDropdownRadioProps {
  value: string
  label: ReactNode
  description?: ReactNode
}

function FilterDropdownRadio({ value, label, description }: FilterDropdownRadioProps) {
  const { selectedValues, onValueChange, focusedValue, setFocusedValue, searchable } = useFilterDropdown()
  const rowRef = useRef<HTMLButtonElement>(null)

  const isSelected = selectedValues.has(value)
  const isFocused = focusedValue === value
  const matchesSearch = useMatchesSearch(label, value)

  useEffect(() => {
    if (isFocused) rowRef.current?.focus()
  }, [isFocused])

  if (!matchesSearch) return null

  return (
    <button
      ref={rowRef}
      type="button"
      role="radio"
      aria-checked={isSelected}
      tabIndex={isFocused ? 0 : -1}
      data-dropdown-item={value}
      onClick={() => onValueChange(value, true)}
      // Hover moves focus to the row, which would pull it out of the search
      // input mid-word; a searchable panel leaves hover to CSS and follows focus.
      onMouseEnter={() => !searchable && setFocusedValue(value)}
      onFocus={() => searchable && setFocusedValue(value)}
      className={[
        'dropdown-item',
        isFocused && 'dropdown-item--focused',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="dropdown-item__leading">
        <input
          type="radio"
          className="dropdown-item__radio"
          checked={isSelected}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />
      </span>
      <span className="dropdown-item__body">
        <span className="dropdown-item__label">{label}</span>
        {description && <span className="dropdown-item__description">{description}</span>}
      </span>
    </button>
  )
}

interface FilterDropdownComponentType
  extends React.ForwardRefExoticComponent<FilterDropdownProps & React.RefAttributes<HTMLDivElement>> {
  Trigger: typeof FilterDropdownTrigger
  Panel: typeof FilterDropdownPanel
  Section: typeof FilterDropdownSection
  Checkbox: typeof FilterDropdownCheckbox
  Radio: typeof FilterDropdownRadio
}

const FilterDropdown = Object.assign(FilterDropdownComponent, {
  Trigger: FilterDropdownTrigger,
  Panel: FilterDropdownPanel,
  Section: FilterDropdownSection,
  Checkbox: FilterDropdownCheckbox,
  Radio: FilterDropdownRadio,
}) as FilterDropdownComponentType

export { FilterDropdown }
export default FilterDropdown
