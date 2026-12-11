import { useMemo, useState } from 'react'
import { BranchMap, SegmentedControl, StatTile, chooseCenteredFold, foldCenteredHistory, layoutCenteredBranchMap, routeCenteredBranchMap, type BranchMapData } from '@tinkermonkey/heimdall-ui'
import { branchMapSample, BRANCH_MAP_SAMPLE_GROUPS } from '@/test-pages/fixtures/branchMapSample'
import { branchMapCenteredSubSample } from '@/test-pages/fixtures/branchMapCenteredSample'
import { houseOrganizingSnapshot } from '@/test-pages/fixtures/houseOrganizingSnapshot'
import { houseToCenteredBranchMap } from '@/test-pages/branchMap/houseCenteredAdapter'
import { PageHeader, ShowcaseSection, PropsTable, PropRow } from '../components/ShowcaseSection'

const fg1 = 'rgb(var(--canvas-fg-1))'
const fg2 = 'rgb(var(--canvas-fg-2))'
const fg3 = 'rgb(var(--canvas-fg-3))'
const border = 'rgb(var(--canvas-border))'
const mono = 'var(--font-mono)'

// ─── Code samples ──────────────────────────────────────────────────────────

const DATA_CODE = `import type { BranchMapData } from '@tinkermonkey/heimdall-ui'

const data: BranchMapData = {
  groups: [{ id: 'atlas', label: 'Atlas' }],
  stations: [
    { id: 'beta', group: 'atlas', label: 'Public beta', kind: 'stop', status: 'active', progress: [2, 5] },
    { id: 'engine', group: 'atlas', label: 'Keep the storage engine?', kind: 'decision', status: 'planned' },
    { id: 'ga', group: 'atlas', label: 'General availability', kind: 'stop', status: 'planned', after: ['beta'] },
  ],
  lines: [
    // from: null forks from the group's start marker; to: the station it delivers to.
    { id: 'bench', group: 'atlas', label: 'Benchmark the candidates', from: null, to: 'engine', status: 'active', style: 'dashed' },
    { id: 'docs', group: 'atlas', label: 'Operator docs', from: 'beta', to: 'ga', status: 'active', marks: { total: 5, emphasized: 1 } },
  ],
  links: [],
}`

const VIEW_CODE = `const [selected, setSelected] = useState<string | null>(null)
const [expanded, setExpanded] = useState<string[]>([])

<BranchMap
  data={data}                       // memoize: a new object re-runs the layout
  startLabel="NOW"
  selectedId={selected}
  onSelect={(id) => setSelected(id)}
  expanded={expanded}               // group and bundle ids drawn whole
  onExpandedChange={setExpanded}
  maxLanes={8}
  width="off"                       // or 'weight'
/>`

const CENTERED_CODE = `// One project: stations on the trunk, lines as lanes, tasks as items on a line.
const data: BranchMapData = {
  groups: [{ id: 'atlas', label: 'Atlas' }],
  stations: [
    { id: 'beta', group: 'atlas', label: 'Public beta', kind: 'stop', status: 'done', date: '2026-11-20', progress: [5, 5] },
    { id: 'ga', group: 'atlas', label: 'General availability', kind: 'stop', status: 'active', progress: [1, 4], after: ['beta'] },
  ],
  lines: [
    {
      id: 'docs', group: 'atlas', label: 'Operator docs', from: 'now', to: 'ga', status: 'active',
      items: [
        { kind: 'head', id: 'docs-h', label: 'Operator docs', status: 'active' },
        { kind: 'task', id: 'docs-1', label: 'Write the upgrade guide', status: 'open', next: true, meta: '#41' },
      ],
    },
  ],
  now: { id: 'now' },
}

// Fitted to the page width, folded history unless asked for; memoize data and layoutOptions.
// width="tasks" draws each line as wide as the tasks it carries; foldHistory={false} shows all history.
<BranchMap layout="centered" data={data} width="tasks" selectedId={selected} onSelect={(id) => setSelected(id)} />`

