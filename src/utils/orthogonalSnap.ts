import type { LayoutNode } from './graphLayout'
import type { Point } from './graph'
import { portLineStep } from './orthogonalPorts'

/**
 * The orthogonal layout's anchor snap stage (#605, moved out of orthogonalLayout.ts): how anchored
 * input (pinned nodes, or a sketch's positioned nodes) is read onto a grid of cells, and how a grid is
 * drawn around it.
 *
 * - Which grid the anchors sit on (`AnchorSnap.decideGrid`): the grid the previous run drew when every
 *   pin sits on it (a still re-run, #606), the base lattice at any offset, the cold layout's rectilinear
 *   grid, the anchors' own lines (a drag's output), or none (a uniform pitch).
 *   Every test reads the anchors at the offset most of them share, so a layout moved as a whole is
 *   still on its grid and a dragged node is off it (#588). Pins a drag pushed off the cold grid are
 *   read on their own lines, so a re-run keeps them (#597).
 * - The held pin (`AnchorSnap.heldPin`): the pin kept exactly at its position, the grid drawn around it.
 * - Contested pins (`AnchorSnap.placePins`, `placeSketch`): two pins on one cell, the one on the grid
 *   keeps it, the other takes the free cell nearest its drop (`nearestFreeCell`).
 * - The snap axes (`uniformAxis`, `tableAxis`, `uniformPitch`) and the rectilinear axis solver
 *   (`gridAxis`), which keeps the held pin's cell and pushes another cell only away from it, where a
 *   gap needs more room (#444), and on a held grid only once its channel's tracks are packed as close
 *   as a node side's port lines (`packedChannels`; #596, #600).
 *
 * Pure and deterministic: nodes are read in the order given (the layout's id order).
 */

/** One axis of a snap grid: cell index i sits at pos(i); index(v) is the cell nearest v. `pitch` when uniform. */
export interface Axis { pos(i: number): number; index(v: number): number; pitch?: number; lines?: readonly number[] }

/** A snap grid: one axis per direction. */
export interface SnapGrid { x: Axis; y: Axis }

export function uniformAxis(p: number): Axis {
  return { pitch: p, pos: i => i * p, index: v => Math.round(v / p) }
}

/** A rectilinear axis: cells lo .. lo + at.length - 1 at `at` (ascending), `base` apart beyond them. */
export function tableAxis(lo: number, at: readonly number[], base: number): Axis {
  const m = at.length, hi = lo + m - 1
  const pos = (i: number) => (i < lo ? at[0] - (lo - i) * base : i > hi ? at[m - 1] + (i - hi) * base : at[i - lo])
  const index = (v: number) => {
    if (v <= at[0]) return lo - Math.round((at[0] - v) / base)
    if (v >= at[m - 1]) return hi + Math.round((v - at[m - 1]) / base)
    let a = 0, b = m - 1 // at[a] <= v < at[b]
    while (b - a > 1) { const c = (a + b) >> 1; if (at[c] <= v) a = c; else b = c }
    return lo + (v - at[a] <= at[b] - v ? a : b)
  }
  return { pos, index, lines: at }
}

/**
 * The pitch of a uniform grid at least 90% of the values sit on (within 0.5 px), or null. Candidate
 * pitches are the 8 smallest gaps between neighbouring distinct values; a dragged node or two off the
 * grid does not hide it.
 */
export function uniformPitch(values: number[]): number | null {
  const u = [...new Set(values.map(v => Math.round(v * 2) / 2))].sort((a, b) => a - b)
  if (u.length < 2) return null
  const gaps = [...new Set(u.slice(1).map((v, i) => Math.round((v - u[i]) * 2) / 2))].filter(g => g > 1).sort((a, b) => a - b)
  // The largest candidate that fits: a divisor of the pitch fits as well (506 = 22 x 23), a multiple
  // of it does not (half the rows are off it).
  let found: number | null = null
  for (const g of gaps.slice(0, 8)) {
    // The grid's phase: the most common residue.
    const res = new Map<number, number>()
    for (const v of values) { const r = Math.round((((v % g) + g) % g) * 2) / 2; res.set(r, (res.get(r) ?? 0) + 1) }
    let phase = 0, best = -1
    for (const [r, k] of res) if (k > best || (k === best && r < phase)) { best = k; phase = r }
    const on = values.filter(v => { const d = Math.abs((((v - phase) % g) + g) % g); return Math.min(d, g - d) <= 0.5 }).length
    if (on >= 0.9 * values.length) found = g
  }
  return found
}

