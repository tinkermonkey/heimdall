import type { Point } from '../../graph'
import type { LayoutNode } from '../../graphLayout'
import type { OrthogonalLayoutEdge, OrthogonalLayoutResult } from '../../orthogonalLayout'

/**
 * Pinned-layout measures for the orthogonal layout: how far a drag opens the drawing and how many pins
 * move. Deterministic arithmetic on two placements, no judges. Test-only (nothing here is published).
 *
 * Ported from the layout loop's Stage 3 checks (tinkermonkey/heimdall-layout-loop,
 * scripts/lib/stage1-metrics.mjs, as on its main at 0c5e48c; see fixtures/pinned-measures/README.md):
 *
 *   pinned-drag-gap         pinnedGapGrowth        widest growth of a gap between two lines of held nodes, in pitches
 *   pinned-drag-gap@hub-drop                       the same, on the hub drop (pinnedDragOf 'hub-drop')
 *   pinned-drag-held        pinnedDragViolations   pins that do not hold through a drag (+ box overlaps)
 *   pinned-still-held       stillMoved             nodes a still re-run moves
 *   (#623, no loop check)   pinsMoved              pins that move when the node set changes
 */

/** What a measure reads of a run: where every node sits, and the base cell pitch of its axes. */
export type Placement = Pick<OrthogonalLayoutResult, 'positions' | 'cell'>

/** A drag: the node dragged and where it is dropped (a position in the layout's own coordinates, the cell-centre anchors it reports and GraphCanvas pins). */
export interface Drag {
  kind: 'node-11' | 'hub-drop' | 'leaf-drop' | 'by'
  dragged: string
  to: Point
}

/** The 11th node moved by (140, 60): heimdall's own drag test, and the loop's original Stage 3 drag. */
export const PIN_DRAG = { dx: 140, dy: 60 }
/** A shift of a position smaller than this is no move (the loop's `stillMoved`, and heimdall's #444 half pixel). */
export const MOVE_EPSILON = 0.5

/**
 * GraphCanvas pins every node that already has coordinates when it lays a graph out again. Pins every node at
 * `positions` (a node with none stays as it is), and moves `drag.dragged` to `drag.to`.
 */
export function pinAt<N extends LayoutNode>(nodes: readonly N[], positions: ReadonlyMap<string, Point>, drag?: Pick<Drag, 'dragged' | 'to'>): N[] {
  return nodes.map(n => {
    const p = positions.get(n.id)
    if (!p) return n
    return { ...n, ...(n.id === drag?.dragged ? drag.to : p), pinned: true }
  })
}

/** The drag of node `id` by (dx, dy) from where `run` placed it. */
export function dragBy(run: Placement, id: string, dx: number, dy: number): Drag {
  const p = run.positions.get(id)
  if (!p) throw new Error(`dragBy: ${id} is not placed`)
  return { kind: 'by', dragged: id, to: { x: p.x + dx, y: p.y + dy } }
}

/** The 11th node (the last when there are fewer) moved by PIN_DRAG. */
export function node11Drag(ids: readonly string[], run: Placement): Drag {
  const id = ids[Math.min(10, ids.length - 1)]
  return { ...dragBy(run, id, PIN_DRAG.dx, PIN_DRAG.dy), kind: 'node-11' }
}

/**
 * The pin that must hold exactly through a drag: the first pinned node by id other than the dragged one (the
 * orthogonal layout holds the first pin by id among the pins that share one grid, #588). A fixture's node order
 * is not its id order, so this sorts.
 */
export function heldPinOf(ids: readonly string[], dragged: string): string | undefined {
  return ids.reduce<string | undefined>((m, id) => (id !== dragged && (m === undefined || id < m) ? id : m), undefined)
}

/**
 * The drags the loop's Stage 3 reads beside the 11th node (loop #109), each from the first run's positions. The hub
 * is the highest-degree node (smallest id on a tie); a leaf is a node of the lowest degree the graph has.
 *
 *   hub-drop   the hub dropped into the bottom row, half a column pitch right of a leaf's column (the lowest leaf in
 *              the drawing, then the leftmost): its many routes must follow it and the bottom row make room (#622).
 *   leaf-drop  the hub's lowest-degree neighbour (smallest id on a tie) dropped half a column pitch right of the hub,
 *              halfway between the hub's row and the next row (below, else above): between the hub and its fan (#607).
 *
 * Null when the graph has no such node (no hub of degree above 1, or no row to drop between).
 */
