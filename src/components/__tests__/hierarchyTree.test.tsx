// @vitest-environment jsdom
// HierarchyTree and HierarchyRow as a tree (#670): roles and ARIA, the roving tabindex, the arrow keys, the
// chevron, and the row on its own. Mounted in jsdom; keys are dispatched on the focused row.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { HierarchyRow } from '../HierarchyRow'
import { HierarchyTree } from '../HierarchyTree'
import { click, mount, unmountAll } from './domHelpers'

afterEach(unmountAll)

const items = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('[role="treeitem"]'))
const names = (c: HTMLElement) => items(c).map((el) => el.querySelector('.hierarchy-row__label')!.textContent)
const key = (el: HTMLElement, k: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  })

/** A navigator the way an app holds it: it owns the open ids and renders only the open rows. */
function Navigator({ onSelect = () => {}, onOpen }: { onSelect?: (id: string) => void; onOpen?: (id: string, open: boolean) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({ life: true, 'life.linnaean': true })
  const [selected, setSelected] = useState<string | null>(null)
  const set = (id: string) => (v: boolean) => {
    onOpen?.(id, v)
    setOpen((o) => ({ ...o, [id]: v }))
  }
  const pick = (id: string) => () => {
    setSelected(id)
    onSelect(id)
  }
  return (
    <HierarchyTree aria-label="Navigator">
      <HierarchyRow depth={0} kind="taxonomy" domain="life" label="life" expanded={!!open.life} onExpandedChange={set('life')} selected={selected === 'life'} onSelect={pick('life')} />
      {open.life && (
        <>
          <HierarchyRow depth={1} kind="scheme" domain="life" label="life.linnaean" expanded={!!open['life.linnaean']} onExpandedChange={set('life.linnaean')} selected={selected === 'life.linnaean'} onSelect={pick('life.linnaean')} />
          {open['life.linnaean'] && (
            <>
              <HierarchyRow depth={2} kind="class" domain="life" label="cls_organism" expanded={!!open.cls_organism} onExpandedChange={set('cls_organism')} onSelect={pick('cls_organism')} />
              {open.cls_organism && <HierarchyRow depth={3} kind="individual" domain="life" label="ind_e_coli" onSelect={pick('ind_e_coli')} />}
              <HierarchyRow depth={2} kind="class" domain="life" label="cls_cell" onSelect={pick('cls_cell')} />
            </>
          )}
        </>
      )}
      <HierarchyRow depth={0} kind="taxonomy" domain="climate" label="climate" expanded={!!open.climate} onExpandedChange={set('climate')} onSelect={pick('climate')} />
    </HierarchyTree>
  )
}

describe('HierarchyTree ARIA', () => {
  it('is a tree whose rows are treeitems with a level, expanded state and selected state', () => {
    const { container } = mount(<Navigator />)
    const tree = container.querySelector('.hierarchy-tree')!
    expect(tree.getAttribute('role')).toBe('tree')
    expect(tree.getAttribute('aria-label')).toBe('Navigator')
    const rows = items(container)
    expect(names(container)).toEqual(['life', 'life.linnaean', 'cls_organism', 'cls_cell', 'climate'])
    expect(rows.map((r) => r.getAttribute('aria-level'))).toEqual(['1', '2', '3', '3', '1'])
    expect(rows.map((r) => r.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'false', null, 'false'])
    expect(rows.map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'false', 'false', 'false', 'false'])
    // aria-pressed is a button's: a treeitem has aria-selected instead.
    expect(rows.every((r) => !r.hasAttribute('aria-pressed'))).toBe(true)
  })

  it('marks the selected row aria-selected, and a row without onSelect has none', () => {
    const { container } = mount(
      <HierarchyTree>
        <HierarchyRow depth={0} kind="class" domain="life" label="a" selected onSelect={() => {}} />
        <HierarchyRow depth={0} kind="class" domain="life" label="b" />
      </HierarchyTree>,
    )
    const [a, b] = items(container)
    expect(a.getAttribute('aria-selected')).toBe('true')
    expect(b.hasAttribute('aria-selected')).toBe(false)
  })

  it('renders on the server with the tree role and no tab stop yet', () => {
    const html = renderToStaticMarkup(
      <HierarchyTree>
        <HierarchyRow depth={1} kind="class" domain="life" label="a" onSelect={() => {}} />
      </HierarchyTree>,
    )
    expect(html).toContain('role="tree"')
    expect(html).toContain('role="treeitem"')
    expect(html).toContain('aria-level="2"')
    expect(html).toContain('tabindex="-1"')
  })
})

