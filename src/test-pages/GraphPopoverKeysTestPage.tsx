import { GraphCanvas, type GraphEdge, type GraphNodeData } from '../components/GraphCanvas'

// Regression page for tinkermonkey/heimdall#768: a node popover holds a text field. The keys typed into it
// (the arrows, + and -) belong to the field; the canvas must not pan or zoom for them.
const NODES: GraphNodeData[] = [
  { id: 'cell', label: 'Cell', x: 120, y: 120 },
  { id: 'organ', label: 'Organ', x: 420, y: 120 },
]

const EDGES: GraphEdge[] = [{ id: 'cell-organ', sourceId: 'cell', targetId: 'organ' }]

export default function GraphPopoverKeysTestPage() {
  return (
    <div style={{ padding: 24 }}>
      <GraphCanvas
        data-testid="popover-keys-canvas"
        nodes={NODES}
        edges={EDGES}
        nodePopover={(node) => (
          <label style={{ display: 'block', padding: 12 }}>
            Rename {node.label}
            <input data-testid="popover-keys-field" type="text" defaultValue="" />
          </label>
        )}
        style={{ height: 480 }}
      />
    </div>
  )
}
