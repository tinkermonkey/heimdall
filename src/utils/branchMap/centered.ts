/**
 * The centered branch map: one group laid out with its trunk down the middle, history above Now,
 * and every line a lane beside it. A pure and deterministic function from `BranchMapData` to
 * `CenteredBranchMapLayout`: no DOM (text widths come from `options.measureText` or an estimate),
 * no iteration to converge.
 *
 * Stages:
 * 1. validate and choose: duplicate ids and dangling references go to `issues`, never thrown;
 *    the trunk is every station no line carries: done ones above Now in date order (then `rank`, then id), the rest
 *    below it by `rank` then id, each placed after what it follows (`after`); a fold starts the trunk at one station and puts
 *    a plate above it;
 * 2. nodes and edges: the trunk plates in order, and per lane a node for each item; edges for the
 *    trunk, each lane's fork, steps and join, and every wait;
 * 3. rows (centeredRows.ts): the longest path, shared across all lanes;
 * 4. columns (centeredColumns.ts): spans, width groups, sides and columns;
 * 5. heights: a row is as tall as its tallest label at its column width, plus a gap.
 *
 * Seams: routing (#495) reads the layout alone (`nodes`, `lanes`, `edges`, `rows`); the fold pass
 * (centeredFold.ts) chooses `fold.from` and the summary before the layout runs.
 *
 * Labels sit beside their dot on the side away from the trunk; plates are centered on it. See
 * design-reference/branch-map/README.md.
 */
import { orderCenteredLanes, assignCenteredColumns, type ColumnLane } from './centeredColumns'
import { placeCenteredRows } from './centeredRows'
import { CENTERED_BRANCH_MAP_TEXT, centeredTaskRuns, wrapCenteredRuns } from './centeredText'
import type {
  BranchMapData,
  BranchMapIssue,
  BranchMapLine,
  BranchMapLineItem,
  BranchMapStation,
  CenteredBranchMapEdge,
  CenteredBranchMapHeadInfo,
  CenteredBranchMapLane,
  CenteredBranchMapLayout,
  CenteredBranchMapNode,
  CenteredBranchMapNodeKind,
  CenteredBranchMapOptions,
  CenteredBranchMapResolvedOptions,
  CenteredBranchMapRow,
  CenteredBranchMapTextRole,
} from './types'

export const CENTERED_BRANCH_MAP_DEFAULTS: Readonly<Omit<CenteredBranchMapResolvedOptions, 'group'>> = {
  width: 1440,
  margin: 36,
  top: 0,
  plateWidth: 232,
  trunkHalfWidth: 128,
  maxColumnWidth: 300,
  rowGap: 6,
}

/** Fixed plate sizes: Now is narrow and short, a fold plate is a fixed height. */
export const CENTERED_BRANCH_MAP_PLATE = { nowWidth: 124, nowHeight: 52, foldHeight: 54 } as const

/** From a lane's line to its dot, and from the dot to its text; the right pad keeps text off the next column. */
const DOT_INSET = 16
const TEXT_INSET = 14
const TEXT_PAD = 10
const MIN_TEXT_WIDTH = 40

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** A station's `rank`, lower first; a station without one (or with NaN) comes after every ranked one. */
const rankOf = (s: BranchMapStation) => (typeof s.rank === 'number' && !Number.isNaN(s.rank) ? s.rank : Infinity)
const cmpRank = (a: BranchMapStation, b: BranchMapStation) => {
  const x = rankOf(a)
  const y = rankOf(b)
  return x === y ? 0 : x < y ? -1 : 1
}

/** The order of landed trunk stations (above Now): by date (undated first), then `rank`, then id. */
export const compareLandedStations = (a: BranchMapStation, b: BranchMapStation) => cmp(a.date ?? '', b.date ?? '') || cmpRank(a, b) || cmp(a.id, b.id)
/** The order of open trunk stations (below Now) that nothing else orders: by `rank`, then id. */
export const compareOpenStations = (a: BranchMapStation, b: BranchMapStation) => cmpRank(a, b) || cmp(a.id, b.id)

