// The centered map's showDropped, uncontrolled (#530): defaultShowDropped decides what it opens on.
import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { CenteredBranchMap } from '../BranchMapCentered'
import type { BranchMapData } from '../../utils/branchMap'

const data: BranchMapData = {
  groups: [{ id: 'g', label: 'G' }],
  stations: [{ id: 's', group: 'g', label: 'Station', kind: 'stop', status: 'planned' }],
  lines: [
    { id: 'live', group: 'g', label: 'Live line', from: null, to: 's', status: 'active', items: [{ kind: 'head', id: 'live#h', label: 'Live line', status: 'active' }] },
    { id: 'dead', group: 'g', label: 'Dead line', from: null, to: null, status: 'dropped', items: [{ kind: 'head', id: 'dead#h', label: 'Dead line', status: 'dropped' }] },
  ],
  now: { id: 'now' },
}
const render = (props: object) => renderToString(h(CenteredBranchMap, { layout: 'centered', data, layoutOptions: { measureText: (t: string) => t.length * 7 }, ...props }))

describe('CenteredBranchMap showDropped, uncontrolled', () => {
  it('draws dropped work by default, with a control to hide it', () => {
    const html = render({})
    expect(html).toContain('Dead line')
    expect(html).toContain('Hide dropped work (1)')
  })
  it('opens without it with defaultShowDropped={false}, and offers it back', () => {
    const html = render({ defaultShowDropped: false })
    expect(html).not.toContain('Dead line')
    expect(html).toContain('Live line')
    expect(html).toContain('Show dropped work (1)')
  })
  it('follows showDropped when controlled', () => {
    expect(render({ showDropped: false, defaultShowDropped: true })).not.toContain('Dead line')
  })
})
