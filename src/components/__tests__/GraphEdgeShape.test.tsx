import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { GraphEdgeShape } from '../GraphEdgeShape'

const svg = (el: React.ReactElement) => renderToStaticMarkup(<svg>{el}</svg>)

describe('GraphEdgeShape band head (#546)', () => {
  it('draws its own arrowhead marker by default', () => {
    const html = svg(<GraphEdgeShape id="e" d="M 0 0 L 10 0" mid={{ x: 5, y: 0 }} variant="default" />)
    expect(html).toContain('marker-end="url(#arrow-e)"')
    expect(html).not.toContain('graph-edge__band-head')
  })

  it('draws the shared band head in place of its marker', () => {
    const html = svg(
      <GraphEdgeShape id="e" d="M 0 0 L 10 0" mid={{ x: 5, y: 0 }} variant="default" bandHead={[{ x: 10, y: 0 }, { x: 2, y: -6 }, { x: 2, y: 6 }]} />,
    )
    expect(html).not.toContain('marker-end')
    expect(html).toContain('class="graph-edge__band-head" d="M 10 0 L 2 -6 L 2 6 Z"')
  })
})
