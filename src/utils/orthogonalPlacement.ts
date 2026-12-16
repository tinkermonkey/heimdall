import type { LayoutNode } from './graphLayout'
import type { buildStructuralForest } from './graphHierarchy'
import { keepRootsClear, refineGrid, stressSeed, WORK_LIMIT } from './orthogonalRefine'

/**
 * Orthogonal layout's cold placement (#630, moved out of orthogonalLayout.ts with identical output): each connected
 * component is layered (by depth in the structural forest, else by BFS depth from the root whose ordered layering
 * commits to the fewest crossings), rows ordered by barycenter sweeps and an exact permutation search, columns assigned
 * by least-squares placement; the components are shelf-packed and the isolates go in a block beneath. With the
 * refinement's work budget it also makes the refined candidates (orthogonalRefine.ts). See orthogonalLayout.ts.
 */

// How much wider than the narrowest BFS layering a candidate root's widest layer may be. Measured
// on the Stage 1 fixtures: 1 leaves the exemplar at 3 crossings, 2 reaches 1; wider buys nothing.
const ROOT_WIDTH_SLACK = 2
// Each candidate root costs a full ordering search, so a component with more candidates than this
// (a sparse one: a chain qualifies every node from about 33 nodes on) orders only the first
// MAX_ROOT_CANDIDATES by (widest layer, rows, root). That is the winner's own tie-break below, so
// the kept set is the one an unbounded search falls back to when crossings tie; the cap changes
// the result only when a dropped, wider layering commits to strictly fewer crossings. Measured
// against the unbounded search on 540 seeded graphs: 32 changes 6, 48 changes 4, 64 changes 1;
// ordering by rows first changes 49 (always shorter grids, 150 more bends in all). Every Stage 1/2
// graph has at most 27 candidates per component, so none of them is affected.
const MAX_ROOT_CANDIDATES = 64
const LARGE_COMPONENT = 250
const LARGE_SEARCH_CANDIDATES = 8
const INSERTION_MAX = 64


export type Forest = ReturnType<typeof buildStructuralForest>
/** A cold placement candidate: every node's cell. */
export interface Placement { col: Int32Array; row: Int32Array; kind: 'layered' | 'refined' | 'stress' }

