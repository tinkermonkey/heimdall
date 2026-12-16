/**
 * Grid refinement for orthogonal placement (mode-only helper of orthogonalLayout.ts).
 *
 * The layered placement (BFS / structural-forest rows, barycenter ordering, least-squares columns)
 * decides which row each node is in before any edge is routed, so a hub's leaves land a row away
 * from it, side by side under it, where all but one of them need a two-bend Z route through the
 * channel. This pass moves nodes between grid cells to make the router's job easy: it scores a
 * placement by the cheapest route each edge could take on the cell grid (straight when its ends
 * share a row or column and every cell between is empty, an L when the cells on one of its two
 * legs are empty, otherwise a Z through a channel) and moves single nodes or swaps two while the
 * score drops. HOLA (Kieffer et al. 2016) attaches trees on the outside of the core and yFiles has
 * `alignDegreeOneNodes`; scoring routes on the grid gets the same effect (a leaf goes beside its
 * hub, where its edge is straight) without a separate tree pass.
 *
 * Score = crossingWeight * crossings + bendWeight * bends + lengthWeight * length (cells)
 *       + fitWeight * max(width / 1280, height / 800) (the component at the base pitch, viewport units)
 * Crossings are counted between the proxy routes (cell-centre lines, channel lines at half cells).
 *
 * Constraints: a structural child stays strictly below its parent (vision item 12); nodes never
 * share a cell. Deterministic: nodes in index order, candidate cells in a fixed order, strict
 * improvement only, a counted work bound.
 */

export interface RefineInput {
  /** Local node count; nodes are 0..n-1. */
  n: number
  /** Undirected simple edges between local nodes, each once. */
  edges: Array<[number, number]>
  /** How many input edges each pair carries (parallel and bidirectional edges); default 1. */
  weight?: number[]
  /** Node box sizes (px), for the gap a straight edge between adjacent cells leaves its label. */
  width?: number[]
  height?: number[]
  /** Initial cells (mutated in place). */
  col: Int32Array
  row: Int32Array
  /** Structural (parent, child) pairs: row[child] > row[parent] must hold. */
  structural: Array<[number, number]>
  /**
   * A node that stays in the cell right of another (-1: none): a page map's shared view, beside its
   * first parent (#559). Both keep their cells through the moves; a stress seed places the view right
   * of wherever it puts the parent.
   */
  beside?: Int32Array
  /**
   * (root, other) pairs: a page map's root page and a node of another page tree that an edge joins it to
   * (#638). The root sits at or above that node, or out of its column. So the edge never comes straight
   * down into the root along the other tree's line, where the root would read as that node's child.
   * After the moves, a root still below such a node and inside its tree's rows is lifted level with it
   * (#641), so it does not read as one of that tree's children either.
   */
  rootLinks?: Array<[number, number]>
  /** Each node's page tree (its root's local index), for `rootLinks`' repairs (separateRoots, the rows rule). */
  tree?: Int32Array
  /** Cell pitch (base), px. */
  cw: number
  ch: number
}

// Weights in bends: a crossing costs three (the router's own crossing penalty is three pitches, a
// bend one), a cell of length 0.3, and the fit term six per viewport (one 363 px column on a
// 1280 px viewport costs about 1.7). Measured on the Stage 1/2 fixtures, 2026-11-06: crossing
// weight 4 and fit weight 10 each made the routed drawings worse; length 0.5 and reach 3 traded
// fewer bends for more crossings.
const CROSSING_WEIGHT = 3
const BEND_WEIGHT = 1
const LENGTH_WEIGHT = 0.3
const FIT_WEIGHT = 6
// A pair carrying several edges (a bidirectional pair, parallel predicates) drawn between adjacent
// cells leaves one short gap for all their labels (review of prototype 1: the exemplar's
// DataConfig/ErrorConfig pair). Each extra edge of such a pair costs this much.
const CROWD_WEIGHT = 1.5
// Side by side the gap is a card-width short of a label already (84 px for equal cards): a pair with
// several edges there stacks unreadable labels, so it costs this much per extra edge instead.
const CROWD_WEIGHT_H = 6
// Candidate cells are generated around the node and at most this many of its neighbours (a hub's
// hundred leaves would otherwise make thousands of candidates).
const MAX_SEED_NEIGHBOURS = 12
// Label room. GraphCanvas centres an edge's label pill on one of its straight segments. On a
// horizontal segment the pill's width must fit (a 13-character predicate: 6.2 px a character + 14,
// about 96 px); on a vertical one only its height (LABEL_RUN_V). An edge with no segment long
// enough costs LABEL_WEIGHT in drawingScore; in the refinement a straight edge between horizontally
// adjacent cards whose gap is under LABEL_RUN costs PROXY_LABEL_WEIGHT.
const LABEL_RUN = 96
const LABEL_RUN_V = 32
const LABEL_WEIGHT = 0.5
const PROXY_LABEL_WEIGHT = 1
// GraphCanvas's fit-to-view target (the harness renders at 1280 x 800).
const VIEW_W = 1280
const VIEW_H = 800
const MAX_PASSES = 12
// Candidate cells: within this Chebyshev distance of the node's own cell or a neighbour's.
const REACH = 2
// Work bound (edge-proxy evaluations): about 1,300 candidate moves on a 50-edge component, 100 ms.
export const WORK_LIMIT = 400_000

