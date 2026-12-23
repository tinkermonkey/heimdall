import { useEffect, useState, type ReactNode } from 'react'
import { Panel, Disclosure, ShowMore, Drawer, BottomSheet, SegmentedControl, SplitPane, PaneRail, Button, Chip, Icon, type PaneRailMark } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, DemoRow, PropsTable, PropRow } from '../components/ShowcaseSection'

const border = 'rgb(var(--canvas-border, 229 231 235))'
const fg2 = 'rgb(var(--canvas-fg-2, 55 65 81))'
const fg3 = 'rgb(var(--canvas-fg-3, 107 114 128))'

export function PanelShowcase() {
  return (
    <div>
      <PageHeader name="Panel" description="Card container with optional title, subtitle, and footer. 8px radius, border only (no shadow)." />
      <ShowcaseSection label="With title">
        <Panel title="Schema classes">
          <p style={{ margin: 0, fontSize: 13, color: fg2 }}>Panel body content goes here. Padding is applied by the panel itself.</p>
        </Panel>
      </ShowcaseSection>
      <ShowcaseSection label="With title and subtitle">
        <Panel title="life.organism" subtitle="428 individuals · last synced 2m ago">
          <p style={{ margin: 0, fontSize: 13, color: fg2 }}>Detailed class view with metadata in the subtitle slot.</p>
        </Panel>
      </ShowcaseSection>
      <ShowcaseSection label="With footer">
        <Panel
          title="Import data"
          footer={
            <DemoRow>
              <Button variant="ghost" size="sm">Cancel</Button>
              <Button variant="primary" size="sm">Import</Button>
            </DemoRow>
          }
        >
          <p style={{ margin: 0, fontSize: 13, color: fg2 }}>Panel with a footer slot — use for action buttons.</p>
        </Panel>
      </ShowcaseSection>
      <ShowcaseSection label="Without border">
        <Panel bordered={false} title="Borderless panel">
          <p style={{ margin: 0, fontSize: 13, color: fg2 }}>Pass bordered=false to remove the border — useful when the parent already provides a container.</p>
        </Panel>
      </ShowcaseSection>
      <ShowcaseSection label="With header action">
        <Panel
          title="Schema classes"
          subtitle="life.organism"
          headerAction={<Button variant="ghost" size="sm"><Icon name="settings" size={14} /></Button>}
        >
          <p style={{ margin: 0, fontSize: 13, color: fg2 }}>headerAction renders a flex container at the trailing edge of the header row.</p>
        </Panel>
      </ShowcaseSection>
      <ShowcaseSection label="No body padding">
        <Panel title="Compact list" noPadding>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {['life.organism', 'cls_4f3a', 'sys.pipeline'].map((id, i) => (
              <div key={id} style={{ padding: '10px 16px', borderTop: i === 0 ? 'none' : `1px solid ${border}`, fontSize: 13, color: fg2, fontFamily: 'var(--font-mono, monospace)' }}>{id}</div>
            ))}
          </div>
        </Panel>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="title" type="string" description="Panel header title" />
          <PropRow name="subtitle" type="string" description="Secondary line in the header" />
          <PropRow name="headerAction" type="ReactNode" description="Trailing action slot in the header row" />
          <PropRow name="footer" type="ReactNode" description="Footer slot with top border" />
          <PropRow name="bordered" type="boolean" def="true" description="Show/hide the outer border" />
          <PropRow name="noPadding" type="boolean" def="false" description="Remove body padding for edge-to-edge content" />
          <PropRow name="children" type="ReactNode" description="Panel body" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function DisclosureShowcase() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <PageHeader name="Disclosure" description="A section that opens and closes, on the native details and summary elements: the keyboard, the expanded state for assistive technology and find-in-page opening come from the browser. Sections open independently; it is not an accordion." />
      <ShowcaseSection label="Open and closed, with a count">
        <DemoRow>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Disclosure summary={<><strong>Cancel out</strong> · added, then removed in the same changeset</>} count="3 pairs" defaultOpen>
              <code>api.endpoint.get-user</code> and two others were added and removed again, so landing changes nothing for them.
            </Disclosure>
            <Disclosure summary="Unchanged since your review" count="12">Hidden until opened.</Disclosure>
            <Disclosure summary="Steps" count="7">Seven steps.</Disclosure>
          </div>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label='variant="quiet"'>
        <Disclosure summary="Identifier" variant="quiet" defaultOpen>
          <code>application.service.changeset-api</code>
        </Disclosure>
        <Disclosure summary="Raw payload" variant="quiet">
          <code>{'{ "id": "cls_4f3a" }'}</code>
        </Disclosure>
      </ShowcaseSection>
      <ShowcaseSection label="Controlled">
        <DemoRow>
          <Button size="sm" variant="secondary" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Open'} from outside</Button>
        </DemoRow>
        <Disclosure summary="Controlled section" open={open} onOpenChange={setOpen}>
          The summary and the button above change the same state.
        </Disclosure>
      </ShowcaseSection>
      <ShowcaseSection label="lazy">
        <Disclosure summary="Reply" lazy>
          Mounted on open, unmounted on close: use it for a body that is costly or that fetches. A closed lazy section's text is not found by find-in-page.
        </Disclosure>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="summary" type="ReactNode" required description="The always-visible row; any content" />
          <PropRow name="count" type="ReactNode" description="A tally in mono type beside the summary" />
          <PropRow name="open" type="boolean" description="Controlled open state; pair with onOpenChange" />
          <PropRow name="defaultOpen" type="boolean" def="false" description="Initial open state when uncontrolled" />
          <PropRow name="onOpenChange" type="(open: boolean) => void" description="Called on every change, including the browser opening it for a find-in-page match" />
          <PropRow name="lazy" type="boolean" def="false" description="Render the children only while open" />
          <PropRow name="variant" type="'quiet'" description="No border or fill; a small muted summary" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

const LONG_TEXT =
  'A changeset records a planned change to the model. It is staged through the dr MCP server, pressure-tested against the model with a brief and an impact report, built from its brief, and verified against an as-built changeset extracted from the code once the build is committed. When it lands, the merged model describes the merged code.'

export function ShowMoreShowcase() {
  return (
    <div>
      <PageHeader name="ShowMore" description="Text cut to a number of lines, with a Show more / Show less button that appears only when the text is actually cut off." />
      <ShowcaseSection label="lines={3}">
        <div style={{ maxWidth: 520 }}>
          <ShowMore lines={3}>{LONG_TEXT}</ShowMore>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Fits: no button">
        <div style={{ maxWidth: 520 }}>
          <ShowMore lines={3}>A short note that fits in three lines.</ShowMore>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="lines" type="number" def="3" description="Lines shown while collapsed" />
          <PropRow name="expanded" type="boolean" description="Controlled expanded state; pair with onExpandedChange" />
          <PropRow name="defaultExpanded" type="boolean" def="false" description="Initial expanded state when uncontrolled" />
          <PropRow name="onExpandedChange" type="(expanded: boolean) => void" description="Called when the button is pressed" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function DrawerShowcase() {
  const [rightOpen, setRightOpen] = useState(false)
  const [leftOpen, setLeftOpen] = useState(false)
  const [wideOpen, setWideOpen] = useState(false)
  const [noTitleOpen, setNoTitleOpen] = useState(false)
  const [slotsOpen, setSlotsOpen] = useState(false)

  return (
    <div>
      <PageHeader name="Drawer" description="Slide-in panel from the left or right edge of the screen. Backdrop dismisses it." />
      <ShowcaseSection label="Positions and sizes">
        <DemoRow>
          <Button onClick={() => setRightOpen(true)}>Right drawer (default)</Button>
          <Button variant="secondary" onClick={() => setLeftOpen(true)}>Left drawer</Button>
          <Button variant="ghost" onClick={() => setWideOpen(true)}>Wide right (480px)</Button>
        </DemoRow>
        <Drawer open={rightOpen} onClose={() => setRightOpen(false)} title="Record details" position="right">
          <div style={{ padding: '0 0 16px', color: fg2, fontSize: 13, lineHeight: 1.65 }}>
            <div style={{ marginBottom: 16, borderBottom: `1px solid ${border}`, paddingBottom: 16 }}>
              <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: fg3, marginBottom: 4 }}>Identifier</div>
              <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 13 }}>life.organism · cls_4f3a</div>
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: fg3, marginBottom: 4 }}>Description</div>
              <div>Biological organisms classified by kingdom, phylum, and species.</div>
            </div>
          </div>
        </Drawer>
        <Drawer open={leftOpen} onClose={() => setLeftOpen(false)} title="Navigation" position="left">
          <div style={{ color: fg2, fontSize: 13 }}>Left drawer content — typically secondary navigation or filters.</div>
        </Drawer>
        <Drawer open={wideOpen} onClose={() => setWideOpen(false)} title="Wide drawer" position="right" width="480px">
          <div style={{ color: fg2, fontSize: 13 }}>Wide drawer — pass a custom width prop for form-heavy or multi-column content.</div>
        </Drawer>
      </ShowcaseSection>
      <ShowcaseSection label="No title">
        <DemoRow>
          <Button variant="secondary" onClick={() => setNoTitleOpen(true)}>Drawer without title</Button>
        </DemoRow>
        <Drawer open={noTitleOpen} onClose={() => setNoTitleOpen(false)}>
          <div style={{ color: fg2, fontSize: 13 }}>Omit the title prop for a drawer with no header title. The close button is present unless hideClose is set.</div>
        </Drawer>
      </ShowcaseSection>
      <ShowcaseSection label="Header actions, node title and footer" description="title takes a node, headerAction sits before the close button, and footer is pinned below the scrolling body. aria-labelledby names the title node. hideClose leaves out the close button for a drawer whose actions carry their own.">
        <DemoRow>
          <Button variant="secondary" onClick={() => setSlotsOpen(true)}>Drawer with slots</Button>
        </DemoRow>
        <Drawer
          open={slotsOpen}
          onClose={() => setSlotsOpen(false)}
          width="420px"
          title={<>Edit <Chip form="id-tag">cls_organism</Chip></>}
          headerAction={
            <>
              <Button variant="ghost" size="sm">Revert</Button>
              <Button variant="danger" size="sm">Delete</Button>
            </>
          }
          footer={
            <>
              <span style={{ flex: 1, fontSize: 12, color: fg3 }}>Saved 2m ago</span>
              <Button variant="ghost" size="sm" onClick={() => setSlotsOpen(false)}>Cancel</Button>
              <Button size="sm">Save</Button>
            </>
          }
        >
          <div style={{ color: fg2, fontSize: 13 }}>The body scrolls; the footer stays pinned below it.</div>
        </Drawer>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="open" type="boolean" description="Controls visibility" />
          <PropRow name="onClose" type="() => void" description="Called on Escape or backdrop click" />
          <PropRow name="title" type="ReactNode" description="Header title and the dialog's accessible name — a string, or inline content such as a name and a chip. Omit to render without a header title" />
          <PropRow name="headerAction" type="ReactNode" description="Actions in the header, before the close button" />
          <PropRow name="footer" type="ReactNode" description="Pinned below the scrolling body" />
          <PropRow name="hideClose" type="boolean" def="false" description="Leave out the close button; Escape and a backdrop click still close the drawer" />
          <PropRow name="position" type="'left' | 'right'" def="'right'" description="Edge the drawer slides in from" />
          <PropRow name="width" type="string" def="'320px'" description="Drawer width (any CSS length)" />
          <PropRow name="children" type="ReactNode" description="Drawer body" />
          <PropRow name="className" type="string" description="Additional class names applied to the drawer panel" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

