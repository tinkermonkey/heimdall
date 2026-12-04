import { useState } from 'react'
import { Sidebar, type SidebarSection } from '../components/Sidebar'

// A data-heavy tree on Sidebar (#485): per-row test ids, data attributes, titles and accessible
// names; status rows; parents that select as well as toggle; a section with no title.
const sections: SidebarSection[] = [
  {
    items: [
      {
        id: 'architecture',
        label: 'Architecture',
        icon: 'component',
        count: 4,
        selectable: true,
        attributes: { 'data-testid': 'nav-section-architecture' },
        children: [
          { id: 'c4-context', label: 'Context', attributes: { 'data-testid': 'nav-c4-context' } },
          {
            id: 'c4-containers',
            label: 'Containers',
            count: 3,
            selectable: true,
            title: 'Containers, 3 parts',
            ariaLabel: 'Containers, 3 parts',
            attributes: { 'data-testid': 'nav-c4-containers', 'data-parts': 3 },
            children: [
              { id: 'c4-api', label: 'Api', attributes: { 'data-testid': 'nav-c4-api' } },
              {
                id: 'c4-status',
                kind: 'status',
                label: 'Loading…',
                attributes: { 'data-testid': 'nav-architecture-status', 'data-load-state': 'loading' },
              },
            ],
          },
        ],
      },
      {
        id: 'changesets',
        label: 'Changesets',
        icon: 'clock',
        children: [
          {
            id: 'cs-plan',
            label: 'my-plan',
            count: 7,
            title: 'my-plan · Feature',
            ariaLabel: 'my-plan · Feature',
            attributes: { 'data-testid': 'nav-changeset-plan', 'data-purpose': 'feature', 'data-recorded': false },
          },
          { id: 'cs-status', kind: 'status', label: 'could not load changesets' },
        ],
      },
    ],
  },
  {
    title: 'Titled section',
    items: [{ id: 'settings', label: 'Settings', icon: 'settings' }],
  },
]

export default function SidebarPassthroughTestPage() {
  const [selected, setSelected] = useState<string[]>([])
  const [expanded, setExpanded] = useState<string[]>(['architecture', 'c4-containers', 'changesets'])
  const [active, setActive] = useState('c4-containers')
  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--shell-bg))', minHeight: '100vh', display: 'flex', gap: 24 }}>
      <div data-testid="sidebar-passthrough" style={{ display: 'flex', height: 480 }}>
        <Sidebar
          sections={sections}
          activeItemId={active}
          expandedIds={expanded}
          onExpandedChange={setExpanded}
          onSelectItem={(id) => {
            setActive(id)
            setSelected((s) => [...s, id])
          }}
        />
      </div>
      <div data-testid="selected" style={{ color: 'white', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
        {selected.join(',')}
      </div>
    </div>
  )
}