type Seg = [number, number, number, number]
interface Proxy { bends: number; len: number; segs: Seg[]; x0?: number; x1?: number; y0?: number; y1?: number }

export function refineGrid(inp: RefineInput, workLimit = WORK_LIMIT): { moves: number; work: number; score: number; crossings: number; bends: number } {
  const { n, edges, col, row, structural, cw, ch } = inp
  const held = new Uint8Array(n)
  inp.beside?.forEach((p, v) => { if (p >= 0) { held[v] = 1; held[p] = 1 } })
  const E = edges.length
  const w = inp.weight ?? edges.map(() => 1)
  if (n < 3 || E < 2) return { moves: 0, work: 0, score: 0, crossings: 0, bends: 0 }
  const OFF = 1 << 12
  const key = (c: number, r: number) => (c + OFF) * (OFF * 2) + (r + OFF)
  const occ = new Map<number, number>()
  for (let i = 0; i < n; i++) occ.set(key(col[i], row[i]), i)
  const empty = (c: number, r: number) => !occ.has(key(c, r))
  const incident: number[][] = Array.from({ length: n }, () => [])
  edges.forEach(([a, b], k) => { incident[a].push(k); incident[b].push(k) })
  const nbrs: number[][] = Array.from({ length: n }, () => [])
  for (const [a, b] of edges) { nbrs[a].push(b); nbrs[b].push(a) }
  const parentsOf: number[][] = Array.from({ length: n }, () => [])
  const childrenOf: number[][] = Array.from({ length: n }, () => [])
  for (const [p, c] of structural) { parentsOf[c].push(p); childrenOf[p].push(c) }

  const rowFree = (r: number, c1: number, c2: number) => { // cells strictly between c1 and c2 on row r
    const lo = Math.min(c1, c2), hi = Math.max(c1, c2)
    for (let c = lo + 1; c < hi; c++) if (!empty(c, r)) return false
    return true
  }
  const colFree = (c: number, r1: number, r2: number) => {
    const lo = Math.min(r1, r2), hi = Math.max(r1, r2)
    for (let r = lo + 1; r < hi; r++) if (!empty(c, r)) return false
    return true
  }
  // Each proxy carries its bounding box, so crossing tests can skip far-apart pairs.
  const proxyOf = (a: number, b: number): Proxy => {
    const p = proxyRaw(a, b)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const sg of p.segs) { x0 = Math.min(x0, sg[0], sg[2]); x1 = Math.max(x1, sg[0], sg[2]); y0 = Math.min(y0, sg[1], sg[3]); y1 = Math.max(y1, sg[1], sg[3]) }
    p.x0 = x0; p.x1 = x1; p.y0 = y0; p.y1 = y1
    return p
  }
  function proxyRaw(a: number, b: number): Proxy {
    const c1 = col[a], r1 = row[a], c2 = col[b], r2 = row[b]
    const dc = Math.abs(c2 - c1), dr = Math.abs(r2 - r1)
    if (r1 === r2) {
      if (rowFree(r1, c1, c2)) return { bends: 0, len: dc, segs: [[c1, r1, c2, r1]] }
      const y = r1 - 0.5
      return { bends: 2, len: dc + 1, segs: [[c1, r1, c1, y], [c1, y, c2, y], [c2, y, c2, r2]] }
    }
    if (c1 === c2) {
      if (colFree(c1, r1, r2)) return { bends: 0, len: dr, segs: [[c1, r1, c1, r2]] }
      const x = c1 - 0.5
      return { bends: 2, len: dr + 1, segs: [[c1, r1, x, r1], [x, r1, x, r2], [x, r2, c2, r2]] }
    }
    // L, vertical first: down/up column c1 to row r2 (corner (c1, r2)), then along row r2.
    if (colFree(c1, r1, r2) && empty(c1, r2) && rowFree(r2, c1, c2)) return { bends: 1, len: dc + dr, segs: [[c1, r1, c1, r2], [c1, r2, c2, r2]] }
    // L, horizontal first: along row r1 to column c2 (corner (c2, r1)), then column c2.
    if (rowFree(r1, c1, c2) && empty(c2, r1) && colFree(c2, r1, r2)) return { bends: 1, len: dc + dr, segs: [[c1, r1, c2, r1], [c2, r1, c2, r2]] }
    // Z through the row channel next to b, vertical legs in columns c1 and c2.
    const y = r2 > r1 ? r2 - 0.5 : r2 + 0.5
    if (colFree(c1, r1, r2)) return { bends: 2, len: dc + dr, segs: [[c1, r1, c1, y], [c1, y, c2, y], [c2, y, c2, r2]] }
    // Z through the column channel next to b, horizontal legs in rows r1 and r2.
    const x = c2 > c1 ? c2 - 0.5 : c2 + 0.5
    if (rowFree(r1, c1, c2)) return { bends: 2, len: dc + dr, segs: [[c1, r1, x, r1], [x, r1, x, r2], [x, r2, c2, r2]] }
    // Neither: leave a's cell into the channel beside it first (about three bends).
    const y0 = r2 > r1 ? r1 + 0.5 : r1 - 0.5
    return { bends: 3, len: dc + dr + 1, segs: [[c1, r1, c1, y0], [c1, y0, x, y0], [x, y0, x, r2], [x, r2, c2, r2]] }
  }
  const crosses = (s: Seg, t: Seg): boolean => {
    // Bounding boxes first: most pairs are far apart.
    if (Math.max(s[0], s[2]) < Math.min(t[0], t[2]) || Math.max(t[0], t[2]) < Math.min(s[0], s[2]) || Math.max(s[1], s[3]) < Math.min(t[1], t[3]) || Math.max(t[1], t[3]) < Math.min(s[1], s[3])) return false
    const sh = s[1] === s[3], th = t[1] === t[3]
    if (sh === th) return false
    const h = sh ? s : t, v = sh ? t : s
    const hy = h[1], hx0 = Math.min(h[0], h[2]), hx1 = Math.max(h[0], h[2])
    const vx = v[0], vy0 = Math.min(v[1], v[3]), vy1 = Math.max(v[1], v[3])
    return vx > hx0 + 1e-9 && vx < hx1 - 1e-9 && hy > vy0 + 1e-9 && hy < vy1 - 1e-9
  }
  const pairCross = (p: Proxy, q: Proxy): number => {
    if (p.x1! < q.x0! || q.x1! < p.x0! || p.y1! < q.y0! || q.y1! < p.y0!) return 0
    let k = 0
    for (const s of p.segs) for (const t of q.segs) if (crosses(s, t)) k++
    return k
  }
  const endA = Int32Array.from(edges.map(e => e[0])), endB = Int32Array.from(edges.map(e => e[1]))
  const sharesEnd = (i: number, j: number) => {
    const a = endA[i], b = endB[i], c = endA[j], d = endB[j]
    return a === c || a === d || b === c || b === d
  }

  let proxies = edges.map(([a, b]) => proxyOf(a, b))
  const bbox = () => {
    let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity
    for (let i = 0; i < n; i++) { c0 = Math.min(c0, col[i]); c1 = Math.max(c1, col[i]); r0 = Math.min(r0, row[i]); r1 = Math.max(r1, row[i]) }
    return { c0, c1, r0, r1 }
  }
  const fitOf = () => { const b = bbox(); return FIT_WEIGHT * Math.max(((b.c1 - b.c0 + 1) * cw) / VIEW_W, ((b.r1 - b.r0 + 1) * ch) / VIEW_H) }
  // A straight edge between adjacent cells is drawn across the gap between the two cards; when that
  // gap is shorter than a label (LABEL_RUN) the label has no room (review of prototype 1).
  const gapOf = (k: number) => {
    const [a, b] = edges[k]
    return row[a] === row[b] ? cw - ((inp.width?.[a] ?? 0) + (inp.width?.[b] ?? 0)) / 2 : Infinity
  }
  const edgeCost = (p: Proxy, k: number) => w[k] * (BEND_WEIGHT * p.bends + LENGTH_WEIGHT * p.len) +
    (p.len === 1 ? (w[k] > 1 ? (edges[k] && row[edges[k][0]] === row[edges[k][1]] ? CROWD_WEIGHT_H : CROWD_WEIGHT) * (w[k] - 1) : 0) + (p.bends === 0 && gapOf(k) < LABEL_RUN ? PROXY_LABEL_WEIGHT * w[k] : 0) : 0)

  let work = 0
  // Score change of the current (already applied) cell change against `proxies`, the routes before it.
  // A proxy route only reads cells inside its ends' bounding box (grown by one), so after moving
  // nodes between cells (cells) only incident edges and edges whose box holds one of those cells
  // can change; the others keep their proxy.
  const isMoved = new Uint8Array(n), mark = new Int32Array(E).fill(-1)
  const nextOf: Array<Proxy | null> = new Array(E).fill(null)
  let stamp = 0
  const delta = (moved: number[], cA: number, rA: number, cB: number, rB: number): { d: number; upd: Array<[number, Proxy]> } => {
    stamp++
    for (const v of moved) isMoved[v] = 1
    const changed: number[] = []
    for (let k = 0; k < E; k++) {
      const a = endA[k], b = endB[k]
      if (!isMoved[a] && !isMoved[b]) {
        const ca = col[a], cb = col[b], ra = row[a], rb = row[b]
        const c0 = (ca < cb ? ca : cb) - 1, c1 = (ca > cb ? ca : cb) + 1, r0 = (ra < rb ? ra : rb) - 1, r1 = (ra > rb ? ra : rb) + 1
        if (!((cA >= c0 && cA <= c1 && rA >= r0 && rA <= r1) || (cB >= c0 && cB <= c1 && rB >= r0 && rB <= r1))) continue
      }
      work++
      const q = proxyOf(a, b), p = proxies[k]
      if (p.segs.length !== q.segs.length || p.segs.some((s, i) => s[0] !== q.segs[i][0] || s[1] !== q.segs[i][1] || s[2] !== q.segs[i][2] || s[3] !== q.segs[i][3])) {
        changed.push(k); mark[k] = stamp; nextOf[k] = q
      }
    }
    for (const v of moved) isMoved[v] = 0
    let d = 0
    for (const k of changed) d += edgeCost(nextOf[k]!, k) - edgeCost(proxies[k], k)
    for (const k of changed) {
      const qk = nextOf[k]!, pk = proxies[k]
      for (let j = 0; j < E; j++) {
        if (j === k || sharesEnd(k, j)) continue
        const jc = mark[j] === stamp
        if (jc && j < k) continue
        d += CROSSING_WEIGHT * w[k] * w[j] * (pairCross(qk, jc ? nextOf[j]! : proxies[j]) - pairCross(pk, proxies[j]))
      }
      work += E
    }
    return { d, upd: changed.map(k => [k, nextOf[k]!] as [number, Proxy]) }
  }
  const linkOk = rootLinkCheck(inp)
  const rowsOk = (i: number) => {
    for (const p of parentsOf[i]) if (row[i] <= row[p]) return false
    for (const c of childrenOf[i]) if (row[c] <= row[i]) return false
    return linkOk(i)
  }

  let moves = 0
  for (let pass = 0; pass < MAX_PASSES && work < workLimit; pass++) {
    let improved = false
    for (let i = 0; i < n && work < workLimit; i++) {
      if (held[i]) continue
      const b = bbox()
      // Candidate cells: near a neighbour (or the node itself), inside the bbox grown by one.
      const cand = new Set<number>()
      const cells: Array<[number, number]> = []
      for (const v of [i, ...nbrs[i].slice(0, MAX_SEED_NEIGHBOURS)]) {
        for (let dc = -REACH; dc <= REACH; dc++) for (let dr = -REACH; dr <= REACH; dr++) {
          const c = col[v] + dc, r = row[v] + dr
          if (c < b.c0 - 1 || c > b.c1 + 1 || r < b.r0 - 1 || r > b.r1 + 1) continue
          if (c === col[i] && r === row[i]) continue
          const k = key(c, r)
          if (cand.has(k)) continue
          cand.add(k); cells.push([c, r])
        }
      }
      cells.sort((p, q) => p[1] - q[1] || p[0] - q[0])
      const fit0 = fitOf()
      let best: { d: number; c: number; r: number; upd: Array<[number, Proxy]> } | null = null
      const ci = col[i], ri = row[i]
      for (const [c, r] of cells) {
        if (work >= workLimit) break
        const other = occ.get(key(c, r))
        if (other !== undefined && held[other]) continue
        // apply
        occ.delete(key(ci, ri))
        if (other !== undefined) { col[other] = ci; row[other] = ri; occ.set(key(ci, ri), other) }
        col[i] = c; row[i] = r; occ.set(key(c, r), i)
        if (rowsOk(i) && (other === undefined || rowsOk(other))) {
          const { d, upd } = delta(other === undefined ? [i] : [i, other], ci, ri, c, r)
          const dd = d + fitOf() - fit0
          if (dd < -1e-9 && (!best || dd < best.d - 1e-9)) best = { d: dd, c, r, upd }
        }
        // revert
        occ.delete(key(c, r))
        col[i] = ci; row[i] = ri
        if (other !== undefined) { col[other] = c; row[other] = r; occ.set(key(c, r), other) }
        occ.set(key(ci, ri), i)
      }
      if (best) {
        const other = occ.get(key(best.c, best.r))
        occ.delete(key(ci, ri))
        if (other !== undefined) { col[other] = ci; row[other] = ri; occ.set(key(ci, ri), other) }
        col[i] = best.c; row[i] = best.r; occ.set(key(best.c, best.r), i)
        for (const [k, q] of best.upd) proxies[k] = q
        moves++; improved = true
      }
    }
    if (!improved) break
  }
  // A root the moves left below a node of another tree joined to it, inside that tree's rows, goes up level
  // with it (#641). Done after the moves, not as a rule they keep: kept through the moves, it boxed the
  // search in and the routed drawings crossed past their bars (docs-app 3 to 5, test-page 3 to 5).
  liftRoots(inp, true)
  // Compact: drop empty rows and columns (order kept, so every proxy route keeps its shape).
  const usedC = [...new Set(Array.from(col))].sort((a, b) => a - b)
  const usedR = [...new Set(Array.from(row))].sort((a, b) => a - b)
  const mc = new Map(usedC.map((c, k) => [c, k])), mr = new Map(usedR.map((r, k) => [r, k]))
  for (let i = 0; i < n; i++) { col[i] = mc.get(col[i])!; row[i] = mr.get(row[i])! }
  occ.clear(); for (let i = 0; i < n; i++) occ.set(key(col[i], row[i]), i)
  proxies = edges.map(([a, b]) => proxyOf(a, b))
  let score = fitOf(), crossings = 0, bends = 0
  for (let k = 0; k < E; k++) {
    score += edgeCost(proxies[k], k); bends += proxies[k].bends
    for (let j = k + 1; j < E; j++) if (!sharesEnd(k, j)) crossings += w[k] * w[j] * pairCross(proxies[k], proxies[j])
  }
  score += CROSSING_WEIGHT * crossings
  return { moves, work, score, crossings, bends }
}