/**
 * One axis of the rectilinear grid (#444; vision item 11 as amended 2026-11-17, yFiles' partition
 * grid). Cell k (index lo + k) reaches `half[k]` from its anchor each side (its widest node or
 * farthest used port line, plus clearance); channel k, just before cell k (k = cells: after the
 * last), is `chan[k]` wide. Neighbouring cells sit as close as their halves and the channel between
 * them allow. With `snap` (anchored input) the cells sit as near where the snap axis puts them as
 * those gaps allow. With pins (`hold`, the held pin's cell, which stays put) every other cell
 * stays too, unless a gap between it and the held cell needs more room: then it, and the cells past
 * it, are pushed away from the held cell by what the gap lacks, so a drag moves no pin back and
 * none that has room. A sketch has no held cell: its cells sit nearest for the heaviest `weight`
 * (the cells holding sketched nodes), least-squares under minimum gaps, solved exactly by isotonic
 * regression (pool adjacent violators), so a channel that needs more room moves the cells around it
 * as little as it can, and not at all where an emptier stretch has room to spare. Returns the cell anchors (`at`, relative to
 * `snap`'s origin, or from 0), every tile's coordinate (`tile`: cells at odd tiles, channel
 * middles at even ones) and each tile's track scale (`scale`, 1 but where a held channel packs its
 * tracks closer).
 *
 * With pins, `minChan[k]` (default `chan[k]`) is the narrowest channel k may be before it pushes a
 * cell (#596, #597, #600): a channel whose routes need more tracks than the held grid has room for
 * packs them closer, down to that width, before any pin moves. Its tile's `scale` is the share of
 * `chan[k]` it has, the factor its track spacing is drawn at.
 */
export function gridAxis(lo: number, half: number[], chan: number[], snap: Axis | null, weight?: number[], hold = -1, minChan?: readonly number[]): { at: number[]; tile: number[]; scale: number[] } {
  const m = half.length
  const held = !!snap && hold >= 0 && hold < m
  // Cumulative minimum offsets: cell k is at least D[k] past cell 0 (with pins, at the narrowest
  // each channel may pack to).
  const D = new Array<number>(m).fill(0)
  for (let k = 1; k < m; k++) D[k] = D[k - 1] + half[k - 1] + (held && minChan ? Math.min(chan[k], minChan[k]) : chan[k]) + half[k]
  let at: number[]
  if (!snap) at = D.slice()
  else if (held) {
    // Pins: cell `hold` (the held pin's) stays, and every other cell stays where the snap axis puts
    // it unless a gap needs more room, which pushes it, and only it and the cells past it, away
    // from the held cell by what that gap lacks.
    // Whole-pixel gaps, as the rounding below keeps them, so a cell that needs no room stays put.
    const gap = (k: number) => Math.ceil(D[k] - D[k - 1] - 1e-9)
    at = Array.from({ length: m }, (_, k) => snap.pos(lo + k))
    for (let k = hold + 1; k < m; k++) at[k] = Math.max(at[k], at[k - 1] + gap(k))
    for (let k = hold - 1; k >= 0; k--) at[k] = Math.min(at[k], at[k + 1] - gap(k + 1))
  } else {
    // at[k] = y[k] + D[k] with y non-decreasing, minimising sum w (at - snap)^2.
    const blocks: Array<{ w: number; wt: number; n: number }> = []
    for (let k = 0; k < m; k++) {
      const w = weight?.[k] ?? 1
      blocks.push({ w, wt: w * (snap.pos(lo + k) - D[k]), n: 1 })
      while (blocks.length > 1) {
        const top = blocks[blocks.length - 1], prev = blocks[blocks.length - 2]
        if (prev.wt * top.w <= top.wt * prev.w) break
        prev.w += top.w; prev.wt += top.wt; prev.n += top.n
        blocks.pop()
      }
    }
    at = []
    for (const bl of blocks) for (let j = 0; j < bl.n; j++) at.push(bl.wt / bl.w + D[at.length])
  }
  const tile = new Array<number>(2 * m + 1)
  const scale = new Array<number>(2 * m + 1).fill(1)
  if (m === 0) { tile[0] = 0; return { at, tile, scale } }
  // Whole pixels, keeping every minimum gap (the pooled means are fractional).
  for (let k = 0; k < m; k++) at[k] = k === 0 ? Math.round(at[0]) : Math.max(Math.round(at[k]), Math.ceil(at[k - 1] + D[k] - D[k - 1] - 1e-9))
  tile[0] = at[0] - half[0] - chan[0] / 2
  for (let k = 0; k < m; k++) {
    tile[2 * k + 1] = at[k]
    if (k + 1 < m) tile[2 * k + 2] = (at[k] + half[k] + at[k + 1] - half[k + 1]) / 2
    if (k + 1 < m && chan[k + 1] > 0) scale[2 * k + 2] = Math.min(1, (at[k + 1] - half[k + 1] - at[k] - half[k]) / chan[k + 1])
  }
  tile[2 * m] = at[m - 1] + half[m - 1] + chan[m] / 2
  return { at, tile, scale }
}

