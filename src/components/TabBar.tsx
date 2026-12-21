import React, { useCallback, useRef } from 'react'
import './TabBar.css'
import { Chip } from './Chip'
import { isPlainLinkClick } from '../utils/linkClick'

export interface Tab {
  id: string
  label: string
  count?: number
  disabled?: boolean
  /** Render the tab as a link (`<a role="tab" href>`) so it opens in a new tab. A plain click still
   *  calls `onSelectTab`; a modifier or middle click doesn't. */
  href?: string
}

export interface TabBarProps extends React.HTMLAttributes<HTMLDivElement> {
  tabs?: Tab[]
  activeTabId?: string
  /** Called with the tab's id. For a tab with `href` a click also gives the event, and plain clicks
   *  only; call `event.preventDefault()` to stop the browser following the link, e.g. to route
   *  client-side. Arrow keys, Home and End call it with no event, as they move focus and select. */
  onSelectTab?: (tabId: string, event?: React.MouseEvent<HTMLElement>) => void
}

export const TabBar = React.forwardRef<HTMLDivElement, TabBarProps>(
  ({ tabs = [], activeTabId = '', onSelectTab, className = '', ...props }, ref) => {
    const classNames = ['tab-bar', className].filter(Boolean).join(' ')
    const tabRefs = useRef<(HTMLElement | null)[]>([])

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent, index: number) => {
        const enabledIndexes = tabs
          .map((t, i) => (t.disabled ? -1 : i))
          .filter(i => i !== -1)
        const posInEnabled = enabledIndexes.indexOf(index)

        let nextPos: number | undefined
        if (e.key === 'ArrowRight') {
          nextPos = enabledIndexes[(posInEnabled + 1) % enabledIndexes.length]
        } else if (e.key === 'ArrowLeft') {
          nextPos =
            enabledIndexes[
              (posInEnabled - 1 + enabledIndexes.length) % enabledIndexes.length
            ]
        } else if (e.key === 'Home') {
          nextPos = enabledIndexes[0]
        } else if (e.key === 'End') {
          nextPos = enabledIndexes[enabledIndexes.length - 1]
        }

        if (nextPos !== undefined) {
          e.preventDefault()
          tabRefs.current[nextPos]?.focus()
          onSelectTab?.(tabs[nextPos].id)
        }
      },
      [tabs, onSelectTab]
    )

    return (
      <div ref={ref} className={classNames} role="tablist" {...props}>
        <div className="tab-bar__tabs">
          {tabs.map((tab, index) => {
            const isActive = activeTabId === tab.id
            const tabProps = {
              ref: (el: HTMLElement | null) => { tabRefs.current[index] = el },
              role: 'tab',
              'aria-selected': isActive,
              'aria-disabled': tab.disabled,
              tabIndex: tab.disabled ? -1 : isActive ? 0 : -1,
              className: [
                'tab-bar__tab',
                isActive ? 'tab-bar__tab--active' : '',
                tab.disabled ? 'tab-bar__tab--disabled' : '',
              ]
                .filter(Boolean)
                .join(' '),
              onKeyDown: (e: React.KeyboardEvent) => handleKeyDown(e, index),
            }
            const content = (
              <>
                <span className="tab-bar__tab-label">{tab.label}</span>
                {tab.count !== undefined && (
                  <Chip form="id-tag">{tab.count}</Chip>
                )}
              </>
            )
            if (tab.href !== undefined) {
              return (
                <a
                  key={tab.id}
                  {...tabProps}
                  href={tab.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={event => {
                    if (tab.disabled) {
                      event.preventDefault()
                      return
                    }
                    if (isPlainLinkClick(event)) onSelectTab?.(tab.id, event)
                  }}
                >
                  {content}
                </a>
              )
            }
            return (
              <button
                key={tab.id}
                type="button"
                {...tabProps}
                onClick={() => !tab.disabled && onSelectTab?.(tab.id)}
              >
                {content}
              </button>
            )
          })}
        </div>
      </div>
    )
  }
)

TabBar.displayName = 'TabBar'

export default TabBar
