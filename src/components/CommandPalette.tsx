import React, { useEffect, useRef, useState, useImperativeHandle, useMemo } from 'react'
import './CommandPalette.css'
import { Icon, type IconName } from './Icon'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBodyOverflow } from '../hooks/useBodyOverflow'
import { useOverlayEscape } from '../hooks/useOverlayEscape'
import { useOverlayPortal } from '../hooks/useOverlayPortal'

export interface Command {
  id: string
  /** A string, or a node (a match with its highlight drawn, a status chip). The built-in filter reads it
   *  only when it is a string; give `searchText` for a node. */
  label: React.ReactNode
  description?: React.ReactNode
  /** Text the built-in filter matches in addition to a string `label` and `description`.
   *  Required for the built-in filter to find a command whose `label` is a node. */
  searchText?: string
  icon?: IconName
  /** Optional section the command belongs to (e.g. 'Recent', 'Navigate', 'Actions').
   *  Commands sharing a group render under one header, in first-appearance order. */
  group?: string
  onSelect: () => void
}

/** Decides whether a command is listed for the current query (`filter` on `CommandPalette`). */
export type CommandFilter = (command: Command, query: string) => boolean

/** The built-in filter: every command for an empty query, else a case-insensitive substring match on a string
 *  `label`, a string `description` and `searchText`. */
export const defaultCommandFilter: CommandFilter = (cmd, query) => {
  if (query === '') return true
  const q = query.toLowerCase()
  return [cmd.label, cmd.description, cmd.searchText].some(
    (part) => typeof part === 'string' && part.toLowerCase().includes(q)
  )
}

export interface CommandPaletteProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Whether the palette is shown. */
  open?: boolean
  /** @deprecated Use `open`. Kept as an alias until the next major; `open` wins when both are given. */
  isOpen?: boolean
  onClose: () => void
  commands?: Command[]
  placeholder?: string
  emptyMessage?: string
  /** The search text, to control it. The palette then never stores it: it calls `onQueryChange` on each
   *  keystroke and shows what you pass back. Clear it yourself when the palette closes or a command is chosen. */
  query?: string
  /** The search text the palette starts with, and returns to when it closes or a command is chosen (uncontrolled). */
  defaultQuery?: string
  /** Called with the new text on every change of the input. */
  onQueryChange?: (query: string) => void
  /** `false` lists every command in `commands` as given (the app filters, for example on a server);
   *  a function decides per command; left out, the built-in substring match applies. */
  filter?: false | CommandFilter
}