describe('HierarchyTree roving tabindex', () => {
  it('gives the first row the one tab stop, then the row that has focus', () => {
    const { container } = mount(<Navigator />)
    const tabIndexes = () => items(container).map((r) => r.tabIndex)
    expect(tabIndexes()).toEqual([0, -1, -1, -1, -1])
    act(() => items(container)[3].focus())
    expect(tabIndexes()).toEqual([-1, -1, -1, 0, -1])
  })

  it('starts on the selected row when there is one', () => {
    const { container } = mount(
      <HierarchyTree>
        <HierarchyRow depth={0} kind="class" domain="life" label="a" onSelect={() => {}} />
        <HierarchyRow depth={0} kind="class" domain="life" label="b" selected onSelect={() => {}} />
      </HierarchyTree>,
    )
    expect(items(container).map((r) => r.tabIndex)).toEqual([-1, 0])
  })

  it('moves focus to the row above when the focused row leaves with its parent', () => {
    const { container } = mount(<Navigator />)
    const rows = items(container)
    act(() => rows[3].focus()) // cls_cell holds the tab stop and focus
    click(rows[1].querySelector('.hierarchy-row__chevron')!) // close life.linnaean: cls_cell goes
    expect(names(container)).toEqual(['life', 'life.linnaean', 'climate'])
    // No row took its place (climate was already there), so the row above it: life.linnaean, not the first row.
    expect(items(container).map((r) => r.tabIndex)).toEqual([-1, 0, -1])
    expect(document.activeElement).toBe(items(container)[1])
  })

  /**
   * A lazily loaded list: Enter on "+ N more" swaps that row for the rows it loads (none, for `loads: []`).
   * `above` and `below` are the rows around the "more" row, and `added` rows appear at the top of the tree as
   * it loads; one button sits outside the tree.
   */
  function Lazy({
    above = ['first'],
    loads = ['loaded_1', 'loaded_2'],
    below = [],
    added = [],
    selected,
  }: {
    above?: string[]
    loads?: string[]
    below?: string[]
    added?: string[]
    selected?: string
  }) {
    const [loaded, setLoaded] = useState(false)
    const row = (label: string) => <HierarchyRow key={label} depth={0} kind="class" label={label} onSelect={() => {}} selected={selected === label} />
    return (
      <>
        <button type="button">outside</button>
        <HierarchyTree aria-label="Lazy">
          {loaded && added.map(row)}
          {above.map(row)}
          {loaded ? loads.map(row) : <HierarchyRow variant="more" label={`+ ${loads.length} more`} onSelect={() => setLoaded(true)} />}
          {below.map(row)}
        </HierarchyTree>
      </>
    )
  }
  const focused = () => document.activeElement!.querySelector('.hierarchy-row__label')!.textContent

  it('moves focus to the first loaded row when the more row is replaced', () => {
    const { container } = mount(<Lazy below={['last']} selected="first" />)
    const more = items(container)[1]
    act(() => more.focus())
    expect(document.activeElement).toBe(more)
    key(more, 'Enter') // the more row is replaced by the loaded rows
    expect(names(container)).toEqual(['first', 'loaded_1', 'loaded_2', 'last'])
    // The row in the more row's place, not the selected row nor the first.
    expect(focused()).toBe('loaded_1')
    expect(document.activeElement).toBe(items(container)[1])
    expect(items(container).map((r) => r.tabIndex)).toEqual([-1, 0, -1, -1])
  })

  it('moves focus to the first loaded row when another row appears at the top of the tree with it', () => {
    const { container } = mount(<Lazy above={['a']} below={['b']} added={['new_top']} selected="b" />)
    const more = items(container)[1]
    act(() => more.focus())
    key(more, 'Enter')
    expect(names(container)).toEqual(['new_top', 'a', 'loaded_1', 'loaded_2', 'b'])
    expect(focused()).toBe('loaded_1')
  })

  it('moves focus to the row above when no row replaces the more row', () => {
    const { container } = mount(<Lazy above={['first', 'second']} loads={[]} below={['last']} selected="first" />)
    const more = items(container)[2]
    act(() => more.focus())
    key(more, 'Enter') // nothing is loaded: the more row just goes
    expect(names(container)).toEqual(['first', 'second', 'last'])
    // `last` is now in the more row's place but is not new, and `first` is the selected row: the row above wins.
    expect(focused()).toBe('second')
    expect(items(container).map((r) => r.tabIndex)).toEqual([-1, 0, -1])
  })

  it('moves focus to the selected row when no row replaced the more row and none is above', () => {
    const { container } = mount(<Lazy above={[]} loads={[]} below={['a', 'b', 'c']} selected="b" />)
    const more = items(container)[0]
    act(() => more.focus())
    key(more, 'Enter')
    expect(names(container)).toEqual(['a', 'b', 'c'])
    expect(focused()).toBe('b')
    expect(items(container).map((r) => r.tabIndex)).toEqual([-1, 0, -1])
  })

  it('moves focus to the first row when no row replaced the more row, none is above and none is selected', () => {
    const { container } = mount(<Lazy above={[]} loads={[]} below={['a', 'b']} />)
    const more = items(container)[0]
    act(() => more.focus())
    key(more, 'Enter')
    expect(focused()).toBe('a')
  })

  it('leaves focus alone when it was outside the tree', () => {
    const { container } = mount(<Lazy selected="loaded_2" />)
    const more = items(container)[1]
    act(() => more.focus()) // the row held the tab stop...
    const outside = container.querySelector('button')!
    act(() => outside.focus()) // ...then focus went elsewhere
    click(more) // the more row loads (a click does not move focus in jsdom)
    expect(names(container)).toEqual(['first', 'loaded_1', 'loaded_2'])
    expect(document.activeElement).toBe(outside)
    // The tab stop is still repaired, to the selected row as before (not to the first loaded row).
    expect(items(container).map((r) => r.tabIndex)).toEqual([-1, -1, 0])
  })
})