export function placeComponents(
  n: number, adj: number[][], gap: number, sweeps: number,
  forest: Forest | null, index: Map<string, number>, pageOf: (i: number) => boolean, nodes: readonly LayoutNode[],
  viewWrap: number, refine: { cw: number; ch: number; pairCount: Map<string, number> } | null, pageMap = false, cellRatio = 1,
  beside: ReadonlyMap<number, number> = new Map(), rootLinks: ReadonlyArray<[number, number]> = [], treeOf: ReadonlyMap<number, number> = new Map(),
): { placements: Placement[]; refineVariants: (() => Placement[]) | null; components: number; isolates: number; used: { work: number } } {
  const compOf = new Int32Array(n).fill(-1)
  const comps: number[][] = []
  for (let s = 0; s < n; s++) {
    if (compOf[s] !== -1) continue
    const members: number[] = []
    const stack = [s]
    compOf[s] = comps.length
    while (stack.length) {
      const u = stack.pop()!
      members.push(u)
      for (const v of adj[u]) if (compOf[v] === -1) { compOf[v] = comps.length; stack.push(v) }
    }
    members.sort((a, b) => a - b)
    comps.push(members)
  }
  const connected = comps.filter(m => m.length > 1)
  const isolates = comps.filter(m => m.length === 1).map(m => m[0])
  // Largest component first, then by lowest id, left to right.
  connected.sort((a, b) => b.length - a.length || a[0] - b[0])

  // Each component's layered cells; which components the refinement may take.
  type Local = { col: Map<number, number>; row: Map<number, number> }
  const layered: Local[] = [], refinable: boolean[] = []
  for (const m of connected) {
    const local = layoutComponent(m, adj, sweeps, forest, index, pageOf, nodes, viewWrap, pageMap, cellRatio)
    layered.push(local)
    let ok = false
    if (refine && m.length <= REFINE_MAX_NODES) {
      let pairs = 0
      for (const g of m) pairs += adj[g].length
      ok = pairs / 2 <= REFINE_MAX_DENSITY * m.length
    }
    refinable.push(ok)
  }

  // Components are shelf-packed left to right, wrapping to a new shelf once a near-square target
  // width is reached, so a layer of many small trees does not become one endless strip.
  const pack = (locals: Local[], kind: Placement['kind']): Placement => {
    const col = new Int32Array(n), row = new Int32Array(n)
    const sized = connected.map((m, k) => {
      let width = 0, height = 0
      for (const g of m) { width = Math.max(width, locals[k].col.get(g)! + 1); height = Math.max(height, locals[k].row.get(g)! + 1) }
      return { m, local: locals[k], width, height }
    })
    const targetWidth = Math.max(Math.ceil(Math.sqrt(n * 1.6)), ...sized.map(l => l.width))
    let cursor = 0, shelfTop = 0, shelfHeight = 0, usedWidth = 0
    for (const { m, local, width, height } of sized) {
      if (cursor > 0 && cursor + width > targetWidth) { shelfTop += shelfHeight + gap; cursor = 0; shelfHeight = 0 }
      for (const g of m) { col[g] = cursor + local.col.get(g)!; row[g] = shelfTop + local.row.get(g)! }
      usedWidth = Math.max(usedWidth, cursor + width)
      cursor += width + gap
      shelfHeight = Math.max(shelfHeight, height)
    }
    const maxRows = sized.length ? shelfTop + shelfHeight : 0
    // Isolates: a block beneath everything, wrapped to the same width.
    const blockWidth = Math.max(1, usedWidth, Math.ceil(Math.sqrt(isolates.length * 1.6)))
    isolates.forEach((g, i) => { col[g] = i % blockWidth; row[g] = maxRows + Math.floor(i / blockWidth) })
    return { col, row, kind }
  }
  const placements = [pack(layered, 'layered')]
  // The refined candidates are made only when the caller asks (the layered drawing breaks a bar).
  // All components and variants share one work budget, WORK_LIMIT per layout (review of prototype 2):
  // each component gets an equal share of what is left, half of it for the refinement from the
  // layered cells and the rest split between the stress seeds. Candidates come cheapest proxy first.
  let refineVariants: (() => Placement[]) | null = null
  // The proxy work the refinement spent (set when `refineVariants` runs): the cold placement's, kept with it.
  const used = { work: 0 }
  if (refine && refinable.some(Boolean)) refineVariants = () => {
    const budget = { left: REFINE_BUDGET }
    const kinds = 1 + STRESS_OCCUPANCIES.length
    const variant: Array<Array<Local | null>> = Array.from({ length: kinds }, () => [])
    const proxy = new Float64Array(kinds)
    let todo = refinable.filter(Boolean).length
    connected.forEach((m, k) => {
      if (!refinable[k]) { for (let j = 0; j < kinds; j++) variant[j].push(null); return }
      const share = budget.left / todo--
      const r = refineComponent(m, adj, layered[k], forest, index, nodes, refine.cw, refine.ch, refine.pairCount, budget, share, beside, rootLinks, treeOf)
      for (let j = 0; j < kinds; j++) { variant[j].push(r.variants[j]); proxy[j] += r.variants[j]?.score ?? r.base }
    })
    used.work = REFINE_BUDGET - budget.left
    const same = (a: Placement, b: Placement) => a.col.every((c, i) => c === b.col[i]) && a.row.every((r, i) => r === b.row[i])
    const out: Array<{ p: Placement; score: number }> = []
    for (let j = 0; j < kinds; j++) {
      if (!variant[j].some(Boolean)) continue
      const p = pack(variant[j].map((v, k) => v ?? layered[k]), j === 0 ? 'refined' : 'stress')
      if (!placements.some(q => same(p, q)) && !out.some(q => same(p, q.p))) out.push({ p, score: proxy[j] })
    }
    return out.sort((x, y) => x.score - y.score).map(x => x.p)
  }
  return { placements, refineVariants, components: connected.length, isolates: isolates.length, used }
}



/**
 * The refined variants of one component's cells (orthogonalRefine.ts): the refinement started from
 * the layered cells, and from each stress seed, out of a shared work budget (`share` of it at most
 * for this component). A variant whose proxy score does not beat the layered cells' is null.
 * Structural children stay below their parents.
 */
