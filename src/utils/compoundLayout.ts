import type { Point } from './graph'
import { cleanLayoutGraph, perInputEdge } from './layoutInput'

/**
 * Compound layout: a graph whose nodes contain other nodes (`parentId`), laid out as nested
 * rectangles. Used by GraphCanvas `layout="compound"`.
 *
 * Placement is bottom-up, deepest group first (no call-stack recursion, so nesting and chains of any
 * depth lay out). A group's children are arranged as layers (longest-path
 * layering of the edges between them, back edges ignored, rows ordered by barycenter sweeps); an
 * edge between nodes in different subtrees is lifted to the two children of their lowest common
 * ancestor that contain them, so it shapes the layer order where the subtrees meet. The group is
 * then sized to its children plus padding and a header strip for its label. Nesting can go any
 * depth. A collapsed group is a leaf: its own `width`/`height` is its box and its descendants are
 * not laid out.
 *
 * Routing is a second pass over the finished rectangles: each edge is an orthogonal polyline found
 * by A* over the grid of lines through every box's margins. Node boxes are closed to every route
 * but their own endpoints'. The interior of a group that holds neither endpoint is open but costs
 * several times as much per px, so a route crosses an unrelated group only when going around is
 * much longer. Crossing the boundary of a group that holds an endpoint is free, since the route
 * has to. Endpoints are clipped to the box boundary, so a route starts and ends on its nodes.
 *
 * Deterministic: children in input order, ties by index. The routing grid is capped
 * (`MAX_GRID_VERTICES`); past it an edge falls back to a straight centre-to-centre segment clipped
 * to its boxes.
 */
export interface CompoundNode {
  id: string
  /** The containing group's id. An unknown id, or one that would make a cycle, means top level. */
  parentId?: string
  /** The box of a leaf or collapsed group. For an open group, the smallest it may be (room for
   *  its label); it grows to fit its children. */
  width: number
  height: number
}

export interface CompoundEdge {
  source: string
  target: string
}

export interface CompoundLayoutOptions {
  /** Ids of groups drawn as a single node: their descendants are not laid out. */
  collapsed?: ReadonlySet<string>
  /** Flow of the layers: 'down' (top to bottom, default) or 'right'. */
  direction?: 'down' | 'right'
  /** Padding inside a group's border, px (default 20). */
  padding?: number
  /** Height of the label strip at the top of a group, px (default 28). */
  headerHeight?: number
  /** Gap between siblings in a layer, px (default 32). */
  nodeGap?: number
  /** Gap between layers, px (default 64). */
  layerGap?: number
  /** Most siblings in one layer before it wraps onto a further layer (default 6). */
  maxPerLayer?: number
}

/** A group's rectangle: centre x/y and size, the same convention as a node's rect. */
export interface CompoundGroupRect {
  id: string
  x: number
  y: number
  width: number
  height: number
  /** 0 for a group at the top level. */
  depth: number
}

export interface CompoundLayoutResult {
  /** Centre of every leaf or collapsed group, by id. */
  positions: Map<string, { x: number; y: number }>
  /** Every open group, by id. */
  groups: Map<string, CompoundGroupRect>
  /**
   * One polyline per input edge, index-aligned with `edges`: from the source's box boundary to the
   * target's. Empty when the edge has no drawable route (an endpoint is unknown, both ends are in
   * the same collapsed group, or one end is inside the other).
   */
  routes: Point[][]
}

const DEFAULTS = { padding: 20, headerHeight: 28, nodeGap: 32, layerGap: 64, maxPerLayer: 6 }
/** Distance routes keep from boxes, px. */
const ROUTE_MARGIN = 10
/** Cost multiplier per px inside a group that holds neither endpoint. */
const UNRELATED_GROUP_COST = 8
/** Cost multiplier per px inside any group's label strip. */
const HEADER_COST = 6
const BEND_COST = 30
const MAX_GRID_VERTICES = 250000

interface Box {
  l: number
  t: number
  r: number
  b: number
}

interface Placed {
  w: number
  h: number
  /** Child offsets from the group's top-left corner (open groups only). */
  children?: Map<string, { x: number; y: number }>
}

/**
 * Each node's valid parent: an unknown parent, a self-parent, or a cycle of parents means top level
 * (undefined). Nodes with a duplicate id keep the first. GraphCanvas uses this too, so the canvas
 * and the layout agree on what is a group.
 */
