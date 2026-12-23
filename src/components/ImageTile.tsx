import React from 'react'
import './ImageTile.css'
import { Button } from './Button'
import { Chip, type ChipVariant } from './Chip'
import { Icon, type IconName } from './Icon'
import { ProgressBar } from './ProgressBar'
import { useControllable } from '../hooks/useControllable'

export interface ImageTileAction {
  /** Stable key for the action. */
  id: string
  /** Accessible name of the button, and its text when it is drawn labelled. */
  label: string
  icon?: IconName
  disabled?: boolean
  onSelect: () => void
  /**
   * A single key that runs the action while the tile (or a control inside it) has focus, matched
   * against `KeyboardEvent.key` ignoring case: `'g'`, `'enter'`, `' '`. Declared to assistive
   * technology with `aria-keyshortcuts` on the button and on the tile. Not used with Ctrl, Cmd or Alt.
   */
  shortcut?: string
}

export interface ImageTileTag {
  label: string
  /** Chip color; defaults to `neutral`. */
  variant?: ChipVariant
  icon?: IconName
}

export interface ImageTileProps extends Omit<React.HTMLAttributes<HTMLElement>, 'children'> {
  src: string
  /** Sized copies to choose from, with `sizes` saying how wide the tile is drawn. */
  srcSet?: string
  sizes?: string
  /** Names the tile (`aria-label` on the figure); the image itself is drawn with an empty `alt`. */
  alt: string
  /**
   * The image's size in pixels. Together they set `aspect-ratio` before the image loads, so the tile
   * holds its shape. Without both, the tile takes the image's own ratio once it loads.
   */
  width?: number | null
  height?: number | null
  /** Under the image, as the figure's `<figcaption>`. */
  caption?: React.ReactNode
  /** A status tag in the image's top-left corner. */
  tag?: ImageTileTag | null
  /** A mark in the image's top-right corner that always shows (an anchor's star, say). */
  badge?: React.ReactNode
  /**
   * A control in the image's top-right corner, shown with the bar (hover, keyboard focus, selection or
   * `keepBar`) and drawn over `badge` when both are set. It comes after the toolbar in the tab order and is not part of its arrow-key roving.
   */
  corner?: React.ReactNode
  /** Work is under way: a 3px cyan bar runs along the image's top edge and the figure is `aria-busy`. */
  busy?: boolean
  /** Names the busy bar for assistive technology. Defaults to "Working". */
  busyLabel?: string
  /**
   * The toolbar's buttons. The first is drawn as a labelled accent button and the rest as secondary
   * icon buttons, unless `compact`. An action without an `icon` is drawn labelled.
   */
  actions: ImageTileAction[]
  /** Drawn in the toolbar after the actions (a More menu, say). Its buttons and links join the toolbar's arrow-key roving. */
  extra?: React.ReactNode
  /** Every action is an icon button (the first still accent), for a tile too narrow for a labelled one. */
  compact?: boolean
  /** Keeps the toolbar showing without hover, focus or selection. */
  keepBar?: boolean
  /**
   * Selection state. With no hover (`(hover: none)`, a phone), the first tap on the tile selects it
   * and shows its toolbar; a second tap, or focus leaving the tile, clears it. A host may also set it
   * to mark a tile. Controlled with `selected` + `onSelectedChange`.
   */
  selected?: boolean
  defaultSelected?: boolean
  onSelectedChange?: (selected: boolean) => void
  /** A click on the image (not on a button) where a mouse hovers. Under `(hover: none)` the tap selects instead. */
  onOpen?: () => void
  /** The image failed to load. The tile shows its fallback block as well. */
  onImageError?: () => void
}

/** The value `aria-keyshortcuts` takes for a `KeyboardEvent.key`-style shortcut. */
function keyShortcutName(shortcut: string): string {
  if (shortcut === ' ') return 'Space'
  return shortcut.length === 1 ? shortcut.toUpperCase() : shortcut.charAt(0).toUpperCase() + shortcut.slice(1)
}

// A menu panel an `extra` RowMenu draws without a portal sits inside the toolbar; its items are the menu's, not the toolbar's.
const TOOLBAR_ITEMS = 'button:not(:disabled):not([role="menuitem"]), a[href]:not([role="menuitem"])'
// Controls that use Enter and Space themselves; a shortcut on those keys leaves them alone.
const PRESSABLE = 'button, a[href], [role="button"], [role="menuitem"], [role="option"]'
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'