export function pinnedDragOf(ids: readonly string[], edges: readonly Pick<OrthogonalLayoutEdge, 'source' | 'target'>[], kind: 'hub-drop' | 'leaf-drop', run: Placement): Drag | null {
  const P = run.positions
  const placed = ids.filter(id => P.has(id))
  const degree = new Map(placed.map(id => [id, 0]))
  const neighbours = new Map(placed.map(id => [id, new Set<string>()]))
  for (const { source: s, target: t } of edges) {
    if (s === t || !degree.has(s) || !degree.has(t)) continue
    degree.set(s, degree.get(s)! + 1); degree.set(t, degree.get(t)! + 1)
    neighbours.get(s)!.add(t); neighbours.get(t)!.add(s)
  }
  const byDegree = (list: Iterable<string>, dir: 1 | -1) => [...list].sort((a, b) => dir * (degree.get(a)! - degree.get(b)!) || (a < b ? -1 : 1))
  const hub = byDegree(placed, -1)[0]
  if (!hub || !(degree.get(hub)! > 1)) return null
  const halfColumn = run.cell.w / 2
  if (kind === 'hub-drop') {
    const connected = placed.filter(id => id !== hub && degree.get(id)! > 0)
    if (!connected.length) return null
    const least = Math.min(...connected.map(id => degree.get(id)!))
    const leaf = connected.filter(id => degree.get(id) === least).reduce((m, id) => {
      const a = P.get(id)!, b = P.get(m)!
      return a.y > b.y || (a.y === b.y && (a.x < b.x || (a.x === b.x && id < m))) ? id : m
    })
    const bottom = Math.max(...placed.map(id => P.get(id)!.y))
    return { kind, dragged: hub, to: { x: P.get(leaf)!.x + halfColumn, y: bottom } }
  }
  const leaf = byDegree(neighbours.get(hub)!, 1)[0]
  const hy = P.get(hub)!.y
  const rows = [...new Set(placed.filter(id => id !== leaf).map(id => P.get(id)!.y))].sort((a, b) => a - b)
  const next = rows.find(y => y > hy) ?? [...rows].reverse().find(y => y < hy)
  if (next === undefined) return null
  return { kind, dragged: leaf, to: { x: P.get(hub)!.x + halfColumn, y: (hy + next) / 2 } }
}

const lineKey = (v: number) => Math.round(v * 2) / 2
/**
 * A node kept its exact place. Deliberately exact (1e-6), not the half pixel `MOVE_EPSILON` the move checks allow: the loop reads a
 * node that kept its coordinate this way when it decides which nodes a line took with it, so the two are not made one.
 */
const stayed = (before: Placement, after: Placement, id: string) => {
  const a = before.positions.get(id)!, b = after.positions.get(id)!
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
}

/**
 * The nodes that changed cell on one axis, read on the nodes' own lines, not on grid indices (loop #108): the nodes
 * other than the dragged one that shared a coordinate before the drag are one line, and the line goes where most of
 * its nodes went. A node that did not go with its line changed cell; so did every node of a line that landed on
 * another line or passed it (of the two: the one that moved, then the smaller, then the one that moved further). A line
 * pushed along by a gap keeps its cell, however far (the gap measure bounds that), and a drag that empties a grid line
 * or adds one renumbers nothing.
 */
