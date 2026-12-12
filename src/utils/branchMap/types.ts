/**
 * Types for the branch map: a vertical metro map of how groups of work are organized. Each group
 * is a column with a trunk running down from its start marker; lines branch off the trunk, run
 * along their own lane and end at the station they deliver to; stations sit on the lines; links
 * cross between groups. See design-reference/branch-map/README.md.
 *
 * The model is vocabulary-free: it knows groups, stations, lines and links, not where they come
 * from. Mapping a source onto it is the consuming app's job.
 *
 * Three stages, each a pure function (layout.ts):
 * - `layoutBranchMap(data, options)` → `BranchMapLayout`: placement only (positions, lanes,
 *   bundles, label boxes). No DOM: text widths come from `options.measureText` or an estimate.
 * - `routeBranchMap(layout)` → `BranchMapScene`: line, trunk and link geometry, read from the
 *   layout alone.
 * - `branchMapScene(data, options)`: both.
 *
 * The same model also describes one group as a centered map (see "Centered map" below): items on
 * a line, lines that start on a line, a Now marker and a folded history. The columns layout
 * ignores those fields; `layoutCenteredBranchMap` (centered.ts) reads them.
 */
import type { Point } from '../graph'

// ---- Input ---------------------------------------------------------------------------------

/** `stop` is drawn as a circle, `decision` as a diamond. */
export type BranchMapStationKind = 'stop' | 'decision'

export type BranchMapStationStatus = 'planned' | 'active' | 'done' | 'set-aside' | 'dropped'

/**
 * `planned` is work not started: laid out like `active`, drawn muted and dashed, in step with a
 * proposed (planned) station's dashed outline. `dropped` ends with a bar (a dead end) and never
 * delivers, even with a `to`.
 */
export type BranchMapLineStatus = 'planned' | 'active' | 'done' | 'set-aside' | 'dropped'

export type BranchMapLineStyle = 'solid' | 'dashed' | 'dotted'

/**
 * - `dependency`: an arrow from the station waited on (`from`) to the waiting one (`to`). It also
 *   orders ranks, so the waiting station is placed below.
 * - `provides`: a dotted arch from a provider station (`from`) to another group's start (`to`, a
 *   group id).
 */
export type BranchMapLinkKind = 'dependency' | 'provides'

/** One group: a column with its own trunk. */
export interface BranchMapGroup {
  id: string
  label: string
  /** Palette index into `--graph-layer-<n>`. Unset: by the group's order. */
  color?: number
  /**
   * Waypoints: station ids of this group, top to bottom, that its trunk must pass through. The
   * rest of the trunk is still derived (the heaviest chain of stops), between and around them.
   */
  trunk?: readonly string[]
}

/** A station on a group's map. */
export interface BranchMapStation {
  id: string
  /** Id of the group it belongs to. */
  group: string
  label: string
  kind: BranchMapStationKind
  status: BranchMapStationStatus
  /** ISO date. A `done` station with a date is placed above the start marker, in date order. */
  date?: string
  /** Ids of stations (in any group) this one follows. Orders ranks; drawn as no link of its own. */
  after?: readonly string[]
  /**
   * Centered layout: the order of stations nothing else orders, lower first. It breaks ties between
   * open stations below Now, and between landed stations above it with the same date, before the
   * id; `after` still wins. A station without a rank comes after the ranked ones. Any finite
   * number; only the order matters.
   */
  rank?: number
  /** Criteria or parts met of total, as `[met, total]`. */
  progress?: readonly [number, number]
  /** Waits on something still open. Set by the caller. */
  blocked?: boolean
  /** Passed through untouched, for the caller's callbacks. */
  data?: unknown
}

/** Ticks along a line's run: `total` marks, the first `emphasized` of them highlighted. */
export interface BranchMapLineMarks {
  total: number
  emphasized?: number
}

/** A line: a branch from where it starts to where it delivers. */
export interface BranchMapLine {
  id: string
  /** Id of the group it belongs to. */
  group: string
  label: string
  /**
   * Where it forks from. A station id; `null`: the group's start marker. The centered layout also
   * takes the Now marker's id, a line id (its first item) or an item id, so a line can start on
   * another line.
   */
  from: string | null
  /**
   * Where it delivers. A station id; `null`: an open end. The centered layout also takes a line id
   * (its last item) or an item id, so a line can end on another line.
   */
  to: string | null
  status: BranchMapLineStatus
  /** Default `solid`. */
  style?: BranchMapLineStyle
  /** Drives width (with `width: 'weight'`) and which lines bundle first. Default 1. */
  weight?: number
  marks?: BranchMapLineMarks
  /** What the line carries, first to last. Read by the centered layout only. */
  items?: readonly BranchMapLineItem[]
  /** Centered layout: which side of the trunk the line runs on. Unset: its parent's side, else alternating. */
  side?: BranchMapSide
  /** Centered layout: preferred column, 0 nearest the trunk. Honoured when free over the line's whole span. */
  column?: number
  /** Passed through untouched, for the caller's callbacks. */
  data?: unknown
}