export function resolveCenteredBranchMapOptions(options: CenteredBranchMapOptions = {}, group = ''): CenteredBranchMapResolvedOptions {
  return {
    group: options.group ?? group,
    width: options.width ?? CENTERED_BRANCH_MAP_DEFAULTS.width,
    margin: options.margin ?? CENTERED_BRANCH_MAP_DEFAULTS.margin,
    top: options.top ?? CENTERED_BRANCH_MAP_DEFAULTS.top,
    plateWidth: options.plateWidth ?? CENTERED_BRANCH_MAP_DEFAULTS.plateWidth,
    trunkHalfWidth: options.trunkHalfWidth ?? CENTERED_BRANCH_MAP_DEFAULTS.trunkHalfWidth,
    maxColumnWidth: options.maxColumnWidth ?? CENTERED_BRANCH_MAP_DEFAULTS.maxColumnWidth,
    rowGap: options.rowGap ?? CENTERED_BRANCH_MAP_DEFAULTS.rowGap,
  }
}

/** A task's one-line text: label, meta, steps, next and what it waits on. */
export function centeredTaskText(item: Extract<BranchMapLineItem, { kind: 'task' }>): string {
  return centeredTaskRuns(item)
    .map((r) => r.text)
    .join('  ')
}

interface Draft {
  id: string
  kind: CenteredBranchMapNodeKind
  lane: string | null
  text: string
  station?: BranchMapStation
  item?: BranchMapLineItem
}