function refineComponent(
  m: number[], adj: number[][], local: { col: Map<number, number>; row: Map<number, number> },
  forest: Forest | null, index: Map<string, number>, nodes: readonly LayoutNode[], cw: number, ch: number,
  pairCount: Map<string, number>, budget: { left: number }, share: number, beside: ReadonlyMap<number, number> = new Map(),
  rootLinks: ReadonlyArray<[number, number]> = [], treeOf: ReadonlyMap<number, number> = new Map(),
): { base: number; variants: Array<{ col: Map<number, number>; row: Map<number, number>; score: number } | null> } {
  const at = new Map(m.map((g, k) => [g, k]))
  const edges: Array<[number, number]> = []
  for (const g of m) for (const v of adj[g]) if (v > g && at.has(v)) edges.push([at.get(g)!, at.get(v)!])
  const structural: Array<[number, number]> = []
  if (forest) for (const g of m) {
    const p = forest.parentOf.get(nodes[g].id)
    const pi = p === undefined ? undefined : index.get(p)
    if (pi !== undefined && at.has(pi)) structural.push([at.get(pi)!, at.get(g)!])
  }
  const weight = edges.map(([a, b]) => pairCount.get(m[a] < m[b] ? `${m[a]}|${m[b]}` : `${m[b]}|${m[a]}`) ?? 1)
  const links = rootLinks.flatMap(([r, u]): Array<[number, number]> => (at.has(r) && at.has(u) ? [[at.get(r)!, at.get(u)!]] : []))
  const tree = Int32Array.from(m.map(g => { const t = treeOf.get(g); return t !== undefined && at.has(t) ? at.get(t)! : -1 }))
  const toMaps = (col: Int32Array, row: Int32Array) => ({ col: new Map(m.map((g, k) => [g, col[k]])), row: new Map(m.map((g, k) => [g, row[k]])) })
  const fresh = () => ({ n: m.length, edges, weight, width: m.map(g => nodes[g].width), height: m.map(g => nodes[g].height), col: Int32Array.from(m.map(g => local.col.get(g)!)), row: Int32Array.from(m.map(g => local.row.get(g)!)), structural, cw, ch, beside: Int32Array.from(m.map(g => { const p = beside.get(g); return p !== undefined && at.has(p) ? at.get(p)! : -1 })), rootLinks: links, tree })
  // The layered cells' own proxy score (no moves): a variant that does not beat it is not routed.
  const base = refineGrid(fresh(), 0).score
  // Successive halving: every start (the layered cells, each stress seed) gets an eighth of the
  // share, then the one with the best proxy score continues with what is left of it.
  // Every start keeps a page map's root pages out from straight under the nodes of other trees joined to them (#638, RefineInput.rootLinks):
  // the layered cells are repaired here where they break that, and each stress seed repairs its own.
  const layeredStart = fresh()
  keepRootsClear(layeredStart)
  const starts: Array<ReturnType<typeof fresh> | null> = [layeredStart]
  for (const occupancy of STRESS_OCCUPANCIES) { const b = fresh(); starts.push(stressSeed(b, occupancy) ? b : null) }
  const end = budget.left - share
  const score: number[] = starts.map(() => Infinity)
  const run = (k: number, limit: number) => {
    const r = refineGrid(starts[k]!, Math.max(0, limit))
    budget.left -= r.work
    score[k] = r.score
  }
  starts.forEach((st, k) => { if (st) run(k, share / 8) })
  let best = -1
  score.forEach((v, k) => { if (starts[k] && (best < 0 || v < score[best] - 1e-9)) best = k })
  if (best >= 0) run(best, budget.left - end)
  const variants = starts.map((st, k) => st && score[k] < base - 1e-9 ? { ...toMaps(st.col, st.row), score: score[k] } : null)
  return { base, variants }
}

// Proxy work per layout, shared by every component and start (one candidate move may run past it).
// Review 2 asked for 2 x WORK_LIMIT; at that budget motivation-cross-layer keeps 7 crossings (bar 5).
// Austin chose 4 x on 2026-12-11: about 70 ms more refinement on a 50-edge graph, and hubs the
// lattice cannot route are not refined at all.
const REFINE_BUDGET = 4 * WORK_LIMIT
const REFINE_MAX_NODES = 150
// Stress seeds at these occupancies (cells used / cells in the grid). One seed is fragile: a wide
// card makes the grid tall and narrow, and the router may need a 5-bend detour on it; a roomier
// grid is the second candidate (motivation-cross-layer, iteration 1).
const STRESS_OCCUPANCIES = [0.4, 0.3, 0.5]
const REFINE_MAX_DENSITY = 2
// A page map's shelves of page trees aim for this width to height, in px (#559).
const PAGE_MAP_ASPECT = 1.6