export function resolveCompoundParents(nodes: ReadonlyArray<{ id: string; parentId?: string }>): Map<string, string | undefined> {
  const byId = new Map<string, { id: string; parentId?: string }>()
  for (const n of nodes) if (!byId.has(n.id)) byId.set(n.id, n)
  const rawParent = (id: string): string | undefined => {
    const p = byId.get(id)?.parentId
    return p !== undefined && p !== id && byId.has(p) ? p : undefined
  }
  const parentOf = new Map<string, string | undefined>()
  for (const id of byId.keys()) {
    let cur = rawParent(id)
    for (let hops = 0; cur !== undefined && cur !== id && hops <= byId.size; hops++) cur = rawParent(cur)
    parentOf.set(id, cur === id ? undefined : rawParent(id))
  }
  return parentOf
}

export function compoundLayout(
  rawNodes: readonly CompoundNode[],
  rawEdges: readonly CompoundEdge[],
  options: CompoundLayoutOptions = {},
): CompoundLayoutResult {
  // Duplicate ids (the first copy is kept), self-loops and unknown ends: see layoutInput.ts.
  // Parallel edges are kept: each is routed (placement already counts a pair once, below).
  const clean = cleanLayoutGraph(rawNodes, rawEdges, { parallelEdges: 'keep' })
  const { nodes, edges } = clean
  const opt = { ...DEFAULTS, ...options }
  const collapsed = options.collapsed ?? new Set<string>()
  const byId = new Map<string, CompoundNode>()
  for (const n of nodes) if (!byId.has(n.id)) byId.set(n.id, n)

  const parentOf = resolveCompoundParents(nodes)
  const kids = new Map<string | undefined, string[]>()
  for (const id of byId.keys()) {
    const p = parentOf.get(id)
    const list = kids.get(p)
    if (list) list.push(id)
    else kids.set(p, [id])
  }
  const isOpenGroup = (id: string): boolean => (kids.get(id)?.length ?? 0) > 0 && !collapsed.has(id)
  /** The id that stands for `id` in the layout: its topmost collapsed ancestor, else itself. */
  const rep = (id: string): string => {
    let out = id
    for (let cur = parentOf.get(id); cur !== undefined; cur = parentOf.get(cur)) if (collapsed.has(cur)) out = cur
    return out
  }
  const ancestors = (id: string): string[] => {
    const out: string[] = []
    for (let cur = parentOf.get(id); cur !== undefined; cur = parentOf.get(cur)) out.push(cur)
    return out
  }

  // Edges lifted to the layout's own ids (a node inside a collapsed group is its group).
  const lifted = edges.map((e) => (byId.has(e.source) && byId.has(e.target) ? [rep(e.source), rep(e.target)] as const : null))

  // ── Placement ────────────────────────────────────────────────────────────────
  const placed = new Map<string, Placed>()
  /** What `place` returned for each open group (the top level is `undefined`), before the group
   *  grew to its own label. Groups are placed deepest first, so a group's children are done. */
  const placedRaw = new Map<string | undefined, Placed>()
  const place = (groupId: string | undefined): Placed => {
    const items = (kids.get(groupId) ?? []).slice()
    const sizes = new Map<string, { w: number; h: number }>()
    for (const id of items) {
      if (isOpenGroup(id)) {
        const p = placedRaw.get(id)!
        const n = byId.get(id)!
        const grown = { w: Math.max(p.w, n.width), h: Math.max(p.h, n.height) }
        // A group grown past its content (a wide label) keeps the content centred.
        const dx = (grown.w - p.w) / 2
        const dy = (grown.h - p.h) / 2
        const children = new Map([...(p.children ?? [])].map(([cid, o]) => [cid, { x: o.x + dx, y: o.y + dy }] as const))
        placed.set(id, { ...grown, children })
        sizes.set(id, grown)
      } else {
        const n = byId.get(id)!
        sizes.set(id, { w: Math.max(1, n.width), h: Math.max(1, n.height) })
      }
    }
    // Lift each edge to this group's children.
    const index = new Map(items.map((id, i) => [id, i]))
    const holderOf = (id: string): string | undefined => {
      if (index.has(id)) return id
      for (const a of ancestors(id)) if (index.has(a)) return a
      return undefined
    }
    const seen = new Set<string>()
    const arcs: Array<[number, number]> = []
    for (const e of lifted) {
      if (!e) continue
      const a = holderOf(e[0])
      const b = holderOf(e[1])
      if (a === undefined || b === undefined || a === b) continue
      const key = `${a}\u0000${b}`
      if (seen.has(key)) continue
      seen.add(key)
      arcs.push([index.get(a)!, index.get(b)!])
    }

    const layers = layerItems(items.length, arcs, opt.maxPerLayer)
    const flowDown = opt.direction !== 'right'
    // main = along the flow, cross = across it.
    const mainOf = (id: string) => (flowDown ? sizes.get(id)!.h : sizes.get(id)!.w)
    const crossOf = (id: string) => (flowDown ? sizes.get(id)!.w : sizes.get(id)!.h)
    const layerCross = layers.map((l) => l.reduce((s, i) => s + crossOf(items[i]), 0) + opt.nodeGap * Math.max(0, l.length - 1))
    const maxCross = layerCross.reduce((m, c) => Math.max(m, c), 0)
    const offsets = new Map<string, { x: number; y: number }>()
    let main = 0
    layers.forEach((layer, li) => {
      let cross = (maxCross - layerCross[li]) / 2
      const thick = layer.reduce((m, i) => Math.max(m, mainOf(items[i])), -Infinity)
      for (const i of layer) {
        const id = items[i]
        // Centre each item in its layer's thickness.
        const m = main + (thick - mainOf(id)) / 2
        offsets.set(id, flowDown ? { x: cross, y: m } : { x: m, y: cross })
        cross += crossOf(id) + opt.nodeGap
      }
      main += thick + opt.layerGap
    })
    const contentMain = Math.max(0, main - opt.layerGap)
    const cw = flowDown ? maxCross : contentMain
    const ch = flowDown ? contentMain : maxCross
    if (groupId === undefined) return { w: cw, h: ch, children: offsets }
    // Inside a group: shift by padding and the header strip.
    const children = new Map<string, { x: number; y: number }>()
    for (const [id, o] of offsets) children.set(id, { x: o.x + opt.padding, y: o.y + opt.padding + opt.headerHeight })
    return { w: cw + 2 * opt.padding, h: ch + 2 * opt.padding + opt.headerHeight, children }
  }
  // Not recursive: nesting can go any depth, and a chain of a few thousand groups overflowed the
  // call stack (#569). Every group is listed after the group that holds it; placing the list
  // backwards puts each group's children first.
  const groupOrder: Array<string | undefined> = []
  const open: Array<string | undefined> = [undefined]
  while (open.length > 0) {
    const groupId = open.pop()
    groupOrder.push(groupId)
    for (const id of kids.get(groupId) ?? []) if (isOpenGroup(id)) open.push(id)
  }
  for (let i = groupOrder.length - 1; i >= 0; i--) placedRaw.set(groupOrder[i], place(groupOrder[i]))
  const root = placedRaw.get(undefined)!

  const positions = new Map<string, { x: number; y: number }>()
  const groups = new Map<string, CompoundGroupRect>()
  const leafBoxes = new Map<string, Box>()
  const groupBoxes = new Map<string, Box>()
  // Depth first in child order, on an explicit stack of the groups being walked (not recursion, as
  // above): a group is recorded before its children, and its children before its next sibling.
  const walking: Array<{ entries: Iterator<[string, { x: number; y: number }]>; ox: number; oy: number; depth: number }> = [
    { entries: (root.children ?? new Map()).entries(), ox: 0, oy: 0, depth: 0 },
  ]
  while (walking.length > 0) {
    const frame = walking[walking.length - 1]
    const step = frame.entries.next()
    if (step.done) {
      walking.pop()
      continue
    }
    const [id, off] = step.value
    const x = frame.ox + off.x
    const y = frame.oy + off.y
    if (isOpenGroup(id)) {
      const child = placed.get(id)!
      groups.set(id, { id, x: x + child.w / 2, y: y + child.h / 2, width: child.w, height: child.h, depth: frame.depth })
      groupBoxes.set(id, { l: x, t: y, r: x + child.w, b: y + child.h })
      walking.push({ entries: (child.children ?? new Map()).entries(), ox: x, oy: y, depth: frame.depth + 1 })
    } else {
      const n = byId.get(id)!
      const w = Math.max(1, n.width)
      const h = Math.max(1, n.height)
      positions.set(id, { x: x + w / 2, y: y + h / 2 })
      leafBoxes.set(id, { l: x, t: y, r: x + w, b: y + h })
    }
  }

  // ── Routing ──────────────────────────────────────────────────────────────────
  const boxOf = (id: string): Box | undefined => leafBoxes.get(id) ?? groupBoxes.get(id)
  const routes: Point[][] = lifted.map((e) => {
    if (!e) return []
    const [a, b] = e
    if (a === b || !boxOf(a) || !boxOf(b)) return []
    if (ancestors(a).includes(b) || ancestors(b).includes(a)) return []
    return routeEdge(a, b, leafBoxes, groupBoxes, ancestors, opt.headerHeight)
  })

  // One route per input edge; an edge the cleaning dropped gets an empty one.
  return { positions, groups, routes: edges === rawEdges ? routes : perInputEdge(routes, clean.edgeIndex, (r) => r, () => []) }
}

