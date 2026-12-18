import { BEND_BUCKETS as BEND_BUCKETS_, CONGESTION as CONGESTION_, DX as DX_, DY as DY_, ENCLOSURE_CHECK as ENCLOSURE_CHECK_, ENCLOSURE_TILES as ENCLOSURE_TILES_, EXCESS_BEND as EXCESS_BEND_, GAP_STRAY as GAP_STRAY_, HELD_ROOM as HELD_ROOM_, MAX_BENDS as MAX_BENDS_, OUTSIDE as OUTSIDE_, OVERUSE as OVERUSE_, type Path, type RouterState } from './orthogonalChannelState'
// Bound once, at module load: a hot loop reads a local, not the imported binding (a module-object lookup under vitest's transform).
const BEND_BUCKETS = BEND_BUCKETS_
const CONGESTION = CONGESTION_
const DX = DX_
const DY = DY_
const ENCLOSURE_CHECK = ENCLOSURE_CHECK_
const ENCLOSURE_TILES = ENCLOSURE_TILES_
const EXCESS_BEND = EXCESS_BEND_
const GAP_STRAY = GAP_STRAY_
const HELD_ROOM = HELD_ROOM_
const MAX_BENDS = MAX_BENDS_
const OUTSIDE = OUTSIDE_
const OVERUSE = OVERUSE_

/**
 * The channel router's path search (#630): an A* over (tile, direction, bends) states for one edge, the usage
 * its committed path leaves in the tiles and on the node sides, and the crossings a path would add. Created once
 * per routing: it owns its search buffers and the busiest channel so far.
 */
