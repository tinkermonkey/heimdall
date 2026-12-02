import GraphInspector from '../components/GraphInspector'
import GraphEdgeInspector from '../components/GraphEdgeInspector'

// GraphInspector and GraphEdgeInspector with nothing selected, in a narrow side panel, with an
// empty-state sentence long enough to wrap: the text is padded off the panel edge and centred (#465).
export default function InspectorEmptyStateTestPage() {
  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh', display: 'flex', gap: 24 }}>
      <div style={{ width: 320, height: 240, display: 'flex' }}>
        <GraphInspector
          data-testid="graph-inspector-empty"
          node={null}
          emptyStateText="Select the UDM, a network or a client to see its traffic and connections."
          style={{ flex: 1 }}
        />
      </div>
      <div style={{ width: 320, height: 240, display: 'flex' }}>
        <GraphEdgeInspector
          data-testid="graph-edge-inspector-empty"
          edge={null}
          emptyStateText="Select a link to see what it carries between its two ends."
          style={{ flex: 1 }}
        />
      </div>
    </div>
  )
}
