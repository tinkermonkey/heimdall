import { ShellLayout } from '../components/ShellLayout'
import { ShellPage } from '../components/ShellPage'
import { SplitPane } from '../components/SplitPane'
import { Panel } from '../components/Panel'
import { Table } from '../components/Table'

// ShellLayout's scroll model (#610). `?variant=`:
//   header-body  a page header, then a body that fills the rest (`flex: 1; min-height: 0`) and scrolls itself
//   long         a Panel and a Table as direct children of the canvas, taller than it, with a sticky table header
//   fill         <ShellPage mode="fill">: a header strip and two regions that scroll on their own
//   fill-split   <ShellPage mode="fill"> around a SplitPane that is `height: 100%` of its body
type Variant = 'header-body' | 'long' | 'fill' | 'fill-split'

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
    case 'header-body':
      return (
        <>
          {header}
          <div data-testid="page-body" style={{ flex: 1, minHeight: 0, display: 'flex' }}>
            {region('results-region', { flex: 1 })}
          </div>
        </>
      )
    case 'long':
      return (
        <>
          <style>{`.sticky-table .table__header { position: sticky; top: 0; z-index: 1 }`}</style>
          <Panel title="Results" data-testid="long-panel">Pinned results</Panel>
          <div style={{ height: 16, flexShrink: 0 }} />
          <Table className="sticky-table" columns={columns} data={data} rowKey="id" />
        </>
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

export default function ShellScrollTestPage() {
  const variant = (new URLSearchParams(window.location.search).get('variant') ?? 'header-body') as Variant
  return (
    <ShellLayout
      sidebar={false}
      appTitle={{ title: 'Image board' }}
      topbar={{ breadcrumbs: [{ label: 'Image board' }, { label: 'Board' }] }}
      statusbar={{ left: <span>ready</span> }}
    >
      <Page variant={variant} />
    </ShellLayout>
  )
}