/**
 * A stress seed for the refinement (HOLA's first step: an untangled force/stress drawing, then
 * grid snapping). SMACOF stress majorization on graph distances, started from the layered cells,
 * rotated to its principal axes, stretched so the grid it snaps to fills the viewport at the base
 * pitch (about OCCUPANCY of the cells used), then snapped to cells: hubs first, collisions to the
 * nearest free cell. Structural children are then pushed below their parents. Returns false (and
 * leaves the cells alone) for a near one-dimensional drawing, a chain or a long path, whose minor axis
 * the stretch would blow up into scatter (review of prototype 1).
 */
const OCCUPANCY = 0.4
// Minor-axis spread / major-axis spread below which the stress drawing counts as one-dimensional.
const MIN_SEED_ASPECT = 0.25
export function stressSeed(inp: RefineInput, occupancy = OCCUPANCY): boolean {
  const { n, edges, col, row, structural, cw, ch } = inp
  if (n < 3) return false
  const besideOf = (i: number) => inp.beside?.[i] ?? -1
  const nb: number[][] = Array.from({ length: n }, () => [])
  for (const [a, b] of edges) { nb[a].push(b); nb[b].push(a) }
  // All-pairs hop distances (the component is connected).
  const D = new Float64Array(n * n)
  const queue = new Int32Array(n)
  for (let s = 0; s < n; s++) {
    const dist = new Int32Array(n).fill(-1)
    dist[s] = 0; let h = 0, t = 0; queue[t++] = s
    while (h < t) { const u = queue[h++]; for (const v of nb[u]) if (dist[v] < 0) { dist[v] = dist[u] + 1; queue[t++] = v } }
    for (let j = 0; j < n; j++) D[s * n + j] = dist[j] < 0 ? n : dist[j]
  }
  // Start: the layered cells (deterministic, already ordered for few crossings).
  const X = new Float64Array(n), Y = new Float64Array(n)
  for (let i = 0; i < n; i++) { X[i] = col[i]; Y[i] = row[i] }
  for (let it = 0; it < 120; it++) {
    const NX = new Float64Array(n), NY = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sw = 0
      for (let j = 0; j < n; j++) {
        if (j === i) continue
        const d = D[i * n + j], w = 1 / (d * d)
        const dx = X[i] - X[j], dy = Y[i] - Y[j]
        const l = Math.hypot(dx, dy) || 1e-6
        sx += w * (X[j] + (d * dx) / l); sy += w * (Y[j] + (d * dy) / l); sw += w
      }
      NX[i] = sx / sw; NY[i] = sy / sw
    }
    X.set(NX); Y.set(NY)
  }
  // Principal axes: the long axis goes along the grid's longer side (in cells).
  let mx = 0, my = 0
  for (let i = 0; i < n; i++) { mx += X[i]; my += Y[i] }
  mx /= n; my /= n
  let sxx = 0, syy = 0, sxy = 0
  for (let i = 0; i < n; i++) { const dx = X[i] - mx, dy = Y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const cos = Math.cos(theta), sin = Math.sin(theta)
  const U = new Float64Array(n), V = new Float64Array(n) // U: major axis, V: minor
  for (let i = 0; i < n; i++) { const dx = X[i] - mx, dy = Y[i] - my; U[i] = dx * cos + dy * sin; V[i] = -dx * sin + dy * cos }
  // Target grid in cells: balanced fit (cols*cw/VIEW_W = rows*ch/VIEW_H), n / OCCUPANCY cells.
  const cells = n / occupancy
  const ratio = (VIEW_W / cw) / (VIEW_H / ch) // cols / rows
  const C = Math.max(1, Math.sqrt(cells * ratio)), Rn = Math.max(1, cells / C)
  const spread = (a: Float64Array) => { let lo = Infinity, hi = -Infinity; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v) } return { lo, hi: hi - lo || 1 } }
  const su = spread(U), sv = spread(V)
  if (sv.hi < MIN_SEED_ASPECT * su.hi) return false
  const longIsCols = C >= Rn
  const gx = longIsCols ? U : V, gy = longIsCols ? V : U
  const sgx = longIsCols ? su : sv, sgy = longIsCols ? sv : su
  // Orientation: structural edges point down where possible; otherwise keep the seed's sign.
  let down = 0
  for (const [p, c] of structural) down += Math.sign(gy[c] - gy[p])
  const flip = down < 0 ? -1 : 1
  const fx = (i: number) => ((gx[i] - sgx.lo) / sgx.hi) * (C - 1)
  const fy = (i: number) => { const t = (gy[i] - sgy.lo) / sgy.hi; return (flip > 0 ? t : 1 - t) * (Rn - 1) }
  const deg = nb.map(l => l.length)
  const order = [...Array(n).keys()].sort((a, b) => deg[b] - deg[a] || a - b)
  const OFF = 1 << 12
  const key = (c: number, r: number) => (c + OFF) * (OFF * 2) + (r + OFF)
  const occ = new Set<number>()
  const nearestFree = (x: number, y: number, minRow = -Infinity): [number, number] => {
    const c0 = Math.round(x), r0 = Math.max(Math.round(y), minRow)
    for (let d = 0; d < 4 * n + 8; d++) {
      let best: [number, number] | null = null, bd = Infinity
      for (let dc = -d; dc <= d; dc++) for (const dr of d - Math.abs(dc) === 0 ? [0] : [d - Math.abs(dc), -(d - Math.abs(dc))]) {
        const c = c0 + dc, r = r0 + dr
        if (r < minRow || occ.has(key(c, r))) continue
        const e = (c - x) ** 2 + (r - y) ** 2
        if (e < bd - 1e-12) { bd = e; best = [c, r] }
      }
      if (best) return best
    }
    return [c0, r0]
  }
  for (const i of order) { if (besideOf(i) >= 0) continue; const [c, r] = nearestFree(fx(i), fy(i)); col[i] = c; row[i] = r; occ.add(key(c, r)) }
  // Structural children strictly below their parents, parents first (forest order by depth).
  if (structural.length) {
    const kids: number[][] = Array.from({ length: n }, () => [])
    const hasParent = new Uint8Array(n)
    for (const [p, c] of structural) { kids[p].push(c); hasParent[c] = 1 }
    const queue2: number[] = []
    for (let i = 0; i < n; i++) if (!hasParent[i]) queue2.push(i)
    for (let h = 0; h < queue2.length; h++) {
      const p = queue2[h]
      for (const c of kids[p]) {
        if (besideOf(c) >= 0) continue
        if (row[c] <= row[p]) { occ.delete(key(col[c], row[c])); const [cc, rr] = nearestFree(col[c], row[p] + 1, row[p] + 1); col[c] = cc; row[c] = rr; occ.add(key(cc, rr)) }
        queue2.push(c)
      }
    }
  }
  // A shared view goes in the free cell nearest the one right of its first parent, on the parent's row.
  for (let v = 0; v < n; v++) {
    const p = besideOf(v)
    if (p < 0) continue
    const [c, r] = nearestFree(col[p] + 1, row[p], row[p]); col[v] = c; row[v] = r; occ.add(key(c, r))
  }
  // Normalise to 0-based, drop empty rows/columns.
  const usedC = [...new Set(Array.from(col))].sort((a, b) => a - b)
  const usedR = [...new Set(Array.from(row))].sort((a, b) => a - b)
  const mc = new Map(usedC.map((c, k) => [c, k])), mr = new Map(usedR.map((r, k) => [r, k]))
  for (let i = 0; i < n; i++) { col[i] = mc.get(col[i])!; row[i] = mr.get(row[i])! }
  keepRootsClear(inp)
  return true
}

