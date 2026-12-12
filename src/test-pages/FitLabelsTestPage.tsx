import { GraphCanvas, type GraphNodeData, type GraphEdgeData } from '../index'

// Two stacked nodes joined by a label far wider than either node: the label, not the nodes, sets
// the horizontal extent of what a fit must frame (#520). The canvas is tall and narrow so the
// width is the binding axis.
const NODES: GraphNodeData[] = [
  { id: 'a', label: 'Alpha', kind: 'C', domainColor: 'life', x: 0, y: 0 },
  { id: 'b', label: 'Beta', kind: 'C', domainColor: 'life', x: 0, y: 260 },
]
const EDGES: GraphEdgeData[] = [
  { id: 'e1', sourceId: 'a', targetId: 'b', label: 'a long relationship label that is wider than either node' },
]

/** Target of tests/graph-fit-labels.spec.ts. `?fitView=1` fits at mount; otherwise the toolbar fits. */
export default function FitLabelsTestPage() {
  const fitView = new URLSearchParams(window.location.search).get('fitView') === '1'
  return (
    <div style={{ width: 320, height: 600 }}>
      <GraphCanvas
        nodes={NODES}
        edges={EDGES}
        layout="manual"
        fitView={fitView}
        edgeLabelMaxWidth={420}
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  )
}