function layoutComponent(
  members: number[], adj: number[][], sweeps: number,
  forest: Forest | null, index: Map<string, number>, pageOf: (i: number) => boolean, nodes: readonly LayoutNode[],
  viewWrap = 0, pageMap = false, cellRatio = 1,
): { col: Map<number, number>; row: Map<number, number>; fanned: boolean } {
  // Views (non-pages with a structural page parent) fan to the right of their page in its row:
  // they leave the layering and become extra cells of width on the page.
  const fanOf = new Map<number, number[]>()
  const fanned = new Set<number>()
  if (forest) {
    // Fan order follows the structural edge order (forest.childrenOf), as ux-navigation's does.
    const memberSet = new Set(members)
    for (const page of members) {
      if (!pageOf(page)) continue
      for (const childId of forest.childrenOf.get(nodes[page].id) ?? []) {
        const v = index.get(childId)
        if (v === undefined || !memberSet.has(v) || pageOf(v)) continue
        fanOf.set(page, [...(fanOf.get(page) ?? []), v]); fanned.add(v)
      }
    }
  }
  const core = members.filter(g => !fanned.has(g))
  const adjCore: number[][] = adj.map(() => [])
  for (const g of core) adjCore[g] = adj[g].filter(v => !fanned.has(v))

  // Candidate roots: BFS layerings whose widest layer is within one of the narrowest keep the
  // grid close to square (fit-to-view rewards that); among them, the root whose ordered layering
  // commits to the fewest crossings wins, then the shallowest, then the lowest id.
  const bfs = (root: number) => {
    const depth = new Map<number, number>([[root, 0]])
    const order: number[] = [root]
    for (let h = 0; h < order.length; h++) {
      const u = order[h]
      for (const v of adjCore[u]) if (!depth.has(v)) { depth.set(v, depth.get(u)! + 1); order.push(v) }
    }
    for (const g of core) if (!depth.has(g)) { depth.set(g, 0); order.push(g) }
    const widths = new Map<number, number>()
    for (const d of depth.values()) widths.set(d, (widths.get(d) ?? 0) + 1)
    return { root, depth, order, widest: Math.max(...widths.values()), rows: widths.size }
  }
  let layerings: ReturnType<typeof bfs>[]
  if (forest) {
    // Structural skeleton over a BFS layering: every edge spreads the nodes into rows from a
    // candidate root (so a layer whose structural forest is sparse is not one row of roots), then
    // each structural child is pushed below its parent, in forest order. A relational edge can
    // move a node down, never above or beside its parent. Candidate roots are the forest roots.
    // A page map skips the spread: its cells come from the page tree (pageMapCells, #559).
    const coreSet = new Set(core)
    const parentOf = (g: number): number | undefined => {
      const p = forest.parentOf.get(nodes[g].id)
      const v = p === undefined ? undefined : index.get(p)
      return v !== undefined && coreSet.has(v) ? v : undefined
    }
    const roots = core.filter(g => parentOf(g) === undefined)
    const forestOrder: number[] = [...roots]
    for (let h = 0; h < forestOrder.length; h++) {
      for (const childId of forest.childrenOf.get(nodes[forestOrder[h]].id) ?? []) {
        const v = index.get(childId)
        if (v !== undefined && coreSet.has(v) && parentOf(v) === forestOrder[h]) forestOrder.push(v)
      }
    }
    const constrained = (root: number) => {
      const l = bfs(root)
      if (pageMap) for (const g of core) l.depth.set(g, 0)
      for (const u of forestOrder) {
        const p = parentOf(u)
        if (p !== undefined && l.depth.get(u)! <= l.depth.get(p)!) l.depth.set(u, l.depth.get(p)! + 1)
      }
      // Pushing down can leave an empty row; close the gaps so rows stay consecutive.
      const used = [...new Set(l.depth.values())].sort((a, b) => a - b)
      const dense = new Map(used.map((d, i) => [d, i]))
      for (const [g, d] of l.depth) l.depth.set(g, dense.get(d)!)
      const widths = new Map<number, number>()
      for (const d of l.depth.values()) widths.set(d, (widths.get(d) ?? 0) + 1)
      return { ...l, widest: Math.max(...widths.values()), rows: widths.size }
    }
    layerings = (roots.length ? roots : core).map(constrained)
  } else {
    layerings = core.map(bfs)
  }
  const narrowest = Math.min(...layerings.map(l => l.widest))
  let candidates = layerings.filter(l => l.widest <= narrowest + ROOT_WIDTH_SLACK)
  if (candidates.length > MAX_ROOT_CANDIDATES) {
    const keep = new Set([...candidates].sort((a, b) => a.widest - b.widest || a.rows - b.rows || a.root - b.root).slice(0, MAX_ROOT_CANDIDATES))
    candidates = candidates.filter(l => keep.has(l))
  }
  let best: { crossings: number; widest: number; rows: number; root: number; layers: number[][]; depth: Map<number, number> } | null = null
  // A large component orders every candidate with the full local search for seconds (400 nodes:
  // 64 candidates, rows of ~40). Above LARGE_COMPONENT nodes, candidates are pre-scored by the
  // barycenter sweeps alone and only the LARGE_SEARCH_CANDIDATES best get the full search. Every
  // Stage 1/2 graph is far below the bound, so none of them is affected.
  if (core.length > LARGE_COMPONENT && candidates.length > LARGE_SEARCH_CANDIDATES) {
    const pre = candidates.map(l => ({ l, c: orderLayers(l.depth, l.order, l.rows, adjCore, sweeps, true).crossings }))
    pre.sort((a, b) => a.c - b.c || a.l.widest - b.l.widest || a.l.rows - b.l.rows || a.l.root - b.l.root)
    const keep = new Set(pre.slice(0, LARGE_SEARCH_CANDIDATES).map(x => x.l))
    candidates = candidates.filter(l => keep.has(l))
  }
  for (const l of candidates) {
    const ordered = orderLayers(l.depth, l.order, l.rows, adjCore, sweeps)
    if (!best || ordered.crossings < best.crossings || (ordered.crossings === best.crossings && (l.widest < best.widest || (l.widest === best.widest && l.rows < best.rows)))) {
      best = { crossings: ordered.crossings, widest: l.widest, rows: l.rows, root: l.root, layers: ordered.layers, depth: l.depth }
    }
  }
  const { layers, depth } = best!
  const rows = layers.length

  // Column assignment: priority method, top down then bottom up, integer columns, in-order.
  const colOf = new Map<number, number>()
  // A fan longer than `viewWrap` cells wraps: the page's width is its first line, the rest sit on
  // extra lines of the page's row band (below), so a long fan does not stretch the layer.
  const lineLen = (g: number) => { const m = fanOf.get(g)?.length ?? 0; return viewWrap > 0 ? Math.min(m, viewWrap) : m }
  const widthOf = (g: number) => 1 + lineLen(g)
  { let c0 = 0; for (const g of layers[0]) { colOf.set(g, c0); c0 += widthOf(g) } }
  const assign = (r: number, other: number) => {
    const want = layers[r].map(g => {
      const ns = adjCore[g].filter(v => depth.get(v) === other)
      return ns.length ? ns.reduce((s, v) => s + colOf.get(v)!, 0) / ns.length : NaN
    })
    // Nodes without a neighbor in the other row want to sit next to their left neighbor.
    for (let i = 0; i < want.length; i++) if (!Number.isFinite(want[i])) want[i] = i > 0 ? want[i - 1] + widthOf(layers[r][i - 1]) : 0
    const out = spacedPlacement(want, layers[r].map(widthOf))
    layers[r].forEach((g, i) => colOf.set(g, out[i]))
  }
  if (pageMap && forest) return { ...pageMapCells(), fanned: fanned.size > 0 }
  for (let r = 1; r < rows; r++) assign(r, r - 1)
  for (let r = rows - 2; r >= 0; r--) assign(r, r + 1)
  for (let r = 1; r < rows; r++) assign(r, r - 1)

  // A page map's cells, from its page tree alone (#559). Each page sits on a row above its child
  // pages, never moved by a navigation route. A page's child subtrees go side by side in their row
  // order, each in columns of its own, and the page sits over the last of them: that child's edge
  // is straight and the others leave the page's free left side with one bend. Every page's views
  // fan to its right on its own row, wrapping after viewWrap cells. The page trees are packed onto
  // shelves about PAGE_MAP_ASPECT times as wide as tall (in px), one empty column between trees and
  // one empty row between shelves, so a map of many trees does not become one long strip (Austin's
  // ruling on #559, 2026-12-15: "shelves + follow-up"). Pages and views with no page parent and no
  // child, orphans among them, are a block of their own after the trees.
  function pageMapCells(): { col: Map<number, number>; row: Map<number, number> } {
    const rank = new Map<number, number>()
    layers.forEach(l => l.forEach((g, i) => rank.set(g, i)))
    const coreSet = new Set(core)
    const kids = new Map<number, number[]>()
    const roots: number[] = []
    for (const g of core) {
      const p = forest!.parentOf.get(nodes[g].id)
      const v = p === undefined ? undefined : index.get(p)
      if (v !== undefined && coreSet.has(v)) kids.set(v, [...(kids.get(v) ?? []), g])
      else roots.push(g)
    }
    for (const ks of kids.values()) ks.sort((a, b) => rank.get(a)! - rank.get(b)!)
    const wrap = (g: number) => Math.max(1, lineLen(g))
    const linesOf = (g: number) => Math.max(1, Math.ceil((fanOf.get(g)?.length ?? 0) / wrap(g)))
    const col = new Map<number, number>(), row = new Map<number, number>()
    const set = (g: number, x: number, y: number) => {
      col.set(g, x); row.set(g, y)
      fanOf.get(g)?.forEach((v, k) => { col.set(v, x + 1 + (k % wrap(g))); row.set(v, y + Math.floor(k / wrap(g))) })
    }
    type Block = { w: number; h: number; at: number; put: (x: number, y: number) => void }
    const block = (u: number): Block => {
      const sub = (kids.get(u) ?? []).map(block)
      const subW = sub.reduce((a, b) => a + b.w, 0)
      const last = sub[sub.length - 1]
      const at = last ? subW - last.w + last.at : 0
      const lu = linesOf(u)
      return {
        at,
        w: Math.max(subW, at + widthOf(u)),
        h: lu + Math.max(0, ...sub.map(b => b.h)),
        put: (x, y) => {
          set(u, x + at, y)
          let sx = x
          for (const b of sub) { b.put(sx, y + lu); sx += b.w }
        },
      }
    }
    const lone = (g: number) => !kids.has(g) && !fanOf.has(g)
    const trees = roots.filter(g => !lone(g)).sort((a, b) => rank.get(a)! - rank.get(b)!).map(block)
    const singles = roots.filter(lone).sort((a, b) => rank.get(a)! - rank.get(b)!)
    const area = trees.reduce((a, b) => a + (b.w + 1) * (b.h + 1), 0) + singles.length
    const width = Math.max(1, ...trees.map(b => b.w), Math.ceil(Math.sqrt(PAGE_MAP_ASPECT * area * cellRatio)))
    let x = 0, y = 0, shelf = 0
    for (const b of trees) {
      if (x > 0 && x + b.w > width) { y += shelf + 1; x = 0; shelf = 0 }
      b.put(x, y)
      x += b.w + 1; shelf = Math.max(shelf, b.h)
    }
    if (singles.length) {
      if (trees.length) y += shelf + 1
      const per = Math.max(1, Math.min(singles.length, trees.length ? width : Math.ceil(Math.sqrt(PAGE_MAP_ASPECT * singles.length * cellRatio))))
      singles.forEach((g, k) => set(g, k % per, y + Math.floor(k / per)))
    }
    return { col, row }
  }

  // Fan cells: each view sits in the cell(s) right of its page, same row.
  const wrapAt = (g: number) => Math.max(1, lineLen(g))
  for (const [page, views] of fanOf) views.forEach((v, k) => colOf.set(v, colOf.get(page)! + 1 + (k % wrapAt(page))))
  // Row bands: a layer is as many grid rows tall as its longest wrapped fan has lines.
  const lines = layers.map(layer => Math.max(1, ...layer.map(g => Math.ceil((fanOf.get(g)?.length ?? 0) / wrapAt(g)))))
  const bandTop = lines.map((_, r) => lines.slice(0, r).reduce((a, b) => a + b, 0))
  // Normalize to column 0 and compact empty columns.
  const used = [...new Set(colOf.values())].sort((a, b) => a - b)
  const remap = new Map(used.map((c, i) => [c, i]))
  const col = new Map<number, number>()
  const row = new Map<number, number>()
  for (const g of core) { col.set(g, remap.get(colOf.get(g)!)!); row.set(g, bandTop[depth.get(g)!]) }
  for (const [page, views] of fanOf) views.forEach((v, k) => { col.set(v, remap.get(colOf.get(v)!)!); row.set(v, bandTop[depth.get(page)!] + Math.floor(k / wrapAt(page))) })
  return { col, row, fanned: fanned.size > 0 }
}

