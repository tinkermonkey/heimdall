import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import './Select.css'
import { Icon, type IconName } from './Icon'
import { useDropdownMenu } from '../hooks/useDropdownMenu'
import { useDropdownPortal } from '../hooks/useDropdownPortal'
import { useControllableOpen } from '../hooks/useControllableOpen'
import type { DropdownPlacement } from './dropdownPlacement'

type Mode = 'single' | 'multi'

interface SelectContextValue {
  mode: Mode
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  selectedValues: Set<string>
  onValueChange: (value: string) => void
  focusedValue: string | null
  setFocusedValue: (value: string | null) => void
  registerItem: (value: string, label: ReactNode) => () => void
  panelRef: React.RefObject<HTMLDivElement>
  testId?: string
}

const SelectContext = createContext<SelectContextValue | undefined>(undefined)

function useSelectContext(component: string): SelectContextValue {
  const ctx = useContext(SelectContext)
  if (!ctx) {
    throw new Error(`${component} must be used inside <Select>`)
  }
  return ctx
}

type SelectSingleProps = {
  multiple?: false
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  values?: never
  defaultValues?: never
  onValuesChange?: never
}

type SelectMultiProps = {
  multiple: true
  values?: string[]
  defaultValues?: string[]
  onValuesChange?: (values: string[]) => void
  value?: never
  defaultValue?: never
  onChange?: never
}

/** `aria-*` attributes the trigger takes from the caller; the ones Select sets itself are left out. */
type SelectAriaProps = Omit<
  React.AriaAttributes,
  'aria-haspopup' | 'aria-expanded' | 'aria-controls' | 'aria-activedescendant' | 'aria-multiselectable'
>

type SelectBaseProps = SelectAriaProps & {
  placeholder?: string
  error?: boolean
  disabled?: boolean
  id?: string
  name?: string
  className?: string
  ariaLabel?: string
  /** Marks the trigger `aria-required`; a Select has no native form validation. */
  required?: boolean
  /** Called when focus leaves the trigger for somewhere outside the open panel (opening the panel
   *  and choosing an item don't call it). */
  onBlur?: React.FocusEventHandler<HTMLElement>
  /** Called when the trigger takes focus from outside the panel. */
  onFocus?: React.FocusEventHandler<HTMLElement>
  children: ReactNode
  /** Test id of the root. The trigger is `<id>-trigger`, the panel `<id>-panel` and each item
   *  `<id>-item-<value>`, unless an item sets its own `data-testid`. */
  'data-testid'?: string
  /** Where the dropdown panel opens relative to the trigger. */
  placement?: DropdownPlacement
  /** Render the panel in a portal on `document.body` (`position: fixed`), so
   *  scrolling / overflow-hidden ancestors can't clip it. The panel flips when
   *  there's no room. Default `true`; `false` renders it in place. */
  portal?: boolean
  /** Controlled open state. With it the caller owns whether the panel is open: the Select follows
   *  `open` and asks to change through `onOpenChange`. A disabled Select stays closed. */
  open?: boolean
  /** Starting state when `open` is not given. Default `false`. */
  defaultOpen?: boolean
  /** Called with `true` or `false` when the trigger, Escape, an outside click or a pick asks to open
   *  or close the panel (also when `open` is controlled, where the panel waits for the new `open`). */
  onOpenChange?: (open: boolean) => void
}

export type SelectProps = (SelectSingleProps | SelectMultiProps) & SelectBaseProps

