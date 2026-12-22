// Controlled and uncontrolled open on RowMenu, Select and FilterDropdown (#611), and the keyboard
// position of the shared dropdown hook (#692). Rendered with react-test-renderer, as Select.test.tsx
// is: panels render in place (`portal={false}`), and `document` is a bare event target so the
// outside-click and Escape listeners the hook adds can be fired. Escape goes through the shared overlay
// stack, whose one document listener is added on the first open overlay and removed on the last, so each
// test unmounts what it rendered before the next one gets its own `document`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer'
import type React from 'react'
import { RowMenu } from '../RowMenu'
import { Select } from '../Select'
import { FilterDropdown } from '../FilterDropdown'
import { useDropdownMenu } from '../../hooks/useDropdownMenu'
import { useControllableOpen } from '../../hooks/useControllableOpen'

let fakeDocument: EventTarget
let rendered: ReactTestRenderer[] = []

beforeEach(() => {
  fakeDocument = new EventTarget()
  vi.stubGlobal('document', fakeDocument)
})
afterEach(() => {
  act(() => rendered.forEach((r) => r.unmount()))
  rendered = []
  vi.unstubAllGlobals()
})

const render = (el: React.ReactElement, options?: Parameters<typeof create>[1]) => {
  let renderer!: ReactTestRenderer
  act(() => {
    renderer = create(el, options)
  })
  rendered.push(renderer)
  return renderer
}
const press = (key: string) => act(() => void fakeDocument.dispatchEvent(Object.assign(new Event('keydown'), { key })))
const clickOutside = () => act(() => void fakeDocument.dispatchEvent(new Event('mousedown')))

interface Adapter {
  name: string
  element: (props: Record<string, unknown>) => React.ReactElement
  trigger: (root: ReactTestInstance) => ReactTestInstance
  /** The element a user picks that closes the menu. */
  pick: (root: ReactTestInstance) => ReactTestInstance
}

const hasClass = (n: ReactTestInstance, cls: string) => n.type === 'button' && n.props.className === cls
const adapters: Adapter[] = [
  {
    name: 'RowMenu',
    element: (props) => (
      <RowMenu
        portal={false}
        actions={[{ id: 'edit', label: 'Edit' }, { id: 'remove', label: 'Remove' }]}
        onAction={() => {}}
        {...props}
      />
    ),
    trigger: (root) => root.find((n) => n.props['data-testid'] === 'row-menu-trigger'),
    pick: (root) => root.findAll((n) => n.type === 'button' && n.props.role === 'menuitem')[0],
  },
  {
    name: 'Select',
    element: (props) => (
      <Select portal={false} {...props}>
        <Select.Item value="a">Alpha</Select.Item>
        <Select.Item value="b">Beta</Select.Item>
      </Select>
    ),
    trigger: (root) => root.find((n) => hasClass(n, 'select__trigger')),
    pick: (root) => root.findAll((n) => n.type === 'button' && n.props.role === 'option')[1],
  },
  {
    name: 'FilterDropdown',
    element: (props) => (
      <FilterDropdown mode="radio" portal={false} {...props}>
        <FilterDropdown.Trigger label="Env" summary="any" />
        <FilterDropdown.Panel>
          <FilterDropdown.Radio value="a" label="Alpha" />
          <FilterDropdown.Radio value="b" label="Beta" />
        </FilterDropdown.Panel>
      </FilterDropdown>
    ),
    trigger: (root) => root.find((n) => hasClass(n, 'filter-dropdown__trigger')),
    pick: (root) => root.findAll((n) => n.type === 'button' && n.props.role === 'radio')[1],
  },
]