/**
 * The narrowest each channel of a held grid may be before it pushes a pin (#596, #597, #600), for
 * `gridAxis`'s `minChan`: a channel needing more tracks than `lanes` packs them as close as the port
 * lines on a node's side (half the lane spacing, at least 8 px), and never narrows below the `lanes`
 * tracks a cold layout gives every channel. `tracks[k]`: the tracks channel k needs.
 */
export function packedChannels(tracks: ArrayLike<number>, lanes: number, laneSpacing: number): number[] {
  const packed = Math.min(laneSpacing, portLineStep(laneSpacing))
  return Array.from(tracks, t => (t > lanes ? Math.max(lanes * laneSpacing, t * packed) : Math.max(lanes, t) * laneSpacing))
}

/**
 * The tracks a channel `gapPx` wide holds on a held grid: the inverse of `packedChannels` (#630). A channel at least
 * `lanes` lanes wide holds as many tracks as fit at the packed spacing, at least `lanes`; a narrower one, as many
 * whole lanes as fit (it never narrows below `lanes` lanes when the layout makes it, so this is only for a grid held
 * narrower). So `channelRoomOf(packedChannels([t], lanes, s)[0], lanes, s) >= t`, and equals `t` where `t` tracks
 * set the width (`t` x packed spacing at least `lanes` lanes).
 */
export function channelRoomOf(gapPx: number, lanes: number, laneSpacing: number): number {
  const packed = Math.min(laneSpacing, portLineStep(laneSpacing))
  return gapPx >= lanes * laneSpacing ? Math.max(lanes, Math.floor(gapPx / packed + 1e-9)) : Math.floor(gapPx / laneSpacing + 1e-9)
}

/** Nearest free cell to (c, r) by Manhattan distance, ties broken by `dist` (a contested pin: the cell nearest where it is pinned, #588), then column, then row. */
export function nearestFreeCell(c: number, r: number, occupied: Map<string, number>, dist?: (c: number, r: number) => number): [number, number] {
  for (let d = 1; d < 10000; d++) {
    const cands: Array<[number, number]> = []
    for (let dc = -d; dc <= d; dc++) { const dr = d - Math.abs(dc); cands.push([c + dc, r + dr]); if (dr !== 0) cands.push([c + dc, r - dr]) }
    cands.sort((a, b) => (dist ? dist(a[0], a[1]) - dist(b[0], b[1]) : 0) || a[0] - b[0] || a[1] - b[1])
    for (const [cc, rr] of cands) if (!occupied.has(`${cc},${rr}`)) return [cc, rr]
  }
  return [c, r]
}