/**
 * The `rootLinks` rule as a check of the pairs a moved node takes part in (as root or as joined node);
 * `pair` checks one pair. With `rows` (#641), a root below the joined node must also be below every node
 * of that node's tree (`tree`), not inside its rows. Compaction keeps the order of rows and columns, so it
 * keeps either rule.
 */
function rootLinkCheck(inp: RefineInput, rows = false): ((i: number) => boolean) & { pair: (pr: [number, number]) => boolean } {
  const pairs = inp.rootLinks
  if (!pairs?.length) return Object.assign(() => true, { pair: () => true })
  const { n, col, row } = inp
  const tree = rows ? inp.tree : undefined
  const byNode: Array<Array<[number, number]>> = Array.from({ length: n }, () => [])
  for (const pr of pairs) { byNode[pr[0]].push(pr); byNode[pr[1]].push(pr) }
  const lowest = (t: number) => { let m = -Infinity; for (let i = 0; i < n; i++) if (tree![i] === t) m = Math.max(m, row[i]); return m }
  const ok = ([r, u]: [number, number]) => row[r] <= row[u] || (col[r] !== col[u] && (!tree || tree[u] < 0 || row[r] > lowest(tree[u])))
  return Object.assign((i: number) => {
    for (const pr of byNode[i]) if (!ok(pr)) return false
    return true
  }, { pair: ok })
}