/** A link between groups. */
export interface BranchMapLink {
  id: string
  kind: BranchMapLinkKind
  /** A station id, or a group id for that group's start marker. */
  from: string
  /** A station id, or a group id for that group's start marker. */
  to: string
  label?: string
}

/**
 * The branch map's input. Ids are unique across groups, stations, lines and links; a duplicate
 * or a reference to an unknown id is reported in `BranchMapLayout.issues`, never thrown.
 */
export interface BranchMapData {
  groups: readonly BranchMapGroup[]
  stations: readonly BranchMapStation[]
  lines: readonly BranchMapLine[]
  links?: readonly BranchMapLink[]
  /** Centered layout: the marker between what has landed and what is in play. */
  now?: BranchMapNow
  /** Centered layout: the history folded away above the trunk. */
  fold?: BranchMapFold
}

// ---- Centered map: the model ---------------------------------------------------------------

export type BranchMapSide = 'left' | 'right'

/** One thing a line carries, in order. Ids are unique across everything in `BranchMapData`. */
export type BranchMapLineItem = BranchMapTaskItem | BranchMapHeadItem | BranchMapStationItem

/** A task on a line: a dot with a label. */
export interface BranchMapTaskItem {
  kind: 'task'
  id: string
  label: string
  status: 'open' | 'done'
  /** The one to pick up next. */
  next?: boolean
  /** Short text after the label, such as an issue number. */
  meta?: string
  /** Steps done of total, as `[done, total]`. */
  steps?: readonly [number, number]
  /** Text for what it waits on, drawn after the label. */
  waits?: string
  /** Ids of items or stations (any line) this one follows. Orders rows; drawn as no link of its own. */
  after?: readonly string[]
  /** Passed through untouched, for the caller's callbacks. */
  data?: unknown
}

/** A heading on a line: names the run of tasks that follows it. */
export interface BranchMapHeadItem {
  kind: 'head'
  id: string
  label: string
  status: BranchMapLineStatus
  /**
   * Text for what the run waits on outside the map (another project's milestone, a task), drawn
   * as `waits for …` in the wait tone on a line of its own under the label, so the label stays the
   * run's name. Something on the map is better drawn as a link.
   */
  waits?: string
  data?: unknown
}

/** A station the line reaches on the way: the id of a `BranchMapStation` that sits on the line, not the trunk. */
export interface BranchMapStationItem {
  kind: 'station'
  /** Id of the station. */
  id: string
}

/**
 * Now: a marker on the trunk. Stations that are done and dated sit above it, in date order;
 * every other station of the group sits below it. Open lines fork from it (`from: now.id`).
 */
export interface BranchMapNow {
  id: string
  /** Default `Now`. */
  label?: string
}

/** Counts for the folded plate. */
export interface BranchMapFoldSummary {
  stops?: number
  decisions?: number
  lines?: number
  tasks?: number
}

/**
 * Folded history. The trunk starts at the station `from`; the stations above it are folded into
 * one plate. A line that ends in the folded part is left out, and so is a dropped line that forked
 * from it; any other line that forks from it forks from the plate. Choosing `from` and the summary is the caller's, or the fold pass's.
 */
export interface BranchMapFold {
  /** Id of the plate. Default `fold`. */
  id?: string
  label: string
  /** Station id: the first trunk station that stays visible. */
  from: string
  summary?: BranchMapFoldSummary
}

// ---- Options -------------------------------------------------------------------------------

/**
 * `off`: every line one width. `weight`: width grows with weight (square root), trunk included; the
 * columns layout's. `tasks`: width is the tasks a line carries, on a linear scale; the centered
 * layout's (the columns layout draws `tasks` as `off`).
 */
export type BranchMapWidthMode = 'off' | 'weight' | 'tasks'

/** `spur`: stations no line leads to sit on one dotted planned line per group, in rank order. */
export type BranchMapLooseStations = 'spur'

