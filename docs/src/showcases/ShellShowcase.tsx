import { AppTitle, Titlebar, Statusbar, ShellLayout, ShellPage, SplitPane, Icon, type StatusbarItem } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, PropsTable, PropRow } from '../components/ShowcaseSection'

const border = 'rgb(var(--canvas-border, 229 231 235))'

export function TitlebarShowcase() {
  return (
    <div>
      <PageHeader name="Titlebar" description="Fixed-height header bar at the top of the shell. Three slots — left, center, right — each accepts any ReactNode." />
      <ShowcaseSection label="Left and right slots">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Titlebar
            left={<span style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}>heimdall</span>}
            right={
              <button type="button" style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'rgb(var(--shell-fg-2))', fontSize: 13, padding: '0 4px' }}>
                <Icon name="settings" size={14} />
                Settings
              </button>
            }
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With center slot">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Titlebar
            left={<span style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}>heimdall</span>}
            center={
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgb(var(--shell-fg-3))' }}>
                production
              </span>
            }
            right={<Icon name="bell" size={14} />}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Left only">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Titlebar
            left={
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="dashboard" size={16} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>Overview</span>
              </div>
            }
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="left" type="ReactNode" description="Left slot — brand mark, app name, or navigation controls" />
          <PropRow name="center" type="ReactNode" description="Center slot — expands to fill available space, content is centered" />
          <PropRow name="right" type="ReactNode" description="Right slot — actions, settings, user controls" />
          <PropRow name="role" type="string" def="banner" description="ARIA landmark role" />
          <PropRow name="aria-label" type="string" def="Application titlebar" description="Accessible label for the landmark region" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function AppTitleShowcase() {
  return (
    <div>
      <PageHeader name="AppTitle" description="Brand mark and app name at the top of the sidebar column. Amber gradient logo square (or the app's own via mark), app name, and optional version tag." />
      <ShowcaseSection label="Expanded">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', maxWidth: 256, width: '100%' }}>
          <AppTitle title="Heimdall" version="v0.1.0" />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Collapsed (icon only)">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', width: 64 }}>
          <AppTitle title="Heimdall" version="v0.1.0" collapsed />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Custom mark" description="mark replaces the amber mark with the app's own logo, expanded or collapsed.">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', maxWidth: 256, width: '100%' }}>
          <AppTitle title="Heimdall" version="v0.1.0" mark={<Icon name="star" size={20} style={{ color: 'rgb(var(--accent-primary))' }} />} />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With trailing action (e.g. collapse toggle)" description="The action slot hosts a control in the brand row — pair with Sidebar showCollapseToggle={false}.">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', maxWidth: 256, width: '100%' }}>
          <AppTitle
            title="Heimdall"
            version="v0.1.0"
            action={
              <button
                type="button"
                aria-label="Collapse sidebar"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 28,
                  height: 28,
                  background: 'transparent',
                  border: 'none',
                  borderRadius: 'var(--radius-sm)',
                  color: 'rgb(var(--shell-fg-3))',
                  cursor: 'pointer',
                }}
              >
                <Icon name="chevronLeft" size={16} />
              </button>
            }
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="title" type="string" description="Application name displayed next to the mark" />
          <PropRow name="version" type="string" description="Version string rendered in mono below the title" />
          <PropRow name="collapsed" type="boolean" def="false" description="Collapsed state — hides the text, shows mark only" />
          <PropRow name="mark" type="ReactNode" description="The app's own logo, drawn in the 28 px mark slot in place of the amber mark. An img or svg child fills the slot." />
          <PropRow name="action" type="ReactNode" description="Trailing slot in the brand row — e.g. a sidebar collapse toggle" />
          <PropRow name="aria-label" type="string" description="Accessible label for the banner region. Defaults to title + version." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function StatusbarShowcase() {
  const leftItems: StatusbarItem[] = [
    { kind: 'pulse', tone: 'emerald', label: 'connected' },
    { kind: 'divider' },
    { kind: 'icon', icon: 'check', label: 'no errors' },
  ]

  const rightItems: StatusbarItem[] = [
    { kind: 'pulse', tone: 'amber', label: 'Ln 42, Col 8', mono: true },
    { kind: 'divider' },
    { kind: 'icon', icon: 'info', label: 'info' },
  ]

  const toneItems: StatusbarItem[] = [
    { kind: 'pulse', tone: 'emerald', label: 'ok' },
    { kind: 'divider' },
    { kind: 'pulse', tone: 'cyan', label: 'updating' },
    { kind: 'divider' },
    { kind: 'pulse', tone: 'rose', label: 'error' },
    { kind: 'divider' },
    { kind: 'pulse', tone: 'amber', label: 'warning' },
    { kind: 'divider' },
    { kind: 'pulse', tone: 'violet', label: 'secondary' },
    { kind: 'divider' },
    { kind: 'pulse', tone: 'neutral', label: 'idle' },
  ]

  return (
    <div>
      <PageHeader name="Statusbar" description="Fixed footer bar at the bottom of the shell. Three slots: left, center, right. Accepts ReactNode or structured StatusbarItem[]." />
      <ShowcaseSection label="With left and right text">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Statusbar
            left={<span>context-studio · v0.4.1</span>}
            right={<span>12,480 individuals · 128 classes</span>}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With center">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Statusbar
            left={<span>nyx-01</span>}
            center={<span style={{ color: 'rgb(var(--status-emerald, 16 185 129))' }}>● connected</span>}
            right={<span>Ln 42, Col 8</span>}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With structured items">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Statusbar left={leftItems} right={rightItems} />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="All pulse tones">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Statusbar left={toneItems} />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="left" type="ReactNode | StatusbarItem[]" description="Left slot — ReactNode or structured items array" />
          <PropRow name="center" type="ReactNode | StatusbarItem[]" description="Center slot — ReactNode or structured items array" />
          <PropRow name="right" type="ReactNode | StatusbarItem[]" description="Right slot — ReactNode or structured items array" />
          <PropRow name="StatusbarItem (pulse)" type="{ kind: 'pulse'; tone: StatusbarTone; label: string; mono?: boolean }" description="Animated pulse indicator with tone and label. mono renders label in monospace." />
          <PropRow name="StatusbarItem (icon)" type="{ kind: 'icon'; icon: IconName; label?: string; mono?: boolean }" description="Icon element with optional visible label and aria-label for accessibility." />
          <PropRow name="StatusbarItem (divider)" type="{ kind: 'divider' }" description="Vertical divider line" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function ShellLayoutShowcase() {
  return (
    <div>
      <PageHeader name="ShellLayout" description="Full application shell. Composes AppTitle, Sidebar, Topbar, Statusbar and a canvas content area." />
      <ShowcaseSection label="Structure" description="ShellLayout renders the full-screen shell you're looking at right now. Each slot accepts the corresponding component's props.">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 320 }}>
          <ShellLayout
            appTitle={{ title: 'Heimdall', version: 'v0.1.0' }}
            sidebar={{
              sections: [
                { title: 'Nav', items: [
                  { id: 'a', label: 'Page A', icon: 'dashboard' as const },
                  { id: 'b', label: 'Page B', icon: 'schema' as const },
                ]},
              ],
              activeItemId: 'a',
              onSelectItem: () => {},
              onCollapse: () => {},
            }}
            topbar={{ breadcrumbs: [{ label: 'Page A' }] }}
            statusbar={{ right: <span>ShellLayout demo</span> }}
          >
            <div style={{ padding: 22, color: 'rgb(var(--canvas-fg-2, 55 65 81))', fontSize: 13 }}>
              Canvas content area
            </div>
          </ShellLayout>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="titlebar" type="TitlebarProps & { hide? }" description="Titlebar slot — fixed header row above all content. Pass hide: true to omit." />
          <PropRow name="appTitle" type="AppTitleProps & { hide? }" description="App title slot — brand mark + name + version at top of sidebar. Pass { hide: true } (no title needed) to omit; without a sidebar only its mark is drawn, at the start of the topbar." />
          <PropRow name="sidebar" type="SidebarProps & { hide? } | false" description="Sidebar slot. Left out, false or { hide: true } (no sections needed) means no sidebar." />
          <PropRow name="topbar" type="TopbarProps & { hide? }" description="Topbar slot. Pass hide: true to omit it." />
          <PropRow name="statusbar" type="StatusbarProps & { hide? }" description="Statusbar slot. Pass hide: true to omit it." />
          <PropRow name="children" type="ReactNode" description="Canvas content rendered inside the main content area" />
        </PropsTable>
      </ShowcaseSection>
      <ShowcaseSection label="Full-height pages" description="The canvas is a padded scroller and a flex column. A body under a page header takes flex: 1 with min-height: 0 and scrolls inside itself, so the page fits the window with no calc(100vh - ...). A direct child keeps its height.">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 320 }}>
          <ShellLayout sidebar={false} appTitle={{ title: 'Heimdall' }} topbar={{ breadcrumbs: [{ label: 'Results' }] }}>
            <div style={{ fontWeight: 600, height: 32, flexShrink: 0 }}>Page header</div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto', border: `1px solid ${border}`, borderRadius: 8 }}>
              {Array.from({ length: 30 }, (_, i) => (
                <div key={i} style={{ padding: '8px 12px', fontFamily: 'var(--font-mono)', fontSize: 12, borderBottom: `1px solid ${border}` }}>result_{String(i + 1).padStart(2, '0')}</div>
              ))}
            </div>
          </ShellLayout>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="ShellPage fill" description='A page that is edge to edge (a board, a chat, a split view) wraps itself in <ShellPage mode="fill">: the canvas drops its padding and scrolling, and the page&#39;s own regions scroll. The page declares it, so a route can switch it; no app styles .shell-layout__* classes.'>
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 320 }}>
          <ShellLayout sidebar={false} appTitle={{ title: 'Heimdall' }} topbar={{ breadcrumbs: [{ label: 'Board' }] }}>
            <ShellPage mode="fill">
              <div style={{ padding: '0 16px', height: 36, flexShrink: 0, display: 'flex', alignItems: 'center', fontWeight: 600, borderBottom: `1px solid ${border}` }}>Page header</div>
              <div style={{ flex: 1, minHeight: 0 }}>
                <SplitPane
                  first={<div style={{ height: '100%', overflow: 'auto', padding: 12 }}>{Array.from({ length: 30 }, (_, i) => <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: 12, padding: '4px 0' }}>result_{String(i + 1).padStart(2, '0')}</div>)}</div>}
                  second={<div style={{ height: '100%', overflow: 'auto', padding: 12 }}>Detail pane</div>}
                  initialSplitPercent={60}
                  minSize={80}
                />
              </div>
            </ShellPage>
          </ShellLayout>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="ShellPage props">
        <PropsTable>
          <PropRow name="mode" type="'scroll' | 'fill'" description="scroll (default): a block in the padded, scrolling canvas. fill: no padding or scrolling; the page fills the canvas and its own regions scroll. Must be a direct child of ShellLayout." />
          <PropRow name="...divProps" type="HTMLAttributes<HTMLDivElement>" description="Remaining props are spread onto the div (ref forwarded)." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
