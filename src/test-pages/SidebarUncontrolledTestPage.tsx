import type React from 'react'
import { useState } from 'react'
import { Sidebar, type SidebarSection } from '../components/Sidebar'
import { ShellLayout } from '../components/ShellLayout'

const sections: SidebarSection[] = [
  {
    title: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
      { id: 'schema', label: 'Schema', icon: 'schema', count: 128 },
      { id: 'pipelines', label: 'Pipelines', icon: 'pipeline', count: 17 },
    ],
  },
]

// Sidebar and ShellLayout with neither `collapsed` nor `onCollapse` (uncontrolled), one with
// `defaultCollapsed`, and one reporting through `onCollapse`.
export default function SidebarUncontrolledTestPage() {
  const [reported, setReported] = useState<boolean[]>([])
  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--shell-bg))', minHeight: '100vh', display: 'grid', gap: 24 }}>
      <div style={{ display: 'flex', gap: 24, height: 360 }}>
        <div data-testid="sidebar-plain" style={{ display: 'flex' }}>
          <Sidebar sections={sections} activeItemId="dashboard" />
        </div>
        <div data-testid="sidebar-default-collapsed" style={{ display: 'flex' }}>
          <Sidebar sections={sections} activeItemId="dashboard" defaultCollapsed />
        </div>
        <div data-testid="sidebar-reporting" style={{ display: 'flex' }}>
          <Sidebar sections={sections} activeItemId="dashboard" onCollapse={(c) => setReported((r) => [...r, c])} />
        </div>
        <div data-testid="reported" style={{ color: 'white', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
          {reported.join(',')}
        </div>
      </div>
      <div data-testid="shell-uncontrolled" style={{ height: 420, position: 'relative', overflow: 'hidden' }}>
        <ShellLayout
          style={{ '--shell-height': '420px' } as React.CSSProperties}
          sidebar={{ sections, activeItemId: 'dashboard' }}
          topbar={{ breadcrumbs: [{ label: 'Dashboard' }] }}
          statusbar={{ right: <span>uncontrolled</span> }}
        >
          <div style={{ padding: 22 }}>Canvas</div>
        </ShellLayout>
      </div>
    </div>
  )
}