const SHEET_SNAPS = [56, '62%', '100%'] as const

function SheetFrame({ children }: { children: ReactNode }) {
  // The sheet is pinned to the nearest positioned ancestor: this frame, standing in for a phone's screen.
  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: 375, height: 520, overflow: 'hidden', border: `1px solid ${border}`, borderRadius: 8 }}>
      <div style={{ padding: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} style={{ height: 80 + (i % 3) * 24, borderRadius: 8, border: `1px solid ${border}`, background: 'rgb(var(--canvas-bg-2))' }} />
        ))}
      </div>
      {children}
    </div>
  )
}

export function BottomSheetShowcase() {
  const [snap, setSnap] = useState(0)
  const [tab, setTab] = useState<string | number>('picks')

  return (
    <div>
      <PageHeader
        name="BottomSheet"
        description="A panel on the bottom edge of its positioned ancestor that rests at one of several heights: a peek showing a header, and taller ones. Not modal: no backdrop, focus trap or scroll lock, so the page behind stays operable."
      />
      <ShowcaseSection
        label="Peek, 62% and full height"
        description="snapPoints is [56, '62%', '100%']: a number is px, a string is a percent of the container (the frame here). The grab handle is a disclosure button: click or Enter moves to the next snap point and, from the last, back to the first; Arrow Up and Down move between them. A swipe on the handle or the header follows the pointer and settles on the nearest snap point, or on the next one in the direction of a fast fling."
      >
        <SheetFrame>
          <BottomSheet
            aria-label="Board"
            snapPoints={SHEET_SNAPS}
            header={
              <>
                <span style={{ fontWeight: 600, fontSize: 14 }}>Nook ideas</span>
                <Chip dot={false}>Interiors</Chip>
                <span style={{ marginLeft: 'auto', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)', fontSize: 11, color: fg3 }}>9 picks · 7 gens</span>
              </>
            }
          >
            <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 10px' }}>
              <SegmentedControl
                aria-label="Board sections"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'picks', label: 'Picks' },
                  { value: 'generate', label: 'Generate' },
                ]}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: fg2 }}>
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} style={{ padding: 10, borderRadius: 8, border: `1px solid ${border}` }}>
                  Pick {i + 1}
                </div>
              ))}
            </div>
          </BottomSheet>
        </SheetFrame>
      </ShowcaseSection>
      <ShowcaseSection label="Controlled" description="snap is the index into snapPoints. The page holds it, so a button outside the sheet can move it, and onSnapChange is told about the handle, the keys and a swipe. Without snap the sheet holds its own, starting at defaultSnap.">
        <DemoRow>
          {SHEET_SNAPS.map((_, i) => (
            <Button key={i} size="sm" variant={snap === i ? 'primary' : 'secondary'} onClick={() => setSnap(i)}>
              Snap {i}
            </Button>
          ))}
        </DemoRow>
        <SheetFrame>
          <BottomSheet aria-label="Details" snapPoints={SHEET_SNAPS} snap={snap} onSnapChange={setSnap} header={<span style={{ fontWeight: 600, fontSize: 14 }}>Details · snap {snap}</span>}>
            <p style={{ margin: 0, fontSize: 13, color: fg2 }}>The body stays mounted at the peek, inert, so what it holds keeps its state.</p>
          </BottomSheet>
        </SheetFrame>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="snapPoints" type="BottomSheetSnapPoint[]" description="The heights the sheet rests at, lowest first. A number is px; '62%' is a percent of the container, the nearest positioned ancestor. The first is the peek and must fit the handle (24px) and the header" />
          <PropRow name="snap" type="number" description="The snap point the sheet is at, as an index into snapPoints. Pass it with onSnapChange to control the sheet" />
          <PropRow name="defaultSnap" type="number" def="0" description="The snap point it starts at when uncontrolled" />
          <PropRow name="onSnapChange" type="(snap: number) => void" description="Called with the new index when the handle, an arrow key or a swipe moves the sheet to another snap point" />
          <PropRow name="header" type="ReactNode" description="What stays visible beside the handle at the peek. A swipe on it moves the sheet, a tap does not, so it may hold buttons" />
          <PropRow name="handleLabel" type="string" def="'Resize sheet'" description="The grab handle's accessible name" />
          <PropRow name="children" type="ReactNode" description="The body. Mounted at the peek and inert there" />
          <PropRow name="className / style / aria-label" type="" description="Applied to the sheet. z-index is 2, as DetailDrawer's: set another on a sheet that has to sit over a taller layer. Give the region an aria-label" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function SplitPaneShowcase() {
  const [controlled, setControlled] = useState(35)

  return (
    <div>
      <PageHeader name="SplitPane" description="Resizable two-pane layout. Drag the divider or use arrow keys to redistribute space between panes." />
      <ShowcaseSection label="Horizontal split (default)">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 200 }}>
          <SplitPane
            direction="horizontal"
            initialSplitPercent={40}
            first={
              <div style={{ padding: 16, fontSize: 13, color: fg2, height: '100%', boxSizing: 'border-box' }}>
                Left pane — drag the divider →
              </div>
            }
            second={
              <div style={{ padding: 16, fontSize: 13, color: fg2, height: '100%', boxSizing: 'border-box' }}>
                Right pane — expands as left shrinks
              </div>
            }
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Vertical split">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 240 }}>
          <SplitPane
            direction="vertical"
            initialSplitPercent={40}
            first={
              <div style={{ padding: 16, fontSize: 13, color: fg2, height: '100%', boxSizing: 'border-box' }}>
                Top pane
              </div>
            }
            second={
              <div style={{ padding: 16, fontSize: 13, color: fg2, height: '100%', boxSizing: 'border-box' }}>
                Bottom pane — drag the divider above
              </div>
            }
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Controlled split position">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: fg3, fontFamily: 'var(--font-mono)', minWidth: 80 }}>split: {Math.round(controlled)}%</span>
            <Button size="sm" variant="ghost" onClick={() => setControlled(25)}>25%</Button>
            <Button size="sm" variant="ghost" onClick={() => setControlled(50)}>50%</Button>
            <Button size="sm" variant="ghost" onClick={() => setControlled(75)}>75%</Button>
          </div>
          <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 160 }}>
            <SplitPane
              direction="horizontal"
              splitPercent={controlled}
              onSplitChange={setControlled}
              minSize={100}
              maxSize={600}
              first={
                <div style={{ padding: 16, fontSize: 13, color: fg2, height: '100%', boxSizing: 'border-box' }}>
                  Left pane
                </div>
              }
              second={
                <div style={{ padding: 16, fontSize: 13, color: fg2, height: '100%', boxSizing: 'border-box' }}>
                  Right pane
                </div>
              }
            />
          </div>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="direction" type="'horizontal' | 'vertical'" def="'horizontal'" description="Split orientation" />
          <PropRow name="initialSplitPercent" type="number" def="50" description="Starting split position as a percentage (uncontrolled)" />
          <PropRow name="splitPercent" type="number" description="Controlled split position as a percentage" />
          <PropRow name="onSplitChange" type="(percent: number) => void" description="Called when the split position changes" />
          <PropRow name="minSize" type="number" def="200" description="Minimum first-pane size in px" />
          <PropRow name="maxSize" type="number" def="800" description="Maximum first-pane size in px" />
          <PropRow name="first" type="ReactNode" description="Content for the first (left or top) pane" />
          <PropRow name="second" type="ReactNode" description="Content for the second (right or bottom) pane" />
          <PropRow name="dividerLabel" type="string" description="Accessible label for the divider element" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