const SelectComponent = React.forwardRef<HTMLButtonElement, SelectProps>(
  (props, ref) => {
    const {
      placeholder = 'Select…',
      error = false,
      disabled = false,
      id,
      name,
      className = '',
      ariaLabel,
      required = false,
      onBlur,
      onFocus,
      children,
      placement = 'bottom-start',
      portal = true,
      open,
      defaultOpen,
      onOpenChange,
    } = props
    const dataTestId = props['data-testid']
    // The caller's aria-* go on the trigger; the ones Select sets itself are applied after them.
    const ariaProps = Object.fromEntries(
      Object.entries(props).filter(([key]) => key.startsWith('aria-')),
    ) as SelectAriaProps

    const mode: Mode = props.multiple ? 'multi' : 'single'

    const isControlledSingle = mode === 'single' && props.value !== undefined
    const isControlledMulti = mode === 'multi' && props.values !== undefined

    const [internalSingle, setInternalSingle] = useState<string>(
      mode === 'single' ? props.defaultValue ?? '' : ''
    )
    const [internalMulti, setInternalMulti] = useState<Set<string>>(
      () => new Set(mode === 'multi' ? props.defaultValues ?? [] : [])
    )

    // Item registry: tracks value -> label so the trigger can render the label.
    const [items, setItems] = useState<Map<string, ReactNode>>(new Map())
    const registerItem = useCallback((value: string, label: ReactNode) => {
      setItems((prev) => {
        if (prev.get(value) === label) return prev
        const next = new Map(prev)
        next.set(value, label)
        return next
      })
      return () => {
        setItems((prev) => {
          if (!prev.has(value)) return prev
          const next = new Map(prev)
          next.delete(value)
          return next
        })
      }
    }, [])

    // An item with value '' is a choice of its own ("None"): '' reads as selected only when such an
    // item exists, else it means nothing is selected and the trigger shows the placeholder.
    const hasEmptyItem = items.has('')

    const selectedValues = useMemo(() => {
      if (mode === 'single') {
        const v = isControlledSingle ? props.value ?? '' : internalSingle
        return v || hasEmptyItem ? new Set([v]) : new Set<string>()
      }
      return isControlledMulti ? new Set(props.values ?? []) : internalMulti
    }, [mode, isControlledSingle, isControlledMulti, props.value, props.values, internalSingle, internalMulti, hasEmptyItem])

    const [openState, setOpen] = useControllableOpen({ open, defaultOpen, onOpenChange })
    // A disabled Select never shows its panel.
    const isOpen = openState && !disabled
    const triggerRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const rootRef = useRef<HTMLDivElement>(null)
    // Links trigger and panel; the panel is portalled out of the root.
    const panelId = React.useId()

    const handleOpenChange = useCallback(
      (next: boolean) => {
        if (disabled) return
        setOpen(next)
      },
      [disabled, setOpen]
    )

    const handleClose = useCallback(() => setOpen(false), [setOpen])

    const { focusedValue, setFocusedValue } = useDropdownMenu({
      triggerRef,
      panelRef,
      isOpen,
      onClose: handleClose,
    })

    const floating = useDropdownPortal({ anchorRef: rootRef, panelRef, isOpen, placement, portal })

    // Seed the focused row to the currently selected value when opening.
    useEffect(() => {
      if (isOpen && selectedValues.size > 0 && focusedValue === null) {
        const first = selectedValues.values().next().value as string | undefined
        if (first !== undefined) setFocusedValue(first)
      }
    }, [isOpen, selectedValues, focusedValue, setFocusedValue])

    const handleValueChange = useCallback(
      (value: string) => {
        if (mode === 'single') {
          if (!isControlledSingle) setInternalSingle(value)
          props.onChange?.(value)
          setOpen(false)
        } else {
          const next = new Set(selectedValues)
          if (next.has(value)) next.delete(value)
          else next.add(value)
          if (!isControlledMulti) setInternalMulti(next)
          props.onValuesChange?.(Array.from(next))
        }
      },
      [mode, isControlledSingle, isControlledMulti, selectedValues, props, setOpen]
    )

    const ctx: SelectContextValue = {
      mode,
      isOpen,
      onOpenChange: handleOpenChange,
      selectedValues,
      onValueChange: handleValueChange,
      focusedValue,
      setFocusedValue,
      registerItem,
      panelRef,
      testId: dataTestId,
    }

    const triggerLabel = useMemo(() => {
      if (selectedValues.size === 0) {
        return <span className="select__placeholder">{placeholder}</span>
      }
      if (mode === 'single') {
        const v = selectedValues.values().next().value as string
        return <span className="select__value">{items.get(v) ?? v}</span>
      }
      const arr = Array.from(selectedValues)
      const first = arr[0]
      const firstLabel = items.get(first) ?? first
      if (arr.length === 1) return <span className="select__value">{firstLabel}</span>
      return (
        <span className="select__value">
          {firstLabel} <span className="select__value-count">+{arr.length - 1}</span>
        </span>
      )
    }, [selectedValues, items, mode, placeholder])

    const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (isOpen) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handleOpenChange(true)
      }
    }

    // Hidden inputs so the Select participates in native form submission.
    const hiddenInputs =
      name && selectedValues.size > 0
        ? Array.from(selectedValues).map((v) => (
            <input key={v} type="hidden" name={name} value={v} />
          ))
        : null

    // Focus moving between the trigger and the open panel stays inside the Select.
    const isInPanel = (node: EventTarget | null) => !!node && !!panelRef.current?.contains(node as Node)

    const setRefs = (node: HTMLButtonElement | null) => {
      ;(triggerRef as React.MutableRefObject<HTMLButtonElement | null>).current = node
      if (typeof ref === 'function') ref(node)
      else if (ref) (ref as React.MutableRefObject<HTMLButtonElement | null>).current = node
    }

    return (
      <SelectContext.Provider value={ctx}>
        <div
          ref={rootRef}
          className={['select', error && 'select--error', disabled && 'select--disabled', className]
            .filter(Boolean)
            .join(' ')}
          data-testid={dataTestId}
        >
          <button
            ref={setRefs}
            id={id}
            type="button"
            className="select__trigger"
            data-testid={dataTestId ? `${dataTestId}-trigger` : undefined}
            {...ariaProps}
            // The select-only combobox pattern: a button that is a combobox for a listbox, which is
            // also what makes aria-required, aria-invalid and aria-errormessage valid on it.
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={panelId}
            aria-invalid={error ? true : ariaProps['aria-invalid']}
            aria-label={ariaLabel ?? ariaProps['aria-label']}
            aria-required={required ? true : ariaProps['aria-required']}
            disabled={disabled}
            onClick={() => handleOpenChange(!isOpen)}
            onKeyDown={handleTriggerKeyDown}
            onBlur={(e) => {
              if (!isInPanel(e.relatedTarget)) onBlur?.(e)
            }}
            onFocus={(e) => {
              if (!isInPanel(e.relatedTarget)) onFocus?.(e)
            }}
          >
            {triggerLabel}
            <Icon
              name="chevronDown"
              size={14}
              className={`select__chevron ${isOpen ? 'select__chevron--open' : ''}`}
            />
          </button>
          {hiddenInputs}
          {floating.renderPanel(
            <div
              ref={panelRef}
              id={panelId}
              data-testid={dataTestId ? `${dataTestId}-panel` : undefined}
              role="listbox"
              aria-multiselectable={mode === 'multi' ? true : undefined}
              className={`dropdown-panel ${floating.className} select__panel`}
              hidden={!isOpen}
              {...floating.panelProps}
            >
              {children}
            </div>
          )}
        </div>
      </SelectContext.Provider>
    )
  }
)

