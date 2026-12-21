// @vitest-environment jsdom
// ChatMarkdownContent's link target (#696): internal links stay in the tab, external ones open a new one,
// and `linkTarget` (a string or a function of the href) overrides the default. The client cases mount in jsdom
// (the page is `window.location`); the server cases render with no `window`, as a server does (#709).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChatMarkdownContent } from '../ChatMarkdownContent'
import { mount, unmountAll } from './domHelpers'

// The page jsdom stands in for.
const ORIGIN = window.location.origin

/** Rendered on the client: mounted in jsdom, whose `window.location` is the page. */
const anchors = (content: string, props: Record<string, unknown> = {}) =>
  mount(h(ChatMarkdownContent, { content, ...props } as never)).container.innerHTML

/** Rendered on a server: no `window`. */
const serverAnchors = (content: string, props: Record<string, unknown> = {}) => {
  vi.stubGlobal('window', undefined)
  try {
    return renderToStaticMarkup(h(ChatMarkdownContent, { content, ...props } as never))
  } finally {
    vi.unstubAllGlobals()
  }
}

const link = (href: string, props: Record<string, unknown> = {}) => anchors(`[go](${href})`, props)

afterEach(() => {
  unmountAll()
  vi.unstubAllGlobals()
})

describe('ChatMarkdownContent default link target (#696)', () => {
  it('opens a relative path in the same tab: no target, no rel', () => {
    for (const href of ['/notes/a', './a', '../a', 'notes/a', '?tab=2']) {
      expect(link(href)).toContain(`<a href="${href}" class="chat-markdown__link">go</a>`)
    }
  })

  it('opens a hash link in the same tab', () => {
    expect(link('#fn1')).toContain('<a href="#fn1" class="chat-markdown__link">go</a>')
  })

  it('opens a same-origin absolute URL in the same tab', () => {
    expect(link(`${ORIGIN}/notes/a?x=1#top`)).toContain(`<a href="${ORIGIN}/notes/a?x=1#top" class="chat-markdown__link">go</a>`)
  })

  it('opens an external URL in a new tab with rel="noopener noreferrer"', () => {
    expect(link('https://example.com/a')).toContain(
      '<a href="https://example.com/a" target="_blank" rel="noopener noreferrer" class="chat-markdown__link">go</a>'
    )
    // Another origin that only looks like this one: a different port, a different scheme, a different host.
    const { protocol, hostname, port } = window.location
    const other = protocol === 'https:' ? 'http:' : 'https:'
    for (const href of [
      `${protocol}//${hostname}:${Number(port) + 1}/a`,
      `${other}//${hostname}:${port}/a`,
      `${protocol}//${hostname}.evil.test:${port}/a`,
      '//other.example.com/a',
    ]) {
      expect(link(href)).toContain(`target="_blank" rel="noopener noreferrer"`)
    }
    expect(link('mailto:a@example.com')).toContain('target="_blank"')
  })

  it('a string linkTarget applies to every link, internal and external', () => {
    const both = '[in](/notes/a) [out](https://example.com)'
    const blank = anchors(both, { linkTarget: '_blank' })
    expect(blank).toContain('<a href="/notes/a" target="_blank" rel="noopener noreferrer"')
    expect(blank).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer"')
    const self = anchors(both, { linkTarget: '_self' })
    expect(self).toContain('<a href="/notes/a" target="_self" class="chat-markdown__link">in</a>')
    expect(self).toContain('<a href="https://example.com" target="_self" class="chat-markdown__link">out</a>')
    expect(self).not.toContain('noopener')
  })

  it('a function linkTarget chooses per href and replaces the default', () => {
    const seen: Array<string | undefined> = []
    const html = anchors('[in](/notes/a) [out](https://example.com)', {
      linkTarget: (href: string | undefined) => {
        seen.push(href)
        return href?.startsWith('/') ? '_blank' : '_self'
      },
    })
    expect(html).toContain('<a href="/notes/a" target="_blank" rel="noopener noreferrer"')
    expect(html).toContain('<a href="https://example.com" target="_self" class="chat-markdown__link">out</a>')
    expect(seen).toEqual(['/notes/a', 'https://example.com'])
  })

  it('does not crash where there is no window (server rendering): relative stays, absolute counts as external', () => {
    const html = serverAnchors(`[in](/notes/a) [hash](#x) [abs](${ORIGIN}/a)`)
    expect(html).toContain('<a href="/notes/a" class="chat-markdown__link">in</a>')
    expect(html).toContain('<a href="#x" class="chat-markdown__link">hash</a>')
    expect(html).toContain(`<a href="${ORIGIN}/a" target="_blank" rel="noopener noreferrer"`)
  })

  it('does not crash where window has no location', () => {
    vi.stubGlobal('window', {})
    const html = renderToStaticMarkup(h(ChatMarkdownContent, { content: '[a](https://example.com) [b](/a)' } as never))
    expect(html).toContain('<a href="https://example.com" target="_blank"')
    expect(html).toContain('<a href="/a" class="chat-markdown__link">b</a>')
  })
})