/** Sketch placement: positioned nodes keep their snapped cells; new nodes take the free cell nearest their neighbors. */
export function placeSketch(
  n: number, adj: number[][], positioned: boolean[], pinned: boolean[],
  snap: (i: number) => [number, number], col: Int32Array, row: Int32Array,
  dist?: (i: number, c: number, r: number) => number, offGrid: (i: number) => number = () => 0,
): { components: number; isolates: number } {
  const occupied = new Map<string, number>()
  // Pins first, uncontested pins (no other pin wants their cell) before contested ones, then the
  // rest of the sketch in id order; a collision goes to the nearest free cell. Of a contested cell's
  // pins, one on the grid claims it before one dropped there off it, as in cold placement (#588).
  const wants = new Map<string, number>()
  for (let i = 0; i < n; i++) if (pinned[i]) { const k = snap(i).join(','); wants.set(k, (wants.get(k) ?? 0) + 1) }
  const contested = (i: number) => (pinned[i] && wants.get(snap(i).join(','))! > 1 ? 1 : 0)
  const order = [...Array(n).keys()].filter(i => positioned[i]).sort((a, b) => (pinned[b] ? 1 : 0) - (pinned[a] ? 1 : 0) || contested(a) - contested(b) || contested(a) * (offGrid(a) - offGrid(b)) || a - b)
  for (const i of order) {
    let [c, r] = snap(i)
    if (occupied.has(`${c},${r}`)) [c, r] = nearestFreeCell(c, r, occupied, pinned[i] && dist ? (cc, rr) => dist(i, cc, rr) : undefined)
    col[i] = c; row[i] = r; occupied.set(`${c},${r}`, i)
  }
  for (let i = 0; i < n; i++) {
    if (positioned[i]) continue
    const placedNeighbors = adj[i].filter(v => occupied.has(`${col[v]},${row[v]}`) && (positioned[v] || v < i))
    let c = 0, r = 0
    if (placedNeighbors.length) {
      c = Math.round(placedNeighbors.reduce((s, v) => s + col[v], 0) / placedNeighbors.length)
      r = Math.round(placedNeighbors.reduce((s, v) => s + row[v], 0) / placedNeighbors.length) + 1
    } else if (occupied.size) {
      let maxR = -Infinity, minC = Infinity
      for (const k of occupied.keys()) { const [cc, rr] = k.split(',').map(Number); maxR = Math.max(maxR, rr); minC = Math.min(minC, cc) }
      c = minC; r = maxR + 1
    }
    if (occupied.has(`${c},${r}`)) [c, r] = nearestFreeCell(c, r, occupied)
    col[i] = c; row[i] = r; occupied.set(`${c},${r}`, i)
  }
  // Component count for stats only.
  const seen = new Uint8Array(n)
  let components = 0, isolates = 0
  for (let s0 = 0; s0 < n; s0++) {
    if (seen[s0]) continue
    if (adj[s0].length === 0) { isolates++; seen[s0] = 1; continue }
    components++
    const stack = [s0]; seen[s0] = 1
    while (stack.length) { const u = stack.pop()!; for (const v of adj[u]) if (!seen[v]) { seen[v] = 1; stack.push(v) } }
  }
  return { components, isolates }
}

/** Which grid anchored input was read on (OrthogonalLayoutStats.anchorGrid). */
export type AnchorGridKind = 'lattice' | 'cold' | 'own' | 'drawn' | 'uniform'

export interface AnchorSnapOptions {
  /** The base cell pitch: the lattice's uniform grid, and an axis's spacing beyond its lines. */
  cell: { w: number; h: number }
  clearance: number
  lanes: number
  laneSpacing: number
  /**
   * The grid a previous run drew (its result's `grid`, OrthogonalLayoutOptions.drawnGrid): read when every
   * node is anchored on its lines, pinned (#606) or positioned in a sketch (#633). Ignored unless both axes
   * have lines, finite and ascending.
   */
  drawn?: { readonly x: readonly number[]; readonly y: readonly number[] }
}

/** What `decideGrid` found: the grid the anchors are snapped to (null: keep the uniform snap) and how it was read. */
export interface AnchorGridDecision {
  /** The rectilinear grid to snap to and draw on (the cold layout's or the anchors' own), or null. */
  grid: SnapGrid | null
  /** The anchors sit on the base lattice (at their common offset): left to the lattice router. */
  onLattice: boolean
  anchorGrid: AnchorGridKind | undefined
  /**
   * The cold grid was read with one lined pin off it on one axis only (index in the layout's order):
   * a node dropped onto a line and a pin a drag's gap pushed along one look alike. The layout tries the
   * pins' own grid too when the cold read moves another pin (#597 review).
   */
  offPin?: number
}

/**
 * The anchor snap of one layout run, over `nodes` (in the layout's id order) and which of them are
 * pinned (finite x/y and `pinned`).
 */
export class AnchorSnap {
  private readonly nodes: readonly LayoutNode[]
  private readonly pinned: readonly boolean[]
  private readonly opt: AnchorSnapOptions
  /** The first pinned node (in order), -1 with none. */
  readonly firstPin: number
  private readonly pinIdx: number[]

  constructor(nodes: readonly LayoutNode[], pinned: readonly boolean[], options: AnchorSnapOptions) {
    this.nodes = nodes
    this.pinned = pinned
    this.opt = options
    this.firstPin = pinned.findIndex(Boolean)
    this.pinIdx = [...pinned.keys()].filter(i => pinned[i])
  }

