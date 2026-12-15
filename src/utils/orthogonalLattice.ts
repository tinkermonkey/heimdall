import type { LayoutNode } from './graphLayout'
import type { Point } from './graph'
import { portLineStep, type PortPlan } from './orthogonalPorts'

/**
 * Orthogonal layout's lattice router (#630, moved out of orthogonalLayout.ts with identical output): an A* over a lattice
 * of channel lanes between the grid lines and port lines through each occupied column and row, for graphs up to 150
 * edges. See orthogonalLayout.ts.
 */

// The bend bar: the lattice router reroutes an edge with more bends than this (capBends), from any free port if it must.
export const BEND_BAR = 4
const DIRS = [
  { dx: 1, dy: 0 }, // 0 right
  { dx: 0, dy: 1 }, // 1 down
  { dx: -1, dy: 0 }, // 2 left
  { dx: 0, dy: -1 }, // 3 up
]

/** A drawing's bends: the most on one edge, and the total over the edges it routes. */
export type DrawingBends = { max: number; total: number }


export interface RouterOptions { clearance: number; laneSpacing: number; lanes: number; bendPenalty: number; crossingPenalty: number; stopOnFallback?: boolean; capBends?: boolean; hubOf?: ReadonlyMap<number, number>; ports?: PortPlan }

export interface Box { x: number; y: number; hw: number; hh: number }

