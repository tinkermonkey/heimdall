// @vitest-environment jsdom
// ChatMarkdownContent on a server and then on a hydrating client (#709). The server cannot tell which origin the page
// is on, so a same-origin absolute URL comes out `target="_blank"`; the client's first render has to draw the same
// thing for React to adopt the HTML without a mismatch, and its next render drops the target as #696 decided.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { ChatMarkdownContent } from '../ChatMarkdownContent'
import { unmountAll } from './domHelpers'

const ORIGIN = window.location.origin
const SAME = `${ORIGIN}/notes/a?x=1#top`

const element = (content: string) => h(ChatMarkdownContent, { content })

/** The HTML a server sends: rendered with no `window`, as a server has none. */
function serverHtml(content: string) {
  vi.stubGlobal('window', undefined)
  try {
    return renderToString(element(content))
  } finally {
    vi.unstubAllGlobals()
  }
}

/** Hydrates `html` and reports what React said about it. */
function hydrate(html: string, content: string) {
  const container = document.createElement('div')
  container.innerHTML = html
  document.body.appendChild(container)
  const recoverable: unknown[] = []
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  let root!: ReturnType<typeof hydrateRoot>
  act(() => {
    root = hydrateRoot(container, element(content), { onRecoverableError: (e) => recoverable.push(e) })
  })
  const messages = [...error.mock.calls, ...warn.mock.calls].map((call) => String(call[0]))
  error.mockRestore()
  warn.mockRestore()
  return { container, recoverable, messages, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  unmountAll()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ChatMarkdownContent hydration (#709)', () => {
  it('a same-origin absolute link keeps the server\'s target through hydration and drops it after, with no mismatch', () => {
    const content = `[go](${SAME})`
    const html = serverHtml(content)
    // The server's side of it: external, since it has no page to compare with.
    expect(html).toContain(`href="${SAME}" target="_blank" rel="noopener noreferrer"`)

    const { container, recoverable, messages, unmount } = hydrate(html, content)
    expect(messages.filter((m) => /hydrat|did not match|mismatch/i.test(m))).toEqual([])
    expect(recoverable).toEqual([])
    // Once hydrated the client has decided it as #696 did: same tab, no target, no rel.
    const a = container.querySelector('a')!
    expect(a.getAttribute('href')).toBe(SAME)
    expect(a.hasAttribute('target')).toBe(false)
    expect(a.hasAttribute('rel')).toBe(false)
    unmount()
  })

  it('relative, hash and external links render the same on the server and the client', () => {
    const content = `[rel](/notes/a) [dot](./a) [hash](#fn1) [query](?tab=2) [ext](https://example.com/a) [mail](mailto:a@example.com) [other](//other.example.com/a)`
    const html = serverHtml(content)
    const { container, recoverable, messages, unmount } = hydrate(html, content)
    expect(messages.filter((m) => /hydrat|did not match|mismatch/i.test(m))).toEqual([])
    expect(recoverable).toEqual([])
    const target = (text: string) =>
      Array.from(container.querySelectorAll('a')).find((a) => a.textContent === text)!.getAttribute('target')
    for (const same of ['rel', 'dot', 'hash', 'query']) expect(target(same)).toBeNull()
    for (const external of ['ext', 'mail', 'other']) expect(target(external)).toBe('_blank')
    // And the markup is what the server sent: hydration changed none of it.
    expect(container.innerHTML).toBe(html)
    unmount()
  })

  it('hydrating an external-only document changes none of the HTML', () => {
    const content = '[a](https://example.com) [b](/x)'
    const html = serverHtml(content)
    const { container, unmount } = hydrate(html, content)
    expect(container.innerHTML).toBe(html)
    unmount()
  })
})
