import { useRef, useState } from 'react'
import { GraphCanvas, type GraphEdge, type GraphGroupsHandle, type GraphNodeData } from '../components/GraphCanvas'

// layout="compound" with the group strips in a roving-focus scheme: one Tab stop (groupTabStopId),
// ArrowDown / ArrowUp move between the groups in reading order through onGroupKeyDown and
// groupsRef.focusGroup, Enter or Space selects. The caption reports what the callbacks saw.
const NODES: GraphNodeData[] = [
  { id: 'platform', label: 'platform' },
  { id: 'web', label: 'web tier', parentId: 'platform' },
  { id: 'ui', label: 'ui', parentId: 'web' },
  { id: 'data', label: 'data tier', parentId: 'platform' },
  { id: 'db', label: 'db', parentId: 'data' },
]
const EDGES: GraphEdge[] = [{ id: 'e1', sourceId: 'ui', targetId: 'db', label: 'reads' }]
const GROUPS = ['platform', 'web', 'data']

export default function CompoundGroupKeyboardTestPage() {
  const [selected, setSelected] = useState<string | undefined>()
  const [tabStop, setTabStop] = useState<string>(GROUPS[0])
  const [focused, setFocused] = useState<string | null>(null)
  const groups = useRef<GraphGroupsHandle>(null)
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '8px 12px', fontSize: 12 }}>
        selected: <span data-testid="group-selected">{selected ?? ''}</span> · focused: <span data-testid="group-focused">{focused ?? ''}</span>
      </div>
      <GraphCanvas
        data-testid="group-canvas"
        layout="compound"
        nodes={NODES}
        edges={EDGES}
        fitView
        selectedNodeId={selected}
        onNodeSelect={setSelected}
        groupTabStopId={tabStop}
        groupsRef={groups}
        onGroupFocus={(id) => {
          setFocused(id)
          if (id) setTabStop(id)
        }}
        onGroupKeyDown={(id, e) => {
          const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
          if (!step) return
          e.preventDefault()
          const next = GROUPS[GROUPS.indexOf(id) + step]
          if (next) groups.current?.focusGroup(next)
        }}
        style={{ flex: 1, minHeight: 0 }}
      />
    </div>
  )
}
