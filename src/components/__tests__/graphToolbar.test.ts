// The toolbar's view buttons (zoom in, zoom out, fit) are disabled together by `zoomDisabled` (#532).
import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { GraphToolbar, type GraphToolbarControls } from '../GraphToolbar'

const controls = (over: Partial<GraphToolbarControls>): GraphToolbarControls => ({
  zoomBy: () => {},
  zoomToFit: () => {},
  locked: false,
  setLocked: () => {},
  isFullscreen: false,
  toggleFullscreen: () => {},
  ...over,
})

/** Whether the button with this aria-label is rendered disabled. */
const disabled = (html: string, label: string) => {
  const tag = html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0]
  if (!tag) throw new Error(`no button labelled ${label}`)
  return /\bdisabled(=|\s|>)/.test(tag)
}

describe('GraphToolbar view buttons', () => {
  const labels = ['Zoom in', 'Zoom out', 'Zoom to fit']

  it('are enabled when the view is free', () => {
    const html = renderToString(h(GraphToolbar, { controls: controls({}) }))
    for (const label of labels) expect(disabled(html, label)).toBe(false)
  })

  it('are all disabled with zoomDisabled, fit included, and the lock stays usable', () => {
    const html = renderToString(h(GraphToolbar, { controls: controls({ locked: true, zoomDisabled: true }) }))
    for (const label of labels) expect(disabled(html, label)).toBe(true)
    expect(disabled(html, 'Unlock pan and zoom')).toBe(false)
  })

  it('stay enabled when only locked: the lock stops wheel and drag, the buttons still zoom', () => {
    const html = renderToString(h(GraphToolbar, { controls: controls({ locked: true }) }))
    for (const label of labels) expect(disabled(html, label)).toBe(false)
  })
})