function lineChanges(before: Placement, after: Placement, dragged: string, axis: 'x' | 'y'): string[] {
  const lines = new Map<number, string[]>()
  for (const [id, p] of before.positions) {
    if (id === dragged || !after.positions.has(id)) continue
    const k = lineKey(p[axis])
    const line = lines.get(k)
    if (line) line.push(id); else lines.set(k, [id])
  }
  const changed: string[] = []
  interface Matched { to: number; from: number; on: string[]; still: boolean }
  const matched: Matched[] = []
  for (const [k, ids] of [...lines].sort((a, b) => a[0] - b[0])) {
    // Where the line went: the coordinate most of its nodes sit on after, the nearest to where it was on a tie.
    const votes = new Map<number, number>()
    for (const id of ids) { const v = lineKey(after.positions.get(id)![axis]); votes.set(v, (votes.get(v) ?? 0) + 1) }
    const [to] = [...votes].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - k) - Math.abs(b[0] - k))[0]
    const on = ids.filter(id => lineKey(after.positions.get(id)![axis]) === to)
    for (const id of ids) if (!on.includes(id)) changed.push(id)
    matched.push({ to, from: k, on, still: to === k })
  }
  // Lines keep their order and stay apart: a line that lands on or passes the one before it changed cell. One line that
  // jumped past several pushed ones is the one that changed cell, not each line it passed.
  const kept: Matched[] = []
  for (const next of matched) {
    let line: Matched | null = next
    while (line && kept.length && kept[kept.length - 1].to >= line.to) {
      const top = kept[kept.length - 1]
      const topYields = top.still !== line.still ? line.still
        : top.on.length !== line.on.length ? top.on.length < line.on.length
        : Math.abs(top.to - top.from) > Math.abs(line.to - line.from)
      if (topYields) { changed.push(...top.on); kept.pop() } else { changed.push(...line.on); line = null }
    }
    if (line) kept.push(line)
  }
  return changed
}

export interface DragViolations {
  /** The measure (`pinned-drag-held`, before overlaps): lost nodes + cell changes beyond the one the drop landed on + pins moved back toward the held pin. */
  violations: number
  /** Nodes the layout dropped. */
  lost: number
  /** Nodes other than the dragged one that changed cell. */
  changedCells: number
  /** Pins that moved back toward the held pin (a pin moves only where a gap needs room, away from it). */
  toward: number
  /** The nodes that changed cell. */
  changedIds?: string[]
  /** The held pin moved: the drawing slid around another pin, and every node that moved with it counts. */
  heldPinMoved?: boolean
}

/**
 * The drag's verdict, as heimdall's drag test reads it (orthogonalLayout.test.ts, "survives a one-node drag with
 * every node pinned"): the held pin keeps its place; besides the dragged node at most one node changes cell (the one
 * whose cell it landed on; a node that did not move at all is never one); and a pin that keeps its cell never moves
 * back toward the held pin. 0 violations is a drag that held.
 */
export function pinnedDragViolations(before: Placement, after: Placement, dragged: string, heldPin: string): DragViolations {
  const others = [...before.positions.keys()].filter(id => id !== dragged)
  const lost = others.filter(id => !after.positions.has(id)).length
  const changedSet = new Set<string>()
  for (const axis of ['x', 'y'] as const) for (const id of lineChanges(before, after, dragged, axis)) changedSet.add(id)
  // A node that kept its exact place did not change cell: a line that split goes where most of it went, and the
  // nodes left behind on the old coordinate are not counted for it.
  const changed = others.filter(id => changedSet.has(id) && after.positions.has(id) && !stayed(before, after, id))
  // The held pin moved: the drawing slid (or was redrawn) around another pin, and every node that moved with it is a pin
  // that did not hold. The toward rule reads against the held pin's place, so it cannot judge a slide.
  if (after.positions.has(heldPin) && before.positions.has(heldPin) && !stayed(before, after, heldPin)) {
    const moved = others.filter(id => after.positions.has(id) && !stayed(before, after, id)).length
    return { violations: lost + moved, lost, changedCells: changed.length, toward: 0, heldPinMoved: true }
  }
  const pin = before.positions.get(heldPin)
  let toward = 0
  for (const id of others) {
    if (!after.positions.has(id) || (changedSet.has(id) && !stayed(before, after, id)) || !pin) continue
    for (const axis of ['x', 'y'] as const) {
      const was = before.positions.get(id)![axis]
      const shift = after.positions.get(id)![axis] - was
      if ((was > pin[axis] && shift < 0) || (was < pin[axis] && shift > 0)) toward++
    }
  }
  return { violations: lost + Math.max(0, changed.length - 1) + toward, lost, changedCells: changed.length, toward, changedIds: changed }
}

export interface GapGrowth {
  /** The widest growth of one gap, as a share of the cell pitch on its axis (`pinned-drag-gap`). 0 when nothing grew. */
  ratio: number
  /** That growth in px. */
  px: number
  axis: 'x' | 'y' | null
}