const SOURCE_PARAGRAPHS = [
  { text: 'The payment service records each charge in the order store.', tone: 'emerald' as const, term: 'Payment service' },
  { text: 'A retry policy resubmits failed charges after a backoff.', tone: 'rose' as const, term: 'Retry policy' },
  { text: 'The checkout flow reads the cart and reserves inventory.', tone: 'amber' as const, term: 'Checkout flow' },
  { text: 'Inventory sync runs every five minutes against the warehouse.', tone: 'violet' as const, term: 'Inventory sync' },
  { text: 'A fraud check scores each order before capture.', tone: 'cyan' as const, term: 'Fraud check' },
  { text: 'The ledger keeps an append-only record of every movement.', tone: 'emerald' as const, term: 'Ledger' },
  { text: 'An audit log stores who changed what, and when.', tone: 'neutral' as const, term: 'Audit log' },
]

const SOURCE_MARKS: PaneRailMark[] = SOURCE_PARAGRAPHS.map((p, i) => ({
  id: `p${i}`,
  position: (i + 0.5) / SOURCE_PARAGRAPHS.length,
  tone: p.tone,
  label: p.term,
}))

const LIST_MARKS: PaneRailMark[] = Array.from({ length: 37 }, (_, i) => ({
  id: `op${i + 1}`,
  position: i / 36,
  tone: (['emerald', 'emerald', 'amber', 'rose', 'neutral'] as const)[i % 5],
  label: `Operation ${i + 1}`,
}))

