/**
 * Branch map link routing: a link between two groups is an orthogonal polyline that leaves its
 * start vertically, arrives at its end vertically and keeps clear of every label box on the way
 * (station and line names, and group headers). It is found by A* over the grid of candidate
 * columns and rows the layout leaves free: the columns of the lanes of both end groups, the gutters
 * between groups, and the rows just above and below each label. Bends cost, so a link takes the
 * straightest clear route; where none exists, `routeLink` returns `null` and the caller draws a
 * plain vertical-horizontal-vertical step instead.
 */
import type { Point } from '../graph'
import { compareText } from '../layoutInput'

export interface LinkBox {
  x: number
  y: number
  width: number
  height: number
}

/** Clearance kept between a link and a label box, in px. */
export const LINK_CLEAR = 3
/** What a bend costs, in px of extra length. */
const BEND = 14

/** Directions as indices: up, down, left, right. */
const DX = [0, 0, -1, 1]
const DY = [-1, 1, 0, 0]
const UP = 0
const DOWN = 1

/** What a link keeps clear of, and where it may run. */
export interface LinkWorld {
  /** Label boxes: no link crosses one. */
  boxes: readonly LinkBox[]
  /** Station marks: no link runs across one sideways (down a lane through them is the lane). */
  marks: readonly LinkBox[]
  /** Columns a link may run along: the end groups' lanes and the gutters between groups. */
  columns: readonly number[]
}

export interface LinkEndpoint {
  p: Point
  /** Vertical travel at this end: leaving the start, or arriving at the end. */
  dir: 'up' | 'down'
}

/** Tiny binary heap of [priority, state] pairs. */
class Heap {
  private readonly items: [number, number][] = []
  get size() {
    return this.items.length
  }
  push(priority: number, state: number) {
    const a = this.items
    a.push([priority, state])
    let i = a.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (a[parent][0] <= a[i][0]) break
      ;[a[parent], a[i]] = [a[i], a[parent]]
      i = parent
    }
  }
  pop(): [number, number] {
    const a = this.items
    const top = a[0]
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < a.length && a[l][0] < a[m][0]) m = l
        if (r < a.length && a[r][0] < a[m][0]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

/** A polyline without the points that lie straight on between their neighbours. */
const corners = (points: Point[]): Point[] =>
  points.filter((p, i, all) => i === 0 || i === all.length - 1 || (p.x - all[i - 1].x) * (all[i + 1].y - p.y) !== (p.y - all[i - 1].y) * (all[i + 1].x - p.x))

/** First index of the sorted `a` with a[i] >= v, and with a[i] > v. */
const lower = (a: number[], v: number): number => {
  let lo = 0
  let hi = a.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (a[m] < v) lo = m + 1
    else hi = m
  }
  return lo
}
const upper = (a: number[], v: number): number => {
  let lo = 0
  let hi = a.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (a[m] <= v) lo = m + 1
    else hi = m
  }
  return lo
}

const sortedUnique = (values: number[]): number[] => [...new Set(values)].sort((a, b) => a - b)

/** How far a link runs straight out of, and into, its ends before it may turn, in px. */
const LEAD = 10

/**
 * Routes one link from `from` to `to` through `world`. Returns the polyline's
 * corner points, start first, or `null` when no clear route exists. The link runs `LEAD` straight
 * out of and into its ends where there is room, so an arrow lands on its station from above.
 */
export function routeLink(from: LinkEndpoint, to: LinkEndpoint, world: LinkWorld): Point[] | null {
  const lead = (e: LinkEndpoint, away: 1 | -1): LinkEndpoint => ({ p: { x: e.p.x, y: e.p.y + (e.dir === 'down' ? 1 : -1) * away * LEAD }, dir: e.dir })
  const led = search(lead(from, 1), lead(to, -1), world)
  if (led) return corners([from.p, ...led, to.p])
  return search(from, to, world)
}