/** What a label names: a station, a line (at its fork) or a group (its header). */
export type BranchMapLabelRole = 'station' | 'line' | 'group'

/**
 * Text width in px for a label, injected so layout stays headless. Unset: a character-width
 * estimate.
 */
export type BranchMapMeasureText = (text: string, role: BranchMapLabelRole) => number

export interface BranchMapOptions {
  /** Between the sub-rows of one rank band. */
  rowGap?: number
  /** Between rank bands. */
  rankGap?: number
  /** Between lanes. Default 24. */
  laneGap?: number
  /** Between groups. */
  groupGap?: number
  /** Ranks a line spans at least (fork, run, join). */
  minBranchRanks?: number
  /** Branch lanes a group draws at most before its lines bundle. Default 8. */
  maxLanes?: number
  /** Group and bundle ids drawn whole: their lines are not bundled. */
  expanded?: readonly string[]
  /** Default `off`. */
  width?: BranchMapWidthMode
  /** Labels wrap to two lines at this width, then end with an ellipsis. Default 180. */
  maxLabelWidth?: number
  measureText?: BranchMapMeasureText
  /** Default `spur`. */
  looseStations?: BranchMapLooseStations
}

/** The options a layout ran with, defaults filled in. Serializable: `measureText` is left out. */
export interface BranchMapResolvedOptions {
  rowGap: number
  rankGap: number
  laneGap: number
  groupGap: number
  minBranchRanks: number
  maxLanes: number
  expanded: string[]
  width: BranchMapWidthMode
  maxLabelWidth: number
  looseStations: BranchMapLooseStations
}

// ---- Layout (placement) --------------------------------------------------------------------

export interface BranchMapGroupCounts {
  /** Input lines in the group, bundled or not. */
  lines: number
  stops: number
  decisions: number
  blocked: number
  /** Input lines drawn inside a bundle or an "N more" line. */
  bundled: number
}

export interface BranchMapGroupLayout {
  id: string
  label: string
  /** Column order, from 0. */
  index: number
  /** Resolved palette index into `--graph-layer-<n>`. */
  color: number
  /** Left edge. */
  x: number
  /** Lanes plus the widest placed label. */
  width: number
  /** The trunk's x (lane 0). */
  trunkX: number
  /** The start marker: where the trunk begins and `from: null` lines fork. */
  start: Point
  /** Branch lanes used, the trunk not counted. */
  lanes: number
  /** Station ids on the trunk, top to bottom. */
  trunk: string[]
  counts: BranchMapGroupCounts
}

export interface BranchMapStationLayout {
  id: string
  group: string
  x: number
  y: number
  /** Dependency rank: 0 is the start marker's band, negative is dated done work above it. */
  rank: number
  /** 0 is the trunk. */
  lane: number
  onTrunk: boolean
  station: BranchMapStation
}

/**
 * - `line`: one input line.
 * - `bundle`: input lines with the same fork (a station, or the start) and destination, drawn as one.
 * - `more`: the lightest lines left over the lane budget, drawn as one "N more" line.
 * - `spur`: the dotted planned line that carries stations no line leads to.
 */
export type BranchMapLineKind = 'line' | 'bundle' | 'more' | 'spur'

/** A line as placed, before routing. */
export interface BranchMapLineLayout {
  /** The input line's id for `line`; a stable generated id otherwise (usable in `expanded`). */
  id: string
  kind: BranchMapLineKind
  group: string
  label: string
  status: BranchMapLineStatus
  style: BranchMapLineStyle
  /** The input weight, or the members' sum. */
  weight: number
  marks?: BranchMapLineMarks
  lane: number
  /** Station it forks from; `null` for the group's start marker. */
  from: string | null
  /** Station it ends at; `null` for an open end. */
  to: string | null
  /** Where it leaves and where it arrives. */
  y1: number
  y2: number
  /** Stations along it, for a `spur`. */
  stops: string[]
  /** Input line ids it draws: itself for `line`, its members for `bundle` and `more`. */
  members: string[]
  /** The input line, for `line`. */
  line?: BranchMapLine
}

/** A placed label. Boxes never overlap each other, a station mark or another group. */
export interface BranchMapLabelBox {
  role: BranchMapLabelRole
  /** The station, line or group it names. */
  target: string
  group: string
  text: string
  /** The text as drawn: one or two lines, the last ending in an ellipsis when cut. */
  lines: string[]
  truncated: boolean
  /** Top-left corner. */
  x: number
  y: number
  width: number
  height: number
  /** Which side of the box the text is anchored to. */
  anchor: 'start' | 'end'
}