export function routeAll(
  nodes: readonly LayoutNode[],
  center: Point[],
  edgeEnds: Array<[number, number] | null>,
  col: Int32Array,
  row: Int32Array,
  cw: number,
  ch: number,
  origin: Point,
  edgeClass: number[],
  groups: Array<number | undefined>,
  o: RouterOptions,
): { points: Point[][]; fallbacks: number; exceptions: number; offPlan?: number; unreached: number[] } {
  const n = nodes.length
  const points: Point[][] = edgeEnds.map(() => [])
  if (n === 0) return { points, fallbacks: 0, exceptions: 0, unreached: [] }
  const boxes: Box[] = nodes.map((nd, i) => ({ x: center[i].x, y: center[i].y, hw: nd.width / 2, hh: nd.height / 2 }))
  const inflated: Box[] = boxes.map(b => ({ x: b.x, y: b.y, hw: b.hw + o.clearance, hh: b.hh + o.clearance }))

  // Lattice lines: channel lanes between every pair of neighboring grid lines (and one channel
  // outside each edge of the grid), plus port lines through each occupied column / row.
  const minCol = Math.min(...Array.from(col)), maxCol = Math.max(...Array.from(col))
  const minRow = Math.min(...Array.from(row)), maxRow = Math.max(...Array.from(row))
  const laneOffsets = Array.from({ length: o.lanes }, (_, k) => (k - (o.lanes - 1) / 2) * o.laneSpacing)
  const portOffsets = (half: number, step: number, max: number): number[] => {
    const out = [0]
    for (let k = 1; k <= max; k++) { if (k * step <= half - 3) { out.push(-k * step); out.push(k * step) } }
    return out.sort((a, b) => a - b)
  }
  const maxHW = Math.max(...boxes.map(b => b.hw)), maxHH = Math.max(...boxes.map(b => b.hh))
  const portX = portOffsets(maxHW, o.laneSpacing, 3)
  const portY = portOffsets(maxHH, portLineStep(o.laneSpacing), 3)

  const xsSet = new Set<number>(), ysSet = new Set<number>()
  for (let c = minCol - 1; c <= maxCol; c++) for (const off of laneOffsets) xsSet.add(origin.x + c * cw + cw / 2 + off)
  for (let r = minRow - 1; r <= maxRow; r++) for (const off of laneOffsets) ysSet.add(origin.y + r * ch + ch / 2 + off)
  for (let c = minCol; c <= maxCol; c++) for (const off of portX) xsSet.add(origin.x + c * cw + off)
  for (let r = minRow; r <= maxRow; r++) for (const off of portY) ysSet.add(origin.y + r * ch + off)
  // The planned ports' own lines (#587): each end's port is a lattice line through its node.
  if (o.ports) o.ports.ports.forEach((pp, ei) => {
    if (!pp) return
    pp.forEach((p, k) => {
      const b = boxes[edgeEnds[ei]![k]]
      if (p.side === 1 || p.side === 3) xsSet.add(b.x + p.offset); else ysSet.add(b.y + p.offset)
    })
  })
  const xs = [...xsSet].sort((a, b) => a - b)
  const ys = [...ysSet].sort((a, b) => a - b)
  const xIndex = new Map(xs.map((v, i) => [v, i]))
  const yIndex = new Map(ys.map((v, i) => [v, i]))
  const W = xs.length, H = ys.length
  const vid = (ix: number, iy: number) => iy * W + ix

  // Segment blocking: a lattice segment that enters any node's clearance box is unavailable.
  // Horizontal segment h[iy][ix] joins (ix,iy)-(ix+1,iy); vertical v[iy][ix] joins (ix,iy)-(ix,iy+1).
  const hBlocked = new Uint8Array(W * H), vBlocked = new Uint8Array(W * H)
  // Owner token per used segment: a bus group shares one token, every other edge has its own.
  const hUsed = new Int32Array(W * H).fill(-1), vUsed = new Int32Array(W * H).fill(-1)
  const tokenOf = (ei: number) => (groups[ei] !== undefined ? groups[ei]! : 1_000_000 + ei)
  const intersects = (ax: number, ay: number, bx: number, by: number, b: Box): boolean => {
    // Grazing the box boundary is not entering it (matches the harness's Liang-Barsky test).
    const minX = Math.min(ax, bx), maxX = Math.max(ax, bx), minY = Math.min(ay, by), maxY = Math.max(ay, by)
    return minX < b.x + b.hw - 1e-9 && maxX > b.x - b.hw + 1e-9 && minY < b.y + b.hh - 1e-9 && maxY > b.y - b.hh + 1e-9
  }
  for (const b of inflated) {
    const x0 = lowerBound(xs, b.x - b.hw), x1 = upperBound(xs, b.x + b.hw)
    const y0 = lowerBound(ys, b.y - b.hh), y1 = upperBound(ys, b.y + b.hh)
    for (let iy = Math.max(0, y0 - 1); iy <= Math.min(H - 1, y1); iy++) for (let ix = Math.max(0, x0 - 1); ix <= Math.min(W - 1, x1); ix++) {
      if (ix + 1 < W && intersects(xs[ix], ys[iy], xs[ix + 1], ys[iy], b)) hBlocked[vid(ix, iy)] = 1
      if (iy + 1 < H && intersects(xs[ix], ys[iy], xs[ix], ys[iy + 1], b)) vBlocked[vid(ix, iy)] = 1
    }
  }
  // Straight-through traffic per vertex, by axis (counts, so a route can be ripped up).
  const throughH = new Uint16Array(W * H), throughV = new Uint16Array(W * H)

  // Ports: slots on each side of each node, each with the lattice vertex its stub reaches.
  interface Slot { side: 0 | 1 | 2 | 3; port: Point; vertex: number; used: boolean }
  const slotsOf: Slot[][] = nodes.map((_, i) => {
    const b = boxes[i], ib = inflated[i]
    const out: Slot[] = []
    for (const off of portX) {
      const x = b.x + off
      if (Math.abs(off) > b.hw - 3 || !xIndex.has(x)) continue
      const ix = xIndex.get(x)!
      const upY = ys[upperBound(ys, ib.y - ib.hh) - 1]
      const downY = ys[lowerBound(ys, ib.y + ib.hh)]
      if (upY !== undefined && upY < ib.y - ib.hh + 1e-9) out.push({ side: 3, port: { x, y: b.y - b.hh }, vertex: vid(ix, yIndex.get(upY)!), used: false })
      if (downY !== undefined && downY > ib.y + ib.hh - 1e-9) out.push({ side: 1, port: { x, y: b.y + b.hh }, vertex: vid(ix, yIndex.get(downY)!), used: false })
    }
    for (const off of portY) {
      const y = b.y + off
      if (Math.abs(off) > b.hh - 3 || !yIndex.has(y)) continue
      const iy = yIndex.get(y)!
      const leftX = xs[upperBound(xs, ib.x - ib.hw) - 1]
      const rightX = xs[lowerBound(xs, ib.x + ib.hw)]
      if (leftX !== undefined && leftX < ib.x - ib.hw + 1e-9) out.push({ side: 2, port: { x: b.x - b.hw, y }, vertex: vid(xIndex.get(leftX)!, iy), used: false })
      if (rightX !== undefined && rightX > ib.x + ib.hw - 1e-9) out.push({ side: 0, port: { x: b.x + b.hw, y }, vertex: vid(xIndex.get(rightX)!, iy), used: false })
    }
    return out
  })

  // The planned ports (#587) as slots: one per end, one per bus at its hub (the members share it).
  const slotAt = (i: number, side: 0 | 1 | 2 | 3, off: number): Slot => {
    const b = boxes[i], ib = inflated[i]
    if (side === 1 || side === 3) {
      const x = b.x + off, ix = xIndex.get(x)!
      const y = side === 3 ? ys[upperBound(ys, ib.y - ib.hh) - 1] : ys[lowerBound(ys, ib.y + ib.hh)]
      return { side, port: { x, y: side === 3 ? b.y - b.hh : b.y + b.hh }, vertex: vid(ix, yIndex.get(y)!), used: false }
    }
    const y = b.y + off, iy = yIndex.get(y)!
    const x = side === 2 ? xs[upperBound(xs, ib.x - ib.hw) - 1] : xs[lowerBound(xs, ib.x + ib.hw)]
    return { side, port: { x: side === 2 ? b.x - b.hw : b.x + b.hw, y }, vertex: vid(xIndex.get(x)!, iy), used: false }
  }
  const planned: Array<[Slot, Slot] | null> = edgeEnds.map(() => null)
  if (o.ports) {
    const shared = new Map<number, Slot>()
    o.ports.ports.forEach((pp, ei) => {
      if (!pp || !edgeEnds[ei]) return
      const [s, t] = edgeEnds[ei]!
      const g = groups[ei]
      const hub = g === undefined ? -1 : (o.hubOf?.get(g) ?? s)
      const one = (k: 0 | 1, node: number) => {
        if (g === undefined || hub !== node) return slotAt(node, pp[k].side, pp[k].offset)
        return shared.get(g) ?? shared.set(g, slotAt(node, pp[k].side, pp[k].offset)).get(g)!
      }
      planned[ei] = [one(0, s), one(1, t)]
    })
  }
  // Each planned port's stub vertex is its edge's (its bus's, for a shared port): no other route passes
  // through it, so no route runs across a port it does not own or takes a later edge's way in (#587).
  // Another route may still pass straight through it along the lane, across the stub (a crossing, costed
  // as one); it may not turn there or run in along the stub (#587 review 2: a lane cut at every port).
  const reserved = new Int32Array(W * H).fill(-1)
  const reservedAcross = new Uint8Array(W * H) // 1: the stub is vertical, a pass runs horizontally; 0: vertically
  planned.forEach((pl, ei) => {
    if (pl) for (const sl of pl) if (reserved[sl.vertex] < 0) { reserved[sl.vertex] = tokenOf(ei); reservedAcross[sl.vertex] = sl.side === 1 || sl.side === 3 ? 1 : 0 }
  })
  // An edge with no route from its planned ports is routed from any free port instead: the plan's
  // exception, counted, never the whole drawing's fallback (#587 review). Its reservations are released.
  const freed = new Uint8Array(edgeEnds.length)
  let exceptions = 0, offPlan = 0
  const unreached: number[] = [] // edges with no route from their planned ports
  const free = (ei: number) => {
    freed[ei] = 1
    exceptions++
    const [s, t] = edgeEnds[ei]!, g = groups[ei], hub = hubEnd(ei)
    planned[ei]!.forEach((sl, k) => {
      if (g !== undefined && hub === (k === 0 ? s : t)) return
      if (reserved[sl.vertex] === tokenOf(ei)) reserved[sl.vertex] = -1
    })
  }

  // Route order: structural edges, then relational, then navigation routes; longest Manhattan
  // distance first within a class, ties by edge index. Bus members route right after their first.
  const order = edgeEnds.map((e, i) => ({ i, cls: edgeClass[i], d: e ? Math.abs(center[e[0]].x - center[e[1]].x) + Math.abs(center[e[0]].y - center[e[1]].y) : -1 }))
    .filter(x => x.d >= 0)
    .sort((a, b) => a.cls - b.cls || (groups[a.i] ?? -1) - (groups[b.i] ?? -1) || b.d - a.d || a.i - b.i)

  let fallbacks = 0
  let bendScale = 1
  const heap = new MinHeap()
  // Per-search state, reset by generation stamp instead of clearing the whole lattice per edge.
  // The arrays live for one routeAll call, so `gen` counts its searches and never nears 2^32.
  // One more state past the lattice's: the goal, reached from the target's stub vertex (#587).
  const GOAL = W * H * 4
  const gScore = new Float64Array(GOAL + 1)
  const cameFrom = new Int32Array(GOAL + 1)
  const seenGen = new Uint32Array(GOAL + 1), closedGen = new Uint32Array(GOAL + 1)
  let gen = 0
  const gOf = (st: number) => (seenGen[st] === gen ? gScore[st] : Infinity)
  // What each routed edge occupies, so it can be ripped up and re-routed.
  interface Commit { states: number[]; startSlot: Slot; endSlot: Slot; fallback: boolean }
  const commits: Array<Commit | null> = edgeEnds.map(() => null)

  // The node whose port a bus group shares: a declared hub's, else the source (a tree bus's parent).
  const hubEnd = (ei: number): number => {
    const g = groups[ei]
    return g === undefined ? -1 : (o.hubOf?.get(g) ?? edgeEnds[ei]![0])
  }
  const applyUsage = (ei: number, c: Commit, sign: 1 | -1) => {
    const { states } = c
    for (let k = 1; k < states.length; k++) {
      const pv = Math.floor(states[k - 1] / 4), d = states[k] % 4
      const pix = pv % W, piy = Math.floor(pv / W)
      const key = d === 0 ? vid(pix, piy) : d === 2 ? vid(pix - 1, piy) : d === 1 ? vid(pix, piy) : vid(pix, piy - 1)
      const token = tokenOf(ei)
      if (d === 0 || d === 2) { if (sign > 0) hUsed[key] = token; else if (hUsed[key] === token && groups[ei] === undefined) hUsed[key] = -1 }
      else { if (sign > 0) vUsed[key] = token; else if (vUsed[key] === token && groups[ei] === undefined) vUsed[key] = -1 }
      // Straight-through at the previous vertex (arrival and departure directions agree).
      if (states[k - 1] % 4 === d) { if (d === 0 || d === 2) throughH[pv] += sign; else throughV[pv] += sign }
    }
    const goal = states[states.length - 1]
    const lastV = Math.floor(goal / 4)
    if (goal % 4 === 0 || goal % 4 === 2) throughH[lastV] += sign; else throughV[lastV] += sign
    // A bus shares its hub-side slot (the parent's, for a tree bus); the other end's slot is the edge's own.
    const hub = hubEnd(ei)
    const [s, t] = edgeEnds[ei]!
    if (hub !== s || groups[ei] === undefined) c.startSlot.used = sign > 0
    else if (sign > 0) c.startSlot.used = true
    if (hub !== t || groups[ei] === undefined) c.endSlot.used = sign > 0
    else if (sign > 0) c.endSlot.used = true
  }

  // A bus's port is its planned one (#587 review): a member freed before any other is routed still ends on it.
  const busSlot = new Map<number, Slot>()
  planned.forEach((pl, ei) => {
    const g = groups[ei]
    if (pl && g !== undefined && !busSlot.has(g)) busSlot.set(g, hubEnd(ei) === edgeEnds[ei]![1] ? pl[1] : pl[0])
  })
  const routeOne = (ei: number): Commit | null => {
    const [s, t] = edgeEnds[ei]!
    const g = groups[ei]
    const shared = g !== undefined ? busSlot.get(g) : undefined
    const hub = hubEnd(ei)
    // A planned edge leaves and enters by its own ports only: the router never moves an end (#587).
    const plan = freed[ei] ? null : planned[ei]
    const myToken = tokenOf(ei)
    const open = (sl: Slot) => !sl.used && (reserved[sl.vertex] < 0 || reserved[sl.vertex] === myToken)
    const sSlots = plan ? [plan[0]] : shared && hub === s ? [shared] : slotsOf[s].filter(open)
    const tSlots = plan ? [plan[1]] : shared && hub === t ? [shared] : slotsOf[t].filter(open)
    const declared = g !== undefined && o.hubOf?.has(g) === true
    const crossingPenalty = o.crossingPenalty
    const targetByVertex = new Map<number, Slot>()
    for (const sl of tSlots) targetByVertex.set(sl.vertex, sl)
    const tb = boxes[t]
    const heuristic = (v: number) => Math.abs(xs[v % W] - tb.x) + Math.abs(ys[Math.floor(v / W)] - tb.y) - tb.hw - tb.hh

    gen++; heap.clear()
    const startSlotOf = new Map<number, Slot>()
    for (const sl of sSlots) {
      // The stub leaves the box along the side's normal; its direction is the incoming direction.
      const dir = sl.side
      const g = Math.hypot(sl.port.x - xs[sl.vertex % W], sl.port.y - ys[Math.floor(sl.vertex / W)])
      const st = sl.vertex * 4 + dir
      if (g < gOf(st)) { gScore[st] = g; seenGen[st] = gen; cameFrom[st] = -1; startSlotOf.set(st, sl); heap.push(g + heuristic(sl.vertex), g, st) }
    }
    let goal = -1
    while (heap.size) {
      const state = heap.pop()
      if (closedGen[state] === gen) continue
      closedGen[state] = gen
      if (state === GOAL) { goal = cameFrom[GOAL]; break }
      const v = Math.floor(state / 4), dir = state % 4
      const tslot = targetByVertex.get(v)
      // At a target stub vertex: the stub runs in along the side's inward normal, so arriving any other way
      // turns there (one bend). Arriving straight in is free. A planned port is reached either way, rather
      // than by overshooting the lane and coming back in straight (#587).
      if (tslot) {
        const inward = (tslot.side + 2) % 4
        const gGoal = gScore[state] + (dir === inward ? 0 : o.bendPenalty * bendScale)
        if (dir !== tslot.side && gGoal < gOf(GOAL)) { gScore[GOAL] = gGoal; seenGen[GOAL] = gen; cameFrom[GOAL] = state; heap.push(gGoal, gGoal, GOAL) }
      }
      const ix = v % W, iy = Math.floor(v / W)
      const passing = reserved[v] >= 0 && reserved[v] !== myToken && !targetByVertex.has(v) && cameFrom[state] !== -1
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (dir + 2) % 4) continue // no U-turns
        if (passing && nd !== dir) continue // straight through another edge's stub vertex
        const nix = ix + DIRS[nd].dx, niy = iy + DIRS[nd].dy
        if (nix < 0 || niy < 0 || nix >= W || niy >= H) continue
        const segKey = nd === 0 ? vid(ix, iy) : nd === 2 ? vid(nix, iy) : nd === 1 ? vid(ix, iy) : vid(ix, niy)
        const horizontal = nd === 0 || nd === 2
        const used = horizontal ? hUsed[segKey] : vUsed[segKey]
        if ((horizontal ? hBlocked[segKey] : vBlocked[segKey]) || (used >= 0 && used !== myToken)) continue
        const nv = vid(nix, niy)
        const across = reserved[nv] >= 0 && reserved[nv] !== myToken && !targetByVertex.has(nv)
        if (across && horizontal !== (reservedAcross[nv] === 1)) continue
        const straight = nd === dir
        let cost = horizontal ? Math.abs(xs[nix] - xs[ix]) : Math.abs(ys[niy] - ys[iy])
        if (across) cost += crossingPenalty
        // A declared bus is one trunk: following a segment its group already draws is cheap, so the
        // members merge into it instead of running beside it on a lane of their own.
        if (declared && used === myToken) cost *= 0.25
        if (!straight) cost += o.bendPenalty * bendScale
        // Passing straight through a vertex that another route crosses perpendicularly.
        if (straight && (horizontal ? throughV[v] : throughH[v])) cost += crossingPenalty
        // Turning on a vertex with through-traffic makes a T-junction; cheap but not free.
        if (!straight && (throughV[v] || throughH[v])) cost += o.bendPenalty / 2
        const ns = nv * 4 + nd
        const g = gScore[state] + cost
        if (g < gOf(ns)) { gScore[ns] = g; seenGen[ns] = gen; cameFrom[ns] = state; heap.push(g + heuristic(nv), g, ns) }
      }
    }
    if (goal < 0) return null
    const states: number[] = []
    for (let st = goal; st >= 0; st = cameFrom[st]) { states.push(st); if (cameFrom[st] === -1) break }
    states.reverse()
    return { states, startSlot: startSlotOf.get(states[0])!, endSlot: targetByVertex.get(Math.floor(goal / 4))!, fallback: false }
  }

  const pathOf = (c: Commit): Point[] => {
    const path: Point[] = [c.startSlot.port]
    for (const st of c.states) { const v = Math.floor(st / 4); path.push({ x: xs[v % W], y: ys[Math.floor(v / W)] }) }
    path.push(c.endSlot.port)
    return mergeCollinear(path)
  }

  for (const { i: ei } of order) {
    let c = routeOne(ei)
    if (!c && planned[ei] && !freed[ei]) {
      // A refined trial is abandoned on its first exception, as on a fallback.
      unreached.push(ei)
      if (o.stopOnFallback) return { points, fallbacks: fallbacks + 1, exceptions: exceptions + 1, unreached }
      free(ei)
      c = routeOne(ei)
    }
    if (!c) {
      fallbacks++
      // Freed and still unrouted: one edge, counted as the fallback it is drawn as, not also as an exception.
      if (freed[ei]) exceptions--
      // A trial that is abandoned on its first fallback (a refined placement) needs no more routes.
      if (o.stopOnFallback) return { points, fallbacks, exceptions, unreached }
      const [s, t] = edgeEnds[ei]!; points[ei] = fallbackRoute(boxes[s], boxes[t]); continue
    }
    commits[ei] = c
    applyUsage(ei, c, 1)
    if (groups[ei] !== undefined && !busSlot.has(groups[ei]!)) busSlot.set(groups[ei]!, hubEnd(ei) === edgeEnds[ei]![1] ? c.endSlot : c.startSlot)
  }

  // Rip-up and re-route: an edge routed early committed to crossings before the routes it
  // crosses existed. With every other route fixed, re-route each crossing edge; keep the new
  // route only when its crossing count does not rise. Two passes, in route order.
  const crossingsOf = (c: Commit): number => {
    let count = 0
    const { states } = c
    for (let k = 1; k < states.length; k++) {
      const pv = Math.floor(states[k - 1] / 4), d = states[k] % 4
      if (states[k - 1] % 4 !== d) continue
      if (d === 0 || d === 2) count += throughV[pv]; else count += throughH[pv]
    }
    return count
  }
  for (let pass = 0; pass < 2; pass++) {
    let changed = false
    for (const { i: ei } of order) {
      const c = commits[ei]
      if (!c || groups[ei] !== undefined) continue
      applyUsage(ei, c, -1)
      const before = crossingsOf(c)
      if (before === 0) { applyUsage(ei, c, 1); continue }
      const alt = routeOne(ei)
      if (alt && crossingsOf(alt) < before) { commits[ei] = alt; applyUsage(ei, alt, 1); changed = true }
      else applyUsage(ei, c, 1)
    }
    if (!changed) break
  }
  // Vision item 2: no edge over 4 bends. An edge the search drew with more (a detour round routes it
  // would otherwise cross) is re-routed alone with bends four times as dear, and the new route kept
  // when it has at most 4 bends. Drawings without such an edge are unchanged; so is every drawing
  // with the refinement off (capBends, set with it), which keeps refine: false identical to edae847.
  for (const { i: ei } of order) {
    const c = commits[ei]
    if (!o.capBends || !c || groups[ei] !== undefined || pathOf(c).length - 2 <= BEND_BAR) continue
    applyUsage(ei, c, -1)
    bendScale = 4
    let alt = routeOne(ei)
    // Still over the bar from its planned ports (a detour whose gap is full): from any free port instead,
    // kept only within the bar, and counted as the plan's exception (`offPlan`, not a routing failure).
    if ((!alt || pathOf(alt).length - 2 > BEND_BAR) && planned[ei] && !freed[ei]) {
      const held = planned[ei]!.map(sl => reserved[sl.vertex])
      free(ei)
      exceptions--
      const off = routeOne(ei)
      if (off && pathOf(off).length - 2 <= BEND_BAR) { alt = off; offPlan++ }
      else { freed[ei] = 0; planned[ei]!.forEach((sl, k) => { reserved[sl.vertex] = held[k] }) }
    }
    bendScale = 1
    if (alt && pathOf(alt).length - 2 <= BEND_BAR) { commits[ei] = alt; applyUsage(ei, alt, 1) }
    else applyUsage(ei, c, 1)
  }
  commits.forEach((c, ei) => { if (c) points[ei] = pathOf(c) })

  // Dropped edges (self-loops, unknown endpoints) get a degenerate but finite two-point route.
  edgeEnds.forEach((e, i) => { if (!e) points[i] = [{ x: 0, y: 0 }, { x: 0, y: 0 }] })
  return { points, fallbacks, exceptions, offPlan, unreached }
}