  /** The drawn grid (AnchorSnapOptions.drawn) as snap axes, or null when it has no usable lines. */
  private drawnGrid(): SnapGrid | null {
    const d = this.opt.drawn
    const ok = (v: readonly number[] | undefined) => !!v?.length && v.every((u, i) => Number.isFinite(u) && (i === 0 || u > v[i - 1]))
    if (!d || !ok(d.x) || !ok(d.y)) return null
    return { x: tableAxis(0, d.x, this.opt.cell.w), y: tableAxis(0, d.y, this.opt.cell.h) }
  }

  /** Whether v is on one of axis a's lines (within 0.5 px). */
  onLine(a: Axis, v: number): boolean {
    return Math.abs(a.pos(a.index(v)) - v) <= 0.5
  }

  // The offset, per axis, at which the most of the given nodes sit on the axis's lines (within 0.5 px):
  // each node's offset from its nearest line, and, on a rectilinear axis, the lowest two node positions
  // set on each of its lines, so a shift of the whole by more than half a gap is read too (a node's
  // nearest line is then not its own). The first candidate wins a tie: the first node's own offset.
  private axisOffset(a: Axis, vals: readonly number[]): number {
    const cands = vals.map(v => v - a.pos(a.index(v)))
    if (a.lines) for (const v of [...new Set(vals)].sort((p, q) => p - q).slice(0, 2)) for (const l of a.lines) cands.push(v - l)
    const seen = new Set<number>()
    let best = 0, most = -1
    for (const o of cands) {
      const k = Math.round(o)
      if (seen.has(k)) continue
      seen.add(k)
      const c = vals.filter(v => this.onLine(a, v - o)).length
      if (c > most) { most = c; best = o }
    }
    return best
  }

  /**
   * The offset from their nearest lines (to a pixel) that the most of the given nodes share, and the
   * first of them by id at it: input moved as a whole (an offset or panned drawing) is still on the
   * grid, at that offset; a dragged node is off it.
   */
  commonOffset(ax: Axis, ay: Axis, idx: readonly number[]): { i: number; o: Point } | null {
    if (!idx.length) return null
    const sorted = this.nodes
    const o = { x: this.axisOffset(ax, idx.map(i => sorted[i].x)), y: this.axisOffset(ay, idx.map(i => sorted[i].y)) }
    const i = idx.find(k => this.onLine(ax, sorted[k].x - o.x) && this.onLine(ay, sorted[k].y - o.y))
    return i === undefined ? null : { i, o }
  }

  /**
   * At least 90% of the given nodes sit on the axes' lines (within 0.5 px) at their common offset, as
   * uniformPitch: a dragged node or two off the grid does not hide it, nor does a shift of the whole.
   */
  onAxes(g: SnapGrid, idx: readonly number[]): boolean {
    const sorted = this.nodes
    const c = this.commonOffset(g.x, g.y, idx)
    if (!c) return false
    return idx.filter(i => this.onLine(g.x, sorted[i].x - c.o.x) && this.onLine(g.y, sorted[i].y - c.o.y)).length >= 0.9 * idx.length
  }

  /**
   * At most one of the given nodes is off the axes' lines at their common offset, and it lies within
   * the outer lines of each axis it is off (a node dropped inside the grid).
   */
  droppedOnly(g: SnapGrid, idx: readonly number[]): boolean {
    const sorted = this.nodes
    const c = this.commonOffset(g.x, g.y, idx)
    if (!c) return false
    const within = (a: Axis, v: number) => this.onLine(a, v) || !a.lines?.length || (v >= a.lines[0] && v <= a.lines[a.lines.length - 1])
    const off = this.offLines(g, idx)
    return !!off && (off.length === 0 || (off.length === 1 && within(g.x, sorted[off[0]].x - c.o.x) && within(g.y, sorted[off[0]].y - c.o.y)))
  }

  /** The given nodes off the axes' lines at their common offset (null: no common offset). */
  offLines(g: SnapGrid, idx: readonly number[]): number[] | null {
    const sorted = this.nodes
    const c = this.commonOffset(g.x, g.y, idx)
    if (!c) return null
    return idx.filter(i => !(this.onLine(g.x, sorted[i].x - c.o.x) && this.onLine(g.y, sorted[i].y - c.o.y)))
  }

