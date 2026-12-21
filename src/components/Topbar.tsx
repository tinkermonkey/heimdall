import React from 'react'
import { useMediaQueryMatch } from '../hooks/useMediaQuery'
import './Topbar.css'

export interface BreadcrumbItem {
  label: string
  href?: string
  onClick?: () => void
}

export interface TopbarProps extends React.HTMLAttributes<HTMLDivElement> {
  breadcrumbs?: BreadcrumbItem[]
  searchPlaceholder?: string
  /** Called with the text on every change of the search input. The search box is drawn when this,
   *  `onSearchSubmit` or `searchValue` / `defaultSearchValue` is given. */
  onSearch?: (query: string) => void
  /** The search text, to control it: the input shows what you pass and `onSearch` reports each change,
   *  so an app clears the field with `searchValue=""`. Left out, the input keeps its own text. */
  searchValue?: string
  /** The search text the input starts with (uncontrolled). */
  defaultSearchValue?: string
  /** Called with the text when Enter is pressed in the search input (not while an IME is composing). */
  onSearchSubmit?: (query: string) => void
  /** Ref to the search `<input>`, to focus it from a shortcut. It is null while the box is not drawn
   *  (no search props, or a viewport at or below `mobileBreakpoint`). */
  searchRef?: React.Ref<HTMLInputElement>
  /** Other attributes for the search `<input>` (`data-testid`, `aria-*`, `name`, `autoFocus`, `className`, handlers).
   *  `onKeyDown` runs before the Enter handling and can cancel it with `preventDefault()`. Its `type`, `value`
   *  and `onChange` are the Topbar's: use `searchValue` and `onSearch`. */
  searchInputProps?: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange'> & {
    [attribute: `data-${string}`]: string | number | boolean | undefined
  }
  /** Content rendered before the breadcrumbs (e.g. workspace switcher pill). */
  leadingContent?: React.ReactNode
  /** Optional keyboard-shortcut glyph rendered inside the search box on the right. */
  searchHint?: React.ReactNode
  /** Mobile breakpoint in pixels (default: 768). Set to false to disable mobile behavior. */
  mobileBreakpoint?: number | false
}

export const Topbar = React.forwardRef<HTMLDivElement, TopbarProps>(
  (
    {
      breadcrumbs,
      searchPlaceholder = 'Search…',
      onSearch,
      searchValue,
      defaultSearchValue,
      onSearchSubmit,
      searchRef,
      searchInputProps,
      leadingContent,
      searchHint,
      children,
      className = '',
      mobileBreakpoint = 768,
      ...props
    },
    ref
  ) => {
    // undefined until the client knows (server render, hydration): data-mobile stays off and the
    // CSS @media (max-width: 768px) rules lay it out.
    const mobileMatch = useMediaQueryMatch(
      mobileBreakpoint !== false ? `(max-width: ${mobileBreakpoint}px)` : '(max-width: 0px)'
    )
    const isMobile = mobileMatch === true
    const classNames = ['topbar', className].filter(Boolean).join(' ')
    const lastIndex = breadcrumbs ? breadcrumbs.length - 1 : -1
    const hasSearch =
      onSearch !== undefined ||
      onSearchSubmit !== undefined ||
      searchValue !== undefined ||
      defaultSearchValue !== undefined
    const { className: searchClassName, onKeyDown: searchKeyDown, ...searchRest } = searchInputProps ?? {}

    return (
      <div ref={ref} className={classNames} data-mobile={mobileMatch} {...props}>
        {leadingContent && <div className="topbar__leading">{leadingContent}</div>}
        <div className="topbar__breadcrumbs">
          {breadcrumbs && breadcrumbs.length > 0 && (
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              {breadcrumbs.map((crumb, index) => (
                <React.Fragment key={index}>
                  {index > 0 && <span className="breadcrumbs__separator" aria-hidden="true">/</span>}
                  {crumb.href ? (
                    <a
                      href={crumb.href}
                      className="breadcrumbs__link"
                      aria-current={index === lastIndex ? 'page' : undefined}
                    >
                      {crumb.label}
                    </a>
                  ) : crumb.onClick ? (
                    <button
                      type="button"
                      className="breadcrumbs__link breadcrumbs__link--button"
                      onClick={crumb.onClick}
                      aria-current={index === lastIndex ? 'page' : undefined}
                    >
                      {crumb.label}
                    </button>
                  ) : (
                    <span
                      className="breadcrumbs__link breadcrumbs__link--static"
                      aria-current={index === lastIndex ? 'page' : undefined}
                    >
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          )}
        </div>

        <div className="topbar__actions">
          {hasSearch && !isMobile && (
            <div className="topbar__search-wrap">
              <input
                data-testid="topbar-search"
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                {...searchRest}
                ref={searchRef}
                type="search"
                className={['topbar__search', searchClassName].filter(Boolean).join(' ')}
                value={searchValue}
                defaultValue={searchValue === undefined ? defaultSearchValue : undefined}
                onChange={e => onSearch?.(e.target.value)}
                onKeyDown={e => {
                  searchKeyDown?.(e)
                  if (e.key === 'Enter' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
                    onSearchSubmit?.(e.currentTarget.value)
                  }
                }}
              />
              {searchHint && <span className="topbar__search-hint">{searchHint}</span>}
            </div>
          )}
          {children}
        </div>
      </div>
    )
  }
)

Topbar.displayName = 'Topbar'

export default Topbar
