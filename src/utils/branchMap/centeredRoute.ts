/**
 * Routing for the centered branch map: the geometry of the trunk, every lane and every wait, read
 * from a `CenteredBranchMapLayout` alone (`nodes`, `lanes`, `edges`, `rows`), so a serialized
 * layout routes the same. Pure and deterministic.
 *
 * - A lane leaves a plate from the lower half of its side and rejoins on the upper half, so a fork
 *   and a join at one plate never share a point; outer lanes fork higher and inner lanes join
 *   higher, so routes never cross on the way out. Forks from Now leave just below it, a few px
 *   apart. A lane that starts or ends on another lane leaves in the row gap below, and returns in
 *   the row gap above, the node it attaches to.
 * - A lane runs straight down its column and goes through each of its dots; corners are rounded
 *   with `polylineCurve`. A delivered lane rejoins, an open one ends in a short tail, a dropped
 *   one in a bar.
 * - A wait is a dashed route from just below the item waited on, across in the row gap below it,
 *   down beside the waiting item and into it, from the side nearer the trunk. Waits within one
 *   lane, waits a structural edge already draws, and waits the layout ignored (a cycle: the
 *   waiting item is not below the one it waits on) are not drawn.
 *
 * Every lane has one stroke `width`, and a casing wider than it; the weights step (#497) sets
 * the width per lane. See design-reference/branch-map/README.md.
 */
import type { Point } from '../graph'
import { polylineCurve } from '../laneLayout'
import type {
  CenteredBranchMapEdge,
  CenteredBranchMapLane,
  CenteredBranchMapLayout,
  CenteredBranchMapNode,
  CenteredBranchMapRoutedLane,
  CenteredBranchMapRoutedTrunk,
  CenteredBranchMapRoutedWait,
  CenteredBranchMapScene,
} from './types'

/** Stroke widths and sizes of routed lines, in px. */
export const CENTERED_BRANCH_MAP_ROUTE = {
  /** Default lane width: the weights step replaces it per lane. */
  lane: 3,
  trunk: 5,
  wait: 1.75,
  /** What the casing is wider than the line it sits under. */
  casing: 4,
  /** Corner radius of lanes and of waits. */
  corner: 12,
  waitCorner: 8,
  /** An open lane's tail, and a dropped lane's stub, past its last dot. */
  tail: 26,
  stub: 12,
  /** Half the width of a dropped lane's bar. */
  barHalf: 7,
} as const

/** A fork leaves a plate this far below its middle, and the next lane `FORK_STEP` further, up to the room the plate has. */
const FORK_FROM_MIDDLE = 4
const FORK_STEP = 6
/** A join lands this far below a plate's top edge. */
const JOIN_FROM_TOP = 8
/** Forks and joins at Now: below and above its middle, and the gap between lanes. */
const NOW_OFFSET = 14
const NOW_STEP = 4
/** A wait leaves this far below the middle of the item waited on, runs down this far beside the waiting one, and stops this far short. */
const WAIT_LEAVE = 10
const WAIT_BESIDE = 18
const WAIT_TIP = 11
const WAIT_PLATE_TIP = 5
const ARROW_BACK = 6
const ARROW_HALF = 4

const r1 = (v: number) => Math.round(v * 10) / 10

