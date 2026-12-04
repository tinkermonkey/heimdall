import { useState } from 'react'
import { GraphCanvas, type GraphEdge, type GraphGroupRect, type GraphNodeData } from '../components/GraphCanvas'

// A three-level compound graph with edges across the boundaries: a platform holds a web tier
// (which holds a UI and an API) and a data tier; a user and a mail service sit outside.
const NODES: GraphNodeData[] = [
  { id: 'user', label: 'user' },
  { id: 'platform', label: 'platform' },
  { id: 'web', label: 'web tier', parentId: 'platform' },
  { id: 'ui', label: 'ui', parentId: 'web' },
  { id: 'api', label: 'api', parentId: 'web' },
  { id: 'data', label: 'data tier', parentId: 'platform' },
  { id: 'db', label: 'db', parentId: 'data' },
  { id: 'cache', label: 'cache', parentId: 'data' },
  { id: 'mail', label: 'mail' },
]
const EDGES: GraphEdge[] = [
  { id: 'e1', sourceId: 'user', targetId: 'ui', label: 'uses' },
  { id: 'e2', sourceId: 'ui', targetId: 'api', label: 'calls' },
  { id: 'e3', sourceId: 'api', targetId: 'db', label: 'reads' },
  { id: 'e4', sourceId: 'api', targetId: 'cache' },
  { id: 'e5', sourceId: 'api', targetId: 'mail', label: 'sends' },
]

export default function CompoundLayoutTestPage() {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [rects, setRects] = useState<ReadonlyMap<string, GraphGroupRect>>(new Map())
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div data-testid="compound-caption" style={{ padding: '8px 12px', fontSize: 12 }}>
        layout=&quot;compound&quot; · groups reported: <span data-testid="compound-group-ids">{[...rects.keys()].sort().join(',')}</span>
      </div>
      <GraphCanvas
        data-testid="compound-canvas"
        layout="compound"
        nodes={NODES}
        edges={EDGES}
        fitView
        collapsedNodeIds={collapsed}
        onToggleCollapse={(id) => setCollapsed((prev) => {
          const next = new Set(prev)
          if (!next.delete(id)) next.add(id)
          return next
        })}
        onGroupRects={setRects}
        style={{ flex: 1, minHeight: 0 }}
      />
    </div>
  )
}
