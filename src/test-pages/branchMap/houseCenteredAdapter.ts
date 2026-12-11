/**
 * House → centered branch map. Maps one House project onto the centered model (`BranchMapData`
 * for `layout="centered"`): a trunk of milestones and gates with a Now marker, and a lane for
 * each workstream carrying its tasks. The columns adapter (houseBranchMapAdapter.ts) draws many
 * projects side by side; this one draws one project down the page. Like it, this file is the only
 * place that knows House, and it stays in the test pages.
 *
 * | House                              | Centered branch map                                    |
 * |------------------------------------|--------------------------------------------------------|
 * | project                            | the one group                                           |
 * | milestone                          | `stop` station on the trunk                             |
 * | gate                               | `decision` station on the trunk                         |
 * | workstream                         | lane: a head, then its open tasks, from where it starts |
 * |                                    | to its `leads_to`                                       |
 * | nested workstream (`parent`)       | sub-workstream: a lane that forks from its parent's     |
 * |                                    | head and rejoins at its own `leads_to`, else its        |
 * |                                    | parent's                                                |
 * | now                                | the Now marker; an open workstream with no station it   |
 * |                                    | waits on or is opened by forks from it                  |
 * | the fold                           | `chooseCenteredFold`'s answer, set on `data.fold`       |
 * | open stations nothing orders       | `rank`: active before proposed or planned (set aside    |
 * |                                    | last), then the most done first (see below), then ref   |
 *
 * An open station's share done is the tasks done of the tasks in the workstreams that lead to it
 * (a sub-workstream that rejoins its parent counts for the parent's destination), as the snapshot
 * counts them: done over done, in progress and open. A station nothing leads to has none, 0.
 *
 * House's snapshot names a workstream's open tasks (`openTasks`) but only counts the finished
 * ones, so a lane carries its open tasks; the finished ones are not drawn. A closed workstream
 * forks from the latest closed station that opened it or that it waited on. An open one forks
 * from the latest station, open or closed, that it waits on or that a gate opened it from (an
 * open one, below Now, before a closed one), and from Now only when it has none. An active
 * workstream with no task started or done (the snapshot's `tasks` counts) is `planned`.
 */
import { chooseCenteredFold } from '../../utils/branchMap'
import type {
  BranchMapData,
  BranchMapLine,
  BranchMapLineItem,
  BranchMapLineStatus,
  BranchMapStation,
} from '../../utils/branchMap'
import type { HouseGate, HouseMilestone, HouseOrganizingSnapshot, HouseWorkstream } from '../fixtures/houseOrganizingTypes'
import { GATE_STATUS, HOUSE_PROJECT_COLORS, MILESTONE_STATUS, WORKSTREAM_STATUS, workstreamStyle } from './houseBranchMapAdapter'

export interface HouseCenteredOptions {
  /** The project to draw. Default: the first in the snapshot. */
  project?: string
  /** Id of the Now marker. Default `now`. */
  nowId?: string
  /** Set `data.fold` to the fold pass's answer. Default false: the map folds on its own. */
  fold?: boolean
}

type Node = { kind: 'milestone'; record: HouseMilestone } | { kind: 'gate'; record: HouseGate }

const isOpen = (n: Node) => (n.kind === 'milestone' ? n.record.status !== 'reached' && n.record.status !== 'dropped' : n.record.status !== 'decided' && n.record.status !== 'dropped')
const closedOn = (n: Node) => (n.kind === 'milestone' ? n.record.reachedOn : n.record.decidedOn)

