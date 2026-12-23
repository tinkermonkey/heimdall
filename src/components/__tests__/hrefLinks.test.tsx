// `href` where an onClick is offered: Button, LineageRail, TabBar, Table rows and ResultCard actions
// (#599, #655, #656). Markup by server render; clicks by calling the rendered handlers with a
// synthetic event, as no DOM is needed for either.
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestInstance } from 'react-test-renderer'
import type React from 'react'
import { Button } from '../Button'
import { LineageRail } from '../LineageRail'
import { TabBar } from '../TabBar'
import { Table } from '../Table'
import { ResultCard } from '../ResultCard'
import { isPlainLinkClick } from '../../utils/linkClick'

const click = (overrides: Partial<React.MouseEvent> = {}) => {
  const event = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(function (this: { defaultPrevented: boolean }) {
      this.defaultPrevented = true
    }),
    target: null,
    ...overrides,
  }
  return event as unknown as React.MouseEvent<HTMLElement>
}
const modified = { metaKey: true }

const render = (el: React.ReactElement) => {
  let renderer!: ReturnType<typeof create>
  act(() => {
    renderer = create(el)
  })
  return renderer.root
}
const byType = (root: ReactTestInstance, type: string) => root.findAll((n) => n.type === type)

describe('isPlainLinkClick', () => {
  it('is true for a plain primary click and false for modifiers, other buttons and a handled click', () => {
    expect(isPlainLinkClick(click())).toBe(true)
    expect(isPlainLinkClick(click({ metaKey: true }))).toBe(false)
    expect(isPlainLinkClick(click({ ctrlKey: true }))).toBe(false)
    expect(isPlainLinkClick(click({ shiftKey: true }))).toBe(false)
    expect(isPlainLinkClick(click({ button: 1 }))).toBe(false)
    expect(isPlainLinkClick(click({ defaultPrevented: true }))).toBe(false)
  })
})

