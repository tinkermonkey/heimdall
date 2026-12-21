import { ShellLayout } from '../components/ShellLayout'
import { ShellPage } from '../components/ShellPage'
import { SplitPane } from '../components/SplitPane'
import { Panel } from '../components/Panel'
import { Table } from '../components/Table'

// ShellLayout's document flow (#610). `?variant=`:
//   short        a few lines: the canvas still reaches the statusbar and the window does not scroll
//   long         a Panel and a Table taller than the window; the table header is sticky under the topbar
//   fill         <ShellPage mode="fill">: a header strip and two regions that scroll on their own
//   fill-split   <ShellPage mode="fill"> around a SplitPane that is `height: 100%` of its body
// `?sidebar=expanded|collapsed` shows a sidebar (default none, as an app with the sidebar hidden);
// `?titlebar=1` adds a titlebar; `?topbar=none` leaves the topbar out (on a phone the menu button then sits
// in the mobile header).
type Variant = 'short' | 'long' | 'fill' | 'fill-split'

const rows = Array.from({ length: 60 }, (_, i) => `result_${String(i + 1).padStart(2, '0')}`)
const data = rows.map((id, i) => ({ id, size: (i + 1) * 12, kind: i % 2 ? 'png' : 'jpg' }))
const columns = [
  { key: 'id' as const, label: 'ID' },
  { key: 'size' as const, label: 'SIZE' },
  { key: 'kind' as const, label: 'KIND' },
]

const line = { padding: '8px 12px', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }
const header = (
  <div data-testid="page-header" style={{ height: 40, flexShrink: 0, display: 'flex', alignItems: 'center', fontWeight: 600 }}>
    Page header
  </div>
)
const list = rows.map((r) => (
  <div key={r} style={{ ...line, borderBottom: '1px solid rgb(var(--canvas-border))' }}>{r}</div>
))
const region = (testId: string, extra?: React.CSSProperties) => (
  <div data-testid={testId} style={{ overflow: 'auto', minHeight: 0, minWidth: 0, ...extra }}>{list}</div>
)

function Page({ variant }: { variant: Variant }) {
  switch (variant) {
    case 'short':
      return (
        <ShellPage>
          {header}
          <p data-testid="short-copy" style={{ margin: 0 }}>A short page: the canvas still reaches the statusbar.</p>
        </ShellPage>
      )
    case 'long':
      return (
        <ShellPage>
          <style>{`.sticky-table { overflow: clip } .sticky-table .table__header { position: sticky; top: var(--shell-sticky-top); z-index: 1; background: rgb(var(--canvas-card)) }`}</style>
          {header}
          <Panel title="Results" data-testid="long-panel">Pinned results</Panel>
          <div style={{ height: 16 }} />
          <Table className="sticky-table" columns={columns} data={data} rowKey="id" />
          <h2 id="end" data-testid="end-heading" style={{ margin: '24px 0 0' }}>End of results</h2>
        </ShellPage>
      )
    case 'fill':
      return (
        <ShellPage mode="fill" data-testid="fill-page">
          <div style={{ padding: '0 16px', borderBottom: '1px solid rgb(var(--canvas-border))' }}>{header}</div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
            {region('results-region', { flex: 1 })}
            {region('board-region', { width: 280, flexShrink: 0, borderLeft: '1px solid rgb(var(--canvas-border))' })}
          </div>
        </ShellPage>
      )
    case 'fill-split':
      return (
        <ShellPage mode="fill" data-testid="fill-page">
          <div style={{ padding: '0 16px', borderBottom: '1px solid rgb(var(--canvas-border))' }}>{header}</div>
          <div data-testid="page-body" style={{ flex: 1, minHeight: 0 }}>
            <SplitPane
              first={region('results-region', { height: '100%' })}
              second={region('board-region', { height: '100%' })}
              initialSplitPercent={60}
              minSize={80}
            />
          </div>
        </ShellPage>
      )
  }
}

const sections = [
  {
    title: 'Board',
    items: [
      { id: 'board', label: 'Board', icon: 'dashboard' as const },
      { id: 'results', label: 'Results', icon: 'schema' as const },
      { id: 'settings', label: 'Settings', icon: 'pipeline' as const },
    ],
  },
]

export default function ShellScrollTestPage() {
  const q = new URLSearchParams(window.location.search)
  const variant = (q.get('variant') ?? 'short') as Variant
  const sidebar = q.get('sidebar')
  return (
    <ShellLayout
      sidebar={sidebar ? { sections, activeItemId: 'board', collapsed: sidebar === 'collapsed', onCollapse: () => {} } : false}
      appTitle={{ title: 'Image board' }}
      titlebar={q.get('titlebar') ? { left: <span style={{ color: 'rgb(var(--shell-fg-2))', fontSize: 13 }}>Image board</span> } : undefined}
      topbar={q.get('topbar') === 'none' ? undefined : { breadcrumbs: [{ label: 'Image board' }, { label: 'Board' }] }}
      statusbar={{ left: <span>ready</span> }}
    >
      <Page variant={variant} />
    </ShellLayout>
  )
}