export function layoutCenteredBranchMap(data: BranchMapData, rawOptions: CenteredBranchMapOptions = {}): CenteredBranchMapLayout {
  const issues: BranchMapIssue[] = []
  const issue = (kind: BranchMapIssue['kind'], message: string, ids: string[]) => issues.push({ kind, message, ids })
  const seen = new Set<string>()
  const claim = (id: string, what: string) => {
    if (!seen.has(id)) {
      seen.add(id)
      return true
    }
    issue('duplicate-id', `Duplicate id ${id} (a ${what}); the later one is ignored.`, [id])
    return false
  }

  // ---- 1. validate and choose ------------------------------------------------------------
  const groups = data.groups.filter((g) => claim(g.id, 'group'))
  let groupId = rawOptions.group ?? groups[0]?.id ?? ''
  if (rawOptions.group !== undefined && !groups.some((g) => g.id === rawOptions.group)) {
    issue('dangling-reference', `Option group ${rawOptions.group} is not a group; the first group is drawn.`, [rawOptions.group])
    groupId = groups[0]?.id ?? ''
  }
  const options = resolveCenteredBranchMapOptions({ ...rawOptions, group: groupId }, groupId)
  const measure = rawOptions.measureText

  const stations = new Map<string, BranchMapStation>()
  for (const s of [...data.stations].sort((a, b) => cmp(a.id, b.id))) {
    if (!claim(s.id, 'station')) continue
    if (!groups.some((g) => g.id === s.group)) {
      issue('dangling-reference', `Station ${s.id} names an unknown group ${s.group}; it is left out.`, [s.id, s.group])
      continue
    }
    if (s.group === groupId) stations.set(s.id, s)
  }
  const now = data.now && claim(data.now.id, 'now marker') ? data.now : undefined
  const foldId = data.fold?.id ?? 'fold'
  const fold = data.fold && claim(foldId, 'fold plate') ? data.fold : undefined
  const lines = [...data.lines].filter((l) => claim(l.id, 'line') && l.group === groupId).sort((a, b) => cmp(a.id, b.id))

  // Items: tasks and heads claim their id; a station item points at a station of the group.
  const onLane = new Map<string, string>() // station id -> line id
  const itemsOf = new Map<string, BranchMapLineItem[]>()
  for (const line of lines) {
    const kept: BranchMapLineItem[] = []
    for (const item of line.items ?? []) {
      if (item.kind === 'station') {
        if (!stations.has(item.id)) issue('dangling-reference', `Line ${line.id} carries station ${item.id}, which is not a station of the group; it is left out.`, [line.id, item.id])
        else if (onLane.has(item.id)) issue('duplicate-id', `Station ${item.id} is carried by more than one line; the later one is ignored.`, [item.id])
        else {
          onLane.set(item.id, line.id)
          kept.push(item)
        }
      } else if (claim(item.id, item.kind)) kept.push(item)
    }
    if (kept.length === 0) issue('empty-line', `Line ${line.id} carries nothing; it is left out.`, [line.id])
    else itemsOf.set(line.id, kept)
  }

  // The trunk: stations no line carries. Done ones above Now (dated, in date order; undated
  // first), the rest below it, each after what it follows.
  const trunkStations = [...stations.values()].filter((s) => !onLane.has(s.id))
  const above = orderFollowing(trunkStations.filter((s) => s.status === 'done'), compareLandedStations, issue)
  const below = orderFollowing(trunkStations.filter((s) => s.status !== 'done'), compareOpenStations, issue)
  const order: string[] = [...above.map((s) => s.id), ...(now ? [now.id] : []), ...below.map((s) => s.id)]

  // Fold: the trunk starts at `from`; what is above it is folded.
  const folded = new Set<string>()
  let foldFrom = -1
  if (fold) {
    foldFrom = order.indexOf(fold.from)
    const nowAt = now ? order.indexOf(now.id) : Infinity
    if (foldFrom < 0 || foldFrom > nowAt || fold.from === now?.id) {
      issue('dangling-reference', `Fold starts at ${fold.from}, which is not a trunk station at or above Now; the history is not folded.`, [fold.id ?? 'fold', fold.from])
      foldFrom = -1
    } else for (const id of order.slice(0, foldFrom)) folded.add(id)
  }
  const folding = fold && foldFrom >= 0 ? fold : undefined
  const visibleTrunk = folding ? order.slice(foldFrom) : order
  const trunkIds = folding ? [foldId, ...visibleTrunk] : visibleTrunk

  // A line that ends in the folded part is left out, with what it carries.
  const hiddenLines: string[] = []
  const hiddenItems = new Set<string>()
  const lanesIn: BranchMapLine[] = []
  for (const line of lines) {
    if (!itemsOf.has(line.id)) continue
    if (isHiddenByFold(line, folded)) {
      hiddenLines.push(line.id)
      hiddenItems.add(line.id)
      for (const item of itemsOf.get(line.id)!) hiddenItems.add(item.id)
    } else lanesIn.push(line)
  }

  // ---- 2. nodes and edges ----------------------------------------------------------------
  const drafts: Draft[] = []
  const draft = new Map<string, Draft>()
  const add = (d: Draft) => {
    drafts.push(d)
    draft.set(d.id, d)
  }
  if (folding) add({ id: foldId, kind: 'fold', lane: null, text: folding.label })
  for (const id of visibleTrunk) {
    if (id === now?.id) add({ id, kind: 'now', lane: null, text: now.label ?? 'Now' })
    else add({ id, kind: 'station', lane: null, text: stations.get(id)!.label, station: stations.get(id) })
  }
  const nodesOf = new Map<string, string[]>()
  for (const line of lanesIn) {
    const ids: string[] = []
    for (const item of itemsOf.get(line.id)!) {
      if (item.kind === 'station') add({ id: item.id, kind: 'station', lane: line.id, text: stations.get(item.id)!.label, station: stations.get(item.id), item })
      else add({ id: item.id, kind: item.kind, lane: line.id, text: item.kind === 'task' ? centeredTaskText(item) : item.label, item })
      ids.push(item.id)
    }
    nodesOf.set(line.id, ids)
  }
  const laneIds = new Set(lanesIn.map((l) => l.id))

  /** The node an id names: a node, a folded station (its plate), or a line (its first or last node). */
  const resolve = (id: string, end: 'first' | 'last'): string | null => {
    if (draft.has(id)) return id
    if (folding && (folded.has(id) || hiddenItems.has(id))) return foldId
    if (laneIds.has(id)) {
      const ids = nodesOf.get(id)!
      return end === 'first' ? ids[0] : ids[ids.length - 1]
    }
    return null
  }

  const edges: CenteredBranchMapEdge[] = []
  const edgeKeys = new Set<string>()
  const link = (from: string, to: string, kind: CenteredBranchMapEdge['kind'], lane?: string) => {
    const key = `${kind}|${from}|${to}`
    if (from === to || edgeKeys.has(key)) return
    edgeKeys.add(key)
    edges.push(lane === undefined ? { from, to, kind } : { from, to, kind, lane })
  }
  for (let i = 0; i + 1 < trunkIds.length; i++) link(trunkIds[i], trunkIds[i + 1], 'trunk')

  const attach = new Map<string, string | null>() // lane -> node it forks from
  for (const line of lanesIn) {
    const mine = nodesOf.get(line.id)!
    let from = line.from === null ? (trunkIds[0] ?? null) : resolve(line.from, 'first')
    if (line.from !== null && from === null) {
      issue('dangling-reference', `Line ${line.id} forks from ${line.from}, which is not on the map; it forks from the start of the trunk.`, [line.id, line.from])
      from = trunkIds[0] ?? null
    } else if (from !== null && draft.get(from)!.lane === line.id) {
      issue('cycle', `Line ${line.id} forks from one of its own items; it forks from the start of the trunk.`, [line.id, from])
      from = trunkIds[0] ?? null
    }
    attach.set(line.id, from)
    if (from !== null) link(from, mine[0], 'fork', line.id)
    for (let i = 0; i + 1 < mine.length; i++) link(mine[i], mine[i + 1], 'lane', line.id)
    // A dropped line never delivers: it ends in its bar even when it names a destination, and the
    // destination does not wait on it.
    if (line.to !== null && line.status !== 'dropped') {
      const to = resolve(line.to, 'last')
      if (to === null) issue('dangling-reference', `Line ${line.id} ends at ${line.to}, which is not on the map; it is left open.`, [line.id, line.to])
      else if (draft.get(to)!.lane === line.id) issue('cycle', `Line ${line.id} ends on one of its own items; it is left open.`, [line.id, to])
      else link(mine[mine.length - 1], to, 'join', line.id)
    }
  }
  // The trunk's order already honours what its stations follow, so a wait between two trunk nodes adds nothing.
  const onTrunkIds = new Set(trunkIds)
  const wait = (from: string, to: string) => {
    if (!(onTrunkIds.has(from) && onTrunkIds.has(to))) link(from, to, 'wait')
  }
  const follow = (id: string, after: readonly string[] | undefined) => {
    for (const a of after ?? []) {
      const from = resolve(a, 'last')
      if (from === null) issue('dangling-reference', `${id} follows ${a}, which is not on the map; it is ignored.`, [id, a])
      else wait(from, id)
    }
  }
  for (const d of drafts) follow(d.id, d.item?.kind === 'task' ? d.item.after : d.station?.after)
  for (const l of data.links ?? []) {
    if (l.kind !== 'dependency') continue
    const from = resolve(l.from, 'last')
    const to = resolve(l.to, 'first')
    if (from !== null && to !== null) wait(from, to)
  }

  // ---- 3. rows -----------------------------------------------------------------------------
  const rowed = placeCenteredRows(drafts.map((d) => d.id), edges)
  if (rowed.cyclic.length) issue('cycle', `Nodes ${rowed.cyclic.join(', ')} wait on each other; one wait of each cycle is ignored.`, rowed.cyclic)
  const rowOf = (id: string) => rowed.rows.get(id)!
  const lastRow = drafts.length ? Math.max(...rowed.rows.values()) : -1

  // ---- 4. spans, columns, widths ----------------------------------------------------------
  const spans: ColumnLane[] = lanesIn.map((line) => {
    const mine = nodesOf.get(line.id)!
    const from = attach.get(line.id) ?? null
    const toId = line.to === null || line.status === 'dropped' ? null : resolve(line.to, 'last')
    const to = toId !== null && draft.get(toId)!.lane !== line.id ? toId : null
    const parent = from !== null ? draft.get(from)!.lane ?? undefined : undefined
    return {
      id: line.id,
      fromRow: from === null ? 0 : rowOf(from),
      toRow: to !== null ? rowOf(to) : rowOf(mine[mine.length - 1]) + (line.status === 'dropped' ? 0 : 1),
      side: line.side,
      column: line.column,
      parent,
    }
  })
  const cx = options.width / 2
  const slots = new Map(
    assignCenteredColumns(spans, {
      sideWidth: Math.max(MIN_TEXT_WIDTH, cx - options.trunkHalfWidth - options.margin),
      maxColumnWidth: options.maxColumnWidth,
    }).map((s) => [s.id, s]),
  )
  const laneOf = new Map(lanesIn.map((l) => [l.id, l]))
  const lanes: CenteredBranchMapLane[] = orderCenteredLanes(spans).map((span) => {
    const slot = slots.get(span.id)!
    const line = laneOf.get(span.id)!
    const sign = slot.side === 'right' ? 1 : -1
    const x = cx + sign * (options.trunkHalfWidth + slot.column * slot.columnWidth + DOT_INSET)
    const textWidth = Math.max(MIN_TEXT_WIDTH, slot.columnWidth - DOT_INSET - TEXT_INSET - TEXT_PAD)
    const mine = nodesOf.get(span.id)!
    const toId = line.to === null || line.status === 'dropped' ? null : resolve(line.to, 'last')
    return {
      id: span.id,
      line,
      side: slot.side,
      column: slot.column,
      widthGroup: slot.widthGroup,
      columnWidth: slot.columnWidth,
      x,
      textX: sign > 0 ? x + TEXT_INSET : x - TEXT_INSET - textWidth,
      textWidth,
      fromRow: span.fromRow,
      toRow: span.toRow,
      from: attach.get(span.id) ?? null,
      to: toId !== null && draft.get(toId)!.lane !== span.id ? toId : null,
      parent: null,
      nodes: mine,
    }
  })
  const laneById = new Map(lanes.map((l) => [l.id, l]))

  // Heads: the tasks done of total under each (up to the lane's next head), and the lanes that fork from it.
  const heads = new Map<string, CenteredBranchMapHeadInfo>()
  for (const l of lanes) {
    let current: CenteredBranchMapHeadInfo | undefined
    for (const item of itemsOf.get(l.id)!) {
      if (item.kind === 'head') heads.set(item.id, (current = { tasks: [0, 0], subs: [] }))
      else if (item.kind === 'task' && current) current.tasks = [current.tasks[0] + (item.status === 'done' ? 1 : 0), current.tasks[1] + 1]
    }
  }
  for (const l of lanes) {
    const from = l.from === null ? undefined : draft.get(l.from)
    if (from?.kind !== 'head' || from.lane === l.id) continue
    l.parent = from.id
    heads.get(from.id)!.subs.push(l.id)
  }

  // ---- 5. heights and positions -------------------------------------------------------------
  // The lines the view draws: it breaks the same text with the same function.
  const textLines = (d: Draft, width: number, role: CenteredBranchMapTextRole) =>
    wrapCenteredRuns(d.item?.kind === 'task' ? centeredTaskRuns(d.item) : [{ text: d.text, tone: 'label' }], width, role, measure).length
  const heightOf = (d: Draft): number => {
    const t = CENTERED_BRANCH_MAP_TEXT
    if (d.kind === 'now') return CENTERED_BRANCH_MAP_PLATE.nowHeight
    if (d.kind === 'fold') return CENTERED_BRANCH_MAP_PLATE.foldHeight
    if (d.lane === null) return 14 + textLines(d, options.plateWidth - 52, 'plate') * t.plate.lineHeight + 15 + 10
    const width = laneById.get(d.lane)!.textWidth
    if (d.kind === 'head') return Math.max(22, textLines(d, width, 'head') * t.head.lineHeight + 16 + 4)
    if (d.kind === 'task') return Math.max(20, textLines(d, width, 'task') * t.task.lineHeight + 6)
    return textLines(d, width, 'station') * t.station.lineHeight + 18 + 8
  }
  const heights = new Map(drafts.map((d) => [d.id, heightOf(d)]))
  const rowHeight = new Array<number>(lastRow + 1).fill(12) // an empty row is a small gap
  for (const d of drafts) rowHeight[rowOf(d.id)] = Math.max(rowHeight[rowOf(d.id)], heights.get(d.id)!)
  const rows: CenteredBranchMapRow[] = []
  let y = options.top
  for (let r = 0; r <= lastRow; r++) {
    rows.push({ index: r, y, height: rowHeight[r] })
    y += rowHeight[r] + options.rowGap
  }

  const nodes: CenteredBranchMapNode[] = drafts.map((d) => {
    const row = rowOf(d.id)
    const cy = rows[row].y + rows[row].height / 2
    const h = heights.get(d.id)!
    const lane = d.lane === null ? null : laneById.get(d.lane)!
    const base = { id: d.id, kind: d.kind, row, y: cy, lane: d.lane, onTrunk: lane === null, text: d.text }
    const extra = { ...(d.station ? { station: d.station } : {}), ...(d.item ? { item: d.item } : {}), ...(heads.has(d.id) ? { head: heads.get(d.id) } : {}) }
    if (lane === null) {
      const w = d.kind === 'now' ? CENTERED_BRANCH_MAP_PLATE.nowWidth : options.plateWidth
      return { ...base, x: cx, box: { x: cx - w / 2, y: cy - h / 2, width: w, height: h }, anchor: 'middle' as const, ...extra }
    }
    return {
      ...base,
      x: lane.x,
      box: { x: lane.textX, y: cy - h / 2, width: lane.textWidth, height: h },
      anchor: lane.side === 'right' ? ('start' as const) : ('end' as const),
      ...extra,
    }
  })

  return {
    options,
    group: groupId,
    trunk: trunkIds,
    nodes,
    lanes,
    edges,
    rows,
    ...(folding ? { fold: { id: foldId, label: folding.label, ...(folding.summary ? { summary: folding.summary } : {}), lines: hiddenLines } } : {}),
    bounds: { x: 0, y: 0, width: options.width, height: (rows.length ? y - options.rowGap : options.top) + options.margin },
    issues,
  }
}

