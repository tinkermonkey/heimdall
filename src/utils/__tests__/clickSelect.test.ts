import { describe, it, expect } from 'vitest'
import { nodeClickSelection } from '../layered/clickSelect'

describe('nodeClickSelection', () => {
  it('a click selects the node, replacing any selection', () => {
    expect(nodeClickSelection([], 'a', false)).toEqual(['a'])
    expect(nodeClickSelection(['b', 'c'], 'a', false)).toEqual(['a'])
  })
  it('a click on the only selected node clears; on one of several it keeps just that node', () => {
    expect(nodeClickSelection(['a'], 'a', false)).toEqual([])
    expect(nodeClickSelection(['a', 'b'], 'a', false)).toEqual(['a'])
  })
  it('shift-click adds at the end, or removes a selected node', () => {
    expect(nodeClickSelection(['a'], 'b', true)).toEqual(['a', 'b'])
    expect(nodeClickSelection(['a', 'b'], 'a', true)).toEqual(['b'])
    expect(nodeClickSelection(['a'], 'a', true)).toEqual([])
  })
})
