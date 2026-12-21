// Slots, alignment and icons (#666, #667, #669, #673, #677): the new props, server rendered so no window is needed.
// The types are checked by `tsc --noEmit`: a line that must not compile carries @ts-expect-error.
import { describe, expect, it } from 'vitest'
import { createElement as h, Fragment, type Ref } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Popover, type PopoverAlign } from '../Popover'
import { Drawer, type DrawerProps } from '../Drawer'
import { ChatComposer, type ChatComposerProps } from '../ChatComposer'
import { ChatMarkdownContent } from '../ChatMarkdownContent'
import { ICONS, Icon, type IconName } from '../Icon'

const popover = (align?: PopoverAlign, placement: 'top' | 'bottom' | 'left' | 'right' = 'bottom') =>
  renderToStaticMarkup(
    h(Popover, {
      open: true,
      onOpenChange: () => {},
      placement,
      align,
      children: h(
        Fragment,
        null,
        h(Popover.Trigger, null, h('button', null, 'trigger')),
        h(Popover.Panel, { 'aria-label': 'p', children: 'panel' })
      ),
    })
  )

describe('Popover align (#666)', () => {
  it('draws today\'s markup by default and for center', () => {
    for (const html of [popover(), popover('center')]) {
      expect(html).toContain('class="popover-panel popover-panel--bottom"')
      expect(html).not.toContain('align')
    }
  })

  it('adds an alignment class for start and end, on every placement', () => {
    expect(popover('start')).toContain('class="popover-panel popover-panel--bottom popover-panel--align-start"')
    expect(popover('end')).toContain('class="popover-panel popover-panel--bottom popover-panel--align-end"')
    expect(popover('end', 'top')).toContain('popover-panel--top popover-panel--align-end')
    expect(popover('start', 'right')).toContain('popover-panel--right popover-panel--align-start')
  })

  it('rejects an unknown alignment at compile time', () => {
    // @ts-expect-error 'middle' is not a PopoverAlign
    const bad: PopoverAlign = 'middle'
    expect(bad).toBe('middle')
  })
})

const drawer = (props: Partial<DrawerProps> = {}) =>
  renderToStaticMarkup(h(Drawer, { isOpen: true, onClose: () => {}, children: h('p', null, 'body'), ...props }))

describe('Drawer slots (#667)', () => {
  it('keeps today\'s markup with a string title and nothing else', () => {
    const html = drawer({ title: 'Details' })
    expect(html).toContain('<h2 id=')
    expect(html).toContain('class="drawer__title">Details</h2>')
    expect(html).toContain('aria-label="Close drawer"')
    expect(html).not.toContain('drawer__header-action')
    expect(html).not.toContain('drawer__footer')
    expect(html).toMatch(/aria-labelledby=":[^"]+"/)
  })

  it('takes a node as the title and names the dialog by it', () => {
    const html = drawer({ title: h('span', { className: 'node' }, 'Edit ', h('b', null, 'cls_1')) })
    const id = /<h2 id="([^"]+)" class="drawer__title">/.exec(html)?.[1]
    expect(id).toBeTruthy()
    expect(html).toContain(`aria-labelledby="${id}"`)
    expect(html).toContain('<span class="node">Edit <b>cls_1</b></span></h2>')
  })

  it('renders header actions before the close button, and a footer after the body', () => {
    const html = drawer({ title: 'T', headerAction: h('button', null, 'Revert'), footer: h('button', null, 'Save') })
    expect(html.indexOf('drawer__title')).toBeLessThan(html.indexOf('drawer__header-action'))
    expect(html.indexOf('drawer__header-action')).toBeLessThan(html.indexOf('drawer__close'))
    expect(html.indexOf('drawer__body')).toBeLessThan(html.indexOf('drawer__footer'))
    expect(html).toContain('<div class="drawer__footer"><button>Save</button></div>')
  })

  it('hideClose leaves out the close button, and the header too when nothing else is in it', () => {
    expect(drawer({ title: 'T', hideClose: true })).not.toContain('drawer__close')
    expect(drawer({ title: 'T', hideClose: true })).toContain('drawer__header')
    const bare = drawer({ hideClose: true })
    expect(bare).not.toContain('drawer__header')
    expect(bare).not.toContain('aria-labelledby')
    expect(drawer({ hideClose: true, headerAction: h('i', null, 'a') })).toContain('drawer__header--no-title')
  })

  it('draws no title or label for an empty one', () => {
    for (const title of [undefined, null, false, '']) {
      const html = drawer({ title: title as DrawerProps['title'] })
      expect(html).not.toContain('drawer__title')
      expect(html).not.toContain('aria-labelledby')
    }
  })
})