/** The closest ancestor of `el` matching `selector` that is inside `root` (a match above the tile is not the tile's). */
const closestWithin = (el: HTMLElement, selector: string, root: HTMLElement) => {
  const match = el.closest(selector)
  return match && root.contains(match) ? match : null
}

/**
 * An image at its own ratio with an action bar on hover, focus or selection, a caption and a status
 * tag. The figure takes focus; the bar is a WAI-ARIA `toolbar` of Buttons with one tab stop and
 * arrow-key movement, drawn on shell tokens so it is dark on both canvases.
 */
export const ImageTile = React.forwardRef<HTMLElement, ImageTileProps>(
  (
    {
      src,
      srcSet,
      sizes,
      alt,
      width,
      height,
      caption,
      tag,
      badge,
      corner,
      busy = false,
      busyLabel = 'Working',
      actions,
      extra,
      compact = false,
      keepBar = false,
      selected: selectedProp,
      defaultSelected = false,
      onSelectedChange,
      onOpen,
      onImageError,
      className = '',
      onClick,
      onKeyDown,
      onBlur,
      onFocus,
      ...props
    },
    ref,
  ) => {
    const [selected, setSelected] = useControllable(selectedProp, defaultSelected, onSelectedChange)
    const [brokenSrc, setBrokenSrc] = React.useState<string | null>(null)
    const broken = brokenSrc === src
    const ratio = width && height ? `${width} / ${height}` : undefined

    // Focus counts as inside the tile when it is in a menu portalled out of the toolbar: React focus
    // events bubble through portals, the DOM's `relatedTarget` does not.
    const [portalFocus, setPortalFocus] = React.useState(false)
    const focusWithin = React.useRef(false)
    const selectedNow = React.useRef(selected)
    selectedNow.current = selected
    // Only a selection made by a tap is cleared when focus leaves; one the host set stays.
    const tapSelected = React.useRef(false)
    const blurTimer = React.useRef<ReturnType<typeof setTimeout>>()
    React.useEffect(() => () => clearTimeout(blurTimer.current), [])

    // Roving tabindex: one toolbar item is a tab stop, kept in step with every render and with focus.
    const toolbarRef = React.useRef<HTMLDivElement>(null)
    const activeItem = React.useRef(0)
    const toolbarItems = () => Array.from(toolbarRef.current?.querySelectorAll<HTMLElement>(TOOLBAR_ITEMS) ?? [])
    const syncTabStops = () => {
      const items = toolbarItems()
      const active = Math.min(activeItem.current, items.length - 1)
      items.forEach((item, i) => {
        item.tabIndex = i === active ? 0 : -1
      })
    }
    React.useEffect(syncTabStops)

    const moveToolbarFocus = (to: (index: number, count: number) => number) => {
      const items = toolbarItems()
      if (items.length === 0) return
      const current = items.indexOf(document.activeElement as HTMLElement)
      const next = to(current < 0 ? activeItem.current : current, items.length)
      activeItem.current = next
      syncTabStops()
      items[next].focus()
    }

    const onToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      // Not keys from a menu that `extra` portals out of the toolbar.
      if (!e.currentTarget.contains(e.target as Node) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.key === 'ArrowRight') moveToolbarFocus((i, n) => Math.min(i + 1, n - 1))
      else if (e.key === 'ArrowLeft') moveToolbarFocus((i) => Math.max(i - 1, 0))
      else if (e.key === 'Home') moveToolbarFocus(() => 0)
      else if (e.key === 'End') moveToolbarFocus((_, n) => n - 1)
      else return
      e.preventDefault()
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
      onKeyDown?.(e)
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement
      // Only keys from this tile's own DOM (not a menu portalled out of it), and not from a field.
      if (!e.currentTarget.contains(target) || closestWithin(target, EDITABLE, e.currentTarget)) return
      const pressKey = e.key === 'Enter' || e.key === ' '
      if (target !== e.currentTarget && pressKey && closestWithin(target, PRESSABLE, e.currentTarget)) return
      const key = e.key.toLowerCase()
      const action = actions.find((a) => a.shortcut?.toLowerCase() === key)
      if (action) {
        e.preventDefault()
        // Holding a key down does not run the action again.
        if (!action.disabled && !e.repeat) action.onSelect()
        return
      }
      // The focused tile opens with Enter or Space when no action claims the key, as a click opens it.
      if (target === e.currentTarget && pressKey && onOpen) {
        e.preventDefault()
        if (!e.repeat) onOpen()
      }
    }

    const handleClick = (e: React.MouseEvent<HTMLElement>) => {
      onClick?.(e)
      if (e.defaultPrevented) return
      const target = e.target as HTMLElement
      // A press on a button, link or the toolbar is theirs; so is anything portalled out of the tile.
      if (!e.currentTarget.contains(target) || closestWithin(target, 'button, a, [role="toolbar"], .image-tile__corner', e.currentTarget)) return
      // A touch tap selects, as does any press where the device cannot hover; a mouse click opens.
      const touch = (e.nativeEvent as Partial<PointerEvent>).pointerType === 'touch'
      if (touch || window.matchMedia?.('(hover: none)').matches) {
        tapSelected.current = !selected
        setSelected(!selected)
      } else onOpen?.()
    }

    const handleFocus = (e: React.FocusEvent<HTMLElement>) => {
      onFocus?.(e)
      clearTimeout(blurTimer.current)
      focusWithin.current = true
      setPortalFocus(!e.currentTarget.contains(e.target as Node))
    }

    const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
      onBlur?.(e)
      focusWithin.current = false
      // Focus moving to another control of the tile (or its menu) is a blur then a focus: wait for the focus.
      clearTimeout(blurTimer.current)
      blurTimer.current = setTimeout(() => {
        if (focusWithin.current) return
        setPortalFocus(false)
        if (selectedNow.current && tapSelected.current) {
          tapSelected.current = false
          setSelected(false)
        }
      }, 0)
    }

    const shortcuts = actions
      .filter((a) => a.shortcut && !a.disabled)
      .map((a) => keyShortcutName(a.shortcut as string))
      .join(' ')

    const classNames = [
      'image-tile',
      selected && 'image-tile--selected',
      portalFocus && 'image-tile--menu-open',
      busy && 'image-tile--busy',
      keepBar && 'image-tile--keep-bar',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <figure
        ref={ref}
        tabIndex={0}
        aria-label={alt}
        aria-busy={busy || undefined}
        aria-keyshortcuts={shortcuts || undefined}
        {...props}
        className={classNames}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
        <div className="image-tile__media">
          {broken ? (
            <div className="image-tile__broken" style={{ aspectRatio: ratio ?? '4 / 3' }}>
              <Icon name="image" size={20} />
            </div>
          ) : (
            <img
              className="image-tile__image"
              src={src}
              srcSet={srcSet}
              sizes={srcSet ? sizes : undefined}
              alt=""
              style={{ aspectRatio: ratio }}
              loading="lazy"
              draggable={false}
              onError={() => {
                setBrokenSrc(src)
                onImageError?.()
              }}
            />
          )}
          {busy && (
            <div className="image-tile__progress">
              <ProgressBar indeterminate color="cyan" height={3} label={busyLabel} />
            </div>
          )}
          {tag && (
            <span className="image-tile__tag">
              <Chip variant={tag.variant} dot={false}>
                {tag.icon && <Icon name={tag.icon} size={11} />}
                {tag.label}
              </Chip>
            </span>
          )}
          {badge && <span className="image-tile__badge">{badge}</span>}
          <div
            ref={toolbarRef}
            className="image-tile__bar"
            role="toolbar"
            aria-label={`Actions for ${alt}`}
            aria-orientation="horizontal"
            onKeyDown={onToolbarKeyDown}
            onFocus={(e) => {
              const index = toolbarItems().indexOf(e.target as HTMLElement)
              if (index >= 0 && index !== activeItem.current) {
                activeItem.current = index
                syncTabStops()
              }
            }}
          >
            {actions.map((a, i) => {
              const labelled = (i === 0 && !compact) || !a.icon
              const shortcut = a.shortcut ? keyShortcutName(a.shortcut) : undefined
              return (
                <Button
                  key={a.id}
                  variant={i === 0 ? 'accent' : 'secondary'}
                  size="sm"
                  icon={!labelled}
                  disabled={a.disabled}
                  aria-label={labelled ? undefined : a.label}
                  title={labelled ? undefined : a.label}
                  aria-keyshortcuts={shortcut}
                  onClick={a.onSelect}
                >
                  {a.icon && <Icon name={a.icon} size={13} />}
                  {labelled && a.label}
                </Button>
              )
            })}
            {extra}
          </div>
          {corner && <span className="image-tile__corner">{corner}</span>}
        </div>
        {caption != null && caption !== false && <figcaption className="image-tile__caption">{caption}</figcaption>}
      </figure>
    )
  },
)

ImageTile.displayName = 'ImageTile'

export default ImageTile