/**
 * Order each BFS layer: barycenter sweeps (neighbors in the adjacent row, same-row neighbors at
 * half weight so a chain along one row stays together), then a local search over adjacent
 * swaps and single-node insertions that accepts any move lowering the committed crossing
 * count (inter-row edge pairs that invert, plus the cells a same-row edge has to span).
 */
function orderLayers(depth: Map<number, number>, order: number[], rows: number, adj: number[][], sweeps: number, sweepsOnly = false): { layers: number[][]; crossings: number } {
  const layers: number[][] = Array.from({ length: rows }, () => [])
  for (const g of order) layers[depth.get(g)!].push(g) // BFS order keeps siblings together
  const pos = new Int32Array(adj.length)
  const refresh = () => layers.forEach(l => l.forEach((g, i) => (pos[g] = i)))
  refresh()
  const bary = (g: number, otherRow: number): number => {
    const own = depth.get(g)!
    let sum = 0, weight = 0
    for (const v of adj[g]) {
      const d = depth.get(v)!
      if (d === otherRow) { sum += pos[v]; weight += 1 }
      else if (d === own) { sum += 0.5 * pos[v]; weight += 0.5 }
    }
    return weight ? sum / weight : pos[g]
  }
  for (let s = 0; s < sweeps; s++) {
    const down = s % 2 === 0
    const seq = down ? layers.keys() : [...layers.keys()].reverse()
    for (const r of seq) {
      const other = down ? r - 1 : r + 1
      if (other < 0 || other >= rows) continue
      const keyed = layers[r].map(g => ({ g, b: bary(g, other), i: pos[g] }))
      keyed.sort((a, b) => a.b - b.b || a.i - b.i)
      layers[r] = keyed.map(k => k.g)
      refresh()
    }
  }
  // Committed crossings = inversions between each pair of adjacent rows + the cells each same-row
  // edge spans. Reordering row r changes only the terms that involve row r (rowTerms), so the
  // local searches below re-count those, not the whole layering.
  // Which edges join row r to row r+1, and which join two nodes of row r, never changes here (only
  // the order within rows does), so both link lists are built once: each node's neighbors in the
  // row below as a flat list (downFirst/downCount index downTo), same-row pairs per row.
  const downFirst = new Int32Array(adj.length), downCount = new Int32Array(adj.length)
  const downFlat: number[] = [], sameLinks: Int32Array[] = []
  let widestRow = 0
  for (let r = 0; r < rows; r++) {
    widestRow = Math.max(widestRow, layers[r].length)
    const same: number[] = []
    for (const g of layers[r]) {
      downFirst[g] = downFlat.length
      for (const v of adj[g]) {
        const d = depth.get(v)
        if (d === r + 1) downFlat.push(v)
        else if (d === r && v > g) same.push(g, v)
      }
      downCount[g] = downFlat.length - downFirst[g]
    }
    sameLinks.push(Int32Array.from(same))
  }
  const downTo = Int32Array.from(downFlat)
  const bit = new Int32Array(widestRow + 1)
  const pairCrossings = (r: number): number =>
    r < 0 || r + 1 >= rows ? 0 : rowPairCrossings(layers[r], downFirst, downCount, downTo, pos, layers[r + 1].length, bit)
  const sameRowSpan = (r: number): number => {
    const L = sameLinks[r]
    let total = 0
    for (let i = 0; i < L.length; i += 2) total += Math.abs(pos[L[i]] - pos[L[i + 1]]) - 1
    return total
  }
  const rowTerms = (r: number): number => pairCrossings(r - 1) + pairCrossings(r) + sameRowSpan(r)
  const refreshRow = (r: number) => layers[r].forEach((g, i) => (pos[g] = i))
  let current = 0
  for (let r = 0; r < rows; r++) current += pairCrossings(r) + sameRowSpan(r)
  if (sweepsOnly) return { layers, crossings: current }
  // Rows of up to 8 nodes: exact — every permutation against the fixed neighboring rows.
  const EXACT_MAX = 8
  for (let pass = 0; pass < 4; pass++) {
    let improved = false
    for (let r = 0; r < rows; r++) {
      const l = layers[r]
      if (l.length < 2 || l.length > EXACT_MAX) continue
      const original = l.slice()
      let bestPerm = original.slice(), bestScore = current
      const perm = original.slice()
      const c = new Array(perm.length).fill(0)
      let i = 1
      const base = current - rowTerms(r)
      // Heap's algorithm; deterministic enumeration order.
      const evaluate = () => { layers[r] = perm.slice(); refreshRow(r); const sc = base + rowTerms(r); if (sc < bestScore) { bestScore = sc; bestPerm = perm.slice() } }
      evaluate()
      while (i < perm.length) {
        if (c[i] < i) {
          const k = i % 2 === 0 ? 0 : c[i]
          ;[perm[k], perm[i]] = [perm[i], perm[k]]
          evaluate()
          c[i]++; i = 1
        } else { c[i] = 0; i++ }
      }
      layers[r] = bestPerm; refreshRow(r)
      if (bestScore < current) { current = bestScore; improved = true }
    }
    if (!improved) break
  }
  for (let pass = 0; pass < 6; pass++) {
    let improved = false
    for (let r = 0; r < rows; r++) {
      const l = layers[r]
      // Rows over INSERTION_MAX nodes keep their sweep order: the insertion search is quadratic in the
      // row length times a re-count (a hub's 150-node row of neighbours: 3 s). Stage 1/2 rows are
      // at most 18 nodes, so none is affected.
      if (l.length <= EXACT_MAX || l.length > INSERTION_MAX) continue
      for (let i = 0; i < l.length; i++) {
        // Try inserting node i at every other position; keep the first strict improvement. A row
        // whose terms are already 0 cannot improve (every term is a count): skip it (a star's
        // 400 leaves cost 400^2 moves times a 400^2 re-count otherwise).
        const terms = rowTerms(r)
        if (terms === 0) break
        const base = current - terms
        for (let j = 0; j < l.length; j++) {
          if (j === i) continue
          const moved = l.splice(i, 1)[0]
          l.splice(j, 0, moved)
          refreshRow(r)
          const next = base + rowTerms(r)
          if (next < current) { current = next; improved = true; break }
          l.splice(j, 1)
          l.splice(i, 0, moved)
          refreshRow(r)
        }
      }
    }
    if (!improved) break
  }
  return { layers, crossings: current }
}