export const CommandPalette = React.forwardRef<HTMLDivElement, CommandPaletteProps>(
  (
    {
      open,
      isOpen: isOpenAlias,
      onClose,
      commands = [],
      placeholder = 'Search commands…',
      emptyMessage = 'No commands found',
      query,
      defaultQuery = '',
      onQueryChange,
      filter,
      className = '',
      ...props
    },
    ref
  ) => {
    const isOpen = open ?? isOpenAlias ?? false
    const isControlled = query !== undefined
    const [internalQuery, setInternalQuery] = useState(defaultQuery)
    const search = isControlled ? query : internalQuery

    // The palette stays mounted while closed, so an uncontrolled query takes the current defaultQuery
    // when it opens (adjusted during render, so the old text never paints).
    const [wasOpen, setWasOpen] = useState(isOpen)
    if (isOpen !== wasOpen) {
      setWasOpen(isOpen)
      if (isOpen && !isControlled) setInternalQuery(defaultQuery)
    }
    const [selectedIndex, setSelectedIndex] = useState(0)
    const inputRef = useRef<HTMLInputElement>(null)
    const paletteRef = useRef<HTMLDivElement>(null)
    const listboxId = React.useId()
    const titleId = React.useId()

    useImperativeHandle(ref, () => paletteRef.current as HTMLDivElement)

    const portal = useOverlayPortal({ mounted: isOpen, open: isOpen, baseZIndex: 1000 })

    useFocusTrap(paletteRef, isOpen && portal.ready)
    useBodyOverflow(isOpen)
    // An open palette is the topmost overlay: Escape closes it and only it, even over a Modal or a Lightbox.
    useOverlayEscape(isOpen, onClose)

    const filtered = useMemo(() => {
      if (filter === false) return commands
      const matches = filter ?? defaultCommandFilter
      return commands.filter((cmd) => matches(cmd, search))
    }, [commands, search, filter])

    // Results can shrink under the selection (typing, or the app swapping the list): keep it on a row.
    const activeIndex = Math.min(selectedIndex, Math.max(filtered.length - 1, 0))
    const activeCommand = filtered[activeIndex]

    const resetQuery = () => {
      if (!isControlled) setInternalQuery(defaultQuery)
    }

    // Group the flat filtered list for rendering while preserving each command's
    // flat index, so keyboard navigation (selectedIndex) stays correct across groups.
    const groups = useMemo(() => {
      const order: (string | undefined)[] = []
      const byGroup = new Map<string | undefined, { cmd: Command; index: number }[]>()
      filtered.forEach((cmd, index) => {
        if (!byGroup.has(cmd.group)) {
          byGroup.set(cmd.group, [])
          order.push(cmd.group)
        }
        byGroup.get(cmd.group)!.push({ cmd, index })
      })
      return order.map((name) => ({ name, items: byGroup.get(name)! }))
    }, [filtered])

    useEffect(() => {
      if (isOpen) {
        setTimeout(() => inputRef.current?.focus(), 0)
      } else {
        if (!isControlled) setInternalQuery(defaultQuery)
        setSelectedIndex(0)
      }
      // The reset runs when the palette opens or closes, not when the default changes.
    }, [isOpen])

    // A new query (typed, or set by the app) starts the selection at the first match.
    useEffect(() => {
      setSelectedIndex(0)
    }, [search])

    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (!isOpen) return
        // The keys an IME composition uses (candidate navigation, commit) belong to the composition,
        // so a key pressed during one neither moves the highlight nor runs a command.
        if (e.isComposing) return

        if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (filtered.length > 0) {
            setSelectedIndex(() => (activeIndex + 1) % filtered.length)
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          if (filtered.length > 0) {
            setSelectedIndex(() => (activeIndex - 1 + filtered.length) % filtered.length)
          }
        } else if (e.key === 'Enter') {
          e.preventDefault()
          if (activeCommand) {
            activeCommand.onSelect()
            onClose()
            resetQuery()
          }
        }
      }

      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }, [isOpen, onClose, filtered, activeCommand, activeIndex])

    const handleBackdropClick = (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        onClose()
      }
    }

    if (!isOpen) return null

    return portal.renderOverlay(
      <div
        ref={paletteRef}
        className="command-palette-backdrop"
        style={portal.zIndex === undefined ? undefined : { zIndex: portal.zIndex }}
        onClick={handleBackdropClick}
        {...portal.overlayProps}
      >
        <div
          data-testid="command-palette"
          role="dialog"
          aria-modal="true"
          aria-labelledby={props['aria-label'] ? undefined : titleId}
          {...props}
          className={['command-palette', className].filter(Boolean).join(' ')}
        >
          <span id={titleId} className="command-palette__sr-title">Command palette</span>
          <div className="command-palette__header">
            <Icon name="search" size={16} />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={true}
              aria-controls={listboxId}
              aria-activedescendant={activeCommand ? `${listboxId}-${activeCommand.id}` : undefined}
              aria-label={placeholder}
              className="command-palette__input"
              data-testid="command-palette-input"
              placeholder={placeholder}
              value={search}
              onChange={(e) => {
                if (!isControlled) setInternalQuery(e.target.value)
                onQueryChange?.(e.target.value)
              }}
            />
          </div>

          <div id={listboxId} role="listbox" className="command-palette__list">
            {filtered.length === 0 ? (
              <div className="command-palette__empty" data-testid="command-palette-empty">{emptyMessage}</div>
            ) : (
              groups.map((group) => (
                <div key={group.name ?? '__ungrouped'} className="command-palette__group" role="group">
                  {group.name && (
                    <div className="command-palette__group-header" aria-hidden="true">{group.name}</div>
                  )}
                  {group.items.map(({ cmd, index }) => (
                    <button
                      key={cmd.id}
                      type="button"
                      id={`${listboxId}-${cmd.id}`}
                      role="option"
                      aria-selected={index === activeIndex}
                      data-testid={`command-palette-item-${cmd.id}`}
                      className={['command-palette__item', index === activeIndex && 'command-palette__item--selected']
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => {
                        cmd.onSelect()
                        onClose()
                        resetQuery()
                      }}
                    >
                      {cmd.icon && <Icon name={cmd.icon} size={16} />}
                      <div className="command-palette__item-content">
                        <div className="command-palette__item-label">{cmd.label}</div>
                        {cmd.description && (
                          <div className="command-palette__item-description">{cmd.description}</div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    )
  }
)

CommandPalette.displayName = 'CommandPalette'

export default CommandPalette
