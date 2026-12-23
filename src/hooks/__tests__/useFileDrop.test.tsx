// @vitest-environment jsdom
// useFileDrop (#616): drags counted so children don't end them, only file drags reacting, accept / maxBytes /
// multiple and why a file was turned away, paste skipped in text fields, `enabled`, element mode and cleanup.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h, createRef, type RefObject } from 'react'
import { act } from 'react'
import { mount, unmountAll } from '../../components/__tests__/domHelpers'
import { useFileDrop, type UseFileDropOptions } from '../useFileDrop'

afterEach(() => {
  unmountAll()
  document.body.replaceChildren()
})

const png = (name = 'a.png', bytes = 10) => new File(['x'.repeat(bytes)], name, { type: 'image/png' })
const txt = (name = 'a.txt') => new File(['hello'], name, { type: 'text/plain' })

/** Dispatches a drag event that carries `types` (and `files`) on `node`; returns the event. */
function drag(node: EventTarget, type: string, { types = ['Files'], files = [] as File[] } = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const dataTransfer = { types, files, dropEffect: 'none' }
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  act(() => {
    node.dispatchEvent(event)
  })
  return event as Event & { dataTransfer: typeof dataTransfer }
}

function paste(node: EventTarget, files: File[]) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files, types: files.length ? ['Files'] : ['text/plain'] } })
  act(() => {
    node.dispatchEvent(event)
  })
  return event
}

function setup(options: Partial<UseFileDropOptions> = {}) {
  const onFiles = vi.fn()
  const onRejected = vi.fn()
  const seen = { dragging: false }
  const Probe = (props: Partial<UseFileDropOptions>) => {
    seen.dragging = useFileDrop({ onFiles, onRejected, ...props }).dragging
    return h('div', { id: 'host' }, h('input', { id: 'text', type: 'text' }), h('input', { id: 'check', type: 'checkbox' }))
  }
  const mounted = mount(h(Probe, options))
  return { onFiles, onRejected, seen, mounted, Probe }
}