export function createPathSearch(state: RouterState) {
  const { inp, TX, TY, NT, minCol, minRow, tileOf, occ, cx, cy, capH, capV, roomOf, useH, useV, thruH, thruV, groupTiles, runLines, planned, stubOf, lineOfEnd, lineHeld, room } = state

  // ─── path search ───────────────────────────────────────────────────────────
  // Search states are (tile, direction, bends so far capped at BEND_BUCKETS - 1); paths keep (tile, direction).
  const NS = NT * 4 * BEND_BUCKETS
  const gScore = new Float64Array(NS)
  const cameFrom = new Int32Array(NS)
  const seen = new Int32Array(NS) // stamp: gScore valid
  const done = new Int32Array(NS) // stamp: closed
  let stamp = 0
  const heap = new StateHeap()
  // Most routes over one channel tile so far, per axis (the pitch is set by the busiest channel).
  let busiestH = 0, busiestV = 0


  // Closed-in sources (#563): an edge whose source is walled in by full port lines and node sides
  // fails only after its search has closed every state it can reach, most of the grid, the bulk of a
  // crowded routing's time. A flood over (tile, axis) states from the source, with the search's
  // capacity checks (side, port-line room, turn room) but no direction, bend or cost, reaches every
  // tile the search can reach, and more; when it closes without reaching the target, the search
  // cannot either. It gives up (false) past ENCLOSURE_TILES states, and the search goes on.
  const floodSeen = new Int32Array(NT * 2), floodQueue = new Int32Array(NT * 2)
  let floodStamp = 0
  const closedIn = (ei: number): boolean => {
    const [src, dst] = inp.edgeEnds[ei]!
    const g = inp.groups[ei]
    const sT = tileOf[src], tT = tileOf[dst]
    floodStamp++
    let head = 0, tail = 0
    // Enter tile nv moving nd; true when that reaches the target.
    const pp = planned(ei)!
    const stub = stubOf(ei, pp)
    // `fromSource`: the move out of the source cell (a planned stub, not capacity-checked).
    const enter = (nv: number, nd: number, fromSource = false): boolean => {
      if (nv === tT) return (nd + 2) % 4 === pp[1].side
      if (occ[nv] >= 0) return false
      if (!(fromSource || (nv === stub.dstAdj && nd === stub.entry)) && !room(nv, nd % 2 === 0, g)) return false
      const ns = nv * 2 + (nd % 2)
      if (floodSeen[ns] !== floodStamp) { floodSeen[ns] = floodStamp; floodQueue[tail++] = ns }
      return false
    }
    const step = (v: number, nd: number) => {
      const nx = (v % TX) + DX[nd], ny = ((v / TX) | 0) + DY[nd]
      return nx < 0 || ny < 0 || nx >= TX || ny >= TY ? -1 : ny * TX + nx
    }
    for (let d = 0; d < 4; d++) {
      const nv = step(sT, d)
      if (nv >= 0 && d === pp[0].side && enter(nv, d, true)) return false
    }
    while (head < tail) {
      if (tail > ENCLOSURE_TILES) return false
      const st = floodQueue[head++]
      const v = st >> 1, axis = st & 1
      for (let nd = 0; nd < 4; nd++) {
        if (nd % 2 !== axis && !(v === stub.dstAdj && nd === stub.entry) && !room(v, nd % 2 === 0, g)) continue // a turn needs room both ways
        const nv = step(v, nd)
        if (nv >= 0 && enter(nv, nd)) return false
      }
    }
    return true
  }

  // `relaxed`: port lines and node sides past their capacity cost OVERUSE each instead of being
  // closed (node cells stay closed), so the path found is the one needing the least room taken
  // from other routes (an overflow route, below). `maxBends`: only paths with at most that many
  // bends (a page map's rip-up, below).
  const search = (ei: number, relaxed = false, maxBends = Infinity): Path | null => {
    const [src, dst] = inp.edgeEnds[ei]!
    const g = inp.groups[ei]
    const pp = planned(ei)
    const sT = tileOf[src], tT = tileOf[dst]
    if (!pp || sT === tT) return null // two nodes on one cell: never routed (the caller keeps cells distinct)
    const stub = stubOf(ei, pp)
    const srcLine = lineOfEnd(pp[0]), dstLine = lineOfEnd(pp[1])
    // Whether the straight run that ends at state `st` (the target's stub tile) crosses a tile before it where
    // another edge's stub holds `line`.
    const runHeld = (st: number, line: number): boolean => {
      const d = ((st / BEND_BUCKETS) | 0) & 3
      for (let q = st, first = true; q >= 0; q = cameFrom[q], first = false) {
        const td = (q / BEND_BUCKETS) | 0, t = td >> 2
        if (t === sT) return false
        if (!first && lineHeld(t, d % 2 === 0, line, ei)) return true
        if ((td & 3) !== d) return false // the tile it turned in: the run starts there
      }
      return false
    }
    const crossPen = inp.crossingPenalty
    const inside = inp.pageMap === true
    // A planned detour's gap, as a tile row (along rows) or column; -1 for none. A bus member follows its bus.
    const gp = g === undefined ? inp.gaps?.[ei] : undefined
    const gapTile = gp ? (gp.row ? 2 * (gp.at + 0.5 - minRow) : 2 * (gp.at + 0.5 - minCol)) : -1
    const ttx = tT % TX, tty = (tT / TX) | 0
    const h = (t: number) => Math.abs(cx[t % TX] - cx[ttx]) + Math.abs(cy[(t / TX) | 0] - cy[tty])
    stamp++
    heap.clear()
    for (let d = 0; d < 4; d++) {
      if (d !== pp[0].side) continue
      const st = (sT * 4 + d) * BEND_BUCKETS
      seen[st] = stamp; gScore[st] = 0; cameFrom[st] = -1
      heap.push(h(sT), 0, st)
    }
    let goal = -1, closed = 0
    while (heap.size) {
      const st = heap.pop()
      if (done[st] === stamp) continue
      done[st] = stamp
      if (++closed === ENCLOSURE_CHECK && !relaxed && closedIn(ei)) return null
      const td = (st / BEND_BUCKETS) | 0, bends = st % BEND_BUCKETS
      const v = td >> 2, dir = td & 3
      if (v === tT) { goal = st; break }
      const tx = v % TX, ty = (v / TX) | 0
      for (let nd = 0; nd < 4; nd++) {
        if (v === sT ? nd !== dir : nd === (dir + 2) % 4) continue
        const nx = tx + DX[nd], ny = ty + DY[nd]
        if (nx < 0 || ny < 0 || nx >= TX || ny >= TY) continue
        const nv = ny * TX + nx
        const horizontal = nd % 2 === 0
        const turn = nd !== dir
        let over = 0
        if (nv === tT) {
          if ((nd + 2) % 4 !== pp[1].side) continue
          if (!turn && runHeld(st, dstLine)) { if (!relaxed) continue; over++ }
        }
        else if (occ[nv] >= 0) continue
        else {
          if (!turn && v !== sT && bends === 0 && lineHeld(nv, horizontal, srcLine, ei)) { if (!relaxed) continue; over++ }
          if (!(v === sT || (nv === stub.dstAdj && nd === stub.entry)) && !room(nv, horizontal, g)) { if (!relaxed) continue; over++ }
        }
        if (turn && v !== sT && !(v === stub.dstAdj && nd === stub.entry) && !room(v, horizontal, g)) { if (!relaxed) continue; over++ }
        let cost = horizontal ? Math.abs(cx[nx] - cx[tx]) : Math.abs(cy[ny] - cy[ty])
        cost += over * OVERUSE * inp.bendPenalty
        if (gapTile >= 0 && horizontal === gp!.row && (gp!.row ? ny : nx) !== gapTile) cost += GAP_STRAY * inp.bendPenalty
        // Round the drawing, on a page map: a run along the ring outside every cell, but on the edge's own detour gap there (#636).
        if (inside && (horizontal ? (ny === 0 || ny === TY - 1) && !(gapTile === ny && gp!.row) : (nx === 0 || nx === TX - 1) && !(gapTile === nx && !gp!.row)) && v !== sT) {
          cost += OUTSIDE * (horizontal ? Math.abs(cx[nx] - cx[tx]) : Math.abs(cy[ny] - cy[ty]))
        }
        // Crossings: passing straight through a tile crosses every route that passes straight
        // through it the other way. Routes that turn in it cross or not by line order, which the
        // assignment below decides (pricing them here measured worse: more detours and bends).
        // A bend past MAX_BENDS (vision item 2: at most 4 on any edge) costs EXCESS_BEND bends more.
        if (turn && v !== sT) cost += inp.bendPenalty * (bends >= MAX_BENDS ? 1 + EXCESS_BEND : 1)
        // The move into a planned target's cell from its stub tile is priced like a turn: the routes it
        // passes there are crossed or not by line order, as any path into that side would (#587: a path that
        // turned in the stub tile and came back into it looped round its own source to skip the charge).
        else if (v !== sT && nv !== tT) cost += crossPen * (horizontal ? thruV[v] : thruH[v])
        // Congestion past `lanes` in a channel (port-line capacity is hard, above).
        if (nv !== tT && (horizontal ? capH(nv) : capV(nv)) === Infinity && !(g !== undefined && groupTiles.get(g)?.has(nv * 2 + (horizontal ? 0 : 1)))) {
          // Only a route that would make some channel the busiest yet pays: below that a channel's
          // extra track is free, as when the pitch was uniform, so the routes are the same as then
          // and each channel is then sized to its own tracks (#444).
          const u = horizontal ? useH[nv] : useV[nv]
          const held = roomOf ? roomOf[nv * 2 + (horizontal ? 0 : 1)] : -1
          const cap = held >= 0 ? held : Math.max(inp.lanes, horizontal ? busiestH : busiestV)
          if (u >= cap) cost += CONGESTION * inp.bendPenalty * (held >= 0 ? HELD_ROOM : 1) * (u - cap + 1)
        }
        const nb = turn && v !== sT ? Math.min(BEND_BUCKETS - 1, bends + 1) : bends
        if (nb > maxBends) continue
        const ns = (nv * 4 + nd) * BEND_BUCKETS + nb
        const ng = gScore[st] + cost
        if (seen[ns] !== stamp || ng < gScore[ns]) {
          seen[ns] = stamp; gScore[ns] = ng; cameFrom[ns] = st
          heap.push(ng + h(nv), ng, ns)
        }
      }
    }
    if (goal < 0) return null
    const states: number[] = []
    for (let st = goal; st >= 0; st = cameFrom[st]) states.push((st / BEND_BUCKETS) | 0)
    states.reverse()
    return { states }
  }

  // Usage of a committed path: every tile it covers per axis (a turn tile on both), straight-through
  // traffic for the crossing estimate, and its two node sides. A bus group counts once.
  const apply = (ei: number, p: Path, sign: 1 | -1) => {
    const st = p.states
    const g = inp.groups[ei]
    const seenTiles = g !== undefined ? (groupTiles.get(g) ?? groupTiles.set(g, new Set()).get(g)!) : null
    const use = (t: number, horizontal: boolean) => {
      if (seenTiles) { const k = t * 2 + (horizontal ? 0 : 1); if (seenTiles.has(k)) return; seenTiles.add(k) }
      if (horizontal) useH[t] += sign; else useV[t] += sign
      if (sign > 0 && horizontal && capH(t) === Infinity) busiestH = Math.max(busiestH, useH[t])
      if (sign > 0 && !horizontal && capV(t) === Infinity) busiestV = Math.max(busiestV, useV[t])
    }
    // A planned stub's own line is reserved above: the stub tiles count only the routes' other axis.
    const pp = planned(ei)!
    const stub = stubOf(ei, pp)
    for (let k = 1; k < st.length - 1; k++) {
      const t = st[k] >> 2, d = st[k] & 3, nd = st[k + 1] & 3
      const srcStub = k === 1, dstStub = t === stub.dstAdj && nd === stub.entry
      if (!srcStub && !(dstStub && d === nd)) use(t, d % 2 === 0)
      if (nd !== d && !dstStub) use(t, nd % 2 === 0)
      else if (d % 2 === 0) thruH[t] += sign; else thruV[t] += sign
    }
    // The first and last straight runs, on their port lines, through every tile they pass (the one they turn
    // in too), past the stub tile: what lineHeld keeps a later edge's straight run off.
    const hold = (t: number, d: number, line: number) => {
      const key = t * 2 + (d % 2 === 0 ? 0 : 1)
      const at = runLines.get(key) ?? runLines.set(key, new Map()).get(key)!
      const list = at.get(line) ?? at.set(line, []).get(line)!
      if (sign > 0) list.push(ei)
      else { const i = list.indexOf(ei); if (i >= 0) list.splice(i, 1) }
    }
    const L = st.length, d0 = st[0] & 3, dn = st[L - 1] & 3
    const srcLine = lineOfEnd(pp[0]), dstLine = lineOfEnd(pp[1])
    for (let k = 2; k < L - 1 && (st[k] & 3) === d0; k++) hold(st[k] >> 2, d0, srcLine)
    for (let k = L - 3; k > 0 && (st[k + 1] & 3) === dn; k--) hold(st[k] >> 2, dn, dstLine)
  }
  const crossingsOf = (p: Path): number => {
    let c = 0
    const st = p.states
    for (let k = 1; k < st.length - 1; k++) {
      const t = st[k] >> 2, d = st[k] & 3
      if ((st[k + 1] & 3) === d) c += d % 2 === 0 ? thruV[t] : thruH[t]
    }
    return c
  }
  return { search, apply, crossingsOf }
}