/**
 * Makes a start keep the `rootLinks` rule (#638) one of three ways, whichever the refinement's proxy
 * scores lowest: each root steps aside out of the joined node's column on its own row (sideRoots), goes
 * up level with the nodes joined to it (liftRoots), or goes below the whole tree it would read as a
 * child of (separateRoots). A start that already keeps the rule is left as it is. Returns whether it moved.
 */
export function keepRootsClear(inp: RefineInput): boolean {
  if (!inp.rootLinks?.length) return false
  // refineGrid(x, 0) scores without moving, but still compacts x: score a clone.
  const clone = (x: RefineInput): RefineInput => ({ ...x, col: Int32Array.from(x.col), row: Int32Array.from(x.row) })
  const side = clone(inp), lift = clone(inp), sep = clone(inp)
  if (!separateRoots(sep)) return false
  sideRoots(side); liftRoots(lift)
  // Each repair gives up after a bounded number of passes, so one can still break the rule: the ones
  // that keep it come first, and the proxy decides among them (or among all three, if none does).
  const all = [side, lift, sep]
  const keeping = all.filter(x => x.rootLinks!.every(rootLinkCheck(x).pair))
  let pick = sep, best = Infinity
  for (const x of keeping.length ? keeping : all) { const sc = refineGrid(clone(x), 0).score; if (sc < best) { best = sc; pick = x } }
  inp.col.set(pick.col); inp.row.set(pick.row)
  return true
}

