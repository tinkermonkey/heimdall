/**
 * Sides, columns and widths for the centered branch map's lanes.
 *
 * Lanes whose row spans overlap form a width group (union-find); each group divides one side's
 * width among its most crowded side, so a busy period gets narrower columns and a quiet one stays
 * wide. A lane's side is given, else its parent's, else alternates; within a side the lane that
 * ends first goes innermost, and a lane takes the lowest column free over its whole span (a
 * column hint is honoured when free). A lane that forks from another lane on the same side sits
 * outside it. Pure and deterministic: ties break on the lane id.
 */
import type { BranchMapSide } from './types'

export interface ColumnLane {
  id: string
  /** First and last row it occupies. */
  fromRow: number
  toRow: number
  /** Given side. */
  side?: BranchMapSide
  /** Preferred column. */
  column?: number
  /** Id of the lane it forks from, if it starts on a lane. */
  parent?: string
}

export interface ColumnSlot {
  id: string
  side: BranchMapSide
  column: number
  widthGroup: number
  columnWidth: number
}

export interface ColumnBudget {
  /** Room on one side of the trunk. */
  sideWidth: number
  maxColumnWidth: number
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const overlap = (a: ColumnLane, b: ColumnLane) => a.fromRow < b.toRow && b.fromRow < a.toRow

/** The lanes in the order the layout reports them: by start, then end, then id. */
export function orderCenteredLanes<T extends ColumnLane>(lanes: readonly T[]): T[] {
  return [...lanes].sort((a, b) => a.fromRow - b.fromRow || a.toRow - b.toRow || cmp(a.id, b.id))
}

export function assignCenteredColumns(input: readonly ColumnLane[], budget: ColumnBudget): ColumnSlot[] {
  const lanes = orderCenteredLanes(input)

  const root = lanes.map((_, i) => i)
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])))
  for (let i = 0; i < lanes.length; i++) for (let j = i + 1; j < lanes.length; j++) if (overlap(lanes[i], lanes[j])) root[find(i)] = find(j)
  const groupIds = new Map<number, number>()
  const groupOf = lanes.map((_, i) => {
    const r = find(i)
    if (!groupIds.has(r)) groupIds.set(r, groupIds.size)
    return groupIds.get(r)!
  })

  // Sides, group by group: given first, then the parent's, then alternating (right first).
  const side = new Map<string, BranchMapSide>()
  for (const g of groupIds.values()) {
    const members = lanes.filter((_, i) => groupOf[i] === g)
    const count = { left: 0, right: 0 }
    for (const l of members) if (l.side) { side.set(l.id, l.side); count[l.side]++ }
    for (const l of members) {
      if (side.has(l.id)) continue
      const inherited = l.parent ? side.get(l.parent) : undefined
      const s: BranchMapSide = inherited ?? (count.right <= count.left ? 'right' : 'left')
      side.set(l.id, s)
      count[s]++
    }
  }

  // Columns, side by side. A lane waits for its parent when the parent is on the same side.
  const column = new Map<string, number>()
  for (const s of ['left', 'right'] as const) {
    const pending = lanes
      .filter((l) => side.get(l.id) === s)
      .sort((a, b) => (a.column ?? Infinity) - (b.column ?? Infinity) || a.toRow - b.toRow || a.fromRow - b.fromRow || cmp(a.id, b.id))
    const cols: ColumnLane[][] = []
    const ids = new Set(pending.map((l) => l.id))
    while (pending.length) {
      const k = pending.findIndex((l) => !l.parent || !ids.has(l.parent) || side.get(l.parent) !== s || column.has(l.parent))
      const [l] = pending.splice(k < 0 ? 0 : k, 1)
      const parentColumn = l.parent && side.get(l.parent) === s ? column.get(l.parent) : undefined
      const min = parentColumn === undefined ? 0 : parentColumn + 1
      const free = (c: number) => c >= min && !(cols[c] ?? []).some((o) => overlap(o, l))
      let c = l.column !== undefined && free(l.column) ? l.column : min
      while (!free(c)) c++
      ;(cols[c] ??= []).push(l)
      column.set(l.id, c)
    }
  }

  const crowded = new Map<number, number>()
  lanes.forEach((l, i) => crowded.set(groupOf[i], Math.max(crowded.get(groupOf[i]) ?? 1, column.get(l.id)! + 1)))
  return lanes.map((l, i) => ({
    id: l.id,
    side: side.get(l.id)!,
    column: column.get(l.id)!,
    widthGroup: groupOf[i],
    columnWidth: Math.min(budget.maxColumnWidth, Math.floor(budget.sideWidth / crowded.get(groupOf[i])!)),
  }))
}