/** Layers (arrays of item indices) of `count` items under `arcs`, wrapped at `maxPerLayer`. */
function layerItems(count: number, arcs: ReadonlyArray<readonly [number, number]>, maxPerLayer: number): number[][] {
  if (count === 0) return []
  const out: number[][] = Array.from({ length: count }, () => [])
  const succ = out.map(() => [] as number[])
  for (const [a, b] of arcs) succ[a].push(b)
  // Longest-path layering; an arc closing a cycle (found by DFS) is ignored.
  const state = new Array<number>(count).fill(0)
  const keep: Array<[number, number]> = []
  // An explicit stack of (node, next successor to read), not recursion: a chain of a few thousand
  // nodes overflowed the call stack (#569). The arcs kept, and their order, are the recursive DFS's.
  const nextArc = new Array<number>(count).fill(0)
  const dfs = (start: number): void => {
    const stack = [start]
    state[start] = 1
    while (stack.length > 0) {
      const u = stack[stack.length - 1]
      if (nextArc[u] === succ[u].length) {
        state[u] = 2
        stack.pop()
        continue
      }
      const v = succ[u][nextArc[u]++]
      if (state[v] === 1) continue
      keep.push([u, v])
      if (state[v] === 0) {
        state[v] = 1
        stack.push(v)
      }
    }
  }
  for (let i = 0; i < count; i++) if (state[i] === 0) dfs(i)
  const layer = new Array<number>(count).fill(0)
  const preds = out.map(() => [] as number[])
  for (const [u, v] of keep) preds[v].push(u)
  const indeg = new Array<number>(count).fill(0)
  const next = out.map(() => [] as number[])
  for (const [u, v] of keep) { indeg[v]++; next[u].push(v) }
  const queue: number[] = []
  for (let i = 0; i < count; i++) if (indeg[i] === 0) queue.push(i)
  for (let h = 0; h < queue.length; h++) {
    const u = queue[h]
    for (const v of next[u]) {
      layer[v] = Math.max(layer[v], layer[u] + 1)
      if (--indeg[v] === 0) queue.push(v)
    }
  }
  let depth = 1
  for (const l of layer) depth = Math.max(depth, l + 1)
  let rows: number[][] = Array.from({ length: depth }, () => [])
  for (let i = 0; i < count; i++) rows[layer[i]].push(i)

  // Barycenter ordering sweeps.
  const pos = new Array<number>(count).fill(0)
  const setPos = () => rows.forEach((r) => r.forEach((i, k) => { pos[i] = k }))
  setPos()
  const nbrs = out.map(() => [] as number[])
  for (const [u, v] of keep) { nbrs[u].push(v); nbrs[v].push(u) }
  for (let pass = 0; pass < 4; pass++) {
    const order = pass % 2 === 0 ? rows.map((_, i) => i) : rows.map((_, i) => rows.length - 1 - i)
    for (const ri of order) {
      const ref = pass % 2 === 0 ? ri - 1 : ri + 1
      if (ref < 0 || ref >= rows.length) continue
      const bary = new Map<number, number>()
      for (const i of rows[ri]) {
        const ns = nbrs[i].filter((j) => layer[j] === ref)
        bary.set(i, ns.length ? ns.reduce((s, j) => s + pos[j], 0) / ns.length : pos[i])
      }
      rows[ri] = rows[ri].slice().sort((p, q) => bary.get(p)! - bary.get(q)! || p - q)
      rows[ri].forEach((i, k) => { pos[i] = k })
    }
  }

  // A graph with no arcs at all (or a very wide layer) wraps into several layers; a layer's chunk
  // keeps the ordering above.
  rows = rows.flatMap((r) => {
    if (r.length <= maxPerLayer) return [r]
    const parts = Math.ceil(r.length / maxPerLayer)
    const size = Math.ceil(r.length / parts)
    return Array.from({ length: parts }, (_, k) => r.slice(k * size, (k + 1) * size))
  })
  return rows
}