export function fallbackRoute(a: Box, b: Box): Point[] {
  const dx = b.x - a.x, dy = b.y - a.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    const sx = a.x + Math.sign(dx) * a.hw
    const tx = b.x - Math.sign(dx) * b.hw
    return mergeCollinear([{ x: sx, y: a.y }, { x: (sx + tx) / 2, y: a.y }, { x: (sx + tx) / 2, y: b.y }, { x: tx, y: b.y }])
  }
  const sy = a.y + Math.sign(dy) * a.hh
  const ty = b.y - Math.sign(dy) * b.hh
  return mergeCollinear([{ x: a.x, y: sy }, { x: a.x, y: (sy + ty) / 2 }, { x: b.x, y: (sy + ty) / 2 }, { x: b.x, y: ty }])
}

/** The bends of a drawing's routed edges (dropped edges, with no ends, left out). */
export function drawingBends(points: readonly Point[][], edgeEnds: ReadonlyArray<unknown>): DrawingBends {
  let max = 0, total = 0
  points.forEach((pl, i) => {
    if (!edgeEnds[i]) return
    const b = Math.max(0, mergeCollinear(pl).length - 2)
    total += b
    if (b > max) max = b
  })
  return { max, total }
}
export function mergeCollinear(pts: Point[]): Point[] {
  const out: Point[] = []
  for (const p of pts) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.y - p.y) < 1e-9) continue
    out.push({ x: p.x, y: p.y })
  }
  let i = 1
  while (i < out.length - 1) {
    const a = out[i - 1], b = out[i], c = out[i + 1]
    const collinear = (Math.abs(a.x - b.x) < 1e-9 && Math.abs(b.x - c.x) < 1e-9) || (Math.abs(a.y - b.y) < 1e-9 && Math.abs(b.y - c.y) < 1e-9)
    const between = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) >= 0
    if (collinear && between) out.splice(i, 1)
    else i++
  }
  return out
}