/** Path search for every edge in routing order, then rip-up and re-route, then the overflow routes. Leaves `paths`, `failed`, `overflow`. */
export function routeEdges(state: RouterState): void {
  const { inp, paths, failed, overflow, overflowSet } = state
  const { search, apply, crossingsOf } = createPathSearch(state)
  // A path's bends: its turns, the move out of the source tile not counted (it is the planned stub).
  const bendsOf = (p: Path): number => {
    let b = 0
    for (let k = 2; k < p.states.length; k++) if ((p.states[k] & 3) !== (p.states[k - 1] & 3)) b++
    return b
  }
  for (const ei of inp.order) {
    if (!inp.edgeEnds[ei]) continue
    const p = search(ei)
    if (!p) { failed.push(ei); continue }
    paths[ei] = p
    apply(ei, p, 1)
  }
  // Rip-up and re-route: an early route committed to crossings before the routes it crosses
  // existed. Re-route each crossing edge against all the others; keep the new path only when it
  // crosses less (and, on a page map, bends no more: #636). A page map's re-route searches only
  // the paths that bend no more (its bend count is exact below the last bucket), which also makes
  // the pass cheaper. Two passes, in route order; bus members stay.
  for (let pass = 0; pass < 2; pass++) {
    let changed = false
    for (const ei of inp.order) {
      const p = paths[ei]
      if (!p || inp.groups[ei] !== undefined) continue
      apply(ei, p, -1)
      const before = crossingsOf(p)
      if (before === 0) { apply(ei, p, 1); continue }
      const bound = inp.pageMap && bendsOf(p) < BEND_BUCKETS - 1 ? bendsOf(p) : Infinity
      const alt = search(ei, false, bound)
      if (alt && crossingsOf(alt) < before && (!inp.pageMap || bendsOf(alt) <= bendsOf(p))) { paths[ei] = alt; apply(ei, alt, 1); changed = true }
      else apply(ei, p, 1)
    }
    if (!changed) break
  }

  // Overflow routes (#563): an edge still without a path takes the one that overuses the fewest port
  // lines and node sides (relaxed search), around every node, after every other route; its runs take
  // their lines last and share one only where none is free. Counted as overflow, not routed.
  const noPath: number[] = []
  for (const ei of failed) {
    const p = inp.overflow ? search(ei, true) : null
    if (!p) { noPath.push(ei); continue }
    paths[ei] = p
    apply(ei, p, 1)
    overflow.push(ei)
  }
  for (const ei of overflow) overflowSet.add(ei)
  failed.length = 0
  failed.push(...noPath)
}

