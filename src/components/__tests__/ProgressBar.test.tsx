// ProgressBar (#659): an indeterminate state with no value attributes (ARIA asks for none when the value
// is unknown), aria-busy, and a sliding fill that stands still under prefers-reduced-motion.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProgressBar } from '../ProgressBar'

describe('ProgressBar', () => {
  it('a determinate bar reports its clamped value', () => {
    const html = renderToStaticMarkup(<ProgressBar percent={140} label="Disk" />)
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="100"')
    expect(html).toContain('aria-valuemin="0"')
    expect(html).toContain('aria-valuemax="100"')
    expect(html).toContain('style="width:100%"')
    expect(html).not.toContain('aria-busy')
    expect(html).not.toContain('progress-bar--indeterminate')
    expect(renderToStaticMarkup(<ProgressBar percent={NaN} />)).toContain('aria-valuenow="0"')
  })

  it('an indeterminate bar has no value attributes, is busy and is named by its label', () => {
    const html = renderToStaticMarkup(<ProgressBar indeterminate color="cyan" label="Applying" />)
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('aria-label="Applying"')
    expect(html).toContain('progress-bar--indeterminate')
    expect(html).toContain('progress-bar--cyan')
    for (const attr of ['aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-valuetext']) {
      expect(html).not.toContain(attr)
    }
    // The fill is sized by the stylesheet, not by a percentage.
    expect(html).toContain('<div class="progress-bar__fill"></div>')
  })

  it('every colour and the height, label and class names carry over to the indeterminate bar', () => {
    for (const color of ['emerald', 'amber', 'rose', 'cyan', 'neutral', 'violet'] as const) {
      expect(renderToStaticMarkup(<ProgressBar indeterminate color={color} />)).toContain(`progress-bar--${color}`)
    }
    const html = renderToStaticMarkup(<ProgressBar indeterminate height={10} className="mine" label="Working" showLabel />)
    expect(html).toContain('height:10px')
    expect(html).toContain('progress-bar--indeterminate mine')
    expect(html).toContain('<div class="progress-bar__label" aria-hidden="true">Working</div>')
  })

  it('percent is required unless indeterminate, and not allowed with it', () => {
    // @ts-expect-error percent or indeterminate is needed
    const none = <ProgressBar />
    // @ts-expect-error an indeterminate bar has no percent
    const both = <ProgressBar indeterminate percent={40} />
    expect(none).toBeTruthy()
    expect(both).toBeTruthy()
  })

  it('the stylesheet slides the fill and holds it still under prefers-reduced-motion', () => {
    const css = readFileSync(new URL('../ProgressBar.css', import.meta.url), 'utf8')
    expect(css).toMatch(/\.progress-bar--indeterminate \.progress-bar__fill\s*{[^}]*animation: progress-bar-slide/)
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reduced).toMatch(/\.progress-bar--indeterminate \.progress-bar__fill\s*{[^}]*animation: none/)
  })
})