/** A label with no clear spot, left for hover and the inspector. */
export interface BranchMapUnplacedLabel {
  role: BranchMapLabelRole
  target: string
  group: string
  text: string
}

/** Links as validated, endpoints resolved. */
export interface BranchMapLinkLayout {
  id: string
  kind: BranchMapLinkKind
  /** Station id, or group id for a start marker (`fromGroupStart`). */
  from: string
  to: string
  fromGroupStart: boolean
  toGroupStart: boolean
  label?: string
}

export type BranchMapIssueKind = 'duplicate-id' | 'dangling-reference' | 'cycle' | 'invalid-trunk' | 'empty-line'

/** Something in the input the layout could not use as given. */
export interface BranchMapIssue {
  kind: BranchMapIssueKind
  message: string
  /** The ids involved. */
  ids: string[]
}

export interface BranchMapBounds {
  x: number
  y: number
  width: number
  height: number
}

/** Output of `layoutBranchMap`: positions only. */
export interface BranchMapLayout {
  options: BranchMapResolvedOptions
  groups: BranchMapGroupLayout[]
  stations: BranchMapStationLayout[]
  lines: BranchMapLineLayout[]
  links: BranchMapLinkLayout[]
  labels: BranchMapLabelBox[]
  unplacedLabels: BranchMapUnplacedLabel[]
  bounds: BranchMapBounds
  issues: BranchMapIssue[]
}

// ---- Scene (routed) ------------------------------------------------------------------------

/**
 * How a line ends: rejoins the trunk or another line (`join`), stops at its own station
 * (`station`), stops with no destination (`open`), or was dropped (`dead`).
 */
export type BranchMapLineEnd = 'join' | 'station' | 'open' | 'dead'

/** The straight piece along a line's lane, where ticks go. */
export interface BranchMapRun {
  x: number
  y1: number
  y2: number
}

export interface BranchMapRoutedLine extends BranchMapLineLayout {
  points: Point[]
  /** SVG path, corners rounded. */
  path: string
  run: BranchMapRun | null
  end: BranchMapLineEnd
  /** Stroke width in px. */
  width: number
}

/** A straight piece of a trunk with its own weight and width. */
export interface BranchMapTrunkSegment {
  from: Point
  to: Point
  weight: number
  width: number
}

export interface BranchMapTrunk {
  group: string
  x: number
  y1: number
  y2: number
  path: string
  /** One segment when `width` is `off`; with `weight`, a fork takes weight off and a join gives it back. */
  segments: BranchMapTrunkSegment[]
}

export interface BranchMapRoutedLink extends BranchMapLinkLayout {
  /** The corners of its orthogonal route, start first; it keeps clear of every label box. */
  points: Point[]
  /** The route with rounded corners, as an SVG path. */
  path: string
  /** Where its label goes: the middle of its longest horizontal stretch. */
  mid: Point
}

/** Output of `routeBranchMap`: the layout plus geometry. */
export interface BranchMapScene extends BranchMapLayout {
  lines: BranchMapRoutedLine[]
  links: BranchMapRoutedLink[]
  trunks: BranchMapTrunk[]
}

// ---- Centered map: layout ------------------------------------------------------------------

/** `station` and `now` and `fold` are plates on the trunk; `head`, `task` and `station` on a lane are dots with labels. */
export type CenteredBranchMapNodeKind = 'station' | 'now' | 'fold' | 'head' | 'task'

/** What a centered label's text is, for `measureText`. */
export type CenteredBranchMapTextRole = 'plate' | 'station' | 'head' | 'task'

/** Text width in px, injected so layout stays headless. Unset: a character-width estimate. */
export type CenteredBranchMapMeasureText = (text: string, role: CenteredBranchMapTextRole) => number

export interface CenteredBranchMapOptions {
  /** Id of the group drawn. Default: the first group. */
  group?: string
  /** Width of the map. The trunk runs down its middle. Default 1440. */
  width?: number
  /** Space kept round the map. Default 36. */
  margin?: number
  /** Y of the top of the first row. Default 0. */
  top?: number
  /** Width of a plate on the trunk. Default 232. */
  plateWidth?: number
  /** From the trunk to the first column's edge. Default 128. */
  trunkHalfWidth?: number
  /** A column is never wider. Default 300. */
  maxColumnWidth?: number
  /** Between rows. Default 6. */
  rowGap?: number
  measureText?: CenteredBranchMapMeasureText
}