// ── Routing ─────────────────────────────────────────────────────────────────────

const inside = (b: Box, x: number, y: number): boolean => x > b.l && x < b.r && y > b.t && y < b.b

function routeEdge(
  a: string,
  b: string,
  leafBoxes: ReadonlyMap<string, Box>,
  groupBoxes: ReadonlyMap<string, Box>,
  ancestors: (id: string) => string[],
  headerHeight: number,
): Point[] {
  const boxA = leafBoxes.get(a) ?? groupBoxes.get(a)!
  const boxB = leafBoxes.get(b) ?? groupBoxes.get(b)!
  const centre = (bx: Box): Point => ({ x: (bx.l + bx.r) / 2, y: (bx.t + bx.b) / 2 })
  // A group endpoint starts on its border (its centre is full of children), on the side facing the
  // other end; a leaf starts at its centre and is clipped to its border afterwards.
  const startOf = (id: string, bx: Box, other: Box): Point => {
    if (leafBoxes.has(id)) return centre(bx)
    const c = centre(bx)
    const o = centre(other)
    const dx = (o.x - c.x) / Math.max(1, bx.r - bx.l)
    const dy = (o.y - c.y) / Math.max(1, bx.b - bx.t)
    if (Math.abs(dx) > Math.abs(dy)) return { x: dx > 0 ? bx.r : bx.l, y: c.y }
    return { x: c.x, y: dy > 0 ? bx.b : bx.t }
  }
  const pa = startOf(a, boxA, boxB)
  const pb = startOf(b, boxB, boxA)

  const related = new Set<string>([a, b, ...ancestors(a), ...ancestors(b)])
  const blockers: Box[] = []
  for (const [id, bx] of leafBoxes) if (id !== a && id !== b) blockers.push(bx)
  const unrelatedGroups: Box[] = []
  for (const [id, bx] of groupBoxes) if (!related.has(id)) unrelatedGroups.push(bx)
  // A group endpoint's own children are inside it; routes may pass its interior but not them.

  const xsSet = new Set<number>([pa.x, pb.x])
  const ysSet = new Set<number>([pa.y, pb.y])
  const addBox = (bx: Box) => {
    xsSet.add(bx.l - ROUTE_MARGIN).add(bx.r + ROUTE_MARGIN)
    ysSet.add(bx.t - ROUTE_MARGIN).add(bx.b + ROUTE_MARGIN)
  }
  blockers.forEach(addBox)
  unrelatedGroups.forEach(addBox)
  addBox(boxA)
  addBox(boxB)
  const straight = (): Point[] => clipEnds([pa, pb], leafBoxes.has(a) ? boxA : undefined, leafBoxes.has(b) ? boxB : undefined)
  // Checked on the sets, before the sorts: on a big graph every edge is straight, and sorting two
  // lists of the whole graph's lines per edge was most of the layout's time.
  if (xsSet.size * ysSet.size > MAX_GRID_VERTICES) return straight()
  const xs = [...xsSet].sort((p, q) => p - q)
  const ys = [...ysSet].sort((p, q) => p - q)

  const nx = xs.length
  const ny = ys.length
  const xi = (v: number) => xs.indexOf(v)
  const yi = (v: number) => ys.indexOf(v)
  const blocked = (x: number, y: number): boolean => blockers.some((bx) => inside(bx, x, y))
  // A group's label strip is dear to cross, related group or not, so a route enters from a side
  // where it can; an unrelated group's whole interior is dearer still.
  const headers: Box[] = [...groupBoxes.values()].map((bx) => ({ l: bx.l, r: bx.r, t: bx.t, b: bx.t + headerHeight }))
  const groupCost = (x: number, y: number): number =>
    unrelatedGroups.some((bx) => inside(bx, x, y)) ? UNRELATED_GROUP_COST : headers.some((bx) => inside(bx, x, y)) ? HEADER_COST : 1
  const segment = (x1: number, y1: number, x2: number, y2: number): number => {
    const mx = (x1 + x2) / 2
    const my = (y1 + y2) / 2
    if (blocked(x1, y1) || blocked(x2, y2) || blocked(mx, my)) return Infinity
    const len = Math.abs(x2 - x1) + Math.abs(y2 - y1)
    return len * Math.max(groupCost(x1, y1), groupCost(x2, y2), groupCost(mx, my))
  }

  // A* over (vertex, direction): state = (iy * nx + ix) * 4 + dir; dir 4 = none at the start.
  const DX = [1, 0, -1, 0]
  const DY = [0, 1, 0, -1]
  const sx = xi(pa.x), sy = yi(pa.y), tx = xi(pb.x), ty = yi(pb.y)
  const stateCount = nx * ny * 4
  const dist = new Float64Array(stateCount).fill(Infinity)
  const from = new Int32Array(stateCount).fill(-1)
  const heap: Array<[number, number]> = [] // [f, state]
  const push = (f: number, s: number) => {
    heap.push([f, s])
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p][0] < heap[i][0] || (heap[p][0] === heap[i][0] && heap[p][1] <= heap[i][1])) break
      ;[heap[p], heap[i]] = [heap[i], heap[p]]
      i = p
    }
  }
  const pop = (): [number, number] => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        const less = (p: number, q: number) => heap[p][0] < heap[q][0] || (heap[p][0] === heap[q][0] && heap[p][1] < heap[q][1])
        if (l < heap.length && less(l, m)) m = l
        if (r < heap.length && less(r, m)) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i], heap[m]]
        i = m
      }
    }
    return top
  }
  const h = (ix: number, iy: number) => Math.abs(xs[ix] - xs[tx]) + Math.abs(ys[iy] - ys[ty])
  // Direction 0..3 are real; the start uses direction 0 with no bend charge through `startState`.
  const startState = (sy * nx + sx) * 4
  dist[startState] = 0
  push(h(sx, sy), startState)
  let goal = -1
  while (heap.length) {
    const [, s] = pop()
    const dir = s % 4
    const v = (s - dir) / 4
    const ix = v % nx
    const iy = (v - ix) / nx
    if (ix === tx && iy === ty) { goal = s; break }
    const d0 = dist[s]
    for (let nd = 0; nd < 4; nd++) {
      const jx = ix + DX[nd]
      const jy = iy + DY[nd]
      if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) continue
      const seg = segment(xs[ix], ys[iy], xs[jx], ys[jy])
      if (seg === Infinity) continue
      const bend = s !== startState && nd !== dir ? BEND_COST : 0
      const ns = (jy * nx + jx) * 4 + nd
      const nd0 = d0 + seg + bend
      if (nd0 < dist[ns]) {
        dist[ns] = nd0
        from[ns] = s
        push(nd0 + h(jx, jy), ns)
      }
    }
  }
  if (goal < 0) return straight()

  const pts: Point[] = []
  for (let s = goal; s !== -1; s = from[s]) {
    const dir = s % 4
    const v = (s - dir) / 4
    const ix = v % nx
    pts.push({ x: xs[ix], y: ys[(v - ix) / nx] })
  }
  pts.reverse()
  // Drop collinear middle points.
  const slim = pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true
    const q = pts[i - 1], n = pts[i + 1]
    return !((q.x === p.x && p.x === n.x) || (q.y === p.y && p.y === n.y))
  })
  return clipEnds(slim, leafBoxes.has(a) ? boxA : undefined, leafBoxes.has(b) ? boxB : undefined)
}

/** Cuts a polyline that starts inside `from` (and ends inside `to`) back to their borders. */
function clipEnds(points: Point[], from: Box | undefined, to: Box | undefined): Point[] {
  let pts = points.slice()
  if (from) pts = clipStart(pts, from)
  if (to) pts = clipStart(pts.slice().reverse(), to).reverse()
  return pts
}

function clipStart(pts: Point[], box: Box): Point[] {
  if (!inside(box, pts[0].x, pts[0].y)) return pts
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i]
    if (inside(box, q.x, q.y)) continue
    // Axis-parallel (or a straight fallback): the border point of segment p→q.
    const dx = q.x - p.x, dy = q.y - p.y
    let t = 1
    if (dx > 0) t = Math.min(t, (box.r - p.x) / dx)
    if (dx < 0) t = Math.min(t, (box.l - p.x) / dx)
    if (dy > 0) t = Math.min(t, (box.b - p.y) / dy)
    if (dy < 0) t = Math.min(t, (box.t - p.y) / dy)
    return [{ x: p.x + dx * t, y: p.y + dy * t }, ...pts.slice(i)]
  }
  return pts
}