function lowerBound(arr: number[], v: number): number {
  let lo = 0, hi = arr.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v - 1e-9) lo = m + 1; else hi = m }
  return lo
}
function upperBound(arr: number[], v: number): number {
  let lo = 0, hi = arr.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= v + 1e-9) lo = m + 1; else hi = m }
  return lo
}

/** Binary min-heap keyed by (f, g, state): deterministic for equal f (larger g first, then lower state). */
class MinHeap {
  private f = new Float64Array(1024)
  private g = new Float64Array(1024)
  private s = new Int32Array(1024)
  private n = 0
  get size(): number { return this.n }
  clear(): void { this.n = 0 }
  private before(f: number, g: number, s: number, j: number): boolean {
    const fj = this.f[j]
    return f < fj || (f === fj && (g > this.g[j] || (g === this.g[j] && s < this.s[j])))
  }
  push(f: number, g: number, state: number): void {
    if (this.n === this.f.length) {
      const grow = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b }
      this.f = grow(this.f); this.g = grow(this.g); this.s = grow(this.s)
    }
    let i = this.n++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!this.before(f, g, state, p)) break
      this.f[i] = this.f[p]; this.g[i] = this.g[p]; this.s[i] = this.s[p]
      i = p
    }
    this.f[i] = f; this.g[i] = g; this.s[i] = state
  }
  /** Removes the minimum and returns its state. */
  pop(): number {
    const top = this.s[0]
    const last = --this.n
    if (last > 0) {
      const f = this.f[last], g = this.g[last], s = this.s[last]
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        if (l >= last) break
        const r = l + 1
        const m = r < last && this.before(this.f[r], this.g[r], this.s[r], l) ? r : l
        if (!(this.f[m] < f || (this.f[m] === f && (this.g[m] > g || (this.g[m] === g && this.s[m] < s))))) break
        this.f[i] = this.f[m]; this.g[i] = this.g[m]; this.s[i] = this.s[m]
        i = m
      }
      this.f[i] = f; this.g[i] = g; this.s[i] = s
    }
    return top
  }
}

