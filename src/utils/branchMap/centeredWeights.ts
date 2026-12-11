/**
 * Line weights for the centered branch map (`width: 'tasks'`): how many tasks each line carries,
 * and the one function that turns a weight into a stroke width. Pure and deterministic; the router
 * (centeredRoute.ts) calls it with the layout and the routes it has just drawn, so a step lands
 * on a real y.
 *
 * - A workstream weighs its tasks, done and open; waits carry nothing.
 * - A lane is one weight from its head down and only steps up: when a later workstream on the same
 *   lane starts (its head), and where a sub-workstream rejoins it, by that sub-workstream's whole
 *   weight.
 * - The trunk steps up at each plate where a lane lands on it, by that lane's whole weight. An open
 *   or dropped lane adds nothing. With history folded, the trunk starts at the folded plate's task
 *   count. A piece of trunk into a planned station is drawn at what it will carry there.
 * - The scale is per map: `width = min + (max − min) × (weight − minWeight) ÷ (maxWeight − minWeight)`.
 *   `maxWeight` is the largest weight anywhere on the map (usually the trunk at its end) and draws
 *   at `max`; `minWeight` is the weight of the lightest lane (branch) and draws at `min`. A map's
 *   own range is used, so a one-task and a ten-task workstream do not look alike. A trunk piece
 *   lighter than the lightest lane, such as the trunk before anything has landed, is drawn at `min`.
 *   The scale is `centeredLineWidth` alone, so it can change in one place.
 *
 * See design-reference/branch-map/README.md, "Line weights".
 */
import type { CenteredBranchMapLane, CenteredBranchMapLayout, CenteredBranchMapRoutedLane } from './types'

/** Stroke width of the lightest and heaviest line, in px. */
export const CENTERED_BRANCH_MAP_WIDTH = { min: 2, max: 18 } as const

/**
 * The scale: a weight in `minWeight..maxWeight` to a width in `min..max`, linearly. `minWeight`
 * (default 0) is the weight of the map's lightest lane; a weight outside the range is clamped to
 * it. A map with no tasks draws every line at `min`; when every line weighs the same, all draw at
 * `max`.
 */
export function centeredLineWidth(
  weight: number,
  maxWeight: number,
  range: { min: number; max: number } = CENTERED_BRANCH_MAP_WIDTH,
  minWeight = 0,
): number {
  if (!(maxWeight > 0)) return range.min
  if (!(maxWeight > minWeight)) return range.max
  const w = Math.min(Math.max(weight, minWeight), maxWeight)
  return range.min + ((range.max - range.min) * (w - minWeight)) / (maxWeight - minWeight)
}

/** A lane's weight from `y` down, until the next step. The first step is at `-Infinity`. */
export interface CenteredWeightStep {
  y: number
  weight: number
}

export interface CenteredLaneWeights {
  /** Weight by y, first to last: the lane's first workstream, then each step up. */
  steps: CenteredWeightStep[]
  /** The weight where the lane ends: what it gives the trunk or its parent when it rejoins. */
  total: number
}

export interface CenteredWeights {
  lanes: Map<string, CenteredLaneWeights>
  /** The weight the trunk carries after each of its nodes (`layout.trunk`), by node id. */
  trunk: Map<string, number>
  /** The largest weight anywhere on the map. */
  maxWeight: number
  /** The weight of the lightest lane: its lightest piece. 0 when the map has no lanes. */
  minWeight: number
}

/** The weight in force at `y`: the last step at or above it. */
export const centeredWeightAt = (steps: readonly CenteredWeightStep[], y: number): number => {
  let weight = steps[0]?.weight ?? 0
  for (const s of steps) if (s.y <= y) weight = s.weight
  return weight
}

/** The y of the last point of a lane's route, where a joined lane ends. */
const endY = (route: CenteredBranchMapRoutedLane) => route.points[route.points.length - 1].y

/**
 * Weights of every lane and of the trunk. `routes` are the lane routes as drawn: the y where a
 * head or a rejoining sub-workstream steps its lane up comes from them.
 */
