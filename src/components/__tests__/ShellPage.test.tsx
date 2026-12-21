// ShellPage: `mode` picks the class ShellLayout's canvas reads (#610). Server render, so no window is needed.
import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { ShellPage } from '../ShellPage'
import { ShellLayout } from '../ShellLayout'

const html = (props: Parameters<typeof ShellPage>[0]) => renderToString(h(ShellPage, props, 'page'))

describe('ShellPage', () => {
  it('mode picks the class, and scroll is the default', () => {
    expect(html({})).toBe('<div class="shell-page" data-mode="scroll">page</div>')
    expect(html({ mode: 'scroll' })).toBe('<div class="shell-page" data-mode="scroll">page</div>')
    expect(html({ mode: 'fill' })).toBe('<div class="shell-page shell-page--fill" data-mode="fill">page</div>')
    expect(html({ mode: 'fill', className: 'board', id: 'board' })).toBe(
      '<div class="shell-page shell-page--fill board" data-mode="fill" id="board">page</div>'
    )
    // @ts-expect-error mode is 'scroll' or 'fill'
    html({ mode: 'bleed' })
  })

  it('renders as a direct child of the canvas', () => {
    const out = renderToString(h(ShellLayout, null, h(ShellPage, { mode: 'fill' }, 'page')))
    expect(out).toContain('<main class="shell-layout__canvas"><div class="shell-page shell-page--fill"')
  })
})