/**
 * Moves each root that breaks the `rootLinks` rule to the free cell on its own row nearest its column
 * that is in none of the columns of the nodes above it joined to it; a shared view held beside it
 * (`beside`) moves with it. Rows don't change, so every structural child stays below its parent.
 */
export function sideRoots(inp: RefineInput): void {
  moveRoots(inp, (r, _pairs, row) => row[r], (r, pairs, col, row) => new Set(pairs.filter(([a, u]) => a === r && row[u] < row[r]).map(([, u]) => col[u])))
}

/**
 * Lifts each root that breaks the `rootLinks` rule (with `rows`, the rows rule too, #641) onto the highest
 * row among the nodes joined to it, in the free cell nearest its column; a shared view held beside it
 * (`beside`) moves with it. A root has no structural parent, and lifting it only widens the gap to its
 * children. Rows only decrease, so it settles (two roots joined to each other end on one row).
 */
export function liftRoots(inp: RefineInput, rows = false): void {
  moveRoots(inp, (r, pairs, row) => { let t = row[r]; for (const [a, u] of pairs) if (a === r) t = Math.min(t, row[u]); return t }, () => new Set(), rows)
}

/** sideRoots and liftRoots: each root that breaks the rule goes to the free cell on its target row nearest its column, outside the banned columns. */
function moveRoots(
  inp: RefineInput,
  targetRow: (r: number, pairs: Array<[number, number]>, row: Int32Array) => number,
  banned: (r: number, pairs: Array<[number, number]>, col: Int32Array, row: Int32Array) => Set<number>,
  rows = false,
): void {
  const pairs = inp.rootLinks
  if (!pairs?.length) return
  const { n, col, row } = inp
  const check = rootLinkCheck(inp, rows)
  const OFF = 1 << 12
  const key = (c: number, r: number) => (c + OFF) * (OFF * 2) + (r + OFF)
  const occ = new Set<number>()
  for (let i = 0; i < n; i++) occ.add(key(col[i], row[i]))
  const views: number[][] = Array.from({ length: n }, () => [])
  inp.beside?.forEach((p, v) => { if (p >= 0) views[p].push(v) })
  for (let pass = 0; pass <= n; pass++) {
    const bad = pairs.find(pr => !check.pair(pr))
    if (!bad) return
    const r = bad[0]
    const target = targetRow(r, pairs, row), ban = banned(r, pairs, col, row)
    const k = views[r].length
    for (const i of [r, ...views[r]]) occ.delete(key(col[i], row[i]))
    const fits = (c: number) => { if (ban.has(c)) return false; for (let j = 0; j <= k; j++) if (occ.has(key(c + j, target))) return false; return true }
    let c = col[r]
    for (let d = 0; ; d++) { if (fits(col[r] - d)) { c = col[r] - d; break } if (fits(col[r] + d)) { c = col[r] + d; break } }
    col[r] = c; row[r] = target; occ.add(key(c, target))
    views[r].forEach((v, j) => { col[v] = c + 1 + j; row[v] = target; occ.add(key(c + 1 + j, target)) })
  }
}