  /** Whether node i sits on a line of exactly one of the axes at the common offset of idx. */
  private onOneAxis(g: SnapGrid, idx: readonly number[], i: number): boolean {
    const c = this.commonOffset(g.x, g.y, idx)
    if (!c) return false
    return this.onLine(g.x, this.nodes[i].x - c.o.x) !== this.onLine(g.y, this.nodes[i].y - c.o.y)
  }

  /**
   * The given nodes that draw a line of their own grid: all but those alone in both their row and
   * their column (a node just dropped), when those are at most a tenth of them.
   */
  lined(idx: readonly number[]): readonly number[] {
    const sorted = this.nodes
    const key = (v: number) => Math.round(v * 2) / 2
    const count = (k: 'x' | 'y') => { const m = new Map<number, number>(); for (const i of idx) m.set(key(sorted[i][k]), (m.get(key(sorted[i][k])) ?? 0) + 1); return m }
    const cx = count('x'), cy = count('y')
    const alone = new Set(idx.filter(i => cx.get(key(sorted[i].x)) === 1 && cy.get(key(sorted[i].y)) === 1))
    return alone.size <= 0.1 * idx.length ? idx.filter(i => !alone.has(i)) : idx
  }

  /**
   * The input's own grid: the lines its anchored nodes sit on. A layout re-pinned at a drag's output
   * sits on the grid that drag drew, not the cold one (#588). A node alone in both its row and its
   * column (a node just dropped; rarely, a node of the drawing itself) draws no line: it snaps to the
   * nearest cell of the grid the others sit on, which a line of its own would push them off. Of two
   * lines closer than a drawn grid ever puts two nodes (the narrowest node, the clearance each side
   * and a channel of `lanes` lanes), the one fewer nodes sit on gives way.
   */
  ownGrid(idx: readonly number[]): SnapGrid {
    const sorted = this.nodes
    const { clearance, lanes, laneSpacing, cell } = this.opt
    const key = (v: number) => Math.round(v * 2) / 2
    const lined = this.lined(idx)
    const axis = (k: 'x' | 'y', size: 'width' | 'height', base: number): Axis => {
      const on = new Map<number, number>()
      for (const i of lined) on.set(key(sorted[i][k]), (on.get(key(sorted[i][k])) ?? 0) + 1)
      const minGap = Math.min(...idx.map(i => sorted[i][size])) + 2 * clearance + lanes * laneSpacing
      const kept: number[] = []
      for (const v of [...on.keys()].sort((a, b) => on.get(b)! - on.get(a)! || a - b)) if (kept.every(u => Math.abs(u - v) >= minGap - 0.5)) kept.push(v)
      return tableAxis(0, kept.sort((a, b) => a - b), base)
    }
    return { x: axis('x', 'width', cell.w), y: axis('y', 'height', cell.h) }
  }

