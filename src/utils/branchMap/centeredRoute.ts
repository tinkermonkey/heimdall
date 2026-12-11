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
 * Every lane has one stroke `width`, and a casing wider than it. With `width: 'tasks'` the width
 * is the tasks a line carries (centeredWeights.ts): a lane is drawn in pieces, one per step up,
 * and a trunk piece steps up where a lane lands on it. See design-reference/branch-map/README.md.
 */
import type { Point } from '../graph'
import { polylineCurve } from '../laneLayout'
import { CENTERED_BRANCH_MAP_WIDTH, centeredLineWidth, centeredWeightAt, weighCenteredBranchMap } from './centeredWeights'
import type {
  CenteredBranchMapLane,
  CenteredBranchMapLayout,
  CenteredBranchMapNode,
  CenteredBranchMapRouteOptions,
  CenteredBranchMapRoutedLane,
  CenteredBranchMapRoutedSegment,
  CenteredBranchMapRoutedTrunk,
  CenteredBranchMapRoutedWait,
  CenteredBranchMapScene,
} from './types'

/** Stroke widths and sizes of routed lines, in px. */
export const CENTERED_BRANCH_MAP_ROUTE = {
  /** Lane width with weights off; with `width: 'tasks'` the weight sets it per piece. */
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
export function routeCenteredBranchMap(layout: CenteredBranchMapLayout, options: CenteredBranchMapRouteOptions = {}): CenteredBranchMapScene {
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
  const base: CenteredBranchMapRoutedLane[] = layout.lanes.map((lane) => {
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
    // A dropped lane never delivers, so it ends in its bar even when it names a destination.
    const target = lane.to === null || lane.line.status === 'dropped' ? undefined : nodeById.get(lane.to)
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
      tail = { points: t, path: polylineCurve(t, CENTERED_BRANCH_MAP_ROUTE.corner).d, width: CENTERED_BRANCH_MAP_ROUTE.lane }
    }

    const ys = points.map((p) => p.y)
    const width = CENTERED_BRANCH_MAP_ROUTE.lane
    const path = polylineCurve(points, CENTERED_BRANCH_MAP_ROUTE.corner).d
    const casing = width + CENTERED_BRANCH_MAP_ROUTE.casing
    return {
      id: lane.id,
      side: lane.side,
      points,
      path,
      width,
      casing,
      weight: 0,
      segments: [{ points, path, width, casing, weight: 0 }],
      nodeWidths: Object.fromEntries(lane.nodes.map((id) => [id, width])),
      end,
      from: lane.from,
      to: target ? lane.to : null,
      ...(tail ? { tail } : {}),
      ...(bar ? { bar } : {}),
      crossesNow: now !== undefined && Math.min(...ys) < now.y && Math.max(...ys) > now.y,
    }
  })

  // ---- Weights: width by the tasks a line carries ------------------------------------------------
  const range = { min: options.minWidth ?? CENTERED_BRANCH_MAP_WIDTH.min, max: options.maxWidth ?? CENTERED_BRANCH_MAP_WIDTH.max }
  const weighted = options.width === 'tasks'
  const weights = weighted ? weighCenteredBranchMap(layout, base, CENTERED_BRANCH_MAP_ROUTE.corner) : undefined
  const widthOf = (weight: number) => centeredLineWidth(weight, weights?.maxWeight ?? 0, range, weights?.minWeight ?? 0)
  const routes: CenteredBranchMapRoutedLane[] = weights
    ? base.map((route) => {
        const steps = weights.lanes.get(route.id)!.steps
        const pieces = splitAtSteps(route.points, steps.slice(1).map((s) => s.y))
        const segments: CenteredBranchMapRoutedSegment[] = pieces.map((points) => {
          const ys = points.map((p) => p.y)
          const weight = centeredWeightAt(steps, (Math.min(...ys) + Math.max(...ys)) / 2)
          const width = widthOf(weight)
          return { points, path: polylineCurve(points, CENTERED_BRANCH_MAP_ROUTE.corner).d, width, casing: width + CENTERED_BRANCH_MAP_ROUTE.casing, weight }
        })
        const total = steps[steps.length - 1].weight
        const widest = Math.max(...segments.map((s) => s.width))
        const nodeWidths = Object.fromEntries(
          layout.lanes.find((l) => l.id === route.id)!.nodes.map((id) => [id, widthOf(centeredWeightAt(steps, nodeById.get(id)!.y))]),
        )
        return {
          ...route,
          width: widest,
          casing: widest + CENTERED_BRANCH_MAP_ROUTE.casing,
          weight: total,
          segments,
          nodeWidths,
          ...(route.tail ? { tail: { ...route.tail, width: widthOf(total) } } : {}),
        }
      })
    : base

  // ---- Trunk -------------------------------------------------------------------------------------
  const trunks: CenteredBranchMapRoutedTrunk[] = []
  for (let i = 0; i + 1 < layout.trunk.length; i++) {
    const a = nodeById.get(layout.trunk[i])!
    const b = nodeById.get(layout.trunk[i + 1])!
    const points = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]
    // The trunk after `a` carries what landed on it up to and including `a`. A piece heading into a
    // station that has not landed is drawn at the width it will carry there: with what lands on it.
    const planned = b.kind === 'station' && b.station?.status !== 'done'
    const weight = weights?.trunk.get(planned ? b.id : a.id) ?? 0
    trunks.push({ from: a.id, to: b.id, points, path: polylineCurve(points).d, width: weights ? widthOf(weight) : CENTERED_BRANCH_MAP_ROUTE.trunk, weight, planned })
  }

  // ---- Waits -------------------------------------------------------------------------------------
  const drawn = new Set(layout.edges.filter((e) => e.kind !== 'wait').map((e) => `${e.from}|${e.to}`))
  const waits: CenteredBranchMapRoutedWait[] = []
  for (const edge of layout.edges) {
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

  return {
    ...layout,
    weights: { mode: weights ? 'tasks' : 'off', minWidth: range.min, maxWidth: range.max, minWeight: weights?.minWeight ?? 0, maxWeight: weights?.maxWeight ?? 0 },
    trunks,
    routes,
    waits,
  }
}

/**
 * The route cut into pieces at each y in `ys`, where a lane's weight steps up. A cut falls on a
 * straight vertical run (between two points, or on a point whose neighbours are both straight
 * above and below it), never on a corner or an end, so each piece keeps its own rounded corners.
 * A y that is not on such a run is ignored.
 */
function splitAtSteps(points: readonly Point[], ys: readonly number[]): Point[][] {
  const cuts = [...new Set(ys)].filter((y) => Number.isFinite(y)).sort((a, b) => a - b)
  if (cuts.length === 0) return [points.slice()]
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-9
  const out: { p: Point; cut: boolean }[] = []
  points.forEach((p, i) => {
    const prev = points[i - 1]
    const next = points[i + 1]
    const inRun = prev !== undefined && next !== undefined && eq(prev.x, p.x) && eq(next.x, p.x)
    out.push({ p, cut: inRun && cuts.some((y) => eq(y, p.y)) })
    if (next && eq(next.x, p.x)) {
      const [lo, hi] = p.y < next.y ? [p.y, next.y] : [next.y, p.y]
      for (const y of p.y < next.y ? cuts : [...cuts].reverse()) if (y > lo + 1e-9 && y < hi - 1e-9) out.push({ p: { x: p.x, y }, cut: true })
    }
  })
  const pieces: Point[][] = [[]]
  for (const { p, cut } of out) {
    pieces[pieces.length - 1].push(p)
    if (cut) pieces.push([p])
  }
  return pieces
}