export function weighCenteredBranchMap(layout: CenteredBranchMapLayout, routes: readonly CenteredBranchMapRoutedLane[], corner: number): CenteredWeights {
  const nodeById = new Map(layout.nodes.map((n) => [n.id, n]))
  const laneById = new Map(layout.lanes.map((l) => [l.id, l]))
  const routeById = new Map(routes.map((r) => [r.id, r]))

  /** The lane a sub-workstream hangs on: the lane of the head it forks from. */
  const parentOf = (lane: CenteredBranchMapLane): CenteredBranchMapLane | undefined => {
    const head = lane.parent === null ? undefined : nodeById.get(lane.parent)
    return head?.lane == null || head.lane === lane.id ? undefined : laneById.get(head.lane)
  }
  const lands = (lane: CenteredBranchMapLane) => routeById.get(lane.id)?.end === 'join'

  const memo = new Map<string, CenteredLaneWeights>()
  const visiting = new Set<string>()
  const weighLane = (lane: CenteredBranchMapLane): CenteredLaneWeights => {
    const known = memo.get(lane.id)
    if (known) return known
    const route = routeById.get(lane.id)
    // What the lane carries before anything steps it up, and each later head's own tasks.
    let base = 0
    const adds: CenteredWeightStep[] = []
    lane.nodes.forEach((id, i) => {
      const node = nodeById.get(id)
      if (!node) return
      if (node.kind === 'head' && i > 0 && route) adds.push({ y: node.y, weight: 0 })
      const tasks = node.item?.kind === 'task' ? 1 : 0
      if (adds.length === 0) base += tasks
      else adds[adds.length - 1].weight += tasks
    })
    // Where a head starts, its own tasks step the lane up at that head.
    // A sub-workstream that lands steps its parent up by its whole weight where it rejoins.
    if (!visiting.has(lane.id)) {
      visiting.add(lane.id)
      for (const sub of layout.lanes) {
        if (sub.id === lane.id || parentOf(sub)?.id !== lane.id || !lands(sub) || !route) continue
        const subRoute = routeById.get(sub.id)!
        const last = route.points[route.points.length - 1]
        // On the lane's own run: at the rejoin, no later than where the lane itself ends, and
        // kept out of the rounded corner there.
        const limit = route.end === 'join' ? last.y - corner : Infinity
        const firstDot = nodeById.get(lane.nodes[0])?.y ?? -Infinity
        adds.push({ y: Math.max(Math.min(endY(subRoute), limit), firstDot), weight: weighLane(sub).total })
      }
      visiting.delete(lane.id)
    }
    adds.sort((a, b) => a.y - b.y)
    const steps: CenteredWeightStep[] = [{ y: -Infinity, weight: base }]
    let carried = base
    for (const add of adds) {
      carried += add.weight
      const prev = steps[steps.length - 1]
      if (Math.abs(prev.y - add.y) < 1e-9) prev.weight = carried
      else steps.push({ y: add.y, weight: carried })
    }
    const out = { steps, total: carried }
    memo.set(lane.id, out)
    return out
  }
  for (const lane of layout.lanes) weighLane(lane)

  // The trunk: starts with what the fold carries, steps up where a lane lands on it.
  const landing = new Map<string, number>()
  for (const lane of layout.lanes) {
    if (!lands(lane) || lane.to === null || parentOf(lane)) continue
    if (nodeById.get(lane.to)?.onTrunk) landing.set(lane.to, (landing.get(lane.to) ?? 0) + weighLane(lane).total)
  }
  const trunk = new Map<string, number>()
  let carried = layout.fold?.summary?.tasks ?? 0
  for (const id of layout.trunk) {
    carried += landing.get(id) ?? 0
    trunk.set(id, carried)
  }

  let maxWeight = 0
  for (const w of memo.values()) maxWeight = Math.max(maxWeight, w.total)
  for (const w of trunk.values()) maxWeight = Math.max(maxWeight, w)
  let minWeight = Infinity
  for (const w of memo.values()) for (const step of w.steps) minWeight = Math.min(minWeight, step.weight)
  return { lanes: memo, trunk, maxWeight, minWeight: Number.isFinite(minWeight) ? minWeight : 0 }
}