  /**
   * The grid the anchored input (pins, else a sketch's positioned nodes) sits on, decided once (#588).
   * Input on the base lattice, at any offset (a lattice drawing held at a pin, or moved as a whole), is
   * left to the lattice router (`onLattice`; the layout tries the cold grid for it when the lattice
   * cannot route it). Input on no grid (a sketch on a uniform grid of its own too) snaps at its uniform
   * pitch, as before (`grid` null). Input on the cold layout's rectilinear grid, or pins on nearly every
   * node on their own (this engine's output as a drag left it), snap to that grid and are drawn on it in
   * one round, the lattice not tried: the cells they snap to are the cells they keep. Distinct positions
   * only: a stack of nodes at one point is on no grid.
   *
   * Pins on every node, or a sketch that positions every node (#633), that all sit on the grid the previous
   * run drew (`drawn`: a still re-run of this engine's output) are read on that grid first (#606), unless
   * every one is on the lattice's lines
   * (a lattice drawing). Pins the lattice fits but for a pin or two are read on it too: the channel router
   * drew them, and the lattice router would move a node (#627). It has what the pins alone cannot show: a
   * line a drag emptied, and the own row and column of a node a drag left alone in both, which the own
   * grid drops and the cold grid may lack; the run then routes the cells the drag routed, and nothing is
   * pushed. A drag (a pin off the drawn grid) is read as before: keeping an emptied line on a drag pushes
   * cells as dropping one does on a still re-run.
   *
   * `anchors`: the anchored nodes. `uniformSketch`: a sketch (no pins) on a uniform grid of its own; it is still read on
   * the drawn grid when every node sits on that grid's lines and not all on the lattice's (#633).
   * `routable`: the edges a router draws; `latticeMax`: the most the lattice router takes. `coldGrid`:
   * the cold layout's rectilinear grid as snap axes, computed on first use.
   */
  decideGrid(anchors: readonly number[], uniformSketch: boolean, routable: number, latticeMax: number, coldGrid: () => SnapGrid, force?: 'own'): AnchorGridDecision {
    const sorted = this.nodes
    const { cell } = this.opt
    const distinct = anchors.length >= 2 && routable > 0 && new Set(anchors.map(i => `${sorted[i].x},${sorted[i].y}`)).size >= 0.9 * anchors.length
    const gridded = distinct && !uniformSketch
    const lattice = { x: uniformAxis(cell.w), y: uniformAxis(cell.h) }
    const pinsOwn = this.firstPin >= 0 && anchors.length >= 0.9 * sorted.length
    const lined = pinsOwn ? this.lined(anchors) : anchors
    // A drag's output the cold grid fits exactly is the cold grid's, though the lattice fits all but a pin
    // or two of it (rows a packed drag left one base pitch apart): the lattice would snap those (#597 review).
    // `latticeFits`: the anchors sit on the lattice's lines, a sketch that looks uniform too (it is still read on its
    // uniform pitch, not `onLattice`). The drawn grid reads on it, so a uniform-looking sketch on lattice lines is not taken
    // from the lattice router (#633).
    const latticeFits = distinct && routable <= latticeMax && this.onAxes(lattice, anchors) &&
      !(pinsOwn && !!this.offLines(lattice, lined)?.length && this.offLines(coldGrid(), lined)?.length === 0)
    const onLattice = latticeFits && !uniformSketch
    // The drawn grid first, when every node is anchored on it: pinned (#606) or positioned in a sketch (#633), one that looks
    // uniform too (a channel drawing whose rows are mostly one pitch apart: read on that pitch, the lattice redrew it). Pins on the lattice but for a pin or two
    // are read on it too, when a pin is off the lattice's lines: the channel router drew them, and the lattice
    // router, whose rows are not that drawing's, would move a node (#627).
    const drawn = distinct && anchors.length === sorted.length && force !== 'own' ? this.drawnGrid() : null
    if (drawn && this.offLines(drawn, anchors)?.length === 0 && (!latticeFits || !!this.offLines(lattice, anchors)?.length))
      return { grid: drawn, onLattice: false, anchorGrid: 'drawn' }
    let anchorGrid: AnchorGridKind | undefined = anchors.length ? (onLattice ? 'lattice' : 'uniform') : undefined
    let grid: SnapGrid | null = null
    let offPin: number | undefined
    if (gridded && !onLattice) {
      // The cold grid first: it has the empty cells a dropped node may take, and its channels. The own
      // grid, which has neither, only for pins the cold grid does not fit (a drag's output).
      const cg = coldGrid()
      // Pins on nearly every node (this engine's output, re-pinned) are read on the cold grid only when
      // at most one of those on a line of the drawing is off it, inside its outer lines: the node just
      // dropped. A pin a drag's gap pushed off it (several, or one beyond its outer lines, where the cold
      // grid has only its base pitch) keeps its place only on the pins' own lines (#597).
      // A pin pushed along one axis sits like a node dropped onto a line; that case is flagged (offPin)
      // for the layout to try both. Pins the own grid does not fit (it merged two lines) stay on the
      // cold grid if they fit it, never the uniform pitch.
      const onCold = this.onAxes(cg, anchors)
      const fitsCold = onCold && (!pinsOwn || this.droppedOnly(cg, lined))
      let g = (force === 'own' && pinsOwn) || !(fitsCold || !pinsOwn) ? this.ownGrid(anchors) : cg
      // The own grid was tried and did not fit: the layout's own-grid retry would draw the same (PR #619 review).
      const ownRejected = g !== cg && onCold && !this.onAxes(g, anchors)
      if (ownRejected) g = cg
      if (this.onAxes(g, anchors)) {
        grid = g; anchorGrid = g === cg ? 'cold' : 'own'
        const off = g === cg && pinsOwn && !force && !ownRejected ? this.offLines(cg, lined) : null
        if (off?.length === 1 && this.onOneAxis(cg, lined, off[0])) offPin = off[0]
      }
    }
    return { grid, onLattice, anchorGrid, ...(offPin !== undefined ? { offPin } : {}) }
  }