/**
 * Makes a start keep the `rootLinks` rule (#638): a root that sits below a node of another tree joined to
 * it, inside that tree's rows or in that node's column, goes below the whole tree. Every node outside
 * that tree on the root's row or lower moves down by the same number of rows (so they keep their
 * order and no two share a cell, and every structural child stays below its parent), and a root still
 * in the node's column moves to the nearest free column on its row. Returns whether anything moved.
 */
export function separateRoots(inp: RefineInput): boolean {
  const pairs = inp.rootLinks, tree = inp.tree
  if (!pairs?.length || !tree) return false
  const { n, col, row } = inp
  const check = rootLinkCheck(inp)
  const lowest = (t: number) => { let m = -Infinity; for (let i = 0; i < n; i++) if (tree[i] === t) m = Math.max(m, row[i]); return m }
  let moved = false
  for (let pass = 0; pass < pairs.length + 1; pass++) {
    const bad = pairs.find(pr => !check.pair(pr))
    if (!bad) break
    const [r, u] = bad, t = tree[u]
    const taken = (c: number, rr: number, but: number) => { for (let i = 0; i < n; i++) if (i !== but && col[i] === c && row[i] === rr) return true; return false }
    if (t < 0) {
      // A node in no page tree (an orphan view) goes down to the root's row, in the free cell nearest its right.
      for (let d = 1; ; d++) { if (!taken(col[r] + d, row[r], u)) { col[u] = col[r] + d; break } if (!taken(col[r] - d, row[r], u)) { col[u] = col[r] - d; break } }
      row[u] = row[r]; moved = true
      continue
    }
    const drop = lowest(t) + 2 - row[r]
    if (drop > 0) { const from = row[r]; for (let i = 0; i < n; i++) if (tree[i] !== t && row[i] >= from) row[i] += drop }
    if (col[r] === col[u]) {
      for (let d = 1; ; d++) { if (!taken(col[r] + d, row[r], r)) { col[r] += d; break } if (!taken(col[r] - d, row[r], r)) { col[r] -= d; break } }
    }
    moved = true
  }
  return moved
}

