// @vitest-environment jsdom
// ImageTile (#615). jsdom has no layout or CSS here, so these cover what the markup and the handlers do:
// shortcuts (only with focus), the toolbar's keyboard pattern, aria-keyshortcuts, the broken-image
// fallback, the busy bar and the first-tap select under (hover: none), with matchMedia mocked.
// Looks (the bar's colours, the focus ring) are in tests/image-tile.spec.ts.
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createPortal } from 'react-dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { ImageTile, type ImageTileAction } from '../ImageTile'
import { click, mount, pressKey, unmountAll } from './domHelpers'

const render = mount
afterEach(() => {
  unmountAll()
  vi.restoreAllMocks()
})

function actionsWith(over: Partial<ImageTileAction> = {}) {
  const run = { generate: vi.fn(), view: vi.fn(), similar: vi.fn() }
  const actions: ImageTileAction[] = [
    { id: 'generate', label: 'Generate from this', icon: 'sparkles', onSelect: run.generate, shortcut: 'g', ...over },
    { id: 'view', label: 'View full size', icon: 'eye', onSelect: run.view, shortcut: 'v' },
    { id: 'similar', label: 'Find similar', icon: 'search', onSelect: run.similar, shortcut: 's' },
  ]
  return { actions, run }
}

const tileOf = (container: HTMLElement) => container.querySelector('figure') as HTMLElement
const toolbarOf = (container: HTMLElement) => container.querySelector('[role="toolbar"]') as HTMLElement
const buttonsOf = (container: HTMLElement) => Array.from(toolbarOf(container).querySelectorAll('button'))
const focus = (el: HTMLElement) => act(() => el.focus())