/**
 * How far a drag pushed the drawing apart (heimdall #600): per axis, the lines the nodes other than the dragged one sat
 * on before the drag, in order, each kept by every node on it (none changed cell, per pinnedDragViolations, and all still
 * share one coordinate after); the widest growth of the gap between two neighbouring kept lines, as a share of that
 * axis's cell pitch (the run's `cell`: columns by `cell.w`, rows by `cell.h`). The bar is 1 (Austin, 2026-12-14): a drag
 * opens no gap wider than a row or column of its own would.
 */
export function pinnedGapGrowth(before: Placement, after: Placement, dragged: string, heldPin: string): GapGrowth {
  const changed = new Set(pinnedDragViolations(before, after, dragged, heldPin).changedIds ?? [])
  let worst: GapGrowth = { ratio: 0, px: 0, axis: null }
  for (const [axis, size] of [['x', 'w'], ['y', 'h']] as const) {
    const pitch = before.cell[size]
    if (!(pitch > 0)) continue
    const lines = new Map<number, { lo: number; hi: number; kept: boolean }>()
    for (const [id, p] of before.positions) {
      if (id === dragged || !after.positions.has(id)) continue
      const key = lineKey(p[axis])
      let line = lines.get(key)
      if (!line) { line = { lo: Infinity, hi: -Infinity, kept: true }; lines.set(key, line) }
      const v = after.positions.get(id)![axis]
      line.lo = Math.min(line.lo, v); line.hi = Math.max(line.hi, v)
      if (changed.has(id)) line.kept = false
    }
    const keys = [...lines.keys()].sort((a, b) => a - b)
    for (let j = 1; j < keys.length; j++) {
      const a = lines.get(keys[j - 1])!, b = lines.get(keys[j])!
      if (!a.kept || !b.kept || a.hi - a.lo > 0.5 || b.hi - b.lo > 0.5) continue
      const px = (b.lo - a.lo) - (keys[j] - keys[j - 1])
      if (px / pitch > worst.ratio) worst = { ratio: px / pitch, px, axis }
    }
  }
  return worst
}

/** An overlap of this much or less on an axis is touching, not overlapping: the layout leaves nodes exactly adjacent and float error can read a ~1e-11 px "overlap" (the loop's `OVERLAP_EPSILON_PX`). */
const OVERLAP_EPSILON = 0.5

/** Nodes that overlap another by more than half a pixel on both axes (boxes centred on their positions; touching boxes do not overlap). */
export function boxOverlaps(nodes: readonly Pick<LayoutNode, 'id' | 'width' | 'height'>[], positions: ReadonlyMap<string, Point>): number {
  let n = 0
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = positions.get(nodes[i].id), b = positions.get(nodes[j].id)
    if (!a || !b) continue
    const dx = (nodes[i].width + nodes[j].width) / 2 - Math.abs(a.x - b.x)
    const dy = (nodes[i].height + nodes[j].height) / 2 - Math.abs(a.y - b.y)
    if (dx > OVERLAP_EPSILON && dy > OVERLAP_EPSILON) n++
  }
  return n
}

/** Every edge has a route of at least two finite points (the loop reads a drag whose run drops a route as not measurable, and the check fails). */
export function routesOk(routes: readonly (readonly Point[])[], edgeCount: number): boolean {
  return routes.length === edgeCount && routes.every(r => r.length >= 2 && r.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))
}

/** The nodes a still re-run moved: ids whose position differs by more than half a pixel, or is gone (`pinned-still-held`). */
export function stillMoved(before: ReadonlyMap<string, Point>, after: ReadonlyMap<string, Point>): string[] {
  return [...before.keys()].filter(id => {
    const a = before.get(id)!, b = after.get(id)
    return !b || !(Math.abs(a.x - b.x) <= MOVE_EPSILON && Math.abs(a.y - b.y) <= MOVE_EPSILON)
  })
}

/**
 * Pins that moved when the node set changed (#623): of the nodes fed pinned, those the result placed more than half a
 * pixel from their pin. A pinned re-layout keeps every pin's cell (#444), so 0 is the goal.
 */
export function pinsMoved(fed: readonly LayoutNode[], positions: ReadonlyMap<string, Point>): number {
  return fed.filter(n => {
    if (!n.pinned) return false
    const p = positions.get(n.id)
    return !p || Math.abs(p.x - n.x) > MOVE_EPSILON || Math.abs(p.y - n.y) > MOVE_EPSILON
  }).length
}
