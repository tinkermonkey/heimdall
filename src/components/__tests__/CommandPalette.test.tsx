// CommandPalette (#657): a controlled or default query, a replaceable filter, node labels, forwarded
// attributes and test ids. react-test-renderer drives the props; a stand-in `document` collects the
// palette's key listener so Enter and the arrows can be sent as the browser would.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { CommandPalette, defaultCommandFilter, type Command, type CommandPaletteProps } from '../CommandPalette'

// react-test-renderer has no DOM to portal into: the palette's portal passes its children through.
vi.mock('react-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-dom')>()),
  createPortal: (children: unknown) => children,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type Handler = (e: { key: string; preventDefault: () => void }) => void
let keyHandlers: Set<Handler>
const press = (key: string) =>
  act(() => {
    keyHandlers.forEach((h) => h({ key, preventDefault: () => {} }))
  })

beforeEach(() => {
  vi.useFakeTimers()
  keyHandlers = new Set()
  const body = {
    style: {},
    contains: () => false,
    querySelector: () => null,
    appendChild: (el: { parentElement: unknown }) => {
      el.parentElement = body
    },
  }
  ;(globalThis as { document?: unknown }).document = {
    activeElement: null,
    body,
    createElement: () => ({ style: {}, parentElement: null, remove: () => {}, querySelector: () => null }),
    documentElement: { clientWidth: 1000 },
    fullscreenElement: null,
    addEventListener: (type: string, h: Handler) => type === 'keydown' && keyHandlers.add(h),
    removeEventListener: (type: string, h: Handler) => type === 'keydown' && keyHandlers.delete(h),
  }
})
afterEach(() => {
  vi.useRealTimers()
  delete (globalThis as { document?: unknown }).document
})

const nodeMock = () => ({
  focus: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  querySelectorAll: () => [],
  closest: () => null,
})

const select = { a: vi.fn(), b: vi.fn(), c: vi.fn() }
const commands: Command[] = [
  { id: 'a', label: 'Graph view', description: 'Open the graph', onSelect: select.a },
  { id: 'b', label: 'Open settings', onSelect: select.b },
  { id: 'c', label: 'Export data', description: 'Download as CSV', onSelect: select.c },
]

const mount = (props: Partial<CommandPaletteProps> = {}) => {
  const onClose = vi.fn()
  let r!: ReactTestRenderer
  act(() => {
    r = create(<CommandPalette open onClose={onClose} commands={commands} {...props} />, { createNodeMock: nodeMock })
  })
  return { r, onClose }
}
const input = (r: ReactTestRenderer) => r.root.findByProps({ 'data-testid': 'command-palette-input' })
const type = (r: ReactTestRenderer, value: string) => act(() => input(r).props.onChange({ target: { value } }))
const ids = (r: ReactTestRenderer) =>
  r.root.findAll((n) => n.type === 'button' && n.props.role === 'option').map((n) => n.props['data-testid'])

describe('CommandPalette query', () => {
  it('starts with defaultQuery and filters by it', () => {
    const { r } = mount({ defaultQuery: 'graph' })
    expect(input(r).props.value).toBe('graph')
    expect(ids(r)).toEqual(['command-palette-item-a'])
  })

  it('keeps its own text when uncontrolled, and reports each change', () => {
    const onQueryChange = vi.fn()
    const { r } = mount({ onQueryChange })
    expect(ids(r)).toHaveLength(3)
    type(r, 'export')
    expect(onQueryChange).toHaveBeenCalledWith('export')
    expect(input(r).props.value).toBe('export')
    expect(ids(r)).toEqual(['command-palette-item-c'])
  })

  it('shows the query it is given when controlled, and does not store what is typed', () => {
    const onQueryChange = vi.fn()
    const { r } = mount({ query: 'settings', onQueryChange })
    expect(input(r).props.value).toBe('settings')
    expect(ids(r)).toEqual(['command-palette-item-b'])
    type(r, 'settingsx')
    expect(onQueryChange).toHaveBeenCalledWith('settingsx')
    expect(input(r).props.value).toBe('settings') // the app has not passed the new text back
    act(() => r.update(<CommandPalette open onClose={() => {}} commands={commands} query="" onQueryChange={onQueryChange} />))
    expect(input(r).props.value).toBe('')
    expect(ids(r)).toHaveLength(3)
  })

  it('returns an uncontrolled query to defaultQuery when it closes, and when a command is chosen', () => {
    const { r, onClose } = mount({ defaultQuery: 'open' })
    type(r, 'export')
    press('Enter')
    expect(select.c).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(input(r).props.value).toBe('open')

    type(r, 'graph')
    act(() => r.update(<CommandPalette open={false} onClose={onClose} commands={commands} defaultQuery="open" />))
    act(() => r.update(<CommandPalette open onClose={onClose} commands={commands} defaultQuery="open" />))
    expect(input(r).props.value).toBe('open')
  })

  it('takes the current defaultQuery when it opens, not the one it was mounted with', () => {
    const { r, onClose } = mount({ open: false, defaultQuery: '' })
    act(() => r.update(<CommandPalette open={false} onClose={onClose} commands={commands} defaultQuery="export" />))
    act(() => r.update(<CommandPalette open onClose={onClose} commands={commands} defaultQuery="export" />))
    expect(input(r).props.value).toBe('export')
    expect(ids(r)).toEqual(['command-palette-item-c'])
  })

  it('leaves a controlled query to the app when it closes or a command is chosen', () => {
    const onQueryChange = vi.fn()
    const { r } = mount({ query: 'export', onQueryChange })
    press('Enter')
    expect(select.c).toHaveBeenCalled()
    expect(onQueryChange).not.toHaveBeenCalled()
    expect(input(r).props.value).toBe('export')
  })

  it('moves the selection back to the first match when the app sets a new query', () => {
    const { r } = mount({ query: '' })
    press('ArrowDown')
    expect(r.root.findByProps({ 'data-testid': 'command-palette-item-b' }).props['aria-selected']).toBe(true)
    act(() => r.update(<CommandPalette open onClose={() => {}} commands={commands} query="o" />))
    // "o" matches Graph view (description "Open"), Open settings and Export data: first is selected.
    expect(r.root.findByProps({ 'data-testid': 'command-palette-item-a' }).props['aria-selected']).toBe(true)
  })
})

