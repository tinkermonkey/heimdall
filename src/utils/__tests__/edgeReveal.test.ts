import { describe, it, expect } from 'vitest'
import { pageRouteReveal, type EdgeRevealContext } from '../edgeReveal'
import { buildStructuralForest } from '../graphHierarchy'
import type { GraphEdge } from '../../components/GraphCanvas'

const edge = (id: string, sourceId: string, targetId: string): GraphEdge => ({ id, sourceId, targetId })
// page1 has a view (view1) and a child page (subpage1, with its own view view2).
const forest = buildStructuralForest(
  ['page1', 'view1', 'subpage1', 'view2'],
  [
    { source: 'page1', target: 'view1', structural: true },
    { source: 'page1', target: 'subpage1', structural: true },
    { source: 'subpage1', target: 'view2', structural: true },
  ],
)
const edges: GraphEdge[] = [
  edge('r_page1', 'page1', 'x'),
  edge('r_view1', 'view1', 'x'),
  edge('r_subpage1', 'subpage1', 'x'),
  edge('r_view2', 'x', 'view2'),
  edge('other', 'page1', 'view1'),
]
const reveal = pageRouteReveal({
  isPageNode: (id) => id.includes('page'),
  isRoute: (e) => e.id.startsWith('r_'),
})
const ids = (focus: Partial<EdgeRevealContext>) =>
  [...reveal({ edges, nodes: [], forest, ...focus })].sort()

describe('pageRouteReveal', () => {
  it('reveals nothing without a focus', () => {
    expect(ids({})).toEqual([])
  })

  it('a view shows only its own routes', () => {
    expect(ids({ hoveredNodeId: 'view1' })).toEqual(['r_view1'])
  })

  it('an expanded page shows only its own routes', () => {
    expect(ids({ hoveredNodeId: 'page1', collapsedNodeIds: new Set() })).toEqual(['r_page1'])
  })

  it('a collapsed page adds its child views\' routes, not its sub-pages\' or their views\'', () => {
    expect(ids({ hoveredNodeId: 'page1', collapsedNodeIds: new Set(['page1']) })).toEqual(['r_page1', 'r_view1'])
  })

  it('a selected node reveals as a hovered one does, and both together add up', () => {
    expect(ids({ selectedNodeId: 'page1', collapsedNodeIds: new Set(['page1']) })).toEqual(['r_page1', 'r_view1'])
    expect(ids({ hoveredNodeId: 'view2', selectedNodeId: 'subpage1' })).toEqual(['r_subpage1', 'r_view2'])
  })

  it('never reveals an edge that is not a route', () => {
    expect(ids({ hoveredNodeId: 'view1' })).not.toContain('other')
  })
})