  /**
   * The held pin (#588): it sits exactly on its pin and the grid is drawn around it. It is the pin
   * whose grid origin the most pins share, the first by id among them: a drag moves one pin off the
   * grid every other pin sits on, so the others hold and the dragged one snaps to its nearest cell.
   * Holding the first pin by id instead re-anchored the grid on that pin when it was the one dragged,
   * and every other node slid by the drag's offset from the grid.
   * Of the pins at that offset, one that shares its cell with another of them (a node dropped exactly
   * onto another's place) is not held: the held pin's cell is never contested by a pin on the grid,
   * so it keeps it (#588 review). A pin dropped off the grid onto its cell gives way (placePins).
   * Returns the held pin and the snap's origin, the offset it sits at (its own offset from its nearest
   * line when no pins share one); with no pins, -1 and (0, 0).
   */
  heldPin(ax: Axis, ay: Axis): { i: number; o: Point } {
    const sorted = this.nodes
    const own = (i: number) => ({ i, o: { x: sorted[i].x - ax.pos(ax.index(sorted[i].x)), y: sorted[i].y - ay.pos(ay.index(sorted[i].y)) } })
    if (this.firstPin < 0) return { i: -1, o: { x: 0, y: 0 } }
    const c = this.commonOffset(ax, ay, this.pinIdx)
    if (!c) return own(this.firstPin)
    const at = this.pinIdx.filter(i => this.onLine(ax, sorted[i].x - c.o.x) && this.onLine(ay, sorted[i].y - c.o.y))
    const cellOf = (i: number) => `${ax.index(sorted[i].x - c.o.x)},${ay.index(sorted[i].y - c.o.y)}`
    const cells = new Map<string, number>()
    for (const i of at) cells.set(cellOf(i), (cells.get(cellOf(i)) ?? 0) + 1)
    return { i: at.find(i => cells.get(cellOf(i)) === 1) ?? c.i, o: c.o }
  }

  /**
   * Pins override a cold placement (col, row, set in place): each pinned node moves to the cell it snaps
   * to, evicting whatever the layering put there to the nearest free cell (deterministic, in id order).
   * Pins whose cell no other pin wants claim it first; contested ones then take theirs or the nearest
   * free cell, so a displaced pin never takes an uncontested pin's cell. Of a contested cell's pins, one
   * that sits on the grid (at the offset most pins share: the held pin, or a pin the drag did not move)
   * keeps it, and the one dropped there off the grid gives way (#588): in id order alone, dropping the
   * first node by id onto the held pin's cell moved the held pin, and the whole drawing with it.
   * `snap(i)`: node i's cell; `pinDist(i, c, r)`: how far cell (c, r) is from where node i is pinned;
   * `offGrid(i)`: 1 for a node off the grid at the snap's origin.
   */
  placePins(col: Int32Array, row: Int32Array, snap: (i: number) => [number, number], pinDist: (i: number, c: number, r: number) => number, offGrid: (i: number) => number): void {
    const n = this.nodes.length, pinned = this.pinned
    const occupied = new Map<string, number>()
    const pinnedPlaced = new Set<number>()
    for (let i = 0; i < n; i++) occupied.set(`${col[i]},${row[i]}`, i)
    const wants = new Map<string, number>()
    for (let i = 0; i < n; i++) if (pinned[i]) { const k = snap(i).join(','); wants.set(k, (wants.get(k) ?? 0) + 1) }
    const contested = (i: number) => (wants.get(snap(i).join(','))! > 1 ? 1 : 0)
    const pinOrder = [...Array(n).keys()].filter(i => pinned[i]).sort((a, b) => contested(a) - contested(b) || contested(a) * (offGrid(a) - offGrid(b)) || a - b)
    for (const i of pinOrder) {
      let [c, r] = snap(i)
      occupied.delete(`${col[i]},${row[i]}`)
      // Two pins on one cell: the later pin (by id) takes the nearest free cell; two nodes never
      // share a cell (hard requirement 1).
      const holder = occupied.get(`${c},${r}`)
      if (holder !== undefined && pinnedPlaced.has(holder)) [c, r] = nearestFreeCell(c, r, occupied, (cc, rr) => pinDist(i, cc, rr))
      const key = `${c},${r}`
      const other = occupied.get(key)
      col[i] = c; row[i] = r; occupied.set(key, i); pinnedPlaced.add(i)
      if (other !== undefined && other !== i) {
        const free = nearestFreeCell(c, r, occupied)
        col[other] = free[0]; row[other] = free[1]; occupied.set(`${free[0]},${free[1]}`, other)
      }
    }
  }
}