/** Binary min-heap of A* states keyed by (f, -g, state): deterministic for equal f. */
class StateHeap {
  private f: number[] = []
  private g: number[] = []
  private s: number[] = []
  get size(): number { return this.f.length }
  clear(): void { this.f.length = 0; this.g.length = 0; this.s.length = 0 }
  private less(i: number, j: number): boolean {
    return this.f[i] < this.f[j] || (this.f[i] === this.f[j] && (this.g[i] > this.g[j] || (this.g[i] === this.g[j] && this.s[i] < this.s[j])))
  }
  private swap(i: number, j: number): void {
    [this.f[i], this.f[j]] = [this.f[j], this.f[i]]; [this.g[i], this.g[j]] = [this.g[j], this.g[i]]; [this.s[i], this.s[j]] = [this.s[j], this.s[i]]
  }
  push(f: number, g: number, state: number): void {
    this.f.push(f); this.g.push(g); this.s.push(state)
    let i = this.f.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (this.less(i, p)) { this.swap(i, p); i = p } else break }
  }
  pop(): number {
    const top = this.s[0]
    const lf = this.f.pop()!, lg = this.g.pop()!, ls = this.s.pop()!
    if (this.f.length) {
      this.f[0] = lf; this.g[0] = lg; this.s[0] = ls
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < this.f.length && this.less(l, m)) m = l
        if (r < this.f.length && this.less(r, m)) m = r
        if (m === i) break
        this.swap(i, m); i = m
      }
    }
    return top
  }
}