describe('useFileDrop: drags', () => {
  it('counts enters and leaves, so crossing between children does not end the drag', () => {
    const { seen } = setup()
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.append(a, b)
    drag(a, 'dragenter')
    expect(seen.dragging).toBe(true)
    drag(b, 'dragenter') // the browser enters the next element before it leaves the last
    drag(a, 'dragleave')
    expect(seen.dragging).toBe(true)
    drag(b, 'dragleave')
    expect(seen.dragging).toBe(false)
  })

  it('never goes below zero when a leave arrives without its enter', () => {
    const { seen } = setup()
    drag(document.body, 'dragleave')
    drag(document.body, 'dragenter')
    expect(seen.dragging).toBe(true)
    drag(document.body, 'dragleave')
    expect(seen.dragging).toBe(false)
  })

  it('ignores a drag that carries no files: text, a link, a tile inside the page', () => {
    const { seen, onFiles } = setup()
    for (const types of [['text/plain'], ['text/uri-list', 'text/html'], []]) {
      const enter = drag(document.body, 'dragenter', { types })
      const over = drag(document.body, 'dragover', { types })
      expect(seen.dragging).toBe(false)
      expect(enter.defaultPrevented).toBe(false)
      expect(over.defaultPrevented).toBe(false)
      expect(drag(document.body, 'drop', { types }).defaultPrevented).toBe(false)
    }
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('lets a file drag drop: dragover is cancelled with a copy effect, so the browser does not open the file', () => {
    setup()
    const over = drag(document.body, 'dragover')
    expect(over.defaultPrevented).toBe(true)
    expect(over.dataTransfer.dropEffect).toBe('copy')
  })

  it('a drop hands the files over, ends the drag even with enters still counted, and is cancelled', () => {
    const { seen, onFiles, onRejected } = setup()
    drag(document.body, 'dragenter')
    drag(document.body, 'dragenter')
    const f = png()
    const drop = drag(document.body, 'drop', { files: [f] })
    expect(drop.defaultPrevented).toBe(true)
    expect(seen.dragging).toBe(false)
    expect(onFiles).toHaveBeenCalledOnce()
    expect(onFiles).toHaveBeenCalledWith([f])
    expect(onRejected).not.toHaveBeenCalled()
    // The next drag starts from zero.
    drag(document.body, 'dragenter')
    drag(document.body, 'dragleave')
    expect(seen.dragging).toBe(false)
  })

  it('a drop with no files calls nothing', () => {
    const { onFiles, onRejected } = setup()
    drag(document.body, 'drop', { files: [] })
    expect(onFiles).not.toHaveBeenCalled()
    expect(onRejected).not.toHaveBeenCalled()
  })
})

describe('useFileDrop: drags that something else stops or starts', () => {
  it('ends the drag on a drop even when a handler further in stops it from bubbling', () => {
    const { seen, onFiles } = setup()
    const area = document.createElement('div')
    area.addEventListener('drop', (e) => {
      e.preventDefault()
      e.stopPropagation()
    })
    document.body.append(area)
    drag(area, 'dragenter')
    expect(seen.dragging).toBe(true)
    drag(area, 'drop', { files: [png()] })
    expect(seen.dragging).toBe(false)
    expect(onFiles).not.toHaveBeenCalled() // the nearer handler took it
  })

  it('keeps the count when a handler further in stops a leave from bubbling', () => {
    const { seen } = setup()
    const area = document.createElement('div')
    area.addEventListener('dragleave', (e) => e.stopPropagation())
    document.body.append(area)
    drag(area, 'dragenter')
    drag(area, 'dragleave')
    expect(seen.dragging).toBe(false)
  })

  it('ignores a drag that began in the page, such as an image carried as a file, until it ends', () => {
    const { seen, onFiles } = setup()
    const img = document.createElement('img')
    document.body.append(img)
    drag(img, 'dragstart', { types: ['Files'] })
    drag(img, 'dragenter', { files: [png()] })
    expect(seen.dragging).toBe(false)
    const drop = drag(img, 'drop', { files: [png()] })
    expect(drop.defaultPrevented).toBe(false)
    expect(onFiles).not.toHaveBeenCalled()
    drag(img, 'dragend')
    drag(img, 'dragenter', { files: [png()] }) // the next drag, from the desktop
    expect(seen.dragging).toBe(true)
  })
})

describe('useFileDrop: accept, maxBytes and multiple', () => {
  it('turns away a file of another type as `type`, and calls onFiles only for the rest', () => {
    const { onFiles, onRejected } = setup({ accept: 'image/*', multiple: true })
    const ok = png()
    const bad = txt()
    drag(document.body, 'drop', { files: [ok, bad] })
    expect(onFiles).toHaveBeenCalledWith([ok])
    expect(onRejected).toHaveBeenCalledWith([{ file: bad, reason: 'type' }])
  })

  it('turns away a file over maxBytes as `size`', () => {
    const { onFiles, onRejected } = setup({ maxBytes: 100, multiple: true })
    const small = png('s.png', 100)
    const big = png('b.png', 101)
    drag(document.body, 'drop', { files: [small, big] })
    expect(onFiles).toHaveBeenCalledWith([small])
    expect(onRejected).toHaveBeenCalledWith([{ file: big, reason: 'size' }])
  })

  it('takes one file when multiple is off and turns the rest away as `too-many`', () => {
    const { onFiles, onRejected } = setup()
    const first = png('1.png')
    const second = png('2.png')
    drag(document.body, 'drop', { files: [first, second] })
    expect(onFiles).toHaveBeenCalledWith([first])
    expect(onRejected).toHaveBeenCalledWith([{ file: second, reason: 'too-many' }])
  })

  it('takes every file when multiple is on', () => {
    const { onFiles, onRejected } = setup({ multiple: true })
    const files = [png('1.png'), png('2.png'), png('3.png')]
    drag(document.body, 'drop', { files })
    expect(onFiles).toHaveBeenCalledWith(files)
    expect(onRejected).not.toHaveBeenCalled()
  })

  it('calls onRejected alone when nothing passed, and does not need an onRejected', () => {
    const { onFiles, onRejected } = setup({ accept: '.pdf' })
    const bad = png()
    drag(document.body, 'drop', { files: [bad] })
    expect(onFiles).not.toHaveBeenCalled()
    expect(onRejected).toHaveBeenCalledWith([{ file: bad, reason: 'type' }])
    // Without a callback the rejection is simply dropped.
    unmountAll()
    const onFiles2 = vi.fn()
    mount(h(() => (useFileDrop({ onFiles: onFiles2, accept: '.pdf' }), null)))
    expect(() => drag(document.body, 'drop', { files: [bad] })).not.toThrow()
  })

  it('reads the latest options and callbacks without listening again', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const first = vi.fn()
    const second = vi.fn()
    const Probe = ({ cb, accept }: { cb: (f: File[]) => void; accept: string }) => {
      useFileDrop({ onFiles: cb, accept })
      return null
    }
    const mounted = mount(h(Probe, { cb: first, accept: 'image/*' }))
    const drops = () => add.mock.calls.filter(([type, , capture]) => type === 'drop' && capture !== true).length
    expect(drops()).toBe(1)
    mounted.render(h(Probe, { cb: second, accept: '.txt' }))
    expect(drops()).toBe(1)
    const t = txt()
    drag(document.body, 'drop', { files: [t] })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith([t])
    add.mockRestore()
  })
})

describe('useFileDrop: paste', () => {
  it('hands over pasted files and cancels the paste', () => {
    const { onFiles } = setup()
    const f = png('clip.png')
    const event = paste(document.body, [f])
    expect(onFiles).toHaveBeenCalledWith([f])
    expect(event.defaultPrevented).toBe(true)
  })

  it('checks a pasted file against accept, maxBytes and multiple like a dropped one', () => {
    const { onFiles, onRejected } = setup({ accept: 'image/*', maxBytes: 50 })
    const ok = png('a.png')
    const big = png('b.png', 60)
    const bad = txt()
    paste(document.body, [bad, big, ok])
    expect(onFiles).toHaveBeenCalledWith([ok])
    expect(onRejected).toHaveBeenCalledWith([
      { file: bad, reason: 'type' },
      { file: big, reason: 'size' },
    ])
  })

  it('leaves a paste with no files alone, so text still pastes', () => {
    const { onFiles } = setup()
    const event = paste(document.body, [])
    expect(onFiles).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('ignores a paste while a text input, a textarea or an editable element has focus', () => {
    const { onFiles } = setup()
    const textarea = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    editable.tabIndex = 0
    const inner = document.createElement('span')
    editable.append(inner)
    document.body.append(textarea, editable)
    const input = document.getElementById('text') as HTMLInputElement
    for (const field of [input, textarea, editable]) {
      field.focus()
      expect(document.activeElement).toBe(field)
      const event = paste(field, [png()])
      expect(event.defaultPrevented).toBe(false)
    }
    // A paste aimed at a child of the editable element counts as in it.
    editable.focus()
    paste(inner, [png()])
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('takes a paste while focus is on a control that holds no text', () => {
    const { onFiles } = setup()
    const check = document.getElementById('check') as HTMLInputElement
    check.focus()
    paste(check, [png()])
    expect(onFiles).toHaveBeenCalledOnce()
  })

  it('ignores a paste with focus in a text field even when the event is aimed at the page', () => {
    const { onFiles } = setup()
    ;(document.getElementById('text') as HTMLInputElement).focus()
    paste(document.body, [png()])
    expect(onFiles).not.toHaveBeenCalled()
  })
})

describe('useFileDrop: enabled', () => {
  it('listens for nothing while enabled is false', () => {
    const { seen, onFiles } = setup({ enabled: false })
    const enter = drag(document.body, 'dragenter')
    expect(seen.dragging).toBe(false)
    expect(enter.defaultPrevented).toBe(false)
    expect(drag(document.body, 'drop', { files: [png()] }).defaultPrevented).toBe(false)
    expect(paste(document.body, [png()]).defaultPrevented).toBe(false)
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('turning it off ends a drag in progress, and turning it on listens again', () => {
    const { seen, onFiles, mounted, Probe } = setup()
    drag(document.body, 'dragenter')
    expect(seen.dragging).toBe(true)
    mounted.render(h(Probe, { enabled: false }))
    expect(seen.dragging).toBe(false)
    drag(document.body, 'drop', { files: [png()] })
    expect(onFiles).not.toHaveBeenCalled()
    mounted.render(h(Probe, { enabled: true }))
    drag(document.body, 'drop', { files: [png()] })
    expect(onFiles).toHaveBeenCalledOnce()
  })
})

describe('useFileDrop: element mode', () => {
  function setupElement() {
    const onFiles = vi.fn()
    const seen = { dragging: false }
    const ref = createRef<HTMLDivElement>()
    const Probe = ({ refObj }: { refObj: RefObject<HTMLElement | null> }) => {
      seen.dragging = useFileDrop({ onFiles, target: refObj }).dragging
      return h('div', null, h('div', { id: 'zone', ref, tabIndex: 0 }, h('span', { id: 'child' })), h('div', { id: 'outside' }))
    }
    mount(h(Probe, { refObj: ref }))
    return { onFiles, seen, ref, Probe }
  }

  it('reacts to a drag over the element and its children, counting enters across them', () => {
    const { seen, onFiles } = setupElement()
    const zone = document.getElementById('zone')!
    const child = document.getElementById('child')!
    drag(zone, 'dragenter')
    drag(child, 'dragenter')
    drag(zone, 'dragleave')
    expect(seen.dragging).toBe(true)
    drag(child, 'dragleave')
    expect(seen.dragging).toBe(false)
    const f = png()
    drag(child, 'drop', { files: [f] })
    expect(onFiles).toHaveBeenCalledWith([f])
  })

  it('ignores a drag, a drop and a paste outside the element', () => {
    const { seen, onFiles } = setupElement()
    const outside = document.getElementById('outside')!
    expect(drag(outside, 'dragenter').defaultPrevented).toBe(false)
    expect(seen.dragging).toBe(false)
    drag(outside, 'drop', { files: [png()] })
    paste(outside, [png()])
    paste(document.body, [png()])
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('takes a paste while focus is inside the element', () => {
    const { onFiles } = setupElement()
    const zone = document.getElementById('zone')!
    zone.focus()
    const f = png()
    paste(zone, [f])
    expect(onFiles).toHaveBeenCalledWith([f])
  })

  it('does not fall back to the window when the ref holds no element', () => {
    const onFiles = vi.fn()
    const empty = createRef<HTMLElement>()
    mount(h(() => (useFileDrop({ onFiles, target: empty }), null)))
    drag(document.body, 'drop', { files: [png()] })
    paste(document.body, [png()])
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('an element zone takes the drop, and a window zone on the same page does not take it again', () => {
    const inner = vi.fn()
    const outer = vi.fn()
    const seen = { outer: false }
    const ref = createRef<HTMLDivElement>()
    const Page = () => {
      useFileDrop({ onFiles: inner, target: ref })
      seen.outer = useFileDrop({ onFiles: outer }).dragging
      return h('div', { id: 'zone', ref })
    }
    mount(h(Page))
    const zone = document.getElementById('zone')!
    drag(zone, 'dragenter')
    expect(seen.outer).toBe(true)
    drag(zone, 'drop', { files: [png()] })
    expect(inner).toHaveBeenCalledOnce()
    expect(outer).not.toHaveBeenCalled()
    expect(seen.outer).toBe(false) // the window zone's overlay still ends
    // A drop elsewhere on the page goes to the window zone.
    drag(document.body, 'drop', { files: [png()] })
    expect(outer).toHaveBeenCalledOnce()
  })
})

describe('useFileDrop: cleanup', () => {
  it('removes every listener it added when it unmounts, and later events do nothing', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const { onFiles, mounted } = setup()
    const pairs = (spy: typeof add) =>
      spy.mock.calls
        .filter(([type]) => ['dragstart', 'dragend', 'dragenter', 'dragover', 'dragleave', 'drop', 'paste'].includes(type as string))
        .map(([type, , capture]) => `${type}:${capture === true}`)
        .sort()
    const added = pairs(add)
    expect(added).toContain('paste:false')
    expect(added).toContain('dragenter:true')
    mounted.unmount()
    expect(pairs(remove)).toEqual(added)
    const enter = drag(document.body, 'dragenter')
    drag(document.body, 'drop', { files: [png()] })
    paste(document.body, [png()])
    expect(enter.defaultPrevented).toBe(false)
    expect(onFiles).not.toHaveBeenCalled()
    add.mockRestore()
    remove.mockRestore()
  })

  it('removes the element listeners from the element', () => {
    const onFiles = vi.fn()
    const ref = createRef<HTMLDivElement>()
    const Probe = () => {
      useFileDrop({ onFiles, target: ref })
      return h('div', { id: 'zone', ref })
    }
    mount(h(Probe))
    const zone = ref.current!
    const remove = vi.spyOn(zone, 'removeEventListener')
    unmountAll()
    expect(remove.mock.calls.map(([type]) => type)).toEqual(expect.arrayContaining(['dragenter', 'dragleave', 'dragover', 'drop', 'paste']))
    drag(zone, 'drop', { files: [png()] })
    expect(onFiles).not.toHaveBeenCalled()
  })
})