describe('Button link form (#655)', () => {
  it('renders a button without href, as before', () => {
    const html = renderToStaticMarkup(<Button variant="secondary">Save</Button>)
    expect(html).toBe('<button type="button" class="btn btn--secondary btn--md">Save</button>')
  })

  it.each(['primary', 'accent', 'secondary', 'ghost', 'danger', 'link'] as const)('renders an anchor with the %s classes', (variant) => {
    const html = renderToStaticMarkup(<Button href="/x" variant={variant} size="sm" icon>Go</Button>)
    expect(html).toBe(`<a class="btn btn--${variant} btn--sm btn--icon" href="/x">Go</a>`)
  })

  it('forwards anchor attributes and the caller class name', () => {
    const html = renderToStaticMarkup(
      <Button href="/file" target="_blank" rel="noopener" className="extra" data-testid="open">Open</Button>,
    )
    expect(html).toContain('class="btn btn--primary btn--md extra"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener"')
    expect(html).toContain('data-testid="open"')
  })

  it('passes onClick through for every click, modifier clicks included', () => {
    const onClick = vi.fn()
    const anchor = byType(render(<Button href="/x" onClick={onClick}>Go</Button>), 'a')[0]
    anchor.props.onClick(click())
    anchor.props.onClick(click(modified))
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it('makes a disabled link aria-disabled, out of the tab order and unable to navigate', () => {
    const onClick = vi.fn()
    const html = renderToStaticMarkup(<Button href="/x" disabled>Go</Button>)
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('tabindex="-1"')
    expect(html).not.toContain(' disabled')

    const anchor = byType(render(<Button href="/x" disabled onClick={onClick}>Go</Button>), 'a')[0]
    const event = click()
    anchor.props.onClick(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('leaves an enabled link out of aria-disabled and in the tab order', () => {
    const html = renderToStaticMarkup(<Button href="/x">Go</Button>)
    expect(html).not.toContain('aria-disabled')
    expect(html).not.toContain('tabindex')
  })

  it('gives a ref the anchor, and the button without href', () => {
    const anchorRef = { current: null as HTMLAnchorElement | HTMLButtonElement | null }
    const buttonRef = { current: null as HTMLAnchorElement | HTMLButtonElement | null }
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        <>
          <Button href="/x" ref={anchorRef}>Go</Button>
          <Button ref={buttonRef}>Go</Button>
        </>,
        { createNodeMock: (el) => ({ tagName: String(el.type).toUpperCase() }) },
      )
    })
    expect(anchorRef.current).toMatchObject({ tagName: 'A' })
    expect(buttonRef.current).toMatchObject({ tagName: 'BUTTON' })
    renderer.unmount()
  })
})

describe('LineageRail nodes (#599)', () => {
  it('renders a node with href as an anchor inside its chip, keeping the list item', () => {
    const html = renderToStaticMarkup(
      <LineageRail nodes={[{ label: 'cls_a', href: '/a' }, { label: 'cls_b', href: '/b' }]} />,
    )
    expect(html).toContain('<a class="lineage-rail__link" href="/a"><span class="lineage-rail__label">cls_a</span></a>')
    expect(html).toMatch(/<span class="chip[^"]*lineage-rail__node--link[^"]*" role="listitem" aria-current="step">/)
    // a node without a link stays a plain chip
    expect(renderToStaticMarkup(<LineageRail nodes={[{ label: 'cls_a' }]} />)).not.toContain('<a ')
  })

  it('calls onClick for a plain click and not for a modifier click', () => {
    const onClick = vi.fn()
    const anchor = byType(render(<LineageRail nodes={[{ label: 'a', href: '/a', onClick }]} />), 'a')[0]
    const plain = click()
    anchor.props.onClick(plain)
    expect(onClick).toHaveBeenCalledWith(plain)
    anchor.props.onClick(click(modified))
    anchor.props.onClick(click({ button: 1 }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('keeps a node without href as before: a focusable chip that calls onClick', () => {
    const onClick = vi.fn()
    const root = render(<LineageRail nodes={[{ label: 'a', onClick }]} />)
    const chip = root.find((n) => n.props.role === 'listitem' && n.type === 'span')
    expect(chip.props.tabIndex).toBe(0)
    chip.props.onKeyDown({ key: 'Enter', preventDefault: () => {} })
    expect(onClick).toHaveBeenCalledTimes(1)
    // A click reaches it too, and it stays a span: a Chip given onClick would become a button (#617).
    chip.props.onClickCapture({})
    expect(onClick).toHaveBeenCalledTimes(2)
    expect(root.findAll((n) => n.type === 'button')).toHaveLength(0)
  })

  it('forwards attributes to the link, or to the chip of a node without href', () => {
    const html = renderToStaticMarkup(
      <LineageRail
        nodes={[
          { label: 'a', href: '/a', attributes: { 'data-testid': 'node-a', 'aria-describedby': 'why' } },
          { label: 'b', attributes: { 'data-testid': 'node-b' } },
        ]}
      />,
    )
    expect(html).toMatch(/<a [^>]*data-testid="node-a"[^>]*aria-describedby="why"|<a [^>]*aria-describedby="why"[^>]*data-testid="node-a"/)
    expect(html).toMatch(/<span class="chip[^"]*"[^>]*data-testid="node-b"/)
  })

  it('adds a tone class for a variant, and none for neutral', () => {
    const html = renderToStaticMarkup(
      <LineageRail nodes={[{ label: 'open', variant: 'amber' }, { label: 'done', variant: 'neutral' }, { label: 'plain' }]} />,
    )
    expect(html).toContain('lineage-rail__node--tone-amber')
    expect(html).toContain('chip--amber')
    expect(html.match(/lineage-rail__node--tone-/g)).toHaveLength(1)
  })
})

describe('TabBar links (#656)', () => {
  const tabs = [
    { id: 'a', label: 'Alpha', href: '/a' },
    { id: 'b', label: 'Beta', href: '/b', count: 3 },
    { id: 'c', label: 'Gamma', href: '/c', disabled: true },
    { id: 'd', label: 'Delta' },
  ]

  it('renders a tab with href as an anchor with the tab classes and roles', () => {
    const html = renderToStaticMarkup(<TabBar tabs={tabs} activeTabId="a" />)
    expect(html).toMatch(/<a [^>]*role="tab"[^>]*href="\/a"/)
    expect(html).toContain('tab-bar__tab tab-bar__tab--active')
    expect(html).toMatch(/<a [^>]*aria-selected="true"[^>]*aria-current="page"|<a [^>]*aria-current="page"[^>]*aria-selected="true"/)
    // a tab without href stays a button, and only the active link has aria-current
    expect(html).toMatch(/<button [^>]*role="tab"[^>]*>(<span[^>]*>)?Delta/)
    expect(html.match(/aria-current/g)).toHaveLength(1)
  })

  it('calls onSelectTab with the event for a plain click, and not for a modifier click', () => {
    const onSelectTab = vi.fn()
    const root = render(<TabBar tabs={tabs} activeTabId="a" onSelectTab={onSelectTab} />)
    const [alpha, beta] = byType(root, 'a')
    const plain = click()
    beta.props.onClick(plain)
    expect(onSelectTab).toHaveBeenCalledWith('b', plain)
    alpha.props.onClick(click(modified))
    expect(onSelectTab).toHaveBeenCalledTimes(1)
  })

  it('does not select or navigate from a disabled link tab', () => {
    const onSelectTab = vi.fn()
    const gamma = byType(render(<TabBar tabs={tabs} onSelectTab={onSelectTab} />), 'a')[2]
    expect(gamma.props.tabIndex).toBe(-1)
    const event = click()
    gamma.props.onClick(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(onSelectTab).not.toHaveBeenCalled()
  })

  it('still calls onSelectTab with the id alone for a button tab', () => {
    const onSelectTab = vi.fn()
    const delta = byType(render(<TabBar tabs={tabs} onSelectTab={onSelectTab} />), 'button')[0]
    delta.props.onClick(click())
    expect(onSelectTab).toHaveBeenCalledWith('d')
  })

  it('moves focus and selects with the arrow keys over link tabs, skipping the disabled one', () => {
    const onSelectTab = vi.fn()
    const root = render(<TabBar tabs={tabs} activeTabId="b" onSelectTab={onSelectTab} />)
    const beta = byType(root, 'a')[1]
    const event = { key: 'ArrowRight', preventDefault: vi.fn() }
    beta.props.onKeyDown(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(onSelectTab).toHaveBeenCalledWith('d')
  })
})

describe('Table rowHref (#656)', () => {
  type Row = { id: string; name: string }
  const data: Row[] = [{ id: 'r1', name: 'one' }, { id: 'r2', name: 'two' }]
  const columns = [{ key: 'name' as const, label: 'Name' }, { key: 'id' as const, label: 'Id' }]
  const base = { columns, data, rowKey: 'id' as const }

  it('renders the row link in the first cell only, and keeps the row out of the tab order', () => {
    const html = renderToStaticMarkup(<Table {...base} rowHref={(row) => `/rows/${row.id}`} onRowClick={() => {}} />)
    expect(html).toContain('<a class="table__row-link" href="/rows/r1">one</a>')
    expect(html).toContain('<a class="table__row-link" href="/rows/r2">two</a>')
    expect(html.match(/table__row-link/g)).toHaveLength(2)
    expect(html).toContain('table__row--linked')
    expect(html).not.toContain('tabindex')
  })

  it('renders a row without a link when rowHref gives undefined, and behaves as before without rowHref', () => {
    const some = renderToStaticMarkup(<Table {...base} rowHref={(row) => (row.id === 'r1' ? '/r1' : undefined)} />)
    expect(some.match(/table__row-link/g)).toHaveLength(1)
    const none = renderToStaticMarkup(<Table {...base} onRowClick={() => {}} />)
    expect(none).not.toContain('<a ')
    expect(none).toContain('tabindex="0"')
    expect(none).toContain('table__row--clickable')
  })

  it('calls onRowClick with the event for a plain click on the link, and skips a modifier click', () => {
    const onRowClick = vi.fn()
    const root = render(<Table {...base} rowHref={(row) => `/rows/${row.id}`} onRowClick={onRowClick} />)
    const row = root.findAll((n) => n.type === 'tr' && n.props['data-row-key'] === 'r2')[0]
    // The click lands on the row's anchor, or on its ::after, which is the anchor as a target.
    const onAnchor = { closest: (selector: string) => (selector === '.table__row-link' ? {} : null) }
    const plain = click({ target: onAnchor as unknown as EventTarget })
    row.props.onClick(plain)
    expect(onRowClick).toHaveBeenCalledWith(data[1], 'r2', plain)
    row.props.onClick(click({ metaKey: true, target: onAnchor as unknown as EventTarget }))
    expect(onRowClick).toHaveBeenCalledTimes(1)
  })

  it('calls onRowClick with just the row and key for a row without a link', () => {
    const onRowClick = vi.fn()
    const root = render(<Table {...base} onRowClick={onRowClick} />)
    const row = root.findAll((n) => n.type === 'tr' && n.props['data-row-key'] === 'r1')[0]
    row.props.onClick(click())
    expect(onRowClick).toHaveBeenCalledWith(data[0], 'r1')
    row.props.onKeyDown({ key: 'Enter', preventDefault: () => {} })
    expect(onRowClick).toHaveBeenCalledTimes(2)
  })
})

describe('ResultCard action links (#656)', () => {
  const card = (actions: React.ComponentProps<typeof ResultCard>['actions'], onOpen = vi.fn()) =>
    render(<ResultCard domain="life" source="doc" snippet="text" actions={actions} onOpen={onOpen} />)

  it('renders an action with href as a ghost link button', () => {
    const html = renderToStaticMarkup(
      <ResultCard
        domain="life"
        source="doc"
        snippet="text"
        actions={[{ label: 'Open source', href: '/s', target: '_blank' }, { label: 'Copy', onClick: () => {} }]}
      />,
    )
    expect(html).toMatch(/<a class="btn btn--ghost btn--sm"[^>]*href="\/s"[^>]*>Open source<\/a>/)
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('<button type="button" class="btn btn--ghost btn--sm" title="Copy">Copy</button>')
  })

  it('keeps an explicit rel and adds none without target', () => {
    const html = renderToStaticMarkup(
      <ResultCard domain="d" source="s" snippet="t" actions={[{ label: 'A', href: '/a', rel: 'nofollow' }, { label: 'B', href: '/b' }]} />,
    )
    expect(html).toContain('rel="nofollow"')
    expect(html.match(/rel=/g)).toHaveLength(1)
  })

  it('runs onClick for a plain click only, and never opens the card from an action', () => {
    const onClick = vi.fn()
    const onOpen = vi.fn()
    const link = byType(card([{ label: 'Open', href: '/o', onClick }], onOpen), 'a')[0]
    const plain = click()
    link.props.onClick(plain)
    expect(onClick).toHaveBeenCalledWith(plain)
    const modifiedClick = click(modified)
    link.props.onClick(modifiedClick)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(plain.stopPropagation).toHaveBeenCalled()
    expect(modifiedClick.stopPropagation).toHaveBeenCalled()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('calls a button action with no arguments, as before', () => {
    const onClick = vi.fn()
    const button = byType(card([{ label: 'Copy', onClick }]), 'button')[0]
    button.props.onClick(click())
    expect(onClick).toHaveBeenCalledWith()
  })
})