const HEADLESS_CODE = `import { layoutBranchMap, routeBranchMap, branchMapScene } from '@tinkermonkey/heimdall-ui'

const layout = layoutBranchMap(data, { maxLanes: 8 })  // positions, lanes, bundles, label boxes, issues
const scene = routeBranchMap(layout)                    // line, trunk and link geometry, from the layout alone
// or both at once: branchMapScene(data, options)`

const ADAPTER_CODE = `// In the app, not the library: a pure function from your records to BranchMapData.
const data = useMemo(() => houseToBranchMap(snapshot, { projects, horizon: 'forward' }), [projects])

<BranchMap data={data} startLabel="NOW" />`

function Code({ children }: { children: string }) {
  return (
    <pre
      style={{
        margin: '12px 0 0',
        padding: '12px 14px',
        background: 'rgb(var(--canvas-bg-2))',
        border: `1px solid ${border}`,
        borderRadius: 8,
        fontFamily: mono,
        fontSize: 12,
        lineHeight: 1.6,
        color: fg1,
        overflowX: 'auto',
      }}
    >
      {children}
    </pre>
  )
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.1em', color: fg3 }}>
      {children}
    </span>
  )
}

const listStyle = { margin: 0, paddingLeft: 18, fontSize: 12, color: fg2, lineHeight: 1.8 } as const

// ─── Page ──────────────────────────────────────────────────────────────────