/**
 * Crossings between two adjacent rows: pairs of edges (u, v), (u', v') with u, u' in the upper row
 * and v, v' in the lower row whose ends strictly invert; edges sharing an end never count. Same
 * count as testing every pair, in O(E log W): walk the upper row left to right and, per node, ask a
 * Fenwick tree over lower-row positions how many earlier edges land strictly right of each of its
 * edges, then add its own edges (after all its queries, so a node's own fan never counts).
 * `upper` is the upper row in order; node g's lower neighbors are downTo[downFirst[g] ..
 * downFirst[g] + downCount[g]); `pos` holds lower-row positions in [0, lowerSize); `bit` is scratch
 * of at least lowerSize + 1 entries. Exported for tests.
 */
export function rowPairCrossings(
  upper: readonly number[], downFirst: Int32Array, downCount: Int32Array, downTo: Int32Array,
  pos: Int32Array, lowerSize: number, bit: Int32Array,
): number {
  bit.fill(0, 0, lowerSize + 1)
  let total = 0, inserted = 0
  for (const g of upper) {
    const from = downFirst[g], to = from + downCount[g]
    if (from === to) continue
    for (let k = from; k < to; k++) {
      let atOrLeft = 0
      for (let x = pos[downTo[k]] + 1; x > 0; x -= x & -x) atOrLeft += bit[x]
      total += inserted - atOrLeft
    }
    for (let k = from; k < to; k++) for (let x = pos[downTo[k]] + 1; x <= lowerSize; x += x & -x) bit[x]++
    inserted += to - from
  }
  return total
}