const composer = (props: Partial<ChatComposerProps> = {}) =>
  renderToStaticMarkup(h(ChatComposer, { value: '', onChange: () => {}, onSubmit: () => {}, ...props }))

describe('ChatComposer attachments (#669)', () => {
  it('shows the attach button and file input by default', () => {
    for (const html of [composer(), composer({ allowAttachments: true })]) {
      expect(html).toContain('chat-composer__attach-button')
      expect(html).toContain('type="file"')
    }
  })

  it('allowAttachments={false} draws neither, and still draws the send button', () => {
    const html = composer({ allowAttachments: false })
    expect(html).not.toContain('chat-composer__attach-button')
    expect(html).not.toContain('type="file"')
    expect(html).not.toContain('Attach files')
    expect(html).toContain('send')
  })

  it('takes an inputRef, as an object or a function, on the textarea', () => {
    // A server render runs no refs; the type accepts both, and the page test focuses through one.
    const objectRef: Ref<HTMLTextAreaElement> = { current: null }
    const fnRef: Ref<HTMLTextAreaElement> = () => {}
    expect(composer({ inputRef: objectRef })).toContain('<textarea')
    expect(composer({ inputRef: fnRef })).toContain('<textarea')
  })
})

const markdown = (props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    h(ChatMarkdownContent, { content: '[in](/notes/a) and [out](https://example.com)', ...props } as never)
  )

describe('ChatMarkdownContent links and attributes (#677)', () => {
  it('opens every link in a new tab by default, as before', () => {
    const html = markdown()
    expect(html).toContain('<a href="/notes/a" target="_blank" rel="noopener noreferrer" class="chat-markdown__link">in</a>')
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer" class="chat-markdown__link">out</a>')
  })

  it('linkTarget="_self" keeps every link in the page, with no rel', () => {
    const html = markdown({ linkTarget: '_self' })
    expect(html).toContain('<a href="/notes/a" target="_self" class="chat-markdown__link">in</a>')
    expect(html).toContain('<a href="https://example.com" target="_self" class="chat-markdown__link">out</a>')
    expect(html).not.toContain('noopener')
  })

  it('linkTarget as a function chooses per href', () => {
    const html = markdown({ linkTarget: (href: string | undefined) => (href?.startsWith('/') ? '_self' : '_blank') })
    expect(html).toContain('<a href="/notes/a" target="_self"')
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer"')
  })

  it('forwards attributes to the root and merges className', () => {
    const html = markdown({ id: 'note', 'data-testid': 'note-body', 'aria-label': 'Note', className: 'mine', isStreaming: true })
    expect(html).toMatch(/^<div id="note" data-testid="note-body" aria-label="Note" class="chat-markdown chat-markdown--streaming mine" aria-busy="true">/)
  })

  it('draws no extra attributes for the default root', () => {
    expect(markdown()).toMatch(/^<div class="chat-markdown">/)
  })
})

const NEW_ICONS = [
  'externalLink', 'arrowUpRight', 'checkCircle', 'alertCircle', 'crosshair', 'globe', 'network',
  'gitMerge', 'cpu', 'mapPin', 'grid', 'pin', 'bookmark', 'wand',
] as const satisfies readonly IconName[]

describe('Icon glyphs apps import from other libraries (#673)', () => {
  it('has all fourteen in the map, each with a path', () => {
    for (const name of NEW_ICONS) {
      expect(typeof ICONS[name]).toBe('string')
      expect(ICONS[name].length).toBeGreaterThan(10)
    }
  })

  it('draws each as one outlined path in the 24px box', () => {
    for (const name of NEW_ICONS) {
      const html = renderToStaticMarkup(h(Icon, { name }))
      expect(html).toContain('viewBox="0 0 24 24"')
      expect(html).toContain('stroke-width="1.75"')
      expect(html).toContain('fill="none"')
      expect(html.match(/<path /g)).toHaveLength(1)
    }
  })

  it('gives no two names the same glyph', () => {
    const seen = new Map<string, string>()
    for (const [name, path] of Object.entries(ICONS)) {
      if (name === 'ellipsis' || name === 'moreHorizontal') continue // the same three dots, two names, from before
      const other = seen.get(path)
      expect(other, `${name} repeats ${other}`).toBeUndefined()
      seen.set(path, name)
    }
  })
})
