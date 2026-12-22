import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { ShellLayout } from '../components/ShellLayout'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { Drawer } from '../components/Drawer'
import { CommandPalette } from '../components/CommandPalette'
import { Popover } from '../components/Popover'
import { ShellPage } from '../components/ShellPage'
import { SplitPane } from '../components/SplitPane'
import { Panel } from '../components/Panel'
import { Table } from '../components/Table'
import { Topbar } from '../components/Topbar'
import { Statusbar } from '../components/Statusbar'

// ShellLayout's document flow (#610). `?variant=`:
//   short        a few lines: the canvas still reaches the statusbar and the window does not scroll
//   long         a Panel and a Table taller than the window; the table header is sticky under the topbar
//   fill         <ShellPage mode="fill">: a header strip and two regions that scroll on their own
//   fill-split   <ShellPage mode="fill"> around a SplitPane that is `height: 100%` of its body
//   nested       a short page with a ShellLayout of its own in it (`--shell-height: 300px`), with its own chrome
//   embedded     no page-level shell at all: only a ShellLayout in a box (`--shell-height: 300px`) on a plain page
// `?sidebar=expanded|collapsed` shows a sidebar (default none, as an app with the sidebar hidden);
// `?ssr=1` puts the shell's server HTML on the page without hydrating it (what a phone shows before the island loads);
// `?breakpoint=1024|false` sets `mobileBreakpoint`; `?titlebar=1` adds a titlebar; `?topbar=none` leaves the topbar out (on a phone the menu button then sits
// in the mobile header); `?statusbar=none` leaves the statusbar out; `?sides=1` puts content at the right end of the titlebar and statusbar. `?canvaspopover=1` adds a Popover to the canvas (not a sticky slot). `?overlays=1` puts buttons in the titlebar and topbar that open a CommandPalette, a
// Modal and a Drawer from the chrome slots; the Drawer has a button that opens a Modal over it (the page is
// long, so the window scrolls and the sticky chrome is what an overlay has to cover). `?focusables=1` puts a
// button in the titlebar, topbar and statusbar, and in the long page at its start and its end, for focus
// that moves into the chrome and into the content (#713); the long page then also has a Topbar and a Statusbar
// of its own and a nested ShellLayout below the table, whose controls are not the page shell's chrome.
type Variant = 'short' | 'long' | 'fill' | 'fill-split' | 'nested' | 'embedded'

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

const focusButton = (testId: string, label: string) => (
  <button type="button" data-testid={testId} style={{ font: 'inherit', fontSize: 12, padding: '2px 8px' }}>{label}</button>
)