/** The options a centered layout ran with, defaults filled in. Serializable: `measureText` is left out. */
export interface CenteredBranchMapResolvedOptions {
  group: string
  width: number
  margin: number
  top: number
  plateWidth: number
  trunkHalfWidth: number
  maxColumnWidth: number
  rowGap: number
}

/** A placed node: a plate on the trunk, or a dot with its label on a lane. */
export interface CenteredBranchMapNode {
  id: string
  kind: CenteredBranchMapNodeKind
  /** Shared by every lane: a node sits one row below everything it follows. */
  row: number
  /** The trunk's x for a plate, the lane's x for a dot. */
  x: number
  /** The middle of its row. */
  y: number
  /** The plate on the trunk, or the label's box beside the dot. */
  box: BranchMapBounds
  /** Id of the lane it is on; `null` on the trunk. */
  lane: string | null
  onTrunk: boolean
  /** Which side of the dot the label is on: `end` of its box is at the dot for a left lane. Plates: `middle`. */
  anchor: 'start' | 'end' | 'middle'
  /** The label as one string; for a task, with its meta, steps and wait. */
  text: string
  /** The station, for `station`. */
  station?: BranchMapStation
  /** The item, for a lane node. */
  item?: BranchMapLineItem
  /** What a workstream's head counts, for `head`. */
  head?: CenteredBranchMapHeadInfo
}

/** What a head says about the workstream it names. */
export interface CenteredBranchMapHeadInfo {
  /** Tasks done and total under this head: from it to the lane's next head, or the lane's end. */
  tasks: readonly [number, number]
  /** Ids of the lanes that fork from this head: its sub-workstreams. Nested deeper, they count their own. */
  subs: string[]
}

/** A lane: one line placed beside the trunk. */
export interface CenteredBranchMapLane {
  /** The input line's id. */
  id: string
  line: BranchMapLine
  side: BranchMapSide
  /** 0 is nearest the trunk. */
  column: number
  /** Lanes whose spans overlap share a width group and a column width. */
  widthGroup: number
  columnWidth: number
  /** The x of the lane's line and dots. */
  x: number
  /** Where the lane's labels run: left edge and width. */
  textX: number
  textWidth: number
  /** First and last row it occupies: from where it starts to where it ends (an open lane ends one row below its last node). */
  fromRow: number
  toRow: number
  /** Node id it starts from: where its `from` resolves, else the first trunk node. `null` only when the map has no trunk. */
  from: string | null
  /** Node id it ends at; `null` for an open end. */
  to: string | null
  /**
   * Id of the head it forks from, when that head is on another lane: the lane is a sub-workstream
   * of that head's workstream. A fork from a task, a station, the trunk or Now leaves it `null`.
   */
  parent: string | null
  /** Its own nodes, first to last. */
  nodes: string[]
}

/** Why one node follows another. `trunk`: next on the trunk; `lane`: next on a lane; `fork` and `join`: a lane's ends; `wait`: an `after` or dependency link. */
export type CenteredBranchMapEdgeKind = 'trunk' | 'lane' | 'fork' | 'join' | 'wait'

export interface CenteredBranchMapEdge {
  from: string
  to: string
  kind: CenteredBranchMapEdgeKind
  /** The lane, for `lane`, `fork` and `join`. */
  lane?: string
}

export interface CenteredBranchMapRow {
  index: number
  /** Top edge. */
  y: number
  height: number
}

/** Output of `layoutCenteredBranchMap`: positions only; routing reads it alone. */
export interface CenteredBranchMapLayout {
  options: CenteredBranchMapResolvedOptions
  /** The group drawn. */
  group: string
  /** Node ids on the trunk, top to bottom, plates included. */
  trunk: string[]
  nodes: CenteredBranchMapNode[]
  lanes: CenteredBranchMapLane[]
  edges: CenteredBranchMapEdge[]
  rows: CenteredBranchMapRow[]
  /** The fold, as drawn. `lines`: ids of the lines left out because they end in the folded part. */
  fold?: { id: string; label: string; summary?: BranchMapFoldSummary; lines: string[] }
  bounds: BranchMapBounds
  issues: BranchMapIssue[]
}

// ---- Centered map: scene (routed) ----------------------------------------------------------

/** How a lane ends: it rejoins a plate or another lane (`join`), stops open with a fading tail (`open`), or was dropped and ends in a bar (`dropped`). */
export type CenteredBranchMapLaneEnd = 'join' | 'open' | 'dropped'