export function BranchMapShowcase() {
  return (
    <div>
      <PageHeader
        name="BranchMap"
        description="A vertical metro map of how groups of work are organized: per group a trunk running down from a start marker, a line for each piece of work from where it starts to the station it delivers to, stations along the lines, and links between groups. The model is vocabulary-free; mapping a source onto it is the consuming app's job."
      />

      <BranchMapDemo />

      <CenteredDemo />

      <ShowcaseSection
        label="Where the idea comes from"
        description="The branch map combines three established forms; it interprets them rather than inventing a new one."
      >
        <ul style={listStyle}>
          <li>The metro map metaphor for abstract data: Nesbitt (IV 2004), and Stott, Rodgers et al.'s project plans as metro maps (IV 2005). Lines branch at 45° with rounded corners, as transit diagrams do.</li>
          <li>The commit graph (git log --graph): branches on lanes that are reused once free, after Pierre Vigier's "Commit graph drawing algorithms" (2019).</li>
          <li>Storylines and alluvial flows, for the optional width by weight: a fork takes a line's weight off the trunk and a join gives it back, in the manner of Minard's 1812 campaign map.</li>
        </ul>
      </ShowcaseSection>

      <ShowcaseSection
        label="The model"
        description="Groups, stations, lines and links. Ids are unique across all four; a duplicate, a dangling reference or a cycle is reported in the layout's issues, never thrown."
      >
        <ul style={listStyle}>
          <li>A station is a stop (circle) or a decision (diamond), with a status: planned, active, done, set-aside or dropped. A done station with a date sits above the start marker, in date order; the rest sit below it in dependency order (after, line from and to, dependency links).</li>
          <li>A line runs from a station, or from the group's start marker (from: null), to the station it delivers to, or to an open end (to: null). A line's status is planned (not started: muted and dashed, laid out like active), active, done, set-aside or dropped. Dropped lines end with a bar and never deliver, even with a to; style is solid, dashed or dotted; marks draw ticks along its run.</li>
          <li>A dependency link is an arrow from the station waited on to the waiting one, and it orders ranks across groups. A provides link is a dotted arch from a provider station to another group's start. Both are routed around the labels in their way. Links are one Tab stop after the stations and lines; arrow keys move between them and Enter or Space selects.</li>
          <li>The trunk is the heaviest chain of stops, unless the group states one (group.trunk).</li>
        </ul>
        <Code>{DATA_CODE}</Code>
      </ShowcaseSection>

      <ShowcaseSection
        label="Scale: the lane budget"
        description="A group draws at most maxLanes branch lanes (default 8). Past it, lines with the same fork (a station, or the start) and destination merge into one bundle with a count; if that is still over budget, the lightest lines left collapse into one 'N more' line. Activating a bundle or the 'N more' line adds its id to expanded and draws its lines ('N more' past the budget); the group toggle beside its name expands or collapses the whole group."
      >
        <Code>{VIEW_CODE}</Code>
      </ShowcaseSection>

      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="data" type="BranchMapData" description="Groups, stations, lines and links. Memoize it: a new object re-runs the layout." required />
          <PropRow name="selectedId" type="string | null" description="The selected station, line, link or group (controlled). A line drawn inside a bundle selects the bundle." />
          <PropRow name="onSelect" type="(id, item) => void" description="Click, Enter or Space selects; again clears. Escape and a click on empty canvas clear." />
          <PropRow name="hoveredId" type="string | null" description="The hovered or keyboard-focused item (controlled)." />
          <PropRow name="onHoverChange" type="(id, item) => void" description="Hover and keyboard focus." />
          <PropRow name="expanded" type="string[]" description="Group, bundle and 'N more' (more:<group>) ids drawn whole (controlled)." />
          <PropRow name="defaultExpanded" type="string[]" def="[]" description="Initial expanded when uncontrolled." />
          <PropRow name="onExpandedChange" type="(ids) => void" description="A bundle was activated, or a group toggled." />
          <PropRow name="renderTooltip" type="(item) => ReactNode" description="Hover detail in a floating box. Unset: native tooltips." />
          <PropRow name="startLabel" type="string" description="Text beside each group's start marker, such as NOW." />
          <PropRow name="maxLanes" type="number" def="8" description="Branch lanes per group before lines bundle." />
          <PropRow name="width" type="'off' | 'weight' | 'tasks'" def="'off'" description="'weight' widens lines and the trunk by the square root of weight (columns layout). 'tasks' (centered layout) draws each line as wide as the tasks it carries, on a linear scale per map, from the lightest lane (lineWidth.min) to the heaviest line (lineWidth.max)." />
          <PropRow name="lineWidth" type="{ min?: number; max?: number }" def="{ min: 2, max: 18 }" description="Centered layout with width='tasks': the lightest lane and the heaviest line, in px. Pass the range that suits the page, such as { max: 30 }." />
          <PropRow name="maxLabelWidth" type="number" def="180" description="Labels wrap to two lines at this width, then end with an ellipsis." />
          <PropRow name="layout" type="'columns' | 'centered'" def="'columns'" description="'centered' draws one project down the middle of the page (see the centered layout above): foldHistory, defaultFoldHistory, onFoldHistoryChange, showDropped, defaultShowDropped (default true), onShowDroppedChange (a control appears when there is dropped work), layoutOptions, and autoHeight on by default. Its callbacks get a BranchMapCenteredItem: a node (station or task) or a lane." />
          <PropRow name="rowGap, rankGap, laneGap, groupGap, minBranchRanks" type="number" description="Spacing. laneGap defaults to 24." />
          <PropRow name="measureText" type="(text, role) => number" description="Label width in px. Unset: measured with a canvas in the map's fonts." />
          <PropRow name="initialView" type="'top' | 'start' | 'fit'" def="'top'" description="Where the view opens. 'start' scrolls to the start markers; 'fit' fits the whole map in the view (never past 1:1) and fits again when the set of groups changes. 'top' and 'start' are read at mount." />
          <PropRow name="showToolbar" type="boolean" def="true" description="The built-in GraphToolbar: zoom in, zoom out, zoom to fit, lock and fullscreen. Zoom to fit is the same fit as initialView 'fit'." />
          <PropRow name="toolbarPosition" type="GraphToolbarPosition" def="'bottom-right'" description="Any of the 4 corners or 4 edge-centers." />
          <PropRow name="fullscreenContainerRef" type="RefObject<HTMLElement>" description="Ancestor to fullscreen instead of the map, so chrome around it stays visible." />
          <PropRow name="locked" type="boolean" description="Freezes pan and zoom by wheel, drag, touch and keyboard (controlled). The toolbar buttons and zoom to fit still work." />
          <PropRow name="defaultLocked" type="boolean" def="false" description="Initial locked when uncontrolled. true with autoHeight unless set." />
          <PropRow name="autoHeight" type="boolean" def="false" description="For a map in a scrolling page: fits the container's width (never past 1:1) and takes the content's height at that zoom. Opens locked; reserves a 60px band below the content for the toolbar (moved to the bottom edge) so it never covers the map; locked, wheel and touch scroll the page and the toolbar's zoom in and out are disabled. Refits when the width, the groups, an expand or collapse, or the fonts change. Unlocking keeps the height; locking again snaps back to the fit." />
          <PropRow name="onLockedChange" type="(locked) => void" description="The lock button was toggled." />
        </PropsTable>
      </ShowcaseSection>

      <ShowcaseSection
        label="Headless layout"
        description="Placement and routing are separate, pure stages with no DOM, so a layout can be computed, tested or serialized without the view."
      >
        <Code>{HEADLESS_CODE}</Code>
      </ShowcaseSection>

      <ShowcaseSection
        label="Mapping a source"
        description="The library knows nothing of where the data comes from. The test page ?example=branch-map maps House's project organization onto it (src/test-pages/branchMap/houseBranchMapAdapter.ts): projects to groups, milestones to stops, gates to decisions, workstreams to lines, depends_on across projects to dependency links, interfaces to provides links."
      >
        <Code>{ADAPTER_CODE}</Code>
      </ShowcaseSection>
    </div>
  )
}