function search(from: LinkEndpoint, to: LinkEndpoint, world: LinkWorld): Point[] | null {
  const pad = (b: LinkBox) => ({ x0: b.x - LINK_CLEAR, y0: b.y - LINK_CLEAR, x1: b.x + b.width + LINK_CLEAR, y1: b.y + b.height + LINK_CLEAR })
  const padded = world.boxes.map(pad)
  const marks = world.marks.map(pad)
  const columns = world.columns
  const xs = sortedUnique([from.p.x, to.p.x, ...columns])
  const edges = sortedUnique([from.p.y, to.p.y, ...padded.concat(marks).flatMap((b) => [b.y0, b.y1])])
  // Rows between the edges too, so a link has a row to turn on in each gap and room to leave and
  // arrive vertically.
  const ys = sortedUnique([...edges, ...edges.slice(1).map((y, i) => (y + edges[i]) / 2)])
  const NY = ys.length
  const ix0 = xs.indexOf(from.p.x)
  const iy0 = ys.indexOf(from.p.y)
  const ix1 = xs.indexOf(to.p.x)
  const iy1 = ys.indexOf(to.p.y)
  const dir0 = from.dir === 'up' ? UP : DOWN
  const dir1 = to.dir === 'up' ? UP : DOWN

  // The grid's edges a box blocks: a segment between two neighbouring grid lines is blocked when
  // it passes through a box's interior; running along a padded edge is clear. Marks stop a link
  // running across them, not one running down a lane through them.
  const rowOf = new Map(ys.map((y, i) => [y, i]))
  const blockedH = new Uint8Array(xs.length * NY)
  const blockedV = new Uint8Array(xs.length * NY)
  const block = (b: { x0: number; y0: number; x1: number; y1: number }, vertical: boolean) => {
    const r0 = rowOf.get(b.y0)!
    const r1 = rowOf.get(b.y1)!
    const c0 = upper(xs, b.x0)
    const c1 = lower(xs, b.x1)
    if (vertical) for (let c = c0; c < c1; c++) for (let r = r0; r < r1; r++) blockedV[c * NY + r] = 1
    for (let c = Math.max(0, c0 - 1); c < c1; c++) for (let r = r0 + 1; r < r1; r++) blockedH[c * NY + r] = 1
  }
  for (const b of padded) block(b, true)
  for (const b of marks) block(b, false)

  const state = (ix: number, iy: number, d: number) => (ix * NY + iy) * 4 + d
  const best = new Map<number, number>()
  const prev = new Map<number, number>()
  const heap = new Heap()
  const h = (ix: number, iy: number) => Math.abs(xs[ix] - xs[ix1]) + Math.abs(ys[iy] - ys[iy1])
  const startState = state(ix0, iy0, dir0)
  best.set(startState, 0)
  heap.push(h(ix0, iy0), startState)
  const goal = state(ix1, iy1, dir1)
  while (heap.size) {
    const [, s] = heap.pop()
    const d = s % 4
    const iy = Math.floor(s / 4) % NY
    const ix = Math.floor(s / 4 / NY)
    const g = best.get(s)!
    if (s === goal) {
      const out: Point[] = []
      for (let c: number | undefined = s; c !== undefined; c = prev.get(c)) {
        const cy = Math.floor(c / 4) % NY
        out.push({ x: xs[Math.floor(c / 4 / NY)], y: ys[cy] })
      }
      return corners(out.reverse())
    }
    for (let nd = 0; nd < 4; nd++) {
      // No reversing; the first move leaves along the start direction.
      if ((d ^ 1) === nd) continue
      if (s === startState && nd !== dir0) continue
      const nx = ix + DX[nd]
      const ny = iy + DY[nd]
      if (nx < 0 || nx >= xs.length || ny < 0 || ny >= NY) continue
      if (nd < 2 ? blockedV[ix * NY + Math.min(iy, ny)] : blockedH[Math.min(ix, nx) * NY + iy]) continue
      const cost = g + Math.abs(xs[nx] - xs[ix]) + Math.abs(ys[ny] - ys[iy]) + (nd === d || s === startState ? 0 : BEND)
      const ns = state(nx, ny, nd)
      if (cost < (best.get(ns) ?? Infinity)) {
        best.set(ns, cost)
        prev.set(ns, s)
        heap.push(cost + h(nx, ny), ns)
      }
    }
  }
  return null
}

/** Where a link's label goes: the middle of its longest horizontal stretch (else of the whole path). */
export function linkLabelPoint(points: readonly Point[]): Point {
  let bestLen = 0
  let at: Point | null = null
  for (let i = 1; i < points.length; i++) {
    const len = Math.abs(points[i].x - points[i - 1].x)
    if (points[i].y === points[i - 1].y && len > bestLen) {
      bestLen = len
      at = { x: (points[i].x + points[i - 1].x) / 2, y: points[i].y }
    }
  }
  if (at) return at
  const a = points[0]
  const b = points[points.length - 1]
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/** The keyboard order of links: top to bottom by where the label sits, then left to right, then by id. */
export function orderLinks<T extends { id: string; mid: Point }>(links: readonly T[]): T[] {
  return [...links].sort((a, b) => a.mid.y - b.mid.y || a.mid.x - b.mid.x || compareText(a.id, b.id))
}

/** A link's accessible name: "Depends on: <from> → <to>" or "Provides: <from> → <to>", then its label. */
export function linkName(kind: 'dependency' | 'provides', from: string, to: string, label?: string): string {
  return `${kind === 'dependency' ? 'Depends on' : 'Provides'}: ${from} → ${to}${label ? `, ${label}` : ''}`
}
