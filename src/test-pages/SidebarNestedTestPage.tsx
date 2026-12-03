import { useState } from 'react'
import { Sidebar, type SidebarSection } from '../components/Sidebar'

// Items nested past one level, and parents that are links with their own expand button (#469).
const sections: SidebarSection[] = [
  {
    title: 'Projects',
    items: [
      {
        id: 'suite',
        label: 'Automation suite',
        icon: 'folder',
        count: 31,
        children: [
          {
            id: 'house',
            label: 'House',
            href: '#house',
            count: 31,
            children: [
              { id: 'house-graph', label: 'House graph', href: '#house-graph', count: 11 },
              {
                id: 'house-runner',
                label: 'House runner',
                href: '#house-runner',
                count: 6,
                children: [{ id: 'runner-relay', label: 'Runner relay', href: '#runner-relay' }],
              },
            ],
          },
          { id: 'plugins', label: 'Claude plugins', href: '#plugins', count: 4 },
        ],
      },
      { id: 'phone-home', label: 'Phone home', icon: 'dashboard', href: '#phone-home' },
    ],
  },
]

export default function SidebarNestedTestPage() {
  const [selected, setSelected] = useState<string[]>([])
  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--shell-bg))', minHeight: '100vh', display: 'flex', gap: 24 }}>
      <div data-testid="sidebar-nested" style={{ display: 'flex', height: 480 }}>
        <Sidebar
          sections={sections}
          activeItemId="house-runner"
          defaultExpandedIds={['suite', 'house', 'house-runner']}
          onSelectItem={(id, event) => {
            event.preventDefault()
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
