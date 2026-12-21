// ChatMarkdownContent's link target (#696): internal links stay in the tab, external ones open a new one,
// and `linkTarget` (a string or a function of the href) overrides the default.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChatMarkdownContent } from '../ChatMarkdownContent'

const ORIGIN = 'https://app.example.com'

const anchors = (content: string, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(h(ChatMarkdownContent, { content, ...props } as never))

const link = (href: string, props: Record<string, unknown> = {}) => anchors(`[go](${href})`, props)

// A page at app.example.com: `window.location` is all the component reads.
const onPage = () => vi.stubGlobal('window', { location: new URL(`${ORIGIN}/chat/42`) })

afterEach(() => vi.unstubAllGlobals())

describe('ChatMarkdownContent default link target (#696)', () => {
  it('opens a relative path in the same tab: no target, no rel', () => {
    onPage()
    for (const href of ['/notes/a', './a', '../a', 'notes/a', '?tab=2']) {
      expect(link(href)).toContain(`<a href="${href}" class="chat-markdown__link">go</a>`)
    }
  })

  it('opens a hash link in the same tab', () => {
    onPage()
    expect(link('#fn1')).toContain('<a href="#fn1" class="chat-markdown__link">go</a>')
  })

  it('opens a same-origin absolute URL in the same tab', () => {
    onPage()
    expect(link(`${ORIGIN}/notes/a?x=1#top`)).toContain(`<a href="${ORIGIN}/notes/a?x=1#top" class="chat-markdown__link">go</a>`)
  })

  it('opens an external URL in a new tab with rel="noopener noreferrer"', () => {
    onPage()
    expect(link('https://example.com/a')).toContain(
      '<a href="https://example.com/a" target="_blank" rel="noopener noreferrer" class="chat-markdown__link">go</a>'
    )
    // Another origin that only looks like this one: a different port, a different scheme, a suffix host.
    for (const href of [`${ORIGIN}:8443/a`, 'http://app.example.com/a', `${ORIGIN}.evil.test/a`, '//other.example.com/a']) {
      expect(link(href)).toContain(`target="_blank" rel="noopener noreferrer"`)
    }
    expect(link('mailto:a@example.com')).toContain('target="_blank"')
  })

  it('a string linkTarget applies to every link, internal and external', () => {
    onPage()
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
    onPage()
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
    expect(typeof window).toBe('undefined')
    const html = anchors('[in](/notes/a) [hash](#x) [abs](https://app.example.com/a)')
    expect(html).toContain('<a href="/notes/a" class="chat-markdown__link">in</a>')
    expect(html).toContain('<a href="#x" class="chat-markdown__link">hash</a>')
    expect(html).toContain('<a href="https://app.example.com/a" target="_blank" rel="noopener noreferrer"')
  })

  it('does not crash where window has no location', () => {
    vi.stubGlobal('window', {})
    expect(link('https://example.com')).toContain('target="_blank"')
    expect(link('/a')).toContain('<a href="/a" class="chat-markdown__link">go</a>')
  })
})
