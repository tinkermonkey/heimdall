import type React from 'react'
import {
  AppTitle,
  Titlebar,
  Statusbar,
  ShellLayout,
  Panel,
  Disclosure,
  ShowMore,
  SplitPane,
  Button,
  Icon,
  type StatusbarItem,
} from '@tinkermonkey/heimdall-ui'
import { BareSection, AxisRow, Caption } from '../components/BareSection'

export function BareAppTitle() {
  return (
    <BareSection name="AppTitle">
      <AxisRow label="default" align="stretch">
        <div style={{ width: 256, background: 'rgb(var(--shell-bg))', padding: 12 }}>
          <AppTitle title="Heimdall" />
        </div>
      </AxisRow>
      <AxisRow label="with version" align="stretch">
        <div style={{ width: 256, background: 'rgb(var(--shell-bg))', padding: 12 }}>
          <AppTitle title="Heimdall" version="v0.1.0" />
        </div>
      </AxisRow>
      <AxisRow label="collapsed" align="stretch">
        <div style={{ width: 64, background: 'rgb(var(--shell-bg))', padding: 12 }}>
          <AppTitle title="Heimdall" version="v0.1.0" collapsed />
        </div>
      </AxisRow>
      <AxisRow label="custom mark" align="stretch">
        <div style={{ width: 256, background: 'rgb(var(--shell-bg))', padding: 12 }}>
          <AppTitle title="Heimdall" version="v0.1.0" mark={<Icon name="star" size={20} />} />
        </div>
      </AxisRow>
      <AxisRow label="with action" align="stretch">
        <div style={{ width: 256, background: 'rgb(var(--shell-bg))', padding: 12 }}>
          <AppTitle
            title="Heimdall"
            version="v0.1.0"
            action={<Icon name="chevronLeft" size={14} />}
          />
        </div>
      </AxisRow>
    </BareSection>
  )
}

export function BareTitlebar() {
  return (
    <BareSection name="Titlebar">
      <AxisRow label="default" align="stretch">
        <div style={{ width: '100%', background: 'rgb(var(--shell-bg))' }}>
          <Titlebar />
        </div>
      </AxisRow>
      <AxisRow label="left/center/right" align="stretch">
        <div style={{ width: '100%', background: 'rgb(var(--shell-bg))' }}>
          <Titlebar
            left={<span>heimdall-ui</span>}
            center={<span>Untitled workspace</span>}
            right={<span>v0.1.0</span>}
          />
        </div>
      </AxisRow>
    </BareSection>
  )
}

const STATUSBAR_LEFT: StatusbarItem[] = [
  { kind: 'pulse', tone: 'emerald', label: 'connected' },
  { kind: 'divider' },
  { kind: 'icon', icon: 'gitBranch', label: 'main', mono: true },
]

const STATUSBAR_RIGHT: StatusbarItem[] = [
  { kind: 'icon', icon: 'clock', label: '12ms', mono: true },
  { kind: 'divider' },
  { kind: 'pulse', tone: 'cyan', label: 'syncing' },
]

export function BareStatusbar() {
  return (
    <BareSection name="Statusbar">
      <AxisRow label="default" align="stretch">
        <div style={{ width: '100%' }}>
          <Statusbar />
        </div>
      </AxisRow>
      <AxisRow label="nodes" align="stretch">
        <div style={{ width: '100%' }}>
          <Statusbar left={<span>heimdall-ui</span>} right={<span>v0.1.0</span>} />
        </div>
      </AxisRow>
      <AxisRow label="items" align="stretch">
        <div style={{ width: '100%' }}>
          <Statusbar left={STATUSBAR_LEFT} right={STATUSBAR_RIGHT} />
        </div>
      </AxisRow>
    </BareSection>
  )
}

export function BareShellLayout() {
  return (
    <BareSection name="ShellLayout">
      <AxisRow label="nested preview (800×500)" align="stretch">
        <div
          style={{
            width: 880,
            height: 520,
            border: '1px solid rgb(var(--canvas-border))',
            borderRadius: 8,
            overflow: 'auto',
            position: 'relative',
          }}
        >
          {/* A shell is the window tall unless told otherwise: --shell-height sizes this one to its frame. */}
          <ShellLayout
            style={{ '--shell-height': '520px' } as React.CSSProperties}
            appTitle={{ title: 'Heimdall', version: 'v0.1.0' }}
            topbar={{ breadcrumbs: [{ label: 'Workspace' }, { label: 'Schemas' }] }}
            sidebar={{
              sections: [
                {
                  title: 'Workspace',
                  items: [
                    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
                    { id: 'schemas', label: 'Schemas', icon: 'schema' },
                    { id: 'data', label: 'Data', icon: 'data' },
                  ],
                },
              ],
              activeItemId: 'schemas',
              onSelectItem: () => {},
            }}
            statusbar={{
              left: <span>heimdall-ui</span>,
              right: <span>3 items</span>,
            }}
          >
            <div style={{ padding: 24, color: 'rgb(var(--canvas-fg))' }}>
              <p style={{ margin: 0 }}>Canvas content area.</p>
            </div>
          </ShellLayout>
        </div>
      </AxisRow>
    </BareSection>
  )
}