/**
 * The same score on a routed drawing (the candidates' comparison in orthogonalLayout): proper
 * crossings between segments of distinct edges, bends, length in cells and the fit term over the
 * whole placement. Routes are merged polylines; dropped edges (null ends) are skipped.
 */
export function drawingScore(routes: Array<Array<{ x: number; y: number }>>, ends: Array<[number, number] | null>, col: Int32Array, row: Int32Array, cw: number, ch: number): number {
  return drawingStats(routes, ends, col, row, cw, ch).score
}

/**
 * drawingScore's parts, and how many of the vision's per-drawing bars the drawing breaks (item 2:
 * mean bends <= 1, no edge over 4 bends; item 3: crossings <= max(2, 0.1 per edge)). The candidates
 * in orthogonalLayout rank by broken bars first, then by score.
 */
export function drawingStats(routes: Array<Array<{ x: number; y: number }>>, ends: Array<[number, number] | null>, col: Int32Array, row: Int32Array, cw: number, ch: number): { score: number; crossings: number; bends: number; maxBends: number; barsBroken: number; drawn: number } {
  type S = { e: number; h: boolean; at: number; lo: number; hi: number }
  const hs: S[] = [], vs: S[] = []
  let bends = 0, len = 0, cramped = 0, maxBends = 0, drawn = 0
  routes.forEach((pl, e) => {
    if (!ends[e] || pl.length < 2) return
    bends += pl.length - 2; drawn++
    maxBends = Math.max(maxBends, pl.length - 2)
    let room = false
    for (let k = 1; k < pl.length; k++) {
      const a = pl[k - 1], b = pl[k]
      if (Math.abs(a.x - b.x) >= LABEL_RUN || Math.abs(a.y - b.y) >= LABEL_RUN_V) room = true
      if (Math.abs(a.y - b.y) < 0.5) { hs.push({ e, h: true, at: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) }); len += Math.abs(a.x - b.x) / cw }
      else { vs.push({ e, h: false, at: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) }); len += Math.abs(a.y - b.y) / ch }
    }
    if (!room) cramped++
  })
  let crossings = 0
  for (const h of hs) for (const v of vs) {
    if (h.e === v.e) continue
    if (v.at > h.lo + 1e-9 && v.at < h.hi - 1e-9 && h.at > v.lo + 1e-9 && h.at < v.hi - 1e-9) crossings++
  }
  let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity
  for (let i = 0; i < col.length; i++) { c0 = Math.min(c0, col[i]); c1 = Math.max(c1, col[i]); r0 = Math.min(r0, row[i]); r1 = Math.max(r1, row[i]) }
  const fit = col.length ? Math.max(((c1 - c0 + 1) * cw) / VIEW_W, ((r1 - r0 + 1) * ch) / VIEW_H) : 0
  // Pairs carrying several edges in adjacent cells (CROWD_WEIGHT): one short gap for all their labels.
  const pairs = new Map<string, number>()
  for (const e of ends) if (e) { const k = e[0] < e[1] ? `${e[0]}|${e[1]}` : `${e[1]}|${e[0]}`; pairs.set(k, (pairs.get(k) ?? 0) + 1) }
  let crowd = 0
  for (const [k, m] of pairs) {
    if (m < 2) continue
    const [a, b] = k.split('|').map(Number)
    if (Math.abs(col[a] - col[b]) + Math.abs(row[a] - row[b]) === 1) crowd += (row[a] === row[b] ? CROWD_WEIGHT_H / CROWD_WEIGHT : 1) * (m - 1)
  }
  const score = CROSSING_WEIGHT * crossings + BEND_WEIGHT * bends + LENGTH_WEIGHT * len + FIT_WEIGHT * fit + CROWD_WEIGHT * crowd + LABEL_WEIGHT * cramped
  const barsBroken = (drawn && bends / drawn > 1 ? 1 : 0) + (maxBends > MAX_BENDS_BAR ? 1 : 0) + (crossings > crossingBar(drawn) ? 1 : 0)
  return { score, crossings, bends, maxBends, barsBroken, drawn }
}

/** Vision item 2: no edge has more than 4 bends. */
export const MAX_BENDS_BAR = 4
/** Vision item 3: at most 0.1 crossings per edge (and at least 2 allowed). */
export function crossingBar(edges: number): number { return Math.max(2, Math.ceil(0.1 * edges)) }