describe('HierarchyTree keys', () => {
  it('moves focus with Down, Up, Home and End', () => {
    const { container } = mount(<Navigator />)
    const rows = () => items(container)
    act(() => rows()[0].focus())
    key(document.activeElement as HTMLElement, 'ArrowDown')
    expect(document.activeElement).toBe(rows()[1])
    key(document.activeElement as HTMLElement, 'End')
    expect(document.activeElement).toBe(rows()[4])
    key(document.activeElement as HTMLElement, 'ArrowUp')
    expect(document.activeElement).toBe(rows()[3])
    key(document.activeElement as HTMLElement, 'Home')
    expect(document.activeElement).toBe(rows()[0])
    expect(rows().map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1])
  })

  it('Right opens a closed row (asking the caller), and steps into an open row', () => {
    const onOpen = vi.fn()
    const { container } = mount(<Navigator onOpen={onOpen} />)
    act(() => items(container)[2].focus()) // cls_organism, closed
    key(document.activeElement as HTMLElement, 'ArrowRight')
    expect(onOpen).toHaveBeenCalledWith('cls_organism', true)
    expect(names(container)).toEqual(['life', 'life.linnaean', 'cls_organism', 'ind_e_coli', 'cls_cell', 'climate'])
    expect(document.activeElement).toBe(items(container)[2]) // the row keeps focus
    key(document.activeElement as HTMLElement, 'ArrowRight') // now open: into its first child
    expect(document.activeElement).toBe(items(container)[3])
    expect(document.activeElement!.textContent).toContain('ind_e_coli')
  })

  it('Left closes an open row, and goes to the parent from a closed row or a leaf', () => {
    const onOpen = vi.fn()
    const { container } = mount(<Navigator onOpen={onOpen} />)
    act(() => items(container)[3].focus()) // cls_cell, a leaf
    key(document.activeElement as HTMLElement, 'ArrowLeft')
    expect(document.activeElement).toBe(items(container)[1]) // life.linnaean
    key(document.activeElement as HTMLElement, 'ArrowLeft') // open: closes
    expect(onOpen).toHaveBeenCalledWith('life.linnaean', false)
    expect(names(container)).toEqual(['life', 'life.linnaean', 'climate'])
    key(document.activeElement as HTMLElement, 'ArrowLeft') // closed now: its parent
    expect(document.activeElement).toBe(items(container)[0])
  })

  it('Enter and Space select the focused row, and an arrow key is kept from scrolling the page', () => {
    const onSelect = vi.fn()
    const { container } = mount(<Navigator onSelect={onSelect} />)
    act(() => items(container)[1].focus())
    key(document.activeElement as HTMLElement, 'Enter')
    key(document.activeElement as HTMLElement, ' ')
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(onSelect).toHaveBeenLastCalledWith('life.linnaean')
    expect(items(container)[1].getAttribute('aria-selected')).toBe('true')
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    act(() => {
      document.activeElement!.dispatchEvent(down)
    })
    expect(down.defaultPrevented).toBe(true)
  })

  it('Space on a row without onSelect is kept from scrolling the page', () => {
    const { container } = mount(
      <HierarchyTree aria-label="Plain">
        <HierarchyRow depth={0} kind="class" label="a" />
        <HierarchyRow depth={0} kind="class" label="b" />
      </HierarchyTree>,
    )
    act(() => items(container)[0].focus())
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    act(() => {
      document.activeElement!.dispatchEvent(space)
    })
    expect(space.defaultPrevented).toBe(true)
    // A key the tree has no use for is left to the browser, and the row has not moved.
    const other = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
    act(() => {
      document.activeElement!.dispatchEvent(other)
    })
    expect(other.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(items(container)[0])
  })

  it('leaves keys alone when a modifier is held', () => {
    const { container } = mount(<Navigator />)
    act(() => items(container)[0].focus())
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, cancelable: true })
    act(() => {
      document.activeElement!.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(items(container)[0])
  })
})