/** Routing: trunk, lane and wait geometry, read from the layout alone. */
export function routeCenteredBranchMap(layout: CenteredBranchMapLayout): CenteredBranchMapScene {
  const cx = layout.options.width / 2
  const gap = layout.options.rowGap
  const nodeById = new Map(layout.nodes.map((n) => [n.id, n]))
  const rowTop = (n: CenteredBranchMapNode) => layout.rows[n.row].y
  const rowBottom = (n: CenteredBranchMapNode) => layout.rows[n.row].y + layout.rows[n.row].height

  // ---- Where lanes attach to a plate: staggered, and in an order that keeps routes apart ----
  // Forks outermost first (they go highest), joins innermost first.
  const attached = (end: 'from' | 'to') => {
    const groups = new Map<string, CenteredBranchMapLane[]>()
    for (const lane of layout.lanes) {
      const at = lane[end]
      if (at === null || !nodeById.get(at)?.onTrunk) continue
      const key = `${at}|${lane.side}`
      groups.set(key, [...(groups.get(key) ?? []), lane])
    }
    for (const lanes of groups.values()) lanes.sort((a, b) => (end === 'from' ? b.column - a.column : a.column - b.column) || (a.id < b.id ? -1 : 1))
    return groups
  }
  const forks = attached('from')
  const joins = attached('to')

  /** Where a lane leaves (`from`) or lands (`to`) a trunk plate. */
  const plateAttach = (plate: CenteredBranchMapNode, lane: CenteredBranchMapLane, end: 'from' | 'to'): Point => {
    const group = (end === 'from' ? forks : joins).get(`${plate.id}|${lane.side}`)!
    const i = group.indexOf(lane)
    if (plate.kind === 'now') {
      // On the trunk itself: a fork just below the marker, a join just above it, the innermost highest.
      return { x: plate.x, y: plate.y + (end === 'from' ? NOW_OFFSET + i * NOW_STEP : -(NOW_OFFSET + (group.length - 1 - i) * NOW_STEP)) }
    }
    const h = plate.box.height
    const step = Math.min(FORK_STEP, (h / 2 - JOIN_FROM_TOP) / Math.max(1, group.length))
    const sign = lane.side === 'right' ? 1 : -1
    const y = end === 'from' ? plate.y + FORK_FROM_MIDDLE + i * step : plate.y - h / 2 + JOIN_FROM_TOP + i * step
    return { x: plate.x + sign * (plate.box.width / 2), y }
  }

  // ---- Lanes -----------------------------------------------------------------------------------
  const now = layout.nodes.find((n) => n.kind === 'now')
  const routes: CenteredBranchMapRoutedLane[] = layout.lanes.map((lane) => {
    const own = lane.nodes.map((id) => nodeById.get(id)!)
    const first = own[0]
    const last = own[own.length - 1]
    const dots: Point[] = own.map((n) => ({ x: lane.x, y: n.y }))
    const points: Point[] = []

    // Fork: out of the plate (or the gap under the lane it starts on), across, down to the first dot.
    const parent = lane.from === null ? undefined : nodeById.get(lane.from)
    if (parent) {
      const a: Point = parent.onTrunk ? plateAttach(parent, lane, 'from') : { x: parent.x, y: rowBottom(parent) + gap / 2 }
      const y = Math.min(a.y, first.y)
      points.push({ x: a.x, y }, { x: lane.x, y })
    }
    points.push(...dots)

    // End.
    let end: CenteredBranchMapRoutedLane['end']
    let tail: CenteredBranchMapRoutedLane['tail']
    let bar: CenteredBranchMapRoutedLane['bar']
    const target = lane.to === null ? undefined : nodeById.get(lane.to)
    if (target) {
      end = 'join'
      const a: Point = target.onTrunk ? plateAttach(target, lane, 'to') : { x: target.x, y: rowTop(target) - gap / 2 }
      const y = Math.max(a.y, last.y)
      points.push({ x: lane.x, y }, { x: a.x, y })
    } else if (lane.line.status === 'dropped') {
      end = 'dropped'
      const y = last.y + CENTERED_BRANCH_MAP_ROUTE.stub
      points.push({ x: lane.x, y })
      bar = { x1: lane.x - CENTERED_BRANCH_MAP_ROUTE.barHalf, x2: lane.x + CENTERED_BRANCH_MAP_ROUTE.barHalf, y }
    } else {
      end = 'open'
      const t = [{ x: lane.x, y: last.y }, { x: lane.x, y: last.y + CENTERED_BRANCH_MAP_ROUTE.tail }]
      tail = { points: t, path: polylineCurve(t, CENTERED_BRANCH_MAP_ROUTE.corner).d }
    }

    const ys = points.map((p) => p.y)
    const width = CENTERED_BRANCH_MAP_ROUTE.lane
    return {
      id: lane.id,
      side: lane.side,
      points,
      path: polylineCurve(points, CENTERED_BRANCH_MAP_ROUTE.corner).d,
      width,
      casing: width + CENTERED_BRANCH_MAP_ROUTE.casing,
      end,
      from: lane.from,
      to: target ? lane.to : null,
      ...(tail ? { tail } : {}),
      ...(bar ? { bar } : {}),
      crossesNow: now !== undefined && Math.min(...ys) < now.y && Math.max(...ys) > now.y,
    }
  })

  // ---- Trunk -------------------------------------------------------------------------------------
  const trunks: CenteredBranchMapRoutedTrunk[] = []
  for (let i = 0; i + 1 < layout.trunk.length; i++) {
    const a = nodeById.get(layout.trunk[i])!
    const b = nodeById.get(layout.trunk[i + 1])!
    const points = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]
    trunks.push({ from: a.id, to: b.id, points, path: polylineCurve(points).d, width: CENTERED_BRANCH_MAP_ROUTE.trunk })
  }

  // ---- Waits -------------------------------------------------------------------------------------
  const drawn = new Set(layout.edges.filter((e) => e.kind !== 'wait').map((e) => `${e.from}|${e.to}`))
  const waits: CenteredBranchMapRoutedWait[] = []
  for (const edge of layout.edges as readonly CenteredBranchMapEdge[]) {
    if (edge.kind !== 'wait') continue
    const a = nodeById.get(edge.from)
    const b = nodeById.get(edge.to)
    if (!a || !b || b.row <= a.row || drawn.has(`${a.id}|${b.id}`) || (a.lane !== null && a.lane === b.lane)) continue
    const yMid = rowBottom(a) + gap / 2
    const start: Point = { x: a.x, y: Math.min(a.onTrunk ? a.box.y + a.box.height : a.y + WAIT_LEAVE, yMid) }
    // Into a dot from the side nearer the trunk; into a plate from the side the wait comes from.
    const towards = b.onTrunk ? -(Math.sign(a.x - cx) || 1) : Math.sign(b.x - cx) || 1
    const beside = b.onTrunk ? b.box.width / 2 + WAIT_BESIDE : WAIT_BESIDE
    const tipGap = b.onTrunk ? b.box.width / 2 + WAIT_PLATE_TIP : WAIT_TIP
    const xIn = b.x - towards * beside
    const tip: Point = { x: b.x - towards * tipGap, y: b.y }
    const points = [start, { x: start.x, y: yMid }, { x: xIn, y: yMid }, { x: xIn, y: b.y }, tip]
    const arrow = [
      { x: tip.x - towards * ARROW_BACK, y: tip.y - ARROW_HALF },
      tip,
      { x: tip.x - towards * ARROW_BACK, y: tip.y + ARROW_HALF },
    ]
    waits.push({
      from: a.id,
      to: b.id,
      points,
      path: polylineCurve(points, CENTERED_BRANCH_MAP_ROUTE.waitCorner).d,
      arrow,
      arrowPath: `M${arrow.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' L')}`,
      width: CENTERED_BRANCH_MAP_ROUTE.wait,
    })
  }

  return { ...layout, trunks, routes, waits }
}