export function BarePanel() {
  return (
    <BareSection name="Panel">
      <AxisRow label="default" align="stretch">
        <div style={{ width: 420 }}>
          <Panel>Panel body.</Panel>
        </div>
      </AxisRow>
      <AxisRow label="with title" align="stretch">
        <div style={{ width: 420 }}>
          <Panel title="Panel title">Panel body.</Panel>
        </div>
      </AxisRow>
      <AxisRow label="with subtitle + header action" align="stretch">
        <div style={{ width: 420 }}>
          <Panel
            title="Pipelines"
            subtitle="4 active"
            headerAction={<Button variant="ghost" size="sm">View all</Button>}
          >
            Panel body.
          </Panel>
        </div>
      </AxisRow>
      <AxisRow label="with footer" align="stretch">
        <div style={{ width: 420 }}>
          <Panel title="Footer demo" footer={<Button size="sm">Save</Button>}>
            Panel body.
          </Panel>
        </div>
      </AxisRow>
      <AxisRow label="bordered=false" align="stretch">
        <div style={{ width: 420 }}>
          <Panel bordered={false} title="No border">Panel body without border.</Panel>
        </div>
      </AxisRow>
      <AxisRow label="noPadding" align="stretch">
        <div style={{ width: 420 }}>
          <Panel noPadding title="No padding">
            <div style={{ padding: '12px 16px' }}>Custom inner padding.</div>
          </Panel>
        </div>
      </AxisRow>
    </BareSection>
  )
}

export function BareDisclosure() {
  return (
    <BareSection name="Disclosure">
      <AxisRow label="open and closed" align="stretch">
        <div style={{ width: 480, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Disclosure summary="Cancel out" count="3 pairs" defaultOpen>
            Added, then removed in the same changeset, so landing changes nothing for them.
          </Disclosure>
          <Disclosure summary="Unchanged since your review" count={12}>
            Decisions carried over.
          </Disclosure>
        </div>
      </AxisRow>
      <AxisRow label="variant=quiet" align="stretch">
        <div style={{ width: 480 }}>
          <Disclosure variant="quiet" summary="Identifier" defaultOpen>
            application.service.changeset-api
          </Disclosure>
          <Disclosure variant="quiet" summary="Raw payload">
            {'{ "id": "cls_organism" }'}
          </Disclosure>
        </div>
      </AxisRow>
      <AxisRow label="lazy" align="stretch">
        <div style={{ width: 480 }}>
          <Disclosure lazy summary="Rendered only while open">
            Body.
          </Disclosure>
        </div>
      </AxisRow>
    </BareSection>
  )
}

const LONG_TEXT =
  'A changeset records a planned change to the model. It is staged through the dr MCP server, pressure-tested against the model with a brief and an impact report, built from its brief, and verified against an as-built changeset extracted from the code once the build is committed to git.'

export function BareShowMore() {
  return (
    <BareSection name="ShowMore">
      <AxisRow label="lines=3 (default)" align="stretch">
        <div style={{ width: 420 }}>
          <ShowMore>{LONG_TEXT}</ShowMore>
        </div>
      </AxisRow>
      <AxisRow label="lines=2, expanded" align="stretch">
        <div style={{ width: 420 }}>
          <ShowMore lines={2} defaultExpanded>{LONG_TEXT}</ShowMore>
        </div>
      </AxisRow>
      <AxisRow label="content that fits has no button" align="stretch">
        <div style={{ width: 420 }}>
          <ShowMore>A short note that fits.</ShowMore>
        </div>
      </AxisRow>
    </BareSection>
  )
}

export function BareSplitPane() {
  return (
    <BareSection name="SplitPane">
      <AxisRow label="horizontal (default)" align="stretch">
        <div style={{ width: 720, height: 240, border: '1px solid rgb(var(--canvas-border))', borderRadius: 8 }}>
          <SplitPane
            first={<div style={{ padding: 16 }}>Left pane</div>}
            second={<div style={{ padding: 16 }}>Right pane</div>}
          />
        </div>
      </AxisRow>
      <AxisRow label="vertical" align="stretch">
        <div style={{ width: 480, height: 320, border: '1px solid rgb(var(--canvas-border))', borderRadius: 8 }}>
          <SplitPane
            direction="vertical"
            first={<div style={{ padding: 16 }}>Top pane</div>}
            second={<div style={{ padding: 16 }}>Bottom pane</div>}
          />
        </div>
      </AxisRow>
      <AxisRow label="with divider label" align="stretch">
        <Caption label="dividerLabel='drag'">
          <div style={{ width: 720, height: 200, border: '1px solid rgb(var(--canvas-border))', borderRadius: 8 }}>
            <SplitPane
              dividerLabel="drag"
              first={<div style={{ padding: 16 }}>Left</div>}
              second={<div style={{ padding: 16 }}>Right</div>}
            />
          </div>
        </Caption>
      </AxisRow>
    </BareSection>
  )
}

export function BareShell() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      <BareAppTitle />
      <BareTitlebar />
      <BareStatusbar />
      <BareShellLayout />
      <BarePanel />
      <BareDisclosure />
      <BareShowMore />
      <BareSplitPane />
    </div>
  )
}