export function PaneRailShowcase() {
  const [folded, setFolded] = useState(true)
  const [selected, setSelected] = useState(3)
  const [hovered, setHovered] = useState<string | null>(null)

  // The app owns the shortcut; the rail only shows it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      setFolded((f) => !f)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const hoveredMark = SOURCE_MARKS.find((m) => m.id === hovered)
  const paneStyle = { padding: 16, fontSize: 13, lineHeight: 1.65, color: fg2 }

  return (
    <div>
      <PageHeader
        name="PaneRail"
        description="A folded pane as a 40px rail: expand button, a map of the pane's items as toned marks, an amber notch at the selection, the pane's name and its key hint. The app decides when to show it."
      />
      <ShowcaseSection label="Fold and expand a source pane (press [)">
        <div style={{ display: 'flex', border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 300 }}>
          {folded ? (
            <PaneRail
              label="Source"
              shortcut="["
              marks={SOURCE_MARKS}
              selectedPosition={SOURCE_MARKS[selected].position}
              onExpand={() => setFolded(false)}
              onMarkClick={(id) => {
                setSelected(SOURCE_MARKS.findIndex((m) => m.id === id))
                setFolded(false)
              }}
              onMarkHover={(id) => setHovered(id)}
              onMarkLeave={() => setHovered(null)}
            />
          ) : (
            <div style={{ width: 280, borderRight: `1px solid ${border}`, overflow: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '6px 6px 0' }}>
                <Button variant="ghost" size="sm" aria-label="Fold Source" onClick={() => setFolded(true)}>
                  <Icon name="chevronLeft" size={14} />
                </Button>
              </div>
              {SOURCE_PARAGRAPHS.map((p, i) => (
                <p key={p.term} style={{ ...paneStyle, margin: 0, paddingTop: 4, paddingBottom: 4, fontWeight: i === selected ? 600 : 400 }}>
                  {p.text}
                </p>
              ))}
            </div>
          )}
          <div style={{ ...paneStyle, flex: 1 }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: fg3, marginBottom: 8 }}>
              Inspector
            </div>
            <div>Selected: {SOURCE_PARAGRAPHS[selected].term}</div>
            <div style={{ color: fg3 }}>Hovered mark: {hoveredMark ? hoveredMark.label : 'none'}</div>
          </div>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="List pane with a position label">
        <div style={{ display: 'flex', border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden', height: 300 }}>
          <PaneRail
            label="Operations"
            shortcut="]"
            marks={LIST_MARKS}
            selectedPosition={4 / 36}
            positionLabel="5 / 37"
            onExpand={() => undefined}
          />
          <div style={{ ...paneStyle, flex: 1 }}>Review content</div>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="label" type="string" required description="The pane's name, written up the rail; also names the expand button" />
          <PropRow name="onExpand" type="() => void" required description="Called by the expand button and by a click on the rail outside a handled mark" />
          <PropRow name="marks" type="PaneRailMark[]" def="[]" description="The pane's items: { id, position (0..1), tone?, label }" />
          <PropRow name="selectedPosition" type="number" description="Position (0..1) of the amber notch; omit for none" />
          <PropRow name="positionLabel" type="string" description="Short text under the map, e.g. '5 / 37'" />
          <PropRow name="shortcut" type="string" description="Key hint; also the expand button's aria-keyshortcuts. The app handles the key" />
          <PropRow name="side" type="'left' | 'right'" def="'left'" description="Edge the folded pane sits on: border and chevron face the content" />
          <PropRow name="expandLabel" type="string" def="`Expand ${label}`" description="Accessible name of the expand button" />
          <PropRow name="mapLabel" type="string" def="`${label} map`" description="Accessible name of the marks' vertical toolbar" />
          <PropRow name="onMarkClick" type="(id: string) => void" description="A mark was clicked or activated; without it a mark click expands the pane" />
          <PropRow name="onMarkHover" type="(id: string, anchor: HTMLElement) => void" description="Mouse enter or focus on a mark, with its element, for the app's hover card" />
          <PropRow name="onMarkLeave" type="(id: string) => void" description="Mouse leave or blur on a mark" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