const HOUSE_CENTERED_DATA = { ...houseToCenteredBranchMap(houseOrganizingSnapshot, { project: 'heimdall' }), fold: undefined }
const SUBS_CENTERED_DATA = { ...branchMapCenteredSubSample, fold: undefined }

const countTasks = (data: BranchMapData) => data.lines.reduce((n, l) => n + (l.items ?? []).filter((i) => i.kind === 'task').length, 0)

function LegendItem({ children, swatch }: { children: React.ReactNode; swatch: React.ReactNode }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: mono, fontSize: 11, color: fg2 }}>
      {swatch}
      {children}
    </span>
  )
}

function CenteredDemo() {
  const [selected, setSelected] = useState<string | null>(null)
  const [folded, setFolded] = useState(true)
  const [weighted, setWeighted] = useState(false)
  const [subs, setSubs] = useState(false)

  const data = subs ? SUBS_CENTERED_DATA : HOUSE_CENTERED_DATA
  const fold = useMemo(() => chooseCenteredFold(data), [data])
  const shown = folded ? foldCenteredHistory(data) : data
  const stats = useMemo(() => {
    const stops = data.stations.filter((s) => s.kind === 'stop').length
    const decisions = data.stations.filter((s) => s.kind === 'decision').length
    return { stops, decisions, lines: data.lines.length, tasks: countTasks(data) }
  }, [data])
  const foldedAway = (n: number | undefined) => (folded && n ? `${n} folded into the history plate` : undefined)
  const weights = useMemo(
    () => (weighted ? routeCenteredBranchMap(layoutCenteredBranchMap(shown), { width: 'tasks' }).weights : undefined),
    [weighted, shown],
  )
  const summary = fold?.summary

  return (
    <ShowcaseSection
      label="Centered layout"
      description={'layout="centered" draws one project down the middle of the page: milestones and decisions as plates on the trunk, workstreams as lanes either side carrying their tasks, Now as an amber tag with what has landed above it and what is in play below, and dashed routes where one piece of work waits on another. It fits the width of the page and takes the height of its content, so the page scrolls and the map needs no pan or zoom. History before the last landed station is folded into one plate; the control at the top shows all of it. The map below is Heimdall\'s own project, mapped from a House snapshot of 2026-11-25 by an adapter in the test pages. "With sub-workstream" swaps in a hand-written sample of the same project from 2026-12-09, with an illustrative sub-workstream that is not in House: it forks from the head of its parent, runs one column out and rejoins above the station the parent delivers into.'}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
        <StatTile label="MILESTONES" value={stats.stops} color="cyan" meta={foldedAway(summary?.stops)} />
        <StatTile label="DECISIONS" value={stats.decisions} color="violet" meta={foldedAway(summary?.decisions)} />
        <StatTile label="WORKSTREAMS" value={stats.lines} color="emerald" meta={foldedAway(summary?.lines)} />
        <StatTile label="TASKS" value={stats.tasks} color="amber" meta={foldedAway(summary?.tasks)} />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eyebrow>History</Eyebrow>
          <SegmentedControl
            aria-label="History"
            value={folded ? 'folded' : 'all'}
            onChange={(v) => setFolded(v === 'folded')}
            options={[{ value: 'folded', label: 'Folded' }, { value: 'all', label: 'All' }]}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eyebrow>Line width</Eyebrow>
          <SegmentedControl
            aria-label="Line width"
            value={weighted ? 'tasks' : 'off'}
            onChange={(v) => setWeighted(v === 'tasks')}
            options={[{ value: 'off', label: 'Even' }, { value: 'tasks', label: 'Tasks carried' }]}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eyebrow>Data</Eyebrow>
          <SegmentedControl
            aria-label="Data"
            value={subs ? 'subs' : 'house'}
            onChange={(v) => setSubs(v === 'subs')}
            options={[{ value: 'house', label: 'From House' }, { value: 'subs', label: 'With sub-workstream' }]}
          />
        </div>
        <span style={{ fontFamily: mono, fontSize: 11, color: fg3 }}>{selected ? `selected ${selected}` : 'nothing selected'}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20, marginBottom: 10 }} data-testid="centered-legend">
        <LegendItem swatch={<svg width="28" height="8" aria-hidden="true"><path d="M1,4 H27" stroke="currentColor" strokeWidth="2" /></svg>}>workstream lane</LegendItem>
        <LegendItem swatch={<svg width="28" height="8" aria-hidden="true"><path d="M1,4 H27" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" /></svg>}>waits on other work</LegendItem>
        {weights && (
          <LegendItem
            swatch={
              <svg width="56" height={weights.maxWidth + 2} aria-hidden="true">
                <path d={`M2,${weights.maxWidth / 2 + 1} H28`} stroke="currentColor" strokeWidth={weights.minWidth} />
                <path d={`M30,${weights.maxWidth / 2 + 1} H54`} stroke="currentColor" strokeWidth={weights.maxWidth} />
              </svg>
            }
          >
            width = tasks carried, {weights.minWeight} to {weights.maxWeight}
          </LegendItem>
        )}
      </div>
      <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
        <BranchMap
          layout="centered"
          data={data}
          width={weighted ? 'tasks' : 'off'}
          foldHistory={folded}
          onFoldHistoryChange={setFolded}
          selectedId={selected}
          onSelect={(id: string | null) => setSelected(id)}
        />
      </div>
      <Code>{CENTERED_CODE}</Code>
    </ShowcaseSection>
  )
}