describe.each(adapters)('$name open state', (a) => {
  const expanded = (r: ReactTestRenderer) => a.trigger(r.root).props['aria-expanded'] as boolean

  describe('uncontrolled', () => {
    it('starts closed, and opens and closes from its trigger, reporting each change once', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ onOpenChange }))
      expect(expanded(r)).toBe(false)
      act(() => a.trigger(r.root).props.onClick())
      expect(expanded(r)).toBe(true)
      expect(onOpenChange.mock.calls).toEqual([[true]])
      act(() => a.trigger(r.root).props.onClick())
      expect(expanded(r)).toBe(false)
      expect(onOpenChange.mock.calls).toEqual([[true], [false]])
    })

    it('starts open with defaultOpen, without reporting it', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ defaultOpen: true, onOpenChange }))
      expect(expanded(r)).toBe(true)
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('closes on Escape and reports it', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ defaultOpen: true, onOpenChange }))
      press('Escape')
      expect(expanded(r)).toBe(false)
      expect(onOpenChange.mock.calls).toEqual([[false]])
    })

    it('closes on an outside click and reports it', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ defaultOpen: true, onOpenChange }))
      clickOutside()
      expect(expanded(r)).toBe(false)
      expect(onOpenChange.mock.calls).toEqual([[false]])
    })

    it('closes on a pick and reports it once', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ defaultOpen: true, onOpenChange }))
      act(() => a.pick(r.root).props.onClick())
      expect(expanded(r)).toBe(false)
      expect(onOpenChange.mock.calls).toEqual([[false]])
    })

    it('ignores Escape and outside clicks while closed', () => {
      const onOpenChange = vi.fn()
      render(a.element({ onOpenChange }))
      press('Escape')
      clickOutside()
      expect(onOpenChange).not.toHaveBeenCalled()
    })
  })

  describe('controlled', () => {
    it('follows open, in either direction, without reporting what the caller set', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ open: false, onOpenChange }))
      expect(expanded(r)).toBe(false)
      act(() => r.update(a.element({ open: true, onOpenChange })))
      expect(expanded(r)).toBe(true)
      act(() => r.update(a.element({ open: false, onOpenChange })))
      expect(expanded(r)).toBe(false)
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('reports a trigger click and waits for open to change', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ open: false, onOpenChange }))
      act(() => a.trigger(r.root).props.onClick())
      expect(onOpenChange.mock.calls).toEqual([[true]])
      expect(expanded(r)).toBe(false)
      act(() => r.update(a.element({ open: true, onOpenChange })))
      expect(expanded(r)).toBe(true)
      act(() => a.trigger(r.root).props.onClick())
      expect(onOpenChange.mock.calls).toEqual([[true], [false]])
      expect(expanded(r)).toBe(true)
    })

    it('reports Escape and an outside click, and stays open until the caller closes it', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ open: true, onOpenChange }))
      press('Escape')
      clickOutside()
      expect(onOpenChange.mock.calls).toEqual([[false], [false]])
      expect(expanded(r)).toBe(true)
    })

    it('reports a pick as a close, and stays open until the caller closes it', () => {
      const onOpenChange = vi.fn()
      const r = render(a.element({ open: true, onOpenChange }))
      act(() => a.pick(r.root).props.onClick())
      expect(onOpenChange.mock.calls).toEqual([[false]])
      expect(expanded(r)).toBe(true)
    })

    it('lets the caller refuse a change by leaving open as it was', () => {
      const r = render(a.element({ open: true, onOpenChange: () => {} }))
      act(() => a.trigger(r.root).props.onClick())
      expect(expanded(r)).toBe(true)
    })

    it('works with no onOpenChange', () => {
      const r = render(a.element({ open: true }))
      press('Escape')
      expect(expanded(r)).toBe(true)
    })
  })
})

describe('RowMenu', () => {
  it('passes the action on before it closes', () => {
    const calls: string[] = []
    const r = render(
      <RowMenu
        portal={false}
        defaultOpen
        actions={[{ id: 'edit', label: 'Edit' }]}
        onAction={(id) => calls.push(`action:${id}`)}
        onOpenChange={(o) => calls.push(`open:${o}`)}
      />,
    )
    act(() => r.root.findAll((n) => n.props.role === 'menuitem')[0].props.onClick())
    expect(calls).toEqual(['action:edit', 'open:false'])
  })

  it('keeps open, defaultOpen and onOpenChange off the root element', () => {
    const r = render(
      <RowMenu portal={false} open={false} defaultOpen onOpenChange={() => {}} actions={[]} onAction={() => {}} />,
    )
    const root = r.root.find((n) => n.props['data-testid'] === 'row-menu' && n.type === 'div')
    expect(root.props.open).toBeUndefined()
    expect(root.props.onOpenChange).toBeUndefined()
    expect(root.props.defaultOpen).toBeUndefined()
  })
})

