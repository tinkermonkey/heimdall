import { useState } from 'react'
import { GraphCanvas, type GraphEdge, type GraphNodeData } from '../components/GraphCanvas'
import { GraphNodeCard } from '../components/GraphNodeCard'

// Cards of very different heights in a compound layout: the measured size feeds the layout, so
// they must neither overlap nor spill out of their group.
const DETAIL: Record<string, { subtitle?: string; body?: string }> = {
  web: { subtitle: 'Container: React', body: 'Single-page application that renders the catalogue and the checkout, and talks to the API over HTTPS with a session cookie.' },
  api: { subtitle: 'Container: Node', body: 'Validates requests, applies pricing rules, and writes orders. Every write is also appended to the audit log before the response is returned to the caller, so a failed audit write fails the request.' },
  db: { subtitle: 'Database' },
  mail: { subtitle: 'External system', body: 'Sends order confirmations.' },
  shopper: {},
}
const NODES: GraphNodeData[] = [
  { id: 'shopper', label: 'Shopper' },
  { id: 'shop', label: 'Shop' },
  { id: 'web', label: 'Web application', parentId: 'shop' },
  { id: 'api', label: 'API application with a long name that has to wrap', parentId: 'shop' },
  { id: 'db', label: 'Orders database', parentId: 'shop' },
  { id: 'mail', label: 'Mail service' },
]
const EDGES: GraphEdge[] = [
  { id: 'e1', sourceId: 'shopper', targetId: 'web' },
  { id: 'e2', sourceId: 'web', targetId: 'api' },
  { id: 'e3', sourceId: 'api', targetId: 'db' },
  { id: 'e4', sourceId: 'api', targetId: 'mail' },
]

export default function GraphNodeCardTestPage() {
  const [selected, setSelected] = useState<string | null>(null)
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div data-testid="card-selected" style={{ padding: '8px 12px', fontSize: 12 }}>
        selected: {selected ?? 'none'}
      </div>
      <GraphCanvas
        data-testid="card-canvas"
        layout="compound"
        nodes={NODES}
        edges={EDGES}
        fitView
        selectedNodeId={selected ?? undefined}
        renderNode={(node, isSelected, _hierarchy, props) => (
          <GraphNodeCard
            data-testid={`card-${node.id}`}
            title={node.label}
            subtitle={DETAIL[node.id]?.subtitle}
            body={DETAIL[node.id]?.body}
            selected={isSelected}
            onSelect={() => {
              setSelected(node.id)
              props?.onSelect?.(node.id)
            }}
          />
        )}
        style={{ flex: 1, minHeight: 0 }}
      />
    </div>
  )
}