function BranchMapDemo() {
  const [selected, setSelected] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string[]>([])
  const [width, setWidth] = useState<'off' | 'weight'>('off')
  const wide = BRANCH_MAP_SAMPLE_GROUPS.twentyLines

  return (
    <ShowcaseSection
      label="Sample"
      description="Four groups: a small one with a stated trunk and dated done stations, two past the lane budget (20 lines to 9 destinations, and 17 lines to 15), and one on the receiving end of links."
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eyebrow>Width</Eyebrow>
          <SegmentedControl
            aria-label="Width"
            value={width}
            onChange={(v) => setWidth(v as 'off' | 'weight')}
            options={[{ value: 'off', label: 'Off' }, { value: 'weight', label: 'Weight' }]}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eyebrow>{wide}</Eyebrow>
          <SegmentedControl
            aria-label={`Draw ${wide}`}
            value={expanded.includes(wide) ? 'expanded' : 'bundled'}
            onChange={(v) => setExpanded((cur) => (v === 'expanded' ? [...cur, wide] : cur.filter((id) => id !== wide)))}
            options={[{ value: 'bundled', label: 'Bundled' }, { value: 'expanded', label: 'Expanded' }]}
          />
        </div>
        <span style={{ fontFamily: mono, fontSize: 11, color: fg3 }}>{selected ? `selected ${selected}` : 'nothing selected'}</span>
      </div>
      <div style={{ height: 560, border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
        <BranchMap
          data={branchMapSample}
          startLabel="NOW"
          width={width}
          selectedId={selected}
          onSelect={(id: string | null) => setSelected(id)}
          expanded={expanded}
          onExpandedChange={setExpanded}
          style={{ height: '100%' }}
        />
      </div>
    </ShowcaseSection>
  )
}