describe('Select', () => {
  const select = (props: Record<string, unknown>) => (
    <Select portal={false} {...props}>
      <Select.Item value="a">Alpha</Select.Item>
      <Select.Item value="b">Beta</Select.Item>
    </Select>
  )
  const trigger = (r: ReactTestRenderer) => r.root.find((n) => hasClass(n, 'select__trigger'))

  it('stays open after a pick in multi mode and reports no close', () => {
    const onOpenChange = vi.fn()
    const r = render(
      <Select portal={false} multiple defaultOpen onOpenChange={onOpenChange}>
        <Select.CheckboxItem value="a">Alpha</Select.CheckboxItem>
      </Select>,
    )
    act(() => r.root.find((n) => n.props.role === 'option').props.onClick())
    expect(trigger(r).props['aria-expanded']).toBe(true)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('does not open from its trigger while disabled', () => {
    const onOpenChange = vi.fn()
    const r = render(select({ disabled: true, onOpenChange }))
    act(() => trigger(r).props.onClick())
    expect(trigger(r).props['aria-expanded']).toBe(false)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('stays closed while disabled, whatever open and defaultOpen say', () => {
    expect(trigger(render(select({ disabled: true, open: true }))).props['aria-expanded']).toBe(false)
    expect(trigger(render(select({ disabled: true, defaultOpen: true }))).props['aria-expanded']).toBe(false)
  })

  it('keeps the chosen value when a controlled panel is told to stay open', () => {
    const onChange = vi.fn()
    const r = render(select({ open: true, onChange, onOpenChange: () => {} }))
    act(() => r.root.findAll((n) => n.props.role === 'option')[1].props.onClick())
    expect(onChange).toHaveBeenCalledWith('b')
  })
})

describe('FilterDropdown', () => {
  const trigger = (r: ReactTestRenderer) => r.root.find((n) => hasClass(n, 'filter-dropdown__trigger'))

  it('stays open after a pick in checkbox mode and reports no close', () => {
    const onOpenChange = vi.fn()
    const r = render(
      <FilterDropdown portal={false} defaultOpen onOpenChange={onOpenChange}>
        <FilterDropdown.Trigger label="Env" summary="any" />
        <FilterDropdown.Panel>
          <FilterDropdown.Checkbox value="a" label="Alpha" />
        </FilterDropdown.Panel>
      </FilterDropdown>,
    )
    act(() => r.root.find((n) => n.props.role === 'option').props.onClick())
    expect(trigger(r).props['aria-expanded']).toBe(true)
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})

describe('useControllableOpen', () => {
  function Probe(props: Parameters<typeof useControllableOpen>[0] & { sink: { setOpen?: (n: boolean) => void; open?: boolean } }) {
    const { sink, ...options } = props
    const [open, setOpen] = useControllableOpen(options)
    sink.open = open
    sink.setOpen = setOpen
    return null
  }

  it('hands back one setOpen across renders, so effects that depend on it do not re-run', () => {
    const sink: { setOpen?: (n: boolean) => void } = {}
    const seen = new Set<unknown>()
    const r = render(<Probe sink={sink} />)
    seen.add(sink.setOpen)
    act(() => r.update(<Probe sink={sink} onOpenChange={() => {}} />))
    seen.add(sink.setOpen)
    act(() => sink.setOpen!(true))
    seen.add(sink.setOpen)
    expect(seen.size).toBe(1)
  })

  it('reports a request twice in one event only once', () => {
    const sink: { setOpen?: (n: boolean) => void; open?: boolean } = {}
    const onOpenChange = vi.fn()
    render(<Probe sink={sink} defaultOpen onOpenChange={onOpenChange} />)
    act(() => {
      sink.setOpen!(false)
      sink.setOpen!(false)
    })
    expect(onOpenChange.mock.calls).toEqual([[false]])
    expect(sink.open).toBe(false)
  })

  it('calls the latest onOpenChange', () => {
    const sink: { setOpen?: (n: boolean) => void } = {}
    const first = vi.fn()
    const second = vi.fn()
    const r = render(<Probe sink={sink} onOpenChange={first} />)
    act(() => r.update(<Probe sink={sink} onOpenChange={second} />))
    act(() => sink.setOpen!(true))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith(true)
  })

  it('switches to following open when it becomes defined', () => {
    const sink: { setOpen?: (n: boolean) => void; open?: boolean } = {}
    const r = render(<Probe sink={sink} defaultOpen />)
    expect(sink.open).toBe(true)
    act(() => r.update(<Probe sink={sink} open={false} />))
    expect(sink.open).toBe(false)
  })
})

// #692: the arrow keys move on from the row that has focus. focusedValue is state, set in an effect
// after the panel opens, so it can still be null when a key arrives; reading it alone made Arrow Down
// from the first row land on the first row again.
describe('useDropdownMenu keyboard position', () => {
  type Item = { getAttribute: (name: string) => string | null; hasAttribute: (name: string) => boolean }
  const item = (value: string): Item => ({
    getAttribute: (name) => (name === 'data-dropdown-item' ? value : null),
    hasAttribute: (name) => name === 'data-dropdown-item',
  })

  function setup(initiallyListed: string[], laterListed: string[]) {
    let listed = initiallyListed
    let keydown: ((e: unknown) => void) | undefined
    const panel = {
      querySelectorAll: () => listed.map(item),
      querySelector: () => null,
      addEventListener: (_t: string, fn: (e: unknown) => void) => {
        keydown = fn
      },
      removeEventListener: () => {},
      contains: () => false,
    }
    const trigger = { addEventListener: () => {}, removeEventListener: () => {}, contains: () => false, focus: () => {} }
    const sink: { focusedValue?: string | null } = {}
    function Probe() {
      const { focusedValue } = useDropdownMenu({
        triggerRef: { current: trigger as unknown as HTMLElement },
        panelRef: { current: panel as unknown as HTMLElement },
        isOpen: true,
        onClose: () => {},
      })
      sink.focusedValue = focusedValue
      return null
    }
    render(<Probe />)
    listed = laterListed
    const press = (key: string, target: unknown) => {
      const e = { key, target, shiftKey: false, preventDefault: vi.fn() }
      act(() => keydown!(e))
    }
    return { sink, press }
  }

  it('moves to the next row from the focused row while focusedValue is still null', () => {
    // Nothing was listed when the panel opened, so no row was tracked; by the key press, three are.
    const { sink, press } = setup([], ['life', 'physics', 'chemistry'])
    expect(sink.focusedValue).toBeNull()
    press('ArrowDown', item('life'))
    expect(sink.focusedValue).toBe('physics')
  })

  it('moves back from the focused row, and wraps', () => {
    const { sink, press } = setup([], ['life', 'physics', 'chemistry'])
    press('ArrowUp', item('life'))
    expect(sink.focusedValue).toBe('chemistry')
    press('ArrowDown', item('chemistry'))
    expect(sink.focusedValue).toBe('life')
  })

  it('goes by the focused row, not by a stale tracked one', () => {
    const { sink, press } = setup(['life', 'physics', 'chemistry'], ['life', 'physics', 'chemistry'])
    expect(sink.focusedValue).toBe('life')
    press('ArrowDown', item('physics'))
    expect(sink.focusedValue).toBe('chemistry')
  })

  it('still lands on the first row from the trigger, with nothing focused', () => {
    const { sink, press } = setup([], ['life', 'physics'])
    press('ArrowDown', { getAttribute: () => null, hasAttribute: () => false })
    expect(sink.focusedValue).toBe('life')
  })
})