/** Maps one project of the snapshot to the centered map's input. Pure and deterministic; an unknown project gives an empty map. */
export function houseToCenteredBranchMap(snapshot: HouseOrganizingSnapshot, options: HouseCenteredOptions = {}): BranchMapData {
  const project = options.project ?? snapshot.projects[0]?.id
  const info = snapshot.projects.find((p) => p.id === project)
  const nowId = options.nowId ?? 'now'
  if (!info) return { groups: [], stations: [], lines: [] }

  const nodes = new Map<string, Node>()
  for (const m of snapshot.milestones) if (m.project === project) nodes.set(m.ref, { kind: 'milestone', record: m })
  for (const g of snapshot.gates) if (g.project === project) nodes.set(g.ref, { kind: 'gate', record: g })

  // What a station follows: what it waits on, and the gates that open it.
  const openedBy = new Map<string, string[]>()
  for (const g of snapshot.gates) for (const o of g.opens) if (nodes.has(g.ref) && nodes.has(o)) openedBy.set(o, [...(openedBy.get(o) ?? []), g.ref])

  // Share of tasks done in the workstreams leading to each station, for ranking the open ones.
  const projectStreams = snapshot.workstreams.filter((w) => w.project === project)
  const streamOf = new Map(projectStreams.map((w) => [w.ref, w]))
  const destinationOf = (w: HouseWorkstream): string | null => {
    const own = w.leadsTo && nodes.has(w.leadsTo) ? w.leadsTo : null
    const parent = w.parent !== undefined && w.parent !== w.ref ? streamOf.get(w.parent) : undefined
    return own ?? (parent?.leadsTo && nodes.has(parent.leadsTo) ? parent.leadsTo : null)
  }
  const tally = new Map<string, [done: number, total: number]>()
  for (const w of projectStreams) {
    const to = destinationOf(w)
    if (to === null) continue
    const [done, total] = tally.get(to) ?? [0, 0]
    tally.set(to, [done + w.tasks.done, total + w.tasks.done + w.tasks.inProgress + w.tasks.open])
  }
  const shareDone = (ref: string) => {
    const [done, total] = tally.get(ref) ?? [0, 0]
    return total > 0 ? done / total : 0
  }
  const STATUS_ORDER: Partial<Record<BranchMapStation['status'], number>> = { active: 0, planned: 1, 'set-aside': 2 }
  const rankOf = new Map(
    [...nodes]
      .filter(([, n]) => isOpen(n))
      .map(([ref, n]) => ({ ref, order: STATUS_ORDER[n.kind === 'milestone' ? MILESTONE_STATUS[n.record.status] : GATE_STATUS[n.record.status]] ?? 3 }))
      .sort((a, b) => a.order - b.order || shareDone(b.ref) - shareDone(a.ref) || a.ref.localeCompare(b.ref))
      .map((x, i) => [x.ref, i] as const),
  )

  const stations: BranchMapStation[] = [...nodes].map(([ref, n]) => {
    const r = n.record
    const after = [...new Set([...r.dependsOn, ...(openedBy.get(ref) ?? [])])].filter((d) => nodes.has(d) && d !== ref)
    const date = isOpen(n) ? undefined : closedOn(n)
    return {
      id: ref,
      group: info.id,
      label: r.name,
      kind: n.kind === 'milestone' ? 'stop' : 'decision',
      status: n.kind === 'milestone' ? MILESTONE_STATUS[n.record.status] : GATE_STATUS[n.record.status],
      ...(date ? { date } : {}),
      ...(rankOf.has(ref) ? { rank: rankOf.get(ref)! } : {}),
      ...(after.length ? { after } : {}),
      ...(r.criteria[1] > 0 ? { progress: [r.criteria[0], r.criteria[1]] as const } : {}),
      data: n,
    }
  })

  // The latest closed station among a workstream's starts, where a closed lane forks from.
  const latestClosed = (refs: readonly string[]) =>
    refs
      .filter((r) => nodes.has(r) && !isOpen(nodes.get(r)!))
      .sort((a, b) => (closedOn(nodes.get(a)!) ?? '').localeCompare(closedOn(nodes.get(b)!) ?? '') || a.localeCompare(b))
      .pop() ?? null

  // Where an open workstream forks from: among the stations it waits on or is opened by, an open
  // one (it sits below Now) before a closed one; of several open ones, the one that follows the
  // others, else the first by ref. Closed ones go by date. Nothing to wait on: null, so Now.
  const afterOf = (ref: string): readonly string[] => stations.find((st) => st.id === ref)?.after ?? []
  const follows = (ref: string, earlier: string, seen = new Set<string>()): boolean =>
    afterOf(ref).some((a) => a === earlier || (!seen.has(a) && (seen.add(a), follows(a, earlier, seen))))
  const latestStation = (refs: readonly string[]) => {
    const open = [...new Set(refs)].filter((r) => nodes.has(r) && isOpen(nodes.get(r)!)).sort()
    const last = open.filter((r) => !open.some((o) => o !== r && follows(o, r)))
    return last.pop() ?? latestClosed(refs)
  }

  const streams = snapshot.workstreams.filter((w) => w.project === project)
  const byRef = new Map(streams.map((w) => [w.ref, w]))
  const lineId = (ref: string) => ref
  const statusOf = (w: HouseWorkstream): BranchMapLineStatus =>
    w.status === 'active' && w.tasks.done === 0 && w.tasks.inProgress === 0 && w.tasks.open > 0 ? 'planned' : WORKSTREAM_STATUS[w.status]
  const itemsOf = (w: HouseWorkstream): BranchMapLineItem[] => [
    { kind: 'head', id: `${w.ref}#h`, label: w.name, status: statusOf(w) },
    ...w.openTasks.map((name, i): BranchMapLineItem => ({
      kind: 'task',
      id: `${w.ref}#t${i + 1}`,
      label: name,
      status: 'open',
      ...(w.next === name ? { next: true } : {}),
    })),
  ]
  const itemsByRef = new Map(streams.map((w) => [w.ref, itemsOf(w)]))

  const lines: BranchMapLine[] = streams.map((w) => {
    const items = itemsByRef.get(w.ref)!
    const parent = w.parent !== undefined && w.parent !== w.ref ? byRef.get(w.parent) : undefined
    const own = w.leadsTo && nodes.has(w.leadsTo) ? w.leadsTo : null
    const to = own ?? (parent?.leadsTo && nodes.has(parent.leadsTo) ? parent.leadsTo : null)
    const closed = w.status === 'done' || w.status === 'dropped'
    const from = parent ? itemsByRef.get(parent.ref)![0].id : closed ? latestClosed([...w.openedBy, ...w.dependsOn]) : latestStation([...w.openedBy, ...w.dependsOn]) ?? nowId
    return {
      id: lineId(w.ref),
      group: info.id,
      label: w.name,
      from,
      to,
      status: statusOf(w),
      style: workstreamStyle(w),
      items,
      data: w,
    }
  })

  const data: BranchMapData = {
    groups: [{ id: info.id, label: info.name, color: HOUSE_PROJECT_COLORS[info.id] ?? 0 }],
    stations,
    lines,
    now: { id: nowId },
  }
  if (!options.fold) return data
  const fold = chooseCenteredFold(data)
  return fold ? { ...data, fold } : data
}