describe('HierarchyRow chevron', () => {
  it('toggles the row open and closed without selecting it', () => {
    const onSelect = vi.fn()
    const onExpandedChange = vi.fn()
    const { container } = mount(<HierarchyRow kind="class" domain="life" label="a" expanded={false} onExpandedChange={onExpandedChange} onSelect={onSelect} />)
    click(container.querySelector('.hierarchy-row__chevron')!)
    expect(onExpandedChange).toHaveBeenCalledWith(true)
    expect(onSelect).not.toHaveBeenCalled()
    // Controlled: the caller has not changed the prop, so it still shows closed.
    expect(container.querySelector('.hierarchy-row__chevron--open')).toBeNull()
  })

  it('a click on the row selects and leaves it as it was', () => {
    const onSelect = vi.fn()
    const onExpandedChange = vi.fn()
    const { container } = mount(<HierarchyRow kind="class" domain="life" label="a" defaultExpanded onExpandedChange={onExpandedChange} onSelect={onSelect} />)
    click(container.querySelector('.hierarchy-row__label')!)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onExpandedChange).not.toHaveBeenCalled()
    expect(container.querySelector('.hierarchy-row__chevron--open')).not.toBeNull()
  })

  it('defaultExpanded keeps its own state and reports each change', () => {
    const onExpandedChange = vi.fn()
    const { container } = mount(<HierarchyRow kind="class" domain="life" label="a" defaultExpanded={false} onExpandedChange={onExpandedChange} />)
    const chevron = () => container.querySelector('.hierarchy-row__chevron')!
    click(chevron())
    expect(chevron().className).toContain('hierarchy-row__chevron--open')
    click(chevron())
    expect(chevron().className).not.toContain('hierarchy-row__chevron--open')
    expect(onExpandedChange.mock.calls).toEqual([[true], [false]])
  })

  it('draws no chevron without expanded or defaultExpanded, and none on a "more" row', () => {
    const { container } = mount(
      <>
        <HierarchyRow kind="class" domain="life" label="leaf" />
        <HierarchyRow variant="more" label="+ 44 more" expanded={false} />
      </>,
    )
    expect(container.querySelector('.hierarchy-row__chevron')).toBeNull()
  })
})

describe('HierarchyRow look', () => {
  it('takes any kind: the known four get a class, another kind is drawn as given and without one', () => {
    const { container } = mount(
      <>
        <HierarchyRow kind="individual" domain="life" label="a" />
        <HierarchyRow kind="shape" domain="life" label="b" />
      </>,
    )
    const [a, b] = Array.from(container.querySelectorAll('.hierarchy-row'))
    expect(a.classList.contains('hierarchy-row--individual')).toBe(true)
    expect(b.className).toBe('hierarchy-row')
    expect(b.querySelector('.hierarchy-row__kind')!.textContent).toBe('shape')
  })

  it('tone sets the swatch from the status token and the kind colour from the semantic one', () => {
    const { container } = mount(<HierarchyRow kind="class" domain="life" tone="cyan" label="a" />)
    const row = container.querySelector<HTMLElement>('.hierarchy-row')!
    expect(row.classList.contains('hierarchy-row--toned')).toBe(true)
    expect(row.style.getPropertyValue('--domain-color')).toBe('var(--status-cyan)')
    expect(row.style.getPropertyValue('--tone-fg')).toBe('var(--semantic-cyan-fg)')
  })

  it('variant="more" has no swatch and no kind', () => {
    const { container } = mount(<HierarchyRow variant="more" label="+ 44 more in cls_organism" onSelect={() => {}} />)
    expect(container.querySelector('.hierarchy-row--more')).not.toBeNull()
    expect(container.querySelector('.hierarchy-row__swatch')).toBeNull()
    expect(container.querySelector('.hierarchy-row__kind')).toBeNull()
  })

  it('a "more" row in a tree is an action, so it is a treeitem with no aria-selected', () => {
    const { container } = mount(
      <HierarchyTree>
        <HierarchyRow variant="more" label="+ 44 more" onSelect={() => {}} />
      </HierarchyTree>,
    )
    const row = container.querySelector('[role="treeitem"]')!
    expect(row).not.toBeNull()
    expect(row.hasAttribute('aria-selected')).toBe(false)
  })

  it('on its own a row stays a button with aria-pressed', () => {
    const { container } = mount(<HierarchyRow kind="class" domain="life" label="a" selected onSelect={() => {}} />)
    const row = container.querySelector('.hierarchy-row')!
    expect(row.getAttribute('role')).toBe('button')
    expect(row.getAttribute('aria-pressed')).toBe('true')
    expect(row.hasAttribute('aria-selected')).toBe(false)
    expect(row.getAttribute('tabindex')).toBe('0')
  })
})