/** One piece of a lane's route, drawn at one width. */
export interface CenteredBranchMapRoutedSegment {
  points: Point[]
  path: string
  /** Stroke width in px. */
  width: number
  casing: number
  /** Tasks the lane carries along this piece. With weights off, 0. */
  weight: number
}

/** A lane's route: leaves where it forks, passes through each of its dots, and ends. */
export interface CenteredBranchMapRoutedLane {
  /** The lane's id. */
  id: string
  side: BranchMapSide
  /** The corners of the route, first to last: the fork point, each dot of the lane, the end. */
  points: Point[]
  /** The route with rounded corners, as an SVG path. */
  path: string
  /** Stroke width in px: the widest the lane gets. Every piece of `segments` is this wide with weights off. */
  width: number
  /** Width of the white casing drawn under the route so crossings read: `width` plus `CENTERED_BRANCH_MAP_ROUTE.casing`. */
  casing: number
  /** Tasks the lane carries where it ends. With weights off, 0. */
  weight: number
  /**
   * The route in pieces, first to last, each one width: a lane steps up where a later workstream
   * starts and where a sub-workstream rejoins, and each step starts a piece. One piece with weights off.
   */
  segments: CenteredBranchMapRoutedSegment[]
  /** Stroke width at each of the lane's nodes (by node id), so a dot or a head square can grow with the line under it. */
  nodeWidths: Record<string, number>
  end: CenteredBranchMapLaneEnd
  /** Node ids it forks from and rejoins; `null` for an open or dropped end. */
  from: string | null
  to: string | null
  /** Open end: the short tail past the last dot, drawn fading, as wide as the lane's last piece. */
  tail?: { points: Point[]; path: string; width: number }
  /** Dropped end: the bar across the end of the route. */
  bar?: { x1: number; x2: number; y: number }
  /** The route runs from above the Now marker to below it: done work whose destination is still open. */
  crossesNow: boolean
}

/** A piece of the trunk between two neighbouring nodes, centre to centre. */
export interface CenteredBranchMapRoutedTrunk {
  from: string
  to: string
  points: Point[]
  path: string
  /** Stroke width in px. */
  width: number
  /** Tasks the trunk carries along this piece; a planned piece, what it will carry once the lanes headed for its station land. With weights off, 0. */
  weight: number
  /** Heads into a station that has not landed. With weights on it is drawn as a pale band, at the width it will carry there. */
  planned: boolean
}

/** A wait: from just below the item waited on, across in the row gap, down beside the waiting item and into it. */
export interface CenteredBranchMapRoutedWait {
  from: string
  to: string
  points: Point[]
  path: string
  /** The arrowhead: three points of a chevron whose tip is the last of `points`' end. */
  arrow: Point[]
  arrowPath: string
  /** Stroke width in px. */
  width: number
}

/** Options of `routeCenteredBranchMap`. */
export interface CenteredBranchMapRouteOptions {
  /** `tasks`: line width is the tasks a line carries, scaled per map from its lightest lane to its heaviest line (`centeredLineWidth`). Anything else: every lane one width. Default `off`. */
  width?: BranchMapWidthMode
  /** Width of the lightest lane, in px. Default `CENTERED_BRANCH_MAP_WIDTH.min`. */
  minWidth?: number
  /** Width of the heaviest line, in px. Default `CENTERED_BRANCH_MAP_WIDTH.max`. */
  maxWidth?: number
}

/** The scale a scene drew its widths on; the page draws the legend ("Width = tasks carried, `minWeight` to `maxWeight`") from it. */
export interface CenteredBranchMapWeights {
  /** `tasks` when line widths are weights, else `off`. */
  mode: 'off' | 'tasks'
  minWidth: number
  maxWidth: number
  /** Tasks on the lightest lane (branch) on the map: it draws at `minWidth`. 0 with weights off. */
  minWeight: number
  /** Tasks on the heaviest line anywhere on the map (usually the trunk at its end): it draws at `maxWidth`. 0 with weights off. */
  maxWeight: number
}

/** Output of `routeCenteredBranchMap`: the layout plus geometry. */
export interface CenteredBranchMapScene extends CenteredBranchMapLayout {
  weights: CenteredBranchMapWeights
  trunks: CenteredBranchMapRoutedTrunk[]
  routes: CenteredBranchMapRoutedLane[]
  waits: CenteredBranchMapRoutedWait[]
}