// What matchMedia answers for the (hover: none) query.
function mockHover(hoverNone: boolean) {
  window.matchMedia = ((query: string) =>
    ({
      matches: query === '(hover: none)' ? hoverNone : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia
}

beforeEach(() => mockHover(false))

describe('ImageTile structure', () => {
  it('is a focusable figure named by alt, with an empty-alt image and a toolbar', () => {
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A heron at dawn" actions={actions} caption="heron.example" />)
    const tile = tileOf(container)
    expect(tile.tagName).toBe('FIGURE')
    expect(tile.tabIndex).toBe(0)
    expect(tile.getAttribute('aria-label')).toBe('A heron at dawn')
    expect(tile.querySelector('img')?.getAttribute('alt')).toBe('')
    expect(toolbarOf(container).getAttribute('aria-label')).toBe('Actions for A heron at dawn')
    expect(tile.querySelector('figcaption')?.textContent).toBe('heron.example')
    expect(tile.lastElementChild?.tagName).toBe('FIGCAPTION')
  })

  it('draws no figcaption without a caption', () => {
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={[]} />)
    expect(container.querySelector('figcaption')).toBeNull()
  })

  it('sets aspect-ratio from width and height, and none without both', () => {
    const sized = renderToStaticMarkup(<ImageTile src="/a.jpg" alt="A" width={640} height={480} actions={[]} />)
    expect(sized).toContain('aspect-ratio:640 / 480')
    for (const props of [{}, { width: 640 }, { height: 480 }, { width: null, height: null }]) {
      expect(renderToStaticMarkup(<ImageTile src="/a.jpg" alt="A" actions={[]} {...props} />)).not.toContain('aspect-ratio')
    }
  })

  it('passes srcSet and sizes to the image (sizes only with a srcSet)', () => {
    const html = renderToStaticMarkup(<ImageTile src="/a.jpg" srcSet="/a-320.jpg 320w, /a-640.jpg 640w" sizes="25vw" alt="A" actions={[]} />)
    expect(html).toContain('srcSet="/a-320.jpg 320w, /a-640.jpg 640w"')
    expect(html).toContain('sizes="25vw"')
    expect(renderToStaticMarkup(<ImageTile src="/a.jpg" sizes="25vw" alt="A" actions={[]} />)).not.toContain('sizes=')
  })

  it('draws the first action as a labelled accent button and the rest as secondary icon buttons', () => {
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    const [first, second, third] = buttonsOf(container)
    expect(first.className).toContain('btn--accent')
    expect(first.textContent).toBe('Generate from this')
    expect(first.className).not.toContain('btn--icon')
    for (const b of [second, third]) {
      expect(b.className).toContain('btn--secondary')
      expect(b.className).toContain('btn--icon')
      expect(b.textContent).toBe('')
    }
    expect(second.getAttribute('aria-label')).toBe('View full size')
    expect(third.getAttribute('title')).toBe('Find similar')
  })

  it('compact draws every action as an icon button, the first still accent; an action without an icon stays labelled', () => {
    const { actions } = actionsWith()
    actions.push({ id: 'plain', label: 'Open source', onSelect: () => {} })
    const { container } = render(<ImageTile src="/a.jpg" alt="A" compact actions={actions} />)
    const buttons = buttonsOf(container)
    expect(buttons[0].className).toContain('btn--accent')
    expect(buttons[0].className).toContain('btn--icon')
    expect(buttons[0].getAttribute('aria-label')).toBe('Generate from this')
    expect(buttons[3].className).not.toContain('btn--icon')
    expect(buttons[3].textContent).toBe('Open source')
  })

  it('draws the tag as a dotless Chip, with its icon', () => {
    const { container } = render(
      <ImageTile src="/a.jpg" alt="A" actions={[]} tag={{ label: 'on board', variant: 'emerald', icon: 'check' }} />,
    )
    const chip = container.querySelector('.chip') as HTMLElement
    expect(chip.className).toContain('chip--emerald')
    expect(chip.querySelector('.chip__dot')).toBeNull()
    expect(chip.querySelector('svg')).not.toBeNull()
    expect(chip.textContent).toBe('on board')
  })

  it('forwards the ref to the figure and spreads other attributes onto it', () => {
    const ref = { current: null as HTMLElement | null }
    const { container } = render(<ImageTile ref={ref} src="/a.jpg" alt="A" actions={[]} data-item-key="pick_1" className="mine" />)
    expect(ref.current).toBe(tileOf(container))
    expect(tileOf(container).dataset.itemKey).toBe('pick_1')
    expect(tileOf(container).className).toContain('mine')
  })

  it('draws a badge and a corner control in the image, the corner after the toolbar in the DOM', () => {
    const { container } = render(
      <ImageTile
        src="/a.jpg"
        alt="A"
        actions={[]}
        badge={<span id="star">star</span>}
        corner={
          <button type="button" id="origin">
            origin
          </button>
        }
      />,
    )
    const media = container.querySelector('.image-tile__media') as HTMLElement
    expect(media.querySelector('.image-tile__badge #star')).not.toBeNull()
    const corner = media.querySelector('.image-tile__corner') as HTMLElement
    expect(corner.querySelector('#origin')).not.toBeNull()
    // Not inside the toolbar, so its arrow keys and tab stop are the toolbar's own; after it in tab order.
    expect(toolbarOf(container).contains(corner)).toBe(false)
    expect(toolbarOf(container).compareDocumentPosition(corner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const none = render(<ImageTile src="/a.jpg" alt="A" actions={[]} />)
    expect(none.container.querySelector('.image-tile__badge, .image-tile__corner')).toBeNull()
  })

  it('a click on the corner control, or the corner around it, neither opens nor selects', () => {
    mockHover(true)
    const onOpen = vi.fn()
    const onOrigin = vi.fn()
    const { container } = render(
      <ImageTile
        src="/a.jpg"
        alt="A"
        actions={[]}
        onOpen={onOpen}
        corner={
          <button type="button" id="origin" onClick={onOrigin}>
            origin
          </button>
        }
      />,
    )
    click(container.querySelector('#origin') as HTMLElement)
    click(container.querySelector('.image-tile__corner') as HTMLElement)
    expect(onOrigin).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()
    expect(tileOf(container).className).not.toContain('image-tile--selected')
  })

  it('keepBar adds its modifier', () => {
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={[]} keepBar />)
    expect(tileOf(container).className).toContain('image-tile--keep-bar')
  })
})

describe('ImageTile busy bar', () => {
  it('shows a named, indeterminate 3px progress bar and aria-busy while busy', () => {
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={[]} busy busyLabel="Saving" />)
    const bar = container.querySelector('[role="progressbar"]') as HTMLElement
    expect(bar).not.toBeNull()
    expect(bar.getAttribute('aria-label')).toBe('Saving')
    expect(bar.getAttribute('aria-busy')).toBe('true')
    expect(bar.style.height).toBe('3px')
    expect(bar.className).toContain('progress-bar--cyan')
    expect(tileOf(container).getAttribute('aria-busy')).toBe('true')
  })

  it('defaults the bar label to Working, and draws no bar when idle', () => {
    const busy = render(<ImageTile src="/a.jpg" alt="A" actions={[]} busy />)
    expect(busy.container.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).toBe('Working')
    const idle = render(<ImageTile src="/a.jpg" alt="A" actions={[]} />)
    expect(idle.container.querySelector('[role="progressbar"]')).toBeNull()
    expect(tileOf(idle.container).hasAttribute('aria-busy')).toBe(false)
  })
})

describe('ImageTile broken image', () => {
  const fail = (container: HTMLElement) => act(() => void container.querySelector('img')!.dispatchEvent(new Event('error')))

  it('swaps the image for a fallback block with an icon, at the given ratio, and calls onImageError', () => {
    const onImageError = vi.fn()
    const { container } = render(<ImageTile src="/gone.jpg" alt="A" width={300} height={200} actions={[]} onImageError={onImageError} />)
    expect(container.querySelector('img')).not.toBeNull()
    expect(container.querySelector('.image-tile__broken')).toBeNull()
    fail(container)
    const fallback = container.querySelector('.image-tile__broken') as HTMLElement
    expect(fallback).not.toBeNull()
    expect(fallback.querySelector('svg')).not.toBeNull()
    expect(fallback.style.aspectRatio).toBe('300 / 200')
    expect(container.querySelector('img')).toBeNull()
    expect(onImageError).toHaveBeenCalledTimes(1)
  })

  it('shows the fallback without onImageError, 4:3 when the size is unknown', () => {
    const { container } = render(<ImageTile src="/gone.jpg" alt="A" actions={[]} />)
    fail(container)
    expect((container.querySelector('.image-tile__broken') as HTMLElement).style.aspectRatio).toBe('4 / 3')
  })

  it('tries again when src changes', () => {
    const { container, render: rerender } = render(<ImageTile src="/gone.jpg" alt="A" actions={[]} />)
    fail(container)
    expect(container.querySelector('img')).toBeNull()
    rerender(<ImageTile src="/back.jpg" alt="A" actions={[]} />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/back.jpg')
  })
})

describe('ImageTile shortcuts', () => {
  it('declares them with aria-keyshortcuts on each button and on the tile', () => {
    const { actions } = actionsWith()
    actions.push({ id: 'open', label: 'Open', onSelect: () => {}, shortcut: 'enter' })
    actions.push({ id: 'gap', label: 'Gap', onSelect: () => {}, shortcut: ' ' })
    actions.push({ id: 'off', label: 'Off', onSelect: () => {}, shortcut: 'x', disabled: true })
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    expect(buttonsOf(container).map((b) => b.getAttribute('aria-keyshortcuts'))).toEqual(['G', 'V', 'S', 'Enter', 'Space', 'X'])
    // The tile lists what works: a disabled action's key is left out.
    expect(tileOf(container).getAttribute('aria-keyshortcuts')).toBe('G V S Enter Space')
    const none = render(<ImageTile src="/a.jpg" alt="A" actions={[{ id: 'a', label: 'A', onSelect: () => {} }]} />)
    expect(tileOf(none.container).hasAttribute('aria-keyshortcuts')).toBe(false)
  })

  it('runs an action when its key is pressed on the focused tile, ignoring case', () => {
    const { actions, run } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    const tile = tileOf(container)
    focus(tile)
    pressKey('g', tile)
    pressKey('V', tile)
    expect(run.generate).toHaveBeenCalledTimes(1)
    expect(run.view).toHaveBeenCalledTimes(1)
    expect(run.similar).not.toHaveBeenCalled()
  })

  it('does not run a shortcut when focus is elsewhere', () => {
    const { actions, run } = actionsWith()
    const { container } = render(
      <div>
        <ImageTile src="/a.jpg" alt="A" actions={actions} />
        <button type="button" id="outside">outside</button>
      </div>,
    )
    const outside = container.querySelector('#outside') as HTMLElement
    focus(outside)
    pressKey('g', outside)
    pressKey('g', document.body)
    pressKey('g') // the document, where a page-wide listener would hear it
    expect(run.generate).not.toHaveBeenCalled()
  })

  it('runs a shortcut while a control inside the tile has focus, but leaves Enter and Space to that control', () => {
    const { actions, run } = actionsWith()
    actions.push({ id: 'open', label: 'Open', icon: 'eye', onSelect: vi.fn(), shortcut: 'enter' })
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    const inner = buttonsOf(container)[1]
    focus(inner)
    pressKey('s', inner)
    expect(run.similar).toHaveBeenCalledTimes(1)
    pressKey('Enter', inner)
    expect(actions[3].onSelect).not.toHaveBeenCalled()
    // Enter on the tile itself is the tile's.
    pressKey('Enter', tileOf(container))
    expect(actions[3].onSelect).toHaveBeenCalledTimes(1)
  })

  it('ignores a shortcut typed into a field inside the tile, and any key with Ctrl, Cmd or Alt', () => {
    const { actions, run } = actionsWith()
    const { container } = render(
      <ImageTile src="/a.jpg" alt="A" actions={actions} extra={<input aria-label="Note" />} />,
    )
    const tile = tileOf(container)
    pressKey('g', container.querySelector('input')!)
    pressKey('g', tile, { ctrlKey: true })
    pressKey('g', tile, { metaKey: true })
    pressKey('g', tile, { altKey: true })
    expect(run.generate).not.toHaveBeenCalled()
  })

  it('does not run a disabled action, and prevents the default only for a key it owns', () => {
    const { actions, run } = actionsWith({ disabled: true })
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    const tile = tileOf(container)
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      act(() => void tile.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect(press('g')).toBe(true)
    expect(run.generate).not.toHaveBeenCalled()
    expect(press('q')).toBe(false)
  })

  it('does not run an action again while its key is held down', () => {
    const { actions, run } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    pressKey('g', tileOf(container))
    pressKey('g', tileOf(container), { repeat: true })
    expect(run.generate).toHaveBeenCalledTimes(1)
  })

  it('opens on Enter or Space from the focused tile when no action claims the key', () => {
    const onOpen = vi.fn()
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} onOpen={onOpen} />)
    pressKey('Enter', tileOf(container))
    pressKey(' ', tileOf(container))
    expect(onOpen).toHaveBeenCalledTimes(2)
    // Not from a control inside the tile, and not when an action owns the key.
    pressKey('Enter', buttonsOf(container)[0])
    expect(onOpen).toHaveBeenCalledTimes(2)
    const claimed = render(<ImageTile src="/a.jpg" alt="A" actions={[{ id: 'e', label: 'E', onSelect: () => {}, shortcut: 'enter' }]} onOpen={onOpen} />)
    pressKey('Enter', tileOf(claimed.container))
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('ignores keys, clicks and focus from a menu portalled out of the tile', () => {
    mockHover(true)
    const onOpen = vi.fn()
    const { actions, run } = actionsWith()
    const menuHost = document.createElement('div')
    document.body.appendChild(menuHost)
    const { container } = render(
      <ImageTile
        src="/a.jpg"
        alt="A"
        actions={actions}
        onOpen={onOpen}
        extra={createPortal(
          <button type="button" id="in-menu">
            item
          </button>,
          menuHost,
        )}
      />,
    )
    const item = menuHost.querySelector('#in-menu') as HTMLElement
    focus(buttonsOf(container)[0])
    // Toolbar arrow keys and shortcuts from the portalled item do nothing.
    pressKey('ArrowRight', item)
    pressKey('g', item)
    expect(document.activeElement).toBe(buttonsOf(container)[0])
    expect(run.generate).not.toHaveBeenCalled()
    click(item)
    expect(tileOf(container).className).not.toContain('image-tile--selected')
    expect(onOpen).not.toHaveBeenCalled()
    menuHost.remove()
  })

  it('a tile inside a toolbar, a link or an editable region still selects and takes shortcuts', () => {
    mockHover(true)
    const { actions, run } = actionsWith()
    const { container } = render(
      <div role="toolbar" aria-label="Outer">
        <div contentEditable suppressContentEditableWarning>
          <ImageTile src="/a.jpg" alt="A" actions={actions} />
        </div>
      </div>,
    )
    click(tileOf(container).querySelector('img')!)
    expect(tileOf(container).className).toContain('image-tile--selected')
    pressKey('g', tileOf(container))
    expect(run.generate).toHaveBeenCalledTimes(1)
  })

  it('a button click runs its action', () => {
    const { actions, run } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    click(buttonsOf(container)[1])
    expect(run.view).toHaveBeenCalledTimes(1)
  })
})

describe('ImageTile toolbar keyboard pattern', () => {
  const tabIndexes = (container: HTMLElement) => buttonsOf(container).map((b) => b.tabIndex)

  it('is a horizontal toolbar with one tab stop, the first button', () => {
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    expect(toolbarOf(container).getAttribute('aria-orientation')).toBe('horizontal')
    expect(tabIndexes(container)).toEqual([0, -1, -1])
  })

  it('moves focus and the tab stop with Left, Right, Home and End, stopping at the ends', () => {
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    const buttons = buttonsOf(container)
    focus(buttons[0])
    pressKey('ArrowRight', buttons[0])
    expect(document.activeElement).toBe(buttons[1])
    expect(tabIndexes(container)).toEqual([-1, 0, -1])
    pressKey('ArrowRight', buttons[1])
    pressKey('ArrowRight', buttons[2])
    expect(document.activeElement).toBe(buttons[2])
    pressKey('ArrowLeft', buttons[2])
    expect(document.activeElement).toBe(buttons[1])
    pressKey('Home', buttons[1])
    expect(document.activeElement).toBe(buttons[0])
    pressKey('End', buttons[0])
    expect(document.activeElement).toBe(buttons[2])
    expect(tabIndexes(container)).toEqual([-1, -1, 0])
    pressKey('ArrowLeft', buttons[2])
    pressKey('ArrowLeft', buttons[1])
    pressKey('ArrowLeft', buttons[0])
    expect(document.activeElement).toBe(buttons[0])
  })

  it('remembers the last focused item as the tab stop, also when a button is focused another way', () => {
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    focus(buttonsOf(container)[2])
    expect(tabIndexes(container)).toEqual([-1, -1, 0])
  })

  it('skips a disabled button, and puts extra controls in the roving', () => {
    const { actions } = actionsWith()
    actions[1].disabled = true
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} extra={<button type="button" aria-label="More">m</button>} />)
    const items = Array.from(toolbarOf(container).querySelectorAll<HTMLElement>('button:not(:disabled)'))
    expect(items.map((i) => i.getAttribute('aria-label') ?? i.textContent)).toEqual(['Generate from this', 'Find similar', 'More'])
    focus(items[0])
    pressKey('ArrowRight', items[0])
    expect(document.activeElement).toBe(items[1])
    pressKey('ArrowRight', items[1])
    expect(document.activeElement).toBe(items[2])
    expect(items.map((i) => i.tabIndex)).toEqual([-1, -1, 0])
    // The disabled button is natively unfocusable, so it is no tab stop.
    expect(buttonsOf(container)[1].disabled).toBe(true)
  })

  it('prevents the default for arrow keys it moves with, and leaves other keys alone', () => {
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    const first = buttonsOf(container)[0]
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      act(() => void first.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect(press('ArrowRight')).toBe(true)
    expect(press('ArrowDown')).toBe(false)
    expect(press('Tab')).toBe(false)
  })
})

describe('ImageTile selection and first tap', () => {
  it('under (hover: none) the first tap selects, the second clears, and onOpen is not called', () => {
    mockHover(true)
    const onOpen = vi.fn()
    const onSelectedChange = vi.fn()
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} onOpen={onOpen} onSelectedChange={onSelectedChange} />)
    const tile = tileOf(container)
    click(tile.querySelector('img')!)
    expect(tile.className).toContain('image-tile--selected')
    expect(onSelectedChange).toHaveBeenLastCalledWith(true)
    click(tile.querySelector('img')!)
    expect(tile.className).not.toContain('image-tile--selected')
    expect(onSelectedChange).toHaveBeenLastCalledWith(false)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('a tap on a toolbar button runs it and does not select', () => {
    mockHover(true)
    const { actions, run } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} />)
    click(buttonsOf(container)[0])
    expect(run.generate).toHaveBeenCalledTimes(1)
    expect(tileOf(container).className).not.toContain('image-tile--selected')
  })

  it('where a mouse hovers, a click on the image calls onOpen and does not select; a button click does not open', () => {
    const onOpen = vi.fn()
    const { actions } = actionsWith()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={actions} onOpen={onOpen} />)
    click(container.querySelector('img')!)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(tileOf(container).className).not.toContain('image-tile--selected')
    click(buttonsOf(container)[0])
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('focus leaving the tile clears a selection; focus moving inside it does not', () => {
    mockHover(true)
    const onSelectedChange = vi.fn()
    const { actions } = actionsWith()
    const { container } = render(
      <div>
        <ImageTile src="/a.jpg" alt="A" actions={actions} onSelectedChange={onSelectedChange} />
        <button type="button" id="outside">outside</button>
      </div>,
    )
    const tile = tileOf(container)
    vi.useFakeTimers()
    const settle = () => act(() => void vi.advanceTimersByTime(5))
    focus(tile)
    click(tile.querySelector('img')!)
    expect(tile.className).toContain('image-tile--selected')
    focus(buttonsOf(container)[1])
    settle()
    expect(tile.className).toContain('image-tile--selected')
    focus(container.querySelector('#outside') as HTMLElement)
    settle()
    expect(tile.className).not.toContain('image-tile--selected')
    expect(onSelectedChange).toHaveBeenLastCalledWith(false)
    vi.useRealTimers()
  })

  it('focus in a menu portalled out of the tile counts as inside: the selection stays and the bar is held open', () => {
    mockHover(true)
    vi.useFakeTimers()
    const settle = () => act(() => void vi.advanceTimersByTime(5))
    const { actions } = actionsWith()
    const menuHost = document.createElement('div')
    document.body.appendChild(menuHost)
    const { container } = render(
      <ImageTile
        src="/a.jpg"
        alt="A"
        actions={actions}
        extra={createPortal(
          <button type="button" id="in-menu">
            item
          </button>,
          menuHost,
        )}
      />,
    )
    const tile = tileOf(container)
    focus(tile)
    click(tile.querySelector('img')!)
    focus(menuHost.querySelector('#in-menu') as HTMLElement)
    settle()
    expect(tile.className).toContain('image-tile--selected')
    expect(tile.className).toContain('image-tile--menu-open')
    // Focus returning to a control of the tile ends the hold.
    focus(buttonsOf(container)[0])
    settle()
    expect(tile.className).not.toContain('image-tile--menu-open')
    menuHost.remove()
    vi.useRealTimers()
  })

  it('a selection the host set is not cleared when focus leaves', () => {
    vi.useFakeTimers()
    const onSelectedChange = vi.fn()
    const { container } = render(
      <div>
        <ImageTile src="/a.jpg" alt="A" actions={[]} defaultSelected onSelectedChange={onSelectedChange} />
        <button type="button" id="outside">
          outside
        </button>
      </div>,
    )
    focus(tileOf(container))
    focus(container.querySelector('#outside') as HTMLElement)
    act(() => void vi.advanceTimersByTime(5))
    expect(tileOf(container).className).toContain('image-tile--selected')
    expect(onSelectedChange).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('a touch tap selects even where the primary input can hover; a mouse click opens', () => {
    const onOpen = vi.fn()
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={[]} onOpen={onOpen} />)
    const img = tileOf(container).querySelector('img')!
    const tap = new MouseEvent('click', { bubbles: true, cancelable: true })
    Object.defineProperty(tap, 'pointerType', { value: 'touch' })
    act(() => void img.dispatchEvent(tap))
    expect(tileOf(container).className).toContain('image-tile--selected')
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('selected is controlled: the tile follows the prop and reports taps', () => {
    mockHover(true)
    const seen: boolean[] = []
    function Host() {
      const [selected, setSelected] = useState(true)
      return (
        <ImageTile
          src="/a.jpg"
          alt="A"
          actions={[]}
          selected={selected}
          onSelectedChange={(s) => {
            seen.push(s)
            setSelected(s)
          }}
        />
      )
    }
    const { container } = render(<Host />)
    const tile = tileOf(container)
    expect(tile.className).toContain('image-tile--selected')
    click(tile.querySelector('img')!)
    expect(seen).toEqual([false])
    expect(tile.className).not.toContain('image-tile--selected')
  })

  it('defaultSelected starts selected', () => {
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={[]} defaultSelected />)
    expect(tileOf(container).className).toContain('image-tile--selected')
  })

  it('a click handler that prevents the default stops the tap from selecting', () => {
    mockHover(true)
    const { container } = render(<ImageTile src="/a.jpg" alt="A" actions={[]} onClick={(e) => e.preventDefault()} />)
    click(tileOf(container).querySelector('img')!)
    expect(tileOf(container).className).not.toContain('image-tile--selected')
  })
})