function Page({ variant, focusables }: { variant: Variant; focusables: boolean }) {
  switch (variant) {
    case 'nested':
      return (
        <ShellPage>
          {header}
          <Inner overlays />
        </ShellPage>
      )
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
          <style>{`.sticky-table .table__header { position: sticky; top: var(--shell-sticky-top); z-index: 1; background: rgb(var(--canvas-card)) }`}</style>
          {header}
          {focusables && focusButton('content-start', 'Content start')}
          <Panel title="Results" data-testid="long-panel">Pinned results</Panel>
          <div style={{ height: 16 }} />
          <Table className="sticky-table" columns={columns} data={data} rowKey="id" />
          {focusables && (
            <div style={{ marginTop: 16 }}>
              <Topbar breadcrumbs={[{ label: 'Canvas' }]}>{focusButton('canvas-topbar-button', 'Canvas topbar')}</Topbar>
              <Statusbar left={focusButton('canvas-statusbar-button', 'Canvas statusbar')} />
              <ShellLayout
                style={{ '--shell-height': '160px' } as React.CSSProperties}
                titlebar={{ left: focusButton('nested-titlebar-button', 'Nested titlebar') }}
              >
                <p style={{ margin: 0 }}>A nested shell.</p>
              </ShellLayout>
            </div>
          )}
          <h2 id="end" data-testid="end-heading" style={{ margin: '24px 0 0' }}>End of results</h2>
          {focusables && focusButton('content-end', 'Content end')}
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

function Inner({ overlays }: { overlays: boolean }) {
  return (
    <ShellLayout
      data-testid="inner-shell"
      style={{ '--shell-height': variantHeight } as React.CSSProperties}
      titlebar={{ left: <span>Inner titlebar</span> }}
      topbar={{ breadcrumbs: [{ label: 'Inner' }], children: overlays ? <OverlayButtons prefix="inner-" modalOnly /> : undefined }}
      statusbar={{ left: <span>inner</span> }}
    >
      <p style={{ margin: 0 }}>An embedded shell.</p>
    </ShellLayout>
  )
}
const variantHeight = '300px'

function OverlayButtons({ prefix = '', modalOnly = false }: { prefix?: string; modalOnly?: boolean }) {
  const [modal, setModal] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [palette, setPalette] = useState(false)
  return (
    <>
      <Button data-testid={`${prefix}open-modal`} size="sm" onClick={() => setModal(true)}>Open modal</Button>
      {!modalOnly && <Button data-testid="open-drawer" size="sm" onClick={() => setDrawer(true)}>Open drawer</Button>}
      {!modalOnly && <PopoverMenu />}
      {!modalOnly && <Button data-testid="open-palette" size="sm" onClick={() => setPalette(true)}>Open palette</Button>}
      <Modal open={modal} onClose={() => setModal(false)} title="Confirm export" data-testid={`${prefix}modal`}>
        <input data-testid={`${prefix}modal-input`} aria-label="Name" defaultValue="export_01" />
      </Modal>
      {!modalOnly && (
        <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filters" data-testid="drawer">
          <DrawerBody />
        </Drawer>
      )}
      {!modalOnly && (
        <CommandPalette
          open={palette}
          onClose={() => setPalette(false)}
          commands={[{ id: 'go', label: 'Go to board', onSelect: () => {} }]}
        />
      )}
    </>
  )
}

function PopoverMenu({ prefix = '' }: { prefix?: string }) {
  const [modal, setModal] = useState(false)
  return (
    <Popover>
      <Popover.Trigger>
        <Button data-testid={`${prefix}open-popover`} size="sm">More</Button>
      </Popover.Trigger>
      <Popover.Panel aria-label="More">
        <Button data-testid={`${prefix}open-modal-from-popover`} size="sm" onClick={() => setModal(true)}>Open modal</Button>
        <Modal open={modal} onClose={() => setModal(false)} title="From the popover" data-testid={`${prefix}popover-modal`}>
          <button type="button" data-testid={`${prefix}popover-modal-button`}>Inside the dialog</button>
        </Modal>
      </Popover.Panel>
    </Popover>
  )
}

function DrawerBody() {
  const [modal, setModal] = useState(false)
  return (
    <>
      <Button data-testid="open-modal-from-drawer" size="sm" onClick={() => setModal(true)}>Open modal</Button>
      <Modal open={modal} onClose={() => setModal(false)} title="From the drawer" data-testid="drawer-modal">
        Opened from inside the drawer.
      </Modal>
    </>
  )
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
  const [shown, setShown] = useState(true)
  const q = new URLSearchParams(window.location.search)
  const variant = (q.get('variant') ?? 'short') as Variant
  const sidebar = q.get('sidebar')
  const overlays = q.get('overlays') === '1'
  const toggle = q.get('toggle') === '1'
  const focusables = q.get('focusables') === '1'
  const sides = q.get('sides') === '1'
  const breakpointParam = q.get('breakpoint')
  const mobileBreakpoint = breakpointParam === 'false' ? false : breakpointParam ? Number(breakpointParam) : undefined
  if (variant === 'embedded') {
    return (
      <div data-testid="plain-page" style={{ padding: 24, background: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
        <Inner overlays={overlays} />
      </div>
    )
  }
  const shell = (
    <ShellLayout
      mobileBreakpoint={mobileBreakpoint}
      sidebar={sidebar ? { sections, activeItemId: 'board', collapsed: sidebar === 'collapsed', onCollapse: () => {} } : false}
      appTitle={{ title: 'Image board' }}
      titlebar={
        q.get('titlebar')
          ? {
              left: (
                <>
                  <span style={{ color: 'rgb(var(--shell-fg-2))', fontSize: 13 }}>Image board</span>
                  {focusables && focusButton('titlebar-button', 'Titlebar')}
                </>
              ),
              right: sides ? <span style={{ fontSize: 13 }}>v1.0</span> : undefined,
            }
          : undefined
      }
      topbar={
        q.get('topbar') === 'none'
          ? undefined
          : { breadcrumbs: [{ label: 'Image board' }, { label: 'Board' }], children: overlays ? <OverlayButtons /> : focusables ? focusButton('topbar-button', 'Topbar') : undefined }
      }
      statusbar={q.get('statusbar') === 'none' ? undefined : { left: focusables ? focusButton('statusbar-button', 'Statusbar') : <span>ready</span>, right: sides ? <span>v1.0</span> : undefined }}
    >
      {/* A Popover in the canvas (not in a sticky slot): its panel is in the page's stacking context. */}
      {q.get('canvaspopover') === '1' && (
        <div style={{ padding: '8px 26px' }}>
          <PopoverMenu prefix="canvas-" />
        </div>
      )}
      <Page variant={variant} focusables={focusables} />
    </ShellLayout>
  )
  // `?ssr=1`: the server render, inserted as markup. Nothing hydrates it, so `data-mobile` stays unset.
  if (q.get('ssr') === '1') return <div data-testid="server-html" dangerouslySetInnerHTML={{ __html: renderToString(shell) }} />
  if (!toggle) return shell
  // `?toggle=1`: a button outside the shell mounts and unmounts it, for the page root's clean-up.
  return (
    <>
      <button type="button" data-testid="toggle-shell" style={{ position: 'fixed', right: 4, bottom: 40, zIndex: 5 }} onClick={() => setShown((v) => !v)}>
        toggle shell
      </button>
      {shown && shell}
    </>
  )
}
