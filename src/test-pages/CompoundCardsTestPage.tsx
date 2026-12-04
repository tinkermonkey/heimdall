import { useState } from 'react'
import { GraphCanvas, type GraphEdge, type GraphNodeData } from '../components/GraphCanvas'
import { GraphNodeCard } from '../components/GraphNodeCard'

// A C4-style system: four levels of compound nesting (enterprise > shop > backend > services),
// every leaf a titled card with a wrapped body, every edge label long enough to wrap. The three
// pieces of Heimdall 0.19.0 meet here: compound layout, GraphNodeCard, and edgeLabelMaxWidth.
interface CardInfo {
  subtitle?: string
  body?: string
}
const CARDS: Record<string, CardInfo> = {
  shopper: { subtitle: 'Person', body: 'Browses the catalogue and places orders.' },
  web: { subtitle: 'Container: React', body: 'Single-page application that renders the catalogue and the checkout.' },
  mobile: { subtitle: 'Container: Swift', body: 'Native app with the same checkout, plus push notifications for order updates.' },
  api: { subtitle: 'Component: Node', body: 'Validates requests, applies pricing rules and writes orders. Every write is also appended to the audit log.' },
  worker: { subtitle: 'Component: Node', body: 'Sends confirmations and retries failed payments.' },
  db: { subtitle: 'Database', body: 'Orders, customers and the catalogue.' },
  payments: { subtitle: 'External system', body: 'Takes card payments and reports settlement.' },
  mail: { subtitle: 'External system' },
}
const NODES: GraphNodeData[] = [
  { id: 'shopper', label: 'Shopper' },
  { id: 'enterprise', label: 'Enterprise' },
  { id: 'shop', label: 'Shop system', parentId: 'enterprise' },
  { id: 'frontend', label: 'Frontend', parentId: 'shop' },
  { id: 'web', label: 'Web application', parentId: 'frontend' },
  { id: 'mobile', label: 'Mobile app', parentId: 'frontend' },
  { id: 'backend', label: 'Backend', parentId: 'shop' },
  { id: 'services', label: 'Services', parentId: 'backend' },
  { id: 'api', label: 'Order API', parentId: 'services' },
  { id: 'worker', label: 'Order worker', parentId: 'services' },
  { id: 'db', label: 'Orders database', parentId: 'backend' },
  { id: 'payments', label: 'Payment provider', parentId: 'enterprise' },
  { id: 'mail', label: 'Mail service' },
]
const EDGES: GraphEdge[] = [
  { id: 'e1', sourceId: 'shopper', targetId: 'web', label: 'Browses the catalogue and checks out using' },
  { id: 'e2', sourceId: 'shopper', targetId: 'mobile', label: 'Orders on the go with' },
  { id: 'e3', sourceId: 'web', targetId: 'api', label: 'Makes requests to, over HTTPS and JSON' },
  { id: 'e4', sourceId: 'mobile', targetId: 'api', label: 'Makes requests to, over HTTPS and JSON' },
  { id: 'e5', sourceId: 'api', targetId: 'db', label: 'Reads from and writes to' },
  { id: 'e6', sourceId: 'api', targetId: 'worker', label: 'Queues confirmation jobs for' },
  { id: 'e7', sourceId: 'worker', targetId: 'payments', label: 'Charges the shopper through' },
  { id: 'e8', sourceId: 'worker', targetId: 'mail', label: 'Sends confirmation emails using' },
]

export default function CompoundCardsTestPage() {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <GraphCanvas
        data-testid="compound-cards-canvas"
        layout="compound"
        nodes={NODES}
        edges={EDGES}
        fitView
        edgeLabelMaxWidth={130}
        collapsedNodeIds={collapsed}
        onToggleCollapse={(id) =>
          setCollapsed((prev) => {
            const next = new Set(prev)
            if (!next.delete(id)) next.add(id)
            return next
          })
        }
        renderNode={(node, selected, _hierarchy, props) => (
          <GraphNodeCard
            data-testid={`card-${node.id}`}
            title={node.label}
            subtitle={CARDS[node.id]?.subtitle ?? (_hierarchy?.hasChildren ? 'Group' : undefined)}
            body={CARDS[node.id]?.body}
            width={190}
            selected={selected}
            onSelect={props?.onSelect ? () => props.onSelect?.(node.id) : undefined}
          />
        )}
        style={{ flex: 1, minHeight: 0 }}
      />
    </div>
  )
}