SelectComponent.displayName = 'Select'

/* ----------------------------------------------------------------------------
   Select.Item
   -------------------------------------------------------------------------- */

/** `data-*` attributes set on an item's row, such as `{ 'data-testid': 'verdict-none' }`. */
type SelectItemAttributes = { [K in `data-${string}`]?: string | number | boolean }

export type SelectItemProps = {
  /** The item's value. `''` makes it a choice of its own, such as "None": selected when the
   *  Select's value is `''`, and its label shows in the trigger. */
  value: string
  icon?: IconName
  description?: ReactNode
  disabled?: boolean
  className?: string
  children: ReactNode
} & SelectItemAttributes

function SelectItem({ value, icon, description, disabled = false, className, children, ...attributes }: SelectItemProps) {
  const {
    selectedValues,
    onValueChange,
    focusedValue,
    setFocusedValue,
    registerItem,
    mode,
    testId,
  } = useSelectContext('Select.Item')
  const rowRef = useRef<HTMLButtonElement>(null)
  const isSelected = selectedValues.has(value)
  const isFocused = focusedValue === value

  useEffect(() => registerItem(value, children), [value, children, registerItem])

  useEffect(() => {
    if (isFocused) rowRef.current?.focus()
  }, [isFocused])

  return (
    <button
      ref={rowRef}
      type="button"
      role="option"
      aria-selected={isSelected}
      tabIndex={isFocused ? 0 : -1}
      data-testid={testId ? `${testId}-item-${value}` : undefined}
      {...attributes}
      data-dropdown-item={value}
      data-disabled={disabled || undefined}
      disabled={disabled}
      onClick={() => onValueChange(value)}
      onMouseEnter={() => !disabled && setFocusedValue(value)}
      className={[
        'dropdown-item',
        isSelected && 'dropdown-item--selected',
        isFocused && 'dropdown-item--focused',
        disabled && 'dropdown-item--disabled',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon ? (
        <span className="dropdown-item__leading">
          <Icon name={icon} size={16} />
        </span>
      ) : null}
      <span className="dropdown-item__body">
        <span className="dropdown-item__label">{children}</span>
        {description && <span className="dropdown-item__description">{description}</span>}
      </span>
      {mode === 'single' && isSelected && (
        <span className="dropdown-item__trailing">
          <Icon name="check" size={14} />
        </span>
      )}
    </button>
  )
}

/* ----------------------------------------------------------------------------
   Select.CheckboxItem
   -------------------------------------------------------------------------- */

export type SelectCheckboxItemProps = {
  value: string
  description?: ReactNode
  disabled?: boolean
  className?: string
  children: ReactNode
} & SelectItemAttributes

function SelectCheckboxItem({ value, description, disabled = false, className, children, ...attributes }: SelectCheckboxItemProps) {
  const {
    selectedValues,
    onValueChange,
    focusedValue,
    setFocusedValue,
    registerItem,
    testId,
  } = useSelectContext('Select.CheckboxItem')
  const rowRef = useRef<HTMLButtonElement>(null)
  const isSelected = selectedValues.has(value)
  const isFocused = focusedValue === value

  useEffect(() => registerItem(value, children), [value, children, registerItem])

  useEffect(() => {
    if (isFocused) rowRef.current?.focus()
  }, [isFocused])

  return (
    <button
      ref={rowRef}
      type="button"
      role="option"
      aria-selected={isSelected}
      tabIndex={isFocused ? 0 : -1}
      data-testid={testId ? `${testId}-item-${value}` : undefined}
      {...attributes}
      data-dropdown-item={value}
      data-disabled={disabled || undefined}
      disabled={disabled}
      onClick={() => onValueChange(value)}
      onMouseEnter={() => !disabled && setFocusedValue(value)}
      className={[
        'dropdown-item',
        isFocused && 'dropdown-item--focused',
        disabled && 'dropdown-item--disabled',
        className,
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
        <span className="dropdown-item__label">{children}</span>
        {description && <span className="dropdown-item__description">{description}</span>}
      </span>
    </button>
  )
}

/* ----------------------------------------------------------------------------
   Select.Separator + Select.SectionTitle
   -------------------------------------------------------------------------- */

function SelectSeparator() {
  return <div role="separator" className="dropdown-separator" />
}

export interface SelectSectionTitleProps {
  children: ReactNode
}

function SelectSectionTitle({ children }: SelectSectionTitleProps) {
  return <div className="dropdown-section-title">{children}</div>
}

interface SelectCompound
  extends React.ForwardRefExoticComponent<SelectProps & React.RefAttributes<HTMLButtonElement>> {
  Item: typeof SelectItem
  CheckboxItem: typeof SelectCheckboxItem
  Separator: typeof SelectSeparator
  SectionTitle: typeof SelectSectionTitle
}

export const Select = Object.assign(SelectComponent, {
  Item: SelectItem,
  CheckboxItem: SelectCheckboxItem,
  Separator: SelectSeparator,
  SectionTitle: SelectSectionTitle,
}) as SelectCompound

export default Select