/**
 * Integer positions for an ordered row, each at least 1 apart, as close as possible (least
 * squares) to the desired positions: pool-adjacent-violators on the shifted values d_i - i, so a
 * group of nodes that all want one column is centered on it instead of pushed to one side.
 */
function spacedPlacement(desired: number[], widths?: number[]): number[] {
  const prefix: number[] = []
  let acc = 0
  for (let i = 0; i < desired.length; i++) { prefix.push(acc); acc += widths ? widths[i] : 1 }
  const blocks: Array<{ start: number; end: number; sum: number }> = []
  for (let i = 0; i < desired.length; i++) {
    blocks.push({ start: i, end: i, sum: desired[i] - prefix[i] })
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2]
      const meanA = a.sum / (a.end - a.start + 1), meanB = b.sum / (b.end - b.start + 1)
      if (meanA <= meanB) break
      blocks.pop(); blocks.pop()
      blocks.push({ start: a.start, end: b.end, sum: a.sum + b.sum })
    }
  }
  const out = new Array<number>(desired.length)
  let prevEnd = -Infinity
  for (const b of blocks) {
    const mean = b.sum / (b.end - b.start + 1)
    for (let i = b.start; i <= b.end; i++) { out[i] = Math.max(Math.round(mean + prefix[i]), prevEnd); prevEnd = out[i] + (widths ? widths[i] : 1) }
  }
  return out
}