/** A line the fold leaves out: it ends in the folded part, or it was dropped from there. */
export function isHiddenByFold(line: Pick<BranchMapLine, 'from' | 'to' | 'status'>, folded: ReadonlySet<string>): boolean {
  return (line.to !== null && folded.has(line.to)) || (line.status === 'dropped' && line.from !== null && folded.has(line.from))
}

/** Stations in `compare` order (which must not depend on input order), but each after the ones it follows. A cycle is reported and broken in `compare` order. */
export function orderFollowing(
  stations: readonly BranchMapStation[],
  compare: (a: BranchMapStation, b: BranchMapStation) => number,
  issue: (kind: BranchMapIssue['kind'], message: string, ids: string[]) => void,
): BranchMapStation[] {
  const rest = [...stations].sort(compare)
  const ids = new Set(rest.map((s) => s.id))
  const placed = new Set<string>()
  const out: BranchMapStation[] = []
  while (rest.length) {
    let k = rest.findIndex((s) => (s.after ?? []).every((a) => !ids.has(a) || placed.has(a)))
    if (k < 0) {
      issue('cycle', `Stations ${rest.map((s) => s.id).join(', ')} follow each other; they are placed in sorted order.`, rest.map((s) => s.id))
      k = 0
    }
    const [s] = rest.splice(k, 1)
    placed.add(s.id)
    out.push(s)
  }
  return out
}