describe('CommandPalette filter', () => {
  it('filter={false} lists every command as given, whatever is typed', () => {
    const { r } = mount({ filter: false, query: 'zzz' })
    expect(ids(r)).toHaveLength(3)
    expect(r.root.findAllByProps({ 'data-testid': 'command-palette-empty' })).toHaveLength(0)
  })

  it('a filter function decides per command', () => {
    const filter = vi.fn((cmd: Command, q: string) => cmd.id === q)
    const { r } = mount({ filter, query: 'b' })
    expect(ids(r)).toEqual(['command-palette-item-b'])
    expect(filter).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'b')
  })

  it('a list that shrinks under the selection keeps one row selected, and Enter runs it', () => {
    const { r } = mount({ filter: false })
    press('ArrowDown')
    press('ArrowDown') // third row
    act(() => r.update(<CommandPalette open onClose={() => {}} commands={commands.slice(0, 1)} filter={false} />))
    expect(r.root.findByProps({ 'data-testid': 'command-palette-item-a' }).props['aria-selected']).toBe(true)
    press('Enter')
    expect(select.a).toHaveBeenCalledTimes(1)
  })

  it('the built-in filter reads string labels, descriptions and searchText, not nodes', () => {
    const node: Command = { id: 'n', label: <b>Quiet</b>, description: <i>soft</i>, searchText: 'hush', onSelect: () => {} }
    expect(defaultCommandFilter(node, 'hush')).toBe(true)
    expect(defaultCommandFilter(node, 'quiet')).toBe(false)
    expect(defaultCommandFilter(commands[0], 'GRAPH')).toBe(true)
    expect(defaultCommandFilter(commands[0], 'csv')).toBe(false)
    expect(defaultCommandFilter(commands[0], '')).toBe(true)
    expect(defaultCommandFilter(node, '')).toBe(true) // an empty query lists a node-labelled command too
  })
})

describe('CommandPalette items and attributes', () => {
  it('draws a node label and description as given', () => {
    const html = renderToStaticMarkup(
      <CommandPalette
        open
        onClose={() => {}}
        commands={[{ id: 'x', label: <>Gra<mark>ph</mark></>, description: <em>the graph</em>, onSelect: () => {} }]}
      />
    )
    expect(html).toContain('<div class="command-palette__item-label">Gra<mark>ph</mark></div>')
    expect(html).toContain('<div class="command-palette__item-description"><em>the graph</em></div>')
  })

  it('puts test ids on the dialog, the input, each item and the empty message', () => {
    const html = renderToStaticMarkup(<CommandPalette open onClose={() => {}} commands={commands} />)
    expect(html).toContain('data-testid="command-palette"')
    expect(html).toContain('data-testid="command-palette-input"')
    expect(html).toContain('data-testid="command-palette-item-a"')
    const empty = renderToStaticMarkup(<CommandPalette open onClose={() => {}} commands={[]} />)
    expect(empty).toContain('data-testid="command-palette-empty"')
  })

  it('forwards className and attributes to the dialog, which keeps its own class and role', () => {
    const html = renderToStaticMarkup(
      <CommandPalette open onClose={() => {}} className="mine" data-testid="studio-palette" aria-describedby="hint" id="p" />
    )
    const dialog = html.match(/<div[^>]*role="dialog"[^>]*>/)![0]
    expect(dialog).toContain('class="command-palette mine"')
    expect(dialog).toContain('data-testid="studio-palette"')
    expect(dialog).toContain('aria-describedby="hint"')
    expect(dialog).toContain('id="p"')
    expect(dialog).toContain('aria-modal="true"')
    expect(html).not.toContain('data-testid="command-palette"')
  })

  it('names the dialog by its title unless the app gives aria-label', () => {
    const plain = renderToStaticMarkup(<CommandPalette open onClose={() => {}} />).match(/<div[^>]*role="dialog"[^>]*>/)![0]
    expect(plain).toContain('aria-labelledby=')
    const named = renderToStaticMarkup(<CommandPalette open onClose={() => {}} aria-label="Find an entity" />).match(
      /<div[^>]*role="dialog"[^>]*>/
    )![0]
    expect(named).toContain('aria-label="Find an entity"')
    expect(named).not.toContain('aria-labelledby')
  })

  it('draws nothing while closed, whatever the query', () => {
    expect(renderToStaticMarkup(<CommandPalette open={false} onClose={() => {}} query="x" />)).toBe('')
  })
})
