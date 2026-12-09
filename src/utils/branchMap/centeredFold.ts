/**
 * The fold pass for the centered branch map: before the layout runs, it chooses what to fold.
 * Everything before the last landed station collapses into one plate at the top of the trunk;
 * the plate carries a date range and counts of what it hides. A pure and deterministic function
 * of `BranchMapData`: no DOM, no layout.
 *
 * The pass only chooses. `layoutCenteredBranchMap` does the folding itself, from `data.fold`:
 * it starts the trunk at `fold.from`, draws a running lane that began in the folded part as
 * starting from the plate, and leaves out a lane that began and ended inside it. Showing all
 * history is not folding: the caller leaves the pass out.
 *
 * The pass reads the trunk the way the layout does (a station no line carries; done ones above
 * Now in date order, each after what it follows), so `from` is always a trunk station the layout
 * accepts. See design-reference/branch-map/README.md, "Folding history".
 */
import { isHiddenByFold, orderFollowing } from './centered'
import type { BranchMapData, BranchMapFold, BranchMapFoldSummary, BranchMapStation } from './types'

export interface CenteredFoldOptions {
  /** Group to fold. Default: the first group, as the layout draws. */
  group?: string
  /** Id of the plate. Default `fold`. */
  id?: string
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** `MM-DD` when both dates are in one year, else the whole dates. */
function dateRange(dates: readonly string[]): string {
  if (dates.length === 0) return 'History'
  const sorted = [...dates].sort(cmp)
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  const short = first.slice(0, 4) === last.slice(0, 4)
  const fmt = (d: string) => (short ? d.slice(5) : d)
  return first === last ? `History, ${fmt(first)}` : `History, ${fmt(first)} to ${fmt(last)}`
}

/**
 * The fold the centered map opens on, or `undefined` when there is nothing to fold: fewer than
 * two landed trunk stations above Now (the last one stays visible, so there must be one before
 * it). `from` is the last landed station; the label is the date range of what is folded; the
 * summary counts what the plate hides: stations that landed (stops and decisions, the trunk's
 * and those on a folded lane), the lines left out and the tasks they carried.
 */
export function chooseCenteredFold(data: BranchMapData, options: CenteredFoldOptions = {}): BranchMapFold | undefined {
  const groupId = options.group ?? data.groups[0]?.id
  if (groupId === undefined) return undefined

  const stations = data.stations.filter((s) => s.group === groupId)
  const lines = data.lines.filter((l) => l.group === groupId)
  const onLane = new Set(lines.flatMap((l) => (l.items ?? []).flatMap((i) => (i.kind === 'station' ? [i.id] : []))))

  const landed = orderFollowing(
    stations.filter((s) => !onLane.has(s.id) && s.status === 'done'),
    (a, b) => cmp(a.date ?? '', b.date ?? '') || cmp(a.id, b.id),
    () => {}, // the layout reports a cycle
  )
  if (landed.length < 2) return undefined

  const from = landed[landed.length - 1]
  const foldedStations = landed.slice(0, -1)
  const folded = new Set(foldedStations.map((s) => s.id))
  const hidden = lines.filter((l) => isHiddenByFold(l, folded))

  const byId = new Map<string, BranchMapStation>(stations.map((s) => [s.id, s]))
  const counted = [...foldedStations]
  for (const line of hidden) for (const item of line.items ?? []) if (item.kind === 'station' && byId.has(item.id)) counted.push(byId.get(item.id)!)
  const tasks = hidden.reduce((n, l) => n + (l.items ?? []).filter((i) => i.kind === 'task').length, 0)

  const summary: BranchMapFoldSummary = {
    stops: counted.filter((s) => s.kind === 'stop').length,
    decisions: counted.filter((s) => s.kind === 'decision').length,
    lines: hidden.length,
    tasks,
  }
  return {
    ...(options.id !== undefined ? { id: options.id } : {}),
    label: dateRange(foldedStations.flatMap((s) => (s.date ? [s.date] : []))),
    from: from.id,
    summary,
  }
}

/**
 * `data` with the history folded: `data.fold` is set to `chooseCenteredFold`'s answer. Data that
 * already has a `fold` (the caller chose) or has nothing to fold comes back as it is.
 */
export function foldCenteredHistory(data: BranchMapData, options: CenteredFoldOptions = {}): BranchMapData {
  if (data.fold) return data
  const fold = chooseCenteredFold(data, options)
  return fold ? { ...data, fold } : data
}
