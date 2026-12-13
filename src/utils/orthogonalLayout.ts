import type { LayoutNode, LayoutEdge } from './graphLayout'
import type { Point } from './graph'
import { buildStructuralForest } from './graphHierarchy'
import { routeChannels, type ChannelRouting } from './orthogonalChannelRouter'
import { declareHubBuses, busLeads, BUS_PORT_LIMIT } from './orthogonalBus'
import { sidePorts } from './orthogonalPorts'
import { refineGrid, stressSeed, drawingStats, crossingBar, MAX_BENDS_BAR, WORK_LIMIT } from './orthogonalRefine'

/**
 * Orthogonal layout — phase-1 engine described in
 * heimdall-layout-loop/design-material/orthogonal/algorithm-research.md: place-then-route.
 *
 * Placement (grid). Each connected component is layered: by depth in the structural forest when
 * edges carry `structural: true` (parent = source; `buildStructuralForest` semantics), else by
 * BFS depth from the root whose ordered layering commits to the fewest crossings. Rows are
 * ordered by barycenter sweeps and an exact permutation search (rows of up to 8 nodes), columns
 * assigned by least-squares placement so groups center on their desired column. With
 * `isPageNode`, a page's view children form a fan of cells to its right in the same row
 * (ux-navigation's shape; `viewWrap` wraps a long fan onto extra lines of that row band). Components sit on shelves, isolates in a wrapped block beneath. Every
 * node owns a cell, so zero overlap is a property of the occupancy map; anchors are cell centers
 * at `origin + (col·cw, row·ch)`.
 *
 * Grid refinement (orthogonalRefine.ts). The layering fixes rows by hop distance before any edge is
 * considered, so a hub's leaves land a row below it, side by side, where all but one need a
 * two-bend Z. For a graph the lattice router takes (at most 150 edges), each sparse component (at
 * most 150 nodes, 2 edges per node, no view fans) is also refined: nodes move between cells while a
 * score of the cheapest route each edge could take on the grid (straight, L or Z, crossings between
 * those routes, length, fit to a 1280 x 800 view) drops; once from the layered cells and once from
 * a stress-majorization seed snapped to the grid (HOLA's untangle-then-snap). The three placements
 * are routed by the lattice router and the cleanly routed one with the lowest score of its real
 * routes wins, the layered one on a tie or when no candidate routes cleanly (see the cold placement
 * below for when refinement runs at all). Structural children stay
 * below their parents. Only the cold placement is refined: sketches and pins work as before.
 *
 * Sketches and pins. Node x/y are a sketch when at least 70% of nodes have finite coordinates
 * and they snap to distinct cells: those nodes keep their cells, and nodes without coordinates
 * take the free cell nearest their neighbors' centroid, so a re-run on the engine's own output
 * keeps every cell. A pinned node (`pinned: true`, finite x/y) holds its cell under any start;
 * the origin is chosen so one pin sits exactly on its pin, other pins snap to the nearest cell
 * (the grid cannot honor two arbitrary pins exactly). The held pin is the first by id among the
 * pins that share the most common grid origin. Pins on this engine's own rectilinear output (cold,
 * or as a drag left it, anywhere on the canvas) snap to that grid once and keep their cells, so a
 * drag moves the dragged node and, where a channel needs more room, pushes cells away from the
 * held pin (#588). A pin whose cell is taken goes to the free cell nearest it. Routes are always
 * recomputed from the cells (no incremental routing yet).
 *
 * Routing (lattice). The cell pitch leaves a channel of `lanes` routing lanes between
 * neighboring rows and columns, `laneSpacing` apart and `clearance` + half a spacing away from
 * any node box. Each node side exposes port slots on its own lines. Edges are routed one at a
 * time (structural first, then relational, navigation routes last, longest first within each)
 * by A* over the lattice, cost `length + bendPenalty·bends + crossingPenalty·crossings`; a
 * lattice segment already used by another route, or entering another node's clearance box, is
 * unavailable, so routes never share a segment and never pass through a node (hard
 * requirements, not penalties). With `busTreeEdges`, a parent's structural edges to children in
 * the row below may share one trunk; the shared edges are reported in `groups` so a scorer can
 * exempt them. Each route is a polyline from the source box boundary to the target box boundary,
 * index-aligned with `edges`.
 *
 * Deterministic throughout: nodes in id order, edges in a fixed order, A* ties by vertex index.
 */
export interface OrthogonalLayoutEdge extends LayoutEdge {
  /** Parent → child containment: shapes the layering and (with busTreeEdges) may share a trunk. */
  structural?: boolean
  /** A user-flow route: routed after every other edge, with a higher crossing penalty. */
  navigationRoute?: boolean
}

export interface OrthogonalLayoutOptions {
  /** Node-to-route clearance in px (default 10). */
  clearance?: number
  /** Distance between parallel routes in one channel (default 16) and lanes per channel (default 4). */
  laneSpacing?: number
  lanes?: number
  /** Extra cost per bend (default: one cell pitch) and per crossing (default: three pitches). */
  bendPenalty?: number
  crossingPenalty?: number
  /** Empty cells kept between side-by-side components (default 1). */
  componentGap?: number
  /** Barycenter ordering sweeps (default 6). */
  orderingSweeps?: number
  /** ux-navigation hook: pages form the tree, a page's non-page structural children fan to its right. */
  isPageNode?: (id: string) => boolean
  /**
   * A page's view fan wraps after this many cells: the rest continue on extra lines of the page's row
   * band, under the same columns. Default 0 (no wrap, one line however long the fan).
   */
  viewWrap?: number
  /** Let a parent's structural edges to the row below share one trunk (reported in `groups`). Default false. */
  busTreeEdges?: boolean
  /** 'auto' (sketch when the positions qualify, else cold), 'cold' (ignore positions except pins), 'sketch' (force). */
  scope?: 'auto' | 'cold' | 'sketch'
  /** Grid refinement of the cold placement (orthogonalRefine.ts); default true. Off with busTreeEdges. */
  refine?: boolean
  /**
   * Declare a bus group for a hub's crowded node side (orthogonalBus.ts): the edges of one direction
   * meeting a side beyond `BUS_PORT_LIMIT` share one trunk and one port, reported in `groups`. Default true.
   */
  hubBuses?: boolean
  /**
   * Lay out every node side's edge ends by one rule, inbound and outbound together (orthogonalPorts.ts):
   * one spacing scale, an order that avoids crossings near the side, a bus band kept as one unit. Lattice
   * router only. Default true.
   */
  sidePorts?: boolean
}

export interface OrthogonalLayoutStats {
  components: number
  rows: number
  cols: number
  /** Edges no router could fit in its capacity: a direct L (lattice), or a route over capacity around the nodes (channel, #563); 0 is the goal. */
  fallbackRoutes: number
  droppedEdges: number
  sketch: boolean
  pinnedNodes: number
  /** Edges that share a bus trunk (busTreeEdges, hubBuses). */
  busEdges: number
  /** Which router drew the edges: 'lattice' (exact, small graphs) or 'channel' (see orthogonalLayout). */
  router: 'lattice' | 'channel'
  /**
   * The grid anchored input (pins, or a sketch) was read on (#588): 'lattice' (the base lattice, at
   * any offset), 'cold' (the cold layout's rectilinear grid), 'own' (the lines the pins themselves sit
   * on: a drag's output) or 'uniform' (no grid: snapped at a uniform pitch). Absent for a cold layout.
   */
  anchorGrid?: 'lattice' | 'cold' | 'own' | 'uniform'
  /** The pin kept at its given position (to half a pixel), the grid drawn around it (#588). Absent with no pins. */
  heldPin?: string
}

export interface OrthogonalLayoutResult {
  positions: Map<string, Point>
  /** One polyline per input edge (same index), source box boundary to target box boundary. */
  routes: Point[][]
  /** Bus group per edge index (undefined when the edge shares nothing): tree buses (busTreeEdges) and hub buses (hubBuses). */
  groups: Array<number | undefined>
  /** The base cell pitch: the largest node plus clearance and `lanes` lanes. The lattice router's grid is uniform at it. */
  cell: { w: number; h: number }
  /**
   * The grid every anchor sits on: the x of each column and the y of each row, first to last,
   * ascending (#444). Uniform at `cell` when the lattice router drew the edges; rectilinear when the
   * channel router did, each column and row as wide as its own nodes and busiest channel need.
   */
  grid: { x: number[]; y: number[] }
  origin: Point
  stats: OrthogonalLayoutStats
}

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

// Port lines for the channel router: every 8 px along a side (vision item 8's minimum spacing), so a
// 138 x 30 card offers 17 + 17 + 3 + 3 ports. The lattice router keeps its 16 px / 3-a-side lines.
const PORT_PITCH = 8
// The lattice router routes graphs up to this many edges (see the routing section of orthogonalLayout).
const EXACT_ROUTE_MAX_EDGES = 150
/**
 * Which drawing a graph the lattice could not route in full keeps: the one with fewer unrouted edges, and on a tie
 * the lattice's, unless fewer of the channel's are direct Ls (`channelFailed`; the rest are overflow routes, which go
 * around the nodes). Every lattice fallback is a direct L.
 */
export function keepLattice(latticeFallbacks: number, channelUnrouted: number, channelFailed: number): boolean {
  return latticeFallbacks < channelUnrouted || (latticeFallbacks === channelUnrouted && channelFailed >= latticeFallbacks)
}
// Bus rounds on the channel router (#563): the crowded sides, then the nodes whose edges still fail.
const CHANNEL_BUS_ROUNDS = 3
// Placement + routing rounds for pinned or sketched input whose pitch widens (see the routing section).
const MAX_SNAP_ROUNDS = 8

const DIRS = [
  { dx: 1, dy: 0 }, // 0 right
  { dx: 0, dy: 1 }, // 1 down
  { dx: -1, dy: 0 }, // 2 left
  { dx: 0, dy: -1 }, // 3 up
]

function runOrthogonalLayout(
  nodes: readonly LayoutNode[],
  edges: readonly OrthogonalLayoutEdge[],
  options: OrthogonalLayoutOptions,
): OrthogonalLayoutResult {
  const clearance = options.clearance ?? 10
  const laneSpacing = options.laneSpacing ?? 16
  const lanes = Math.max(1, Math.floor(options.lanes ?? 4))
  const componentGap = Math.max(0, Math.floor(options.componentGap ?? 1))
  const sweeps = options.orderingSweeps ?? 6
  const viewWrap = Math.max(0, Math.floor(options.viewWrap ?? 0))

  // ─── normalize ─────────────────────────────────────────────────────────────
  const sorted = [...nodes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const n = sorted.length
  const index = new Map<string, number>()
  sorted.forEach((nd, i) => index.set(nd.id, i))
  const adj: number[][] = sorted.map(() => [])
  const edgeEnds: Array<[number, number] | null> = []
  const seenPair = new Set<string>()
  let dropped = 0
  edges.forEach(e => {
    const a = index.get(e.source), b = index.get(e.target)
    if (a === undefined || b === undefined || a === b) { edgeEnds.push(null); dropped++; return }
    edgeEnds.push([a, b])
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seenPair.has(key)) return
    seenPair.add(key)
    adj[a].push(b); adj[b].push(a)
  })
  for (const l of adj) l.sort((a, b) => a - b)

  const maxW = n ? Math.max(...sorted.map(nd => nd.width)) : 0
  const maxH = n ? Math.max(...sorted.map(nd => nd.height)) : 0
  const laneSpan = lanes * laneSpacing
  const cw = maxW + 2 * clearance + laneSpan
  const ch = maxH + 2 * clearance + laneSpan

  // Structural skeleton (only when the caller flags edges), page/view partition.
  const hasStructural = edges.some(e => e.structural)
  const forest = hasStructural
    ? buildStructuralForest(sorted.map(nd => nd.id), edges.filter(e => e.structural).map(e => ({ source: e.source, target: e.target, structural: true })))
    : null
  const isPage = options.isPageNode
  const pageOf = (i: number) => (isPage ? safeBool(isPage, sorted[i].id) : true)

  // ─── placement + routing ───────────────────────────────────────────────────
  const col = new Int32Array(n), row = new Int32Array(n)
  const pinned = sorted.map(nd => Boolean(nd.pinned) && Number.isFinite(nd.x) && Number.isFinite(nd.y))
  const positioned = sorted.map(nd => Number.isFinite(nd.x) && Number.isFinite(nd.y))
  const firstPin = pinned.findIndex(Boolean)
  const scope = options.scope ?? 'auto'
  const positionedCount = positioned.filter(Boolean).length
  const edgeClass = edges.map(e => (e.navigationRoute ? 2 : e.structural ? 0 : 1))
  // The class an edge's port slot belongs to (#554): tree, fan (a page's structural edge to a view),
  // relational, route. A node side's slots are reserved across all four, so a bus never mixes them.
  const slotClass = edges.map((e, i) => {
    if (e.navigationRoute) return 3
    if (!e.structural) return 2
    const ends = edgeEnds[i]
    return ends && pageOf(ends[0]) && !pageOf(ends[1]) ? 1 : 0
  })
  const bendPenalty = options.bendPenalty ?? Math.max(cw, ch)
  const crossingPenalty = options.crossingPenalty ?? 3 * Math.max(cw, ch)
  const routable = edgeEnds.filter(Boolean).length

  // The pitch input positions are snapped at. Normally the base pitch; when the positioned nodes
  // already sit on a coarser uniform grid (this engine's own output after the channel router
  // widened it), that grid's pitch, so a re-run on the output keeps every cell and the drawing
  // does not grow each time (vision item 16, hard requirement 3).
  // Only for a sketch (most nodes positioned, the rule below): a few user pins say nothing about a
  // grid, and reading their spacing as one blows the pitch up.
  const sketchLike = scope !== 'cold' && n > 0 && positionedCount >= 2 && positionedCount >= 0.7 * n
  const posOf = (k: 'x' | 'y') => sorted.filter((_, i) => positioned[i]).map(nd => nd[k])
  const inferredW = Math.max(cw, (sketchLike ? uniformPitch(posOf('x')) : null) ?? 0)
  const inferredH = Math.max(ch, (sketchLike ? uniformPitch(posOf('y')) : null) ?? 0)
  // Round 0 snaps at the base pitch whenever the lattice router may take the graph (it only routes
  // at the base pitch, as on main); the inferred grid is used when it cannot.
  const latticeFirst = routable <= EXACT_ROUTE_MAX_EDGES && (inferredW > cw || inferredH > ch)
  let sx: Axis = uniformAxis(latticeFirst ? cw : inferredW)
  let sy: Axis = uniformAxis(latticeFirst ? ch : inferredH)

  type Cold = { col: Int32Array; row: Int32Array; components: number; isolates: number; kind: Placement['kind']; routed: { points: Point[][]; fallbacks: number } | null }
  let cold = null as Cold | null
  // Read through a call: TypeScript does not see the closure below assign it.
  const coldNow = (): Cold | null => cold
  // Input edges per node pair (parallel and bidirectional edges), for the refinement's weights.
  const pairCount = new Map<string, number>()
  for (const e of edgeEnds) if (e) { const k = e[0] < e[1] ? `${e[0]}|${e[1]}` : `${e[1]}|${e[0]}`; pairCount.set(k, (pairCount.get(k) ?? 0) + 1) }
  // Refinement is for graphs the lattice router takes (it is how the candidates are compared).
  const refine = options.refine !== false && !options.busTreeEdges && routable <= EXACT_ROUTE_MAX_EDGES
  placementWork = 0
  placementKind = 'layered'
  let components = 0, isolates = 0, sketch = false
  let groups: Array<number | undefined> = edges.map(() => undefined)
  // The cold placement (positions ignored but pins), computed once on first use.
  const coldPlacement = () => {
    if (cold) return cold
    const st = placeComponents(n, adj, componentGap, sweeps, forest, index, pageOf, sorted, viewWrap, refine ? { cw, ch, pairCount } : null)
    // The layered placement is routed first (lattice router, base pitch, unpinned). Refinement
    // exists to fix a drawing that breaks one of the vision's bars (items 2-3, drawingStats): a
    // layered drawing that breaks none is kept as it is, and so is one the lattice cannot route
    // cleanly (a hub over the lattice's port capacity: every candidate falls back there too).
    // Otherwise the refined candidates, cheapest proxy score first, are routed the same way. A
    // candidate with a fallback is out; of the rest the one breaking fewest bars wins, then the
    // lowest drawingScore, provided it is no worse than the layered drawing on max bends and
    // crossings; the layered placement on a tie.
    // The layered drawing is routed in full (fallbacks included): when it is kept, the routing
    // below reuses it, so a graph the lattice cannot route pays for one lattice attempt, as before.
    const routeTrial = (p: Placement, stopOnFallback: boolean) => {
      const center = sorted.map((_, i) => ({ x: p.col[i] * cw, y: p.row[i] * ch }))
      return routeAll(sorted, center, edgeEnds, p.col, p.row, cw, ch, { x: 0, y: 0 }, edgeClass, edges.map(() => undefined), { clearance, laneSpacing, lanes, bendPenalty, crossingPenalty, stopOnFallback, capBends: true })
    }
    const layered = st.placements[0]
    let pick: { p: Placement; routed: { points: Point[][]; fallbacks: number } | null; score: number; over: number } = { p: layered, routed: null, score: Infinity, over: Infinity }
    if (st.refineVariants) {
      const lr0 = routeTrial(layered, false)
      pick.routed = lr0
      if (lr0.fallbacks === 0) {
        const s0 = drawingStats(lr0.points, edgeEnds, layered.col, layered.row, cw, ch)
        pick = { p: layered, routed: lr0, score: s0.score, over: s0.barsBroken }
        if (s0.barsBroken > 0) {
          for (const p of st.refineVariants()) {
            const lr = routeTrial(p, true)
            if (lr.fallbacks > 0) continue
            const s = drawingStats(lr.points, edgeEnds, p.col, p.row, cw, ch)
            if (s.maxBends > s0.maxBends && s0.maxBends <= MAX_BENDS_BAR) continue
            if (s.crossings > s0.crossings && s0.crossings <= crossingBar(s0.drawn)) continue
            if (s.barsBroken < pick.over || (s.barsBroken === pick.over && s.score < pick.score - 1e-9)) pick = { p, routed: lr, score: s.score, over: s.barsBroken }
            // Cheapest proxy first: the first candidate that breaks no bar is taken (review of prototype 2:
            // each further trial is a full lattice routing, and the later ones rarely win).
            if (pick.over === 0 && pick.p !== layered) break
          }
        }
      }
    }
    cold = { col: pick.p.col, row: pick.p.row, components: st.components, isolates: st.isolates, kind: pick.p.kind, routed: pick.routed }
    return cold
  }
  // Bus groups: a parent's structural edges to children in the row directly below.
  const treeBusGroups = (_c: Int32Array, r: Int32Array): Array<number | undefined> => {
    const out: Array<number | undefined> = edges.map(() => undefined)
    if (!options.busTreeEdges) return out
    const byParent = new Map<number, number[]>()
    edges.forEach((e, i) => {
      const ends = edgeEnds[i]
      if (!ends || !e.structural) return
      const [a, b] = ends
      // With viewWrap a layer's band may be several rows tall, so the row below is the parent's
      // nearest page child's row (a wrapped view on the next line is not a child of the next layer).
      if (viewWrap > 0 ? pageOf(b) && r[b] > r[a] : r[b] === r[a] + 1) byParent.set(a, [...(byParent.get(a) ?? []), i])
    })
    if (viewWrap > 0) {
      for (const [a, members] of byParent) {
        const top = Math.min(...members.map(i => r[edgeEnds[i]![1]]))
        byParent.set(a, members.filter(i => r[edgeEnds[i]![1]] === top))
      }
    }
    let g = 0
    for (const [, members] of [...byParent.entries()].sort((x, y) => x[0] - y[0])) {
      if (members.length < 2) continue
      for (const i of members) out[i] = g
      g++
    }
    return out
  }
  // Route order: structural edges, then relational, then navigation routes; longest first within
  // a class (Manhattan distance at the base pitch), ties by edge index. Bus members route together.
  const routeOrder = (c: Int32Array, r: Int32Array, g: Array<number | undefined>): number[] =>
    edgeEnds.map((e, i) => ({ i, cls: edgeClass[i], d: e ? Math.abs(c[e[0]] - c[e[1]]) * cw + Math.abs(r[e[0]] - r[e[1]]) * ch : -1 }))
      .filter(x => x.d >= 0)
      .sort((a, b) => a.cls - b.cls || (g[a.i] ?? -1) - (g[b.i] ?? -1) || b.d - a.d || a.i - b.i)
      .map(x => x.i)
  const channelRoute = (c: Int32Array, r: Int32Array, g: Array<number | undefined>, order: number[], hubOf?: ReadonlyMap<number, number>, overflow = false): ChannelRouting => routeChannels({
    col: c, row: r, hw: sorted.map(nd => nd.width / 2), hh: sorted.map(nd => nd.height / 2),
    edgeEnds, order, edgeClass, groups: g, hubOf, overflow, refine: false, maxW, maxH, clearance, laneSpacing, lanes,
    portX: portOffsets(maxW / 2, PORT_PITCH, Infinity), portY: portOffsets(maxH / 2, PORT_PITCH, Infinity),
    bendPenalty, crossingPenalty,
  })
  // How much each cell's place on the snap axis counts: a cell holding anchored nodes 1 each, the
  // held pin's (which sits exactly on its pin) far more, any other a token amount (it follows).
  const weights = (m: number, cells: number[], heavy: number) => {
    const w = new Array<number>(m).fill(1e-3)
    for (const k of cells) w[k] += 1
    if (heavy >= 0) w[heavy] += 1e6
    return w
  }
  // The rectilinear grid a channel routing draws on (#444): each column as wide as its widest node
  // (or farthest used port line) plus clearance, each channel as wide as its own tracks, and no
  // narrower than the snap axes put them when the input is anchored (pins or a sketch).
  const rectGrid = (routing: ChannelRouting, c: Int32Array, r: Int32Array, snapX: Axis | null, snapY: Axis | null, anchors: number[] = [], heavy = -1) => {
    const m = routing.channelTracksV.length - 1, q = routing.channelTracksH.length - 1
    const halfX = Array.from(routing.lineReachX), halfY = Array.from(routing.lineReachY)
    for (let i = 0; i < n; i++) {
      const k = c[i] - routing.minCol, j = r[i] - routing.minRow
      halfX[k] = Math.max(halfX[k], sorted[i].width / 2); halfY[j] = Math.max(halfY[j], sorted[i].height / 2)
    }
    const chanX = Array.from(routing.channelTracksV, t => Math.max(lanes, t) * laneSpacing)
    const chanY = Array.from(routing.channelTracksH, t => Math.max(lanes, t) * laneSpacing)
    return {
      minCol: routing.minCol, minRow: routing.minRow,
      x: gridAxis(routing.minCol, halfX.slice(0, m).map(h => h + clearance), chanX, snapX, weights(m, anchors.map(i => c[i] - routing.minCol), heavy >= 0 ? c[heavy] - routing.minCol : -1), heavy >= 0 ? c[heavy] - routing.minCol : -1),
      y: gridAxis(routing.minRow, halfY.slice(0, q).map(h => h + clearance), chanY, snapY, weights(q, anchors.map(i => r[i] - routing.minRow), heavy >= 0 ? r[heavy] - routing.minRow : -1), heavy >= 0 ? r[heavy] - routing.minRow : -1),
    }
  }
  // The channel routing of cells (c, r) with tree buses g, routed in `order`. Hub buses (#563): when
  // a node side has more edge ends than ports, the ends that find no port are left without a route.
  // As on the lattice, a side crowded with ends of one direction (orthogonalBus.ts) becomes one bus,
  // its members sharing one port on the hub and the tracks beside it, and the graph is routed again;
  // then, while edges still fail, their end nodes bus every side with two or more ends of one
  // direction and class. A round is kept when it leaves fewer edges unrouted. What the capacity
  // still cannot hold is routed over it (overflow), around every node, rather than drawn as a direct
  // L through them. A routing with every edge routed is the first one, unchanged. Only the routing
  // kept has its lines refined: the trials need only which routes fail and the sides they meet.
  // The rounds infer each end's side from a drawing and route again, at the cost of up to five
  // routings; a port step that assigns sides before routing (#587) replaces them, keeping the
  // router's hub buses and overflow routes.
  const unrouted = (rt: ChannelRouting) => rt.failed.length + rt.overflow.length
  // The last routing, by its cells, groups and order: pinned input routes the cold layout's cells
  // twice (coldGrid, then the layout on that grid), and the second is the first's result.
  type ChannelRun = { routing: ChannelRouting; groups: Array<number | undefined> | null; hubOf: ReadonlyMap<number, number> | null }
  let lastChannel: { c: Int32Array; r: Int32Array; g: Array<number | undefined>; order: number[]; run: ChannelRun } | null = null
  const sameList = (a: ArrayLike<unknown>, b: ArrayLike<unknown>) => {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
    return true
  }
  const channelRouting = (c: Int32Array, r: Int32Array, g: Array<number | undefined>, order: number[]): ChannelRun => {
    const last = lastChannel
    if (last && sameList(last.c, c) && sameList(last.r, r) && sameList(last.g, g) && sameList(last.order, order)) return last.run
    const run = channelRoutingOf(c, r, g, order)
    lastChannel = { c: c.slice(), r: r.slice(), g: g.slice(), order: order.slice(), run }
    return run
  }
  const channelRoutingOf = (c: Int32Array, r: Int32Array, g: Array<number | undefined>, order: number[]): ChannelRun => {
    let routing = channelRoute(c, r, g, order)
    let best = { groups: g, order, hubOf: undefined as ReadonlyMap<number, number> | undefined }
    if (options.hubBuses !== false && unrouted(routing) > 0) {
      // Which side each end meets: the first routing drawn on its own grid (failed edges as direct Ls).
      const grid = rectGrid(routing, c, r, null, null)
      const boxes = sorted.map((nd, i) => ({ x: grid.x.at[c[i] - grid.minCol], y: grid.y.at[r[i] - grid.minRow], hw: nd.width / 2, hh: nd.height / 2 }))
      const points = routing.geometry(grid.x.tile, grid.y.tile)
      for (const ei of routing.failed) { const [s0, t0] = edgeEnds[ei]!; points[ei] = fallbackRoute(boxes[s0], boxes[t0]) }
      const starved = new Set<number>()
      for (let busRound = 0; busRound < CHANNEL_BUS_ROUNDS && unrouted(routing) > 0; busRound++) {
        const hubs = declareHubBuses(points, edgeEnds, boxes, g, v => (starved.has(v) ? 1 : BUS_PORT_LIMIT), slotClass)
        if (hubs) {
          const o = routeOrder(c, r, hubs.groups)
          const again = channelRoute(c, r, hubs.groups, o, hubs.hubOf)
          if (unrouted(again) < unrouted(routing)) { routing = again; best = { groups: hubs.groups, order: o, hubOf: hubs.hubOf } }
        }
        const known = starved.size
        for (const ei of routing.failed) for (const v of edgeEnds[ei]!) starved.add(v)
        if (starved.size === known) break
      }
    }
    if (routing.failed.length > 0) routing = channelRoute(c, r, best.groups, best.order, best.hubOf, true)
    routing.refine()
    return { routing, groups: best.hubOf ? best.groups : null, hubOf: best.hubOf ?? null }
  }
  // The grid the cold placement draws on when the channel router takes it, as snap axes: input that
  // sits on it (this engine's own output, re-run as a sketch or pinned) keeps every cell.
  let coldAxes: { x: Axis; y: Axis; tracksV: number; tracksH: number } | null = null
  const coldGrid = () => {
    if (coldAxes) return coldAxes
    const cp = coldPlacement()
    const g = treeBusGroups(cp.col, cp.row)
    const { routing } = channelRouting(cp.col, cp.row, g, routeOrder(cp.col, cp.row, g))
    const grid = rectGrid(routing, cp.col, cp.row, null, null)
    coldAxes = { x: tableAxis(grid.minCol, grid.x.at, cw), y: tableAxis(grid.minRow, grid.y.at, ch), tracksV: routing.tracksV, tracksH: routing.tracksH }
    return coldAxes
  }
  // The offset from their nearest lines (to a pixel) that the most of the given nodes share, and the
  // first of them by id at it: input moved as a whole (an offset or panned drawing) is still on the
  // grid, at that offset; a dragged node is off it.
  // The offset, per axis, at which the most of the given nodes sit on the axis's lines (within 0.5 px):
  // each node's offset from its nearest line, and, on a rectilinear axis, the lowest two node positions
  // set on each of its lines, so a shift of the whole by more than half a gap is read too (a node's
  // nearest line is then not its own). The first candidate wins a tie: the first node's own offset.
  const onLine = (a: Axis, v: number) => Math.abs(a.pos(a.index(v)) - v) <= 0.5
  const axisOffset = (a: Axis, vals: readonly number[]): number => {
    const cands = vals.map(v => v - a.pos(a.index(v)))
    if (a.lines) for (const v of [...new Set(vals)].sort((p, q) => p - q).slice(0, 2)) for (const l of a.lines) cands.push(v - l)
    const seen = new Set<number>()
    let best = 0, most = -1
    for (const o of cands) {
      const k = Math.round(o)
      if (seen.has(k)) continue
      seen.add(k)
      const c = vals.filter(v => onLine(a, v - o)).length
      if (c > most) { most = c; best = o }
    }
    return best
  }
  const commonOffset = (ax: Axis, ay: Axis, idx: readonly number[]): { i: number; o: Point } | null => {
    if (!idx.length) return null
    const o = { x: axisOffset(ax, idx.map(i => sorted[i].x)), y: axisOffset(ay, idx.map(i => sorted[i].y)) }
    const i = idx.find(k => onLine(ax, sorted[k].x - o.x) && onLine(ay, sorted[k].y - o.y))
    return i === undefined ? null : { i, o }
  }
  // At least 90% of the given nodes sit on the axes' lines (within 0.5 px) at their common offset, as
  // uniformPitch: a dragged node or two off the grid does not hide it, nor does a shift of the whole.
  const onAxes = (g: { x: Axis; y: Axis }, idx: readonly number[]) => {
    const c = commonOffset(g.x, g.y, idx)
    if (!c) return false
    return idx.filter(i => onLine(g.x, sorted[i].x - c.o.x) && onLine(g.y, sorted[i].y - c.o.y)).length >= 0.9 * idx.length
  }
  // The input's own grid: the lines its anchored nodes sit on. A layout re-pinned at a drag's output
  // sits on the grid that drag drew, not the cold one (#588). A node alone in both its row and its
  // column (a node just dropped; rarely, a node of the drawing itself) draws no line: it snaps to the
  // nearest cell of the grid the others sit on, which a line of its own would push them off. Of two
  // lines closer than a drawn grid ever puts two nodes (the narrowest node, the clearance each side
  // and a channel of `lanes` lanes), the one fewer nodes sit on gives way.
  const ownGrid = (idx: readonly number[]): { x: Axis; y: Axis } => {
    const key = (v: number) => Math.round(v * 2) / 2
    const count = (k: 'x' | 'y') => { const m = new Map<number, number>(); for (const i of idx) m.set(key(sorted[i][k]), (m.get(key(sorted[i][k])) ?? 0) + 1); return m }
    const cx = count('x'), cy = count('y')
    const alone = idx.filter(i => cx.get(key(sorted[i].x)) === 1 && cy.get(key(sorted[i].y)) === 1)
    const lined = alone.length <= 0.1 * idx.length ? idx.filter(i => !alone.includes(i)) : idx
    const axis = (k: 'x' | 'y', size: 'width' | 'height', base: number): Axis => {
      const on = new Map<number, number>()
      for (const i of lined) on.set(key(sorted[i][k]), (on.get(key(sorted[i][k])) ?? 0) + 1)
      const minGap = Math.min(...idx.map(i => sorted[i][size])) + 2 * clearance + lanes * laneSpacing
      const kept: number[] = []
      for (const v of [...on.keys()].sort((a, b) => on.get(b)! - on.get(a)! || a - b)) if (kept.every(u => Math.abs(u - v) >= minGap - 0.5)) kept.push(v)
      return tableAxis(0, kept.sort((a, b) => a - b), base)
    }
    return { x: axis('x', 'width', cw), y: axis('y', 'height', ch) }
  }
  // The uniform grid at pitch (pw, ph), on the router's cells (a sketch or pins it does not fit).
  const uniformGrid = (routing: ChannelRouting, pw: number, ph: number) => {
    const m = routing.channelTracksV.length - 1, q = routing.channelTracksH.length - 1
    const axis = (lo: number, k: number, p: number) => {
      const at = Array.from({ length: k }, (_, j) => (lo + j) * p)
      const tile = Array.from({ length: 2 * k + 1 }, (_, t) => (lo + (t - 1) / 2) * p)
      return { at, tile }
    }
    return { minCol: routing.minCol, minRow: routing.minRow, x: axis(routing.minCol, m, pw), y: axis(routing.minRow, q, ph) }
  }
  // The grid the anchored input (pins, else a sketch's positioned nodes) sits on, decided once (#588).
  // Input on the base lattice, at any offset (a lattice drawing held at a pin, or moved as a whole), is
  // left to the lattice router. If the lattice cannot route it and it sits on the cold layout's grid
  // too (a channel-routed drawing whose gaps all came out at the base pitch: a star's row of leaves),
  // it is drawn on that grid, as the cold layout drew it (coldFits); otherwise pins it cannot route
  // after a drag are drawn on the lattice's lines (latticeInput). Input on no grid
  // (a sketch on a uniform grid of its own too) snaps at its uniform pitch, as before. Input on the
  // cold layout's rectilinear grid, or pins on nearly every node on their own (this engine's output
  // as a drag left it), snap to that grid and are drawn on it in one round, the lattice not tried:
  // the cells they snap to are the cells they keep. Distinct positions only: a stack of nodes at one
  // point is on no grid.
  let rectSnap = false
  const anchors = [...Array(n).keys()].filter(i => (firstPin >= 0 ? pinned[i] : sketchLike && positioned[i]))
  const uniformSketch = firstPin < 0 && uniformPitch(posOf('x')) !== null && uniformPitch(posOf('y')) !== null
  const gridded = anchors.length >= 2 && routable > 0 && !uniformSketch && new Set(anchors.map(i => `${sorted[i].x},${sorted[i].y}`)).size >= 0.9 * anchors.length
  const onLattice = gridded && routable <= EXACT_ROUTE_MAX_EDGES && onAxes({ x: uniformAxis(cw), y: uniformAxis(ch) }, anchors)
  // Pins on the base lattice (the lattice router's own output, re-run): if a drag leaves a cell set
  // the lattice cannot route, the channel router draws them on the rectilinear grid at the lattice's
  // lines, holding their cells, instead of widening a uniform pitch under every node (#588 review).
  const latticeInput = onLattice && firstPin >= 0
  let anchorGrid: OrthogonalLayoutStats['anchorGrid'] = anchors.length ? (onLattice ? 'lattice' : 'uniform') : undefined
  if (gridded && !onLattice) {
    // The cold grid first: it has the empty cells a dropped node may take, and its channels. The own
    // grid, which has neither, only for pins the cold grid does not fit (a drag's output).
    const cg = coldGrid()
    const g = onAxes(cg, anchors) || firstPin < 0 || anchors.length < 0.9 * n ? cg : ownGrid(anchors)
    if (onAxes(g, anchors)) { sx = g.x; sy = g.y; rectSnap = true; anchorGrid = g === cg ? 'cold' : 'own' }
  }
  type Routed = { pitch: { w: number; h: number }; origin: Point; positions: Map<string, Point>; points: Point[][]; fallbacks: number; router: 'lattice' | 'channel'; groups?: Array<number | undefined> | null; hubOf?: ReadonlyMap<number, number> | null; lines?: { x: number[]; y: number[] } }
  let result: Routed | null = null
  // The held pin (#588): it sits exactly on its pin and the grid is drawn around it. It is the pin
  // whose grid origin the most pins share, the first by id among them: a drag moves one pin off the
  // grid every other pin sits on, so the others hold and the dragged one snaps to its nearest cell.
  // Holding the first pin by id instead re-anchored the grid on that pin when it was the one dragged,
  // and every other node slid by the drag's offset from the grid.
  const pinIdx = [...Array(n).keys()].filter(i => pinned[i])
  // Of the pins at that offset, one that shares its cell with another of them (a node dropped exactly
  // onto another's place) is not held: the held pin's cell is never contested by a pin on the grid,
  // so it keeps it (#588 review). A pin dropped off the grid onto its cell gives way (pinOrder).
  // The held pin and the snap's origin, the offset it sits at (its own offset from its nearest line
  // when no pins share one).
  const heldPin = (ax: Axis, ay: Axis): { i: number; o: Point } => {
    const own = (i: number) => ({ i, o: { x: sorted[i].x - ax.pos(ax.index(sorted[i].x)), y: sorted[i].y - ay.pos(ay.index(sorted[i].y)) } })
    if (firstPin < 0) return { i: -1, o: { x: 0, y: 0 } }
    const c = commonOffset(ax, ay, pinIdx)
    if (!c) return own(firstPin)
    const at = pinIdx.filter(i => onLine(ax, sorted[i].x - c.o.x) && onLine(ay, sorted[i].y - c.o.y))
    const cellOf = (i: number) => `${ax.index(sorted[i].x - c.o.x)},${ay.index(sorted[i].y - c.o.y)}`
    const cells = new Map<string, number>()
    for (const i of at) cells.set(cellOf(i), (cells.get(cellOf(i)) ?? 0) + 1)
    return { i: at.find(i => cells.get(cellOf(i)) === 1) ?? c.i, o: c.o }
  }
  let held = firstPin
  // Snap rounds. Anchored input on a rectilinear grid (decided above) is drawn on the cells it snaps
  // to there, in one round (#588). Anchored input on no grid, on a channel-routed layout whose pitch
  // widened past the snap pitch, is snapped again at the wider pitch, so pins land on their nearest
  // cell of the grid they are drawn on (the held pin exactly), not on a cell of a narrower grid
  // scaled up.
  // The lattice drawing of input on the lattice and on the cold grid (round 0), kept to compare with
  // the channel drawing on the cold grid (round 1) by the cold layout's own rule.
  let latticeTried: Routed | null = null
  for (let round = 0; round < MAX_SNAP_ROUNDS; round++) {
    // Origin: the held pin sits exactly on its pin; otherwise (0, 0).
    const h = heldPin(sx, sy)
    held = h.i
    const origin: Point = h.o
    const snap = (i: number): [number, number] => [sx.index(sorted[i].x - origin.x), sy.index(sorted[i].y - origin.y)]
    // How far cell (c, r) is from where node i is pinned: a contested pin takes the free cell nearest it.
    const pinDist = (i: number, c: number, r: number) => Math.hypot(sx.pos(c) + origin.x - sorted[i].x, sy.pos(r) + origin.y - sorted[i].y)
    sketch = scope === 'sketch'
    if (scope === 'auto' && n > 0 && positionedCount >= 2 && positionedCount >= 0.7 * n) {
      const cells = new Set<string>()
      let distinct = true
      for (let i = 0; i < n && distinct; i++) if (positioned[i]) { const k = snap(i).join(','); if (cells.has(k)) distinct = false; cells.add(k) }
      sketch = distinct
    }
    // 1 for a node off the grid at the origin (more than 0.5 px from its nearest cell): a dropped node.
    const offGrid = (i: number) => (Math.abs(sx.pos(sx.index(sorted[i].x - origin.x)) + origin.x - sorted[i].x) > 0.5 || Math.abs(sy.pos(sy.index(sorted[i].y - origin.y)) + origin.y - sorted[i].y) > 0.5 ? 1 : 0)
    if (sketch) {
      ;({ components, isolates } = placeSketch(n, adj, sorted, positioned, pinned, snap, col, row, pinDist, offGrid))
    } else {
      // Cold placement does not depend on the pitch: computed once, pins re-applied each round.
      const cp = coldPlacement()
      col.set(cp.col); row.set(cp.row)
      components = cp.components; isolates = cp.isolates
      // Pins override cold placement: move each pinned node to its own cell, evicting whatever the
      // layering put there to the nearest free cell (deterministic, in id order).
      const occupied = new Map<string, number>()
      const pinnedPlaced = new Set<number>()
      for (let i = 0; i < n; i++) occupied.set(`${col[i]},${row[i]}`, i)
      // Pins whose cell no other pin wants claim it first; contested ones then take theirs or the
      // nearest free cell, so a displaced pin never takes an uncontested pin's cell. Of a contested
      // cell's pins, one that sits on the grid (at the offset most pins share: the held pin, or a pin
      // the drag did not move) keeps it, and the one dropped there off the grid gives way (#588):
      // in id order alone, dropping the first node by id onto the held pin's cell moved the held
      // pin, and the whole drawing with it.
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

    // The nodes the input anchors to their snapped cell: a sketch's positioned nodes, and pins that
    // got the cell they snap to (a contested pin may have had to take a neighbouring one).
    const anchorsHere = [...Array(n).keys()].filter(i => (sketch ? positioned[i] : pinned[i]) && (() => { const [c, r] = snap(i); return col[i] === c && row[i] === r })())

    groups = treeBusGroups(col, row)
    const order = routeOrder(col, row, groups)

    // Two routers. Up to EXACT_ROUTE_MAX_EDGES edges, on the base pitch, the lattice router: edges
    // one at a time by A* over exact lane and port lines, each seeing every route before it, so it
    // trades bends against real crossings. It has `lanes` lanes per channel and no more, so on a
    // larger or denser graph it runs out, searches the whole lattice before giving up, and draws a
    // direct L through whatever is in the way. When it leaves any edge on such a fallback, and above
    // the bound, the channel router (orthogonalChannelRouter.ts) routes the graph, widening the pitch
    // to the tracks its busiest channel needs; the result with fewer fallbacks is kept (fallbacks are
    // what break the hard checks; crossings are a quality bar). On a tie the lattice's, unless the
    // channel draws fewer of its fallbacks as direct Ls: its overflow routes go around the nodes.
    let lattice: Routed | null = null
    if (routable <= EXACT_ROUTE_MAX_EDGES && sx.pitch === cw && sy.pitch === ch) {
      const positions = new Map<string, Point>()
      const center: Point[] = sorted.map((nd, i) => {
        const p = { x: origin.x + col[i] * cw, y: origin.y + row[i] * ch }
        positions.set(nd.id, p)
        return p
      })
      // The cold candidate's own routing (unpinned, base pitch, origin 0) is this one: reuse it.
      const coldRouted = coldNow()?.routed
      const reuse = !sketch && firstPin < 0 && round === 0 && coldRouted && !options.busTreeEdges ? coldRouted : null
      const routerOptions = { clearance, laneSpacing, lanes, bendPenalty, crossingPenalty, capBends: refine }
      let lr = reuse ?? routeAll(sorted, center, edgeEnds, col, row, cw, ch, origin, edgeClass, groups, routerOptions)
      // Hub buses: a node side with more edge ends than it keeps separate ports (orthogonalBus.ts) is
      // routed again with those edges declared one group, ending on one shared port. Kept only when
      // the lattice still routes every edge and the drawing is no worse; a drawing no side of which crowds is not routed again.
      let hubGroups: Array<number | undefined> | null = null
      let hubOf: ReadonlyMap<number, number> | null = null
      if (options.hubBuses !== false && lr.fallbacks === 0) {
        const boxes = sorted.map((nd, i) => ({ x: center[i].x, y: center[i].y, hw: nd.width / 2, hh: nd.height / 2 }))
        const hubs = declareHubBuses(lr.points, edgeEnds, boxes, groups, undefined, slotClass)
        if (hubs) {
          const again = routeAll(sorted, center, edgeEnds, col, row, cw, ch, origin, edgeClass, hubs.groups, { ...routerOptions, hubOf: hubs.hubOf })
          // ... and only when it draws no worse: a trunk that adds crossings (or breaks a bar the
          // first routing met) trades a crowded port for a tangled drawing, so that drawing stays.
          if (again.fallbacks === 0) {
            const before = drawingStats(lr.points, edgeEnds, col, row, cw, ch)
            const after = drawingStats(again.points, edgeEnds, col, row, cw, ch)
            if (after.crossings <= before.crossings && after.barsBroken <= before.barsBroken) { lr = again; hubGroups = hubs.groups; hubOf = hubs.hubOf }
          }
        }
      }
      lattice = { pitch: { w: cw, h: ch }, origin, positions, points: lr.points, fallbacks: lr.fallbacks, router: 'lattice' as const, groups: hubGroups, hubOf }
    }
    if (lattice && lattice.fallbacks === 0) { result = lattice; break }
    if (lattice && onLattice && round === 0) {
      const cg = coldGrid()
      if (onAxes(cg, anchors)) { latticeTried = lattice; sx = cg.x; sy = cg.y; rectSnap = true; anchorGrid = 'cold'; continue }
    }
    // The grid (#444). A cold layout, and anchored input (pins, a sketch) that sits on the cold
    // layout's own grid (this engine's output, re-run), draw on a rectilinear grid: each column and
    // row sized to its own nodes and channels, anchored cells kept as near their snapped places as
    // that allows. Other anchored input (a sketch of its own, pins set anywhere) keeps the uniform
    // grid it snapped to, widened to the busiest channel, as before: pins hold best on even spacing.
    const anchored = firstPin >= 0 || sketch
    const rect = !anchored || rectSnap || latticeInput
    const { routing, groups: channelGroups, hubOf: channelHubOf } = channelRouting(col, row, groups, order)
    const pw = Math.max(sx.pitch ?? cw, maxW + 2 * clearance + Math.max(lanes, routing.tracksV) * laneSpacing)
    const ph = Math.max(sy.pitch ?? ch, maxH + 2 * clearance + Math.max(lanes, routing.tracksH) * laneSpacing)
    const grid = rect
      ? rectGrid(routing, col, row, anchored ? sx : null, anchored ? sy : null, anchorsHere, held)
      : uniformGrid(routing, pw, ph)
    const ax = (i: number) => grid.x.at[col[i] - grid.minCol], ay = (i: number) => grid.y.at[row[i] - grid.minRow]
    // The held pin sits exactly on its pin.
    const o2: Point = held >= 0 ? { x: sorted[held].x - ax(held), y: sorted[held].y - ay(held) } : { x: 0, y: 0 }
    const positions = new Map<string, Point>()
    const boxes: Box[] = sorted.map((nd, i) => {
      const p = { x: o2.x + ax(i), y: o2.y + ay(i) }
      positions.set(nd.id, p)
      return { x: p.x, y: p.y, hw: nd.width / 2, hh: nd.height / 2 }
    })
    const points = routing.geometry(grid.x.tile.map(v => v + o2.x), grid.y.tile.map(v => v + o2.y)).map(mergeCollinear)
    // An edge with no route at all (no path even over capacity) gets a direct L; counted in stats.
    for (const ei of routing.failed) { const [s0, t0] = edgeEnds[ei]!; points[ei] = fallbackRoute(boxes[s0], boxes[t0]) }
    // Dropped edges (self-loops, unknown endpoints) get a degenerate but finite two-point route.
    edgeEnds.forEach((e, i) => { if (!e) points[i] = [{ x: 0, y: 0 }, { x: 0, y: 0 }] })
    const lines = { x: grid.x.at.map(v => v + o2.x), y: grid.y.at.map(v => v + o2.y) }
    const channel: Routed = { pitch: { w: cw, h: ch }, origin: o2, positions, points, fallbacks: unrouted(routing), router: 'channel', lines, groups: channelGroups, hubOf: channelHubOf }
    const lat = lattice ?? latticeTried
    result = lat && keepLattice(lat.fallbacks, channel.fallbacks, routing.failed.length) ? lat : channel
    if (result.router === 'lattice' || !anchored || round === MAX_SNAP_ROUNDS - 1) break
    // Rectilinear (anchored input on the cold grid or its own): drawn. The cells it snapped to are
    // the cells it keeps, and the grid holds them: the held pin's cell exactly, and another only
    // pushed away from it where a gap needs more room (gridAxis). Snapping the pins again on the grid
    // just drawn moved them to other cells whenever a channel changed width (a drag adds or drops
    // tracks), and the next round's routing changed the widths again: the rounds never settled and a
    // one-node drag moved 160 of 192 pins on the DR spec graph (#588).
    if (rect) break
    if (latticeFirst && round === 0) {
      // The lattice could not route it at the base pitch: it snaps at its own uniform pitch.
      sx = uniformAxis(inferredW); sy = uniformAxis(inferredH)
      continue
    }
    const snapW = sx.pitch ?? cw, snapH = sy.pitch ?? ch
    if (round === 0 && !sketch && coldNow()) {
      // Pins off every grid: snapped at the uniform pitch the cold layout's busiest channel needs.
      const free = coldGrid()
      const fw = Math.max(snapW, maxW + 2 * clearance + Math.max(lanes, free.tracksV) * laneSpacing)
      const fh = Math.max(snapH, maxH + 2 * clearance + Math.max(lanes, free.tracksH) * laneSpacing)
      if (fw === snapW && fh === snapH && pw <= snapW && ph <= snapH) break
      sx = uniformAxis(fw); sy = uniformAxis(fh)
      continue
    }
    // Uniform: snapped again at the wider pitch until it fits. The snap pitch only grows, and from
    // the third round on geometrically (a quarter a round), so the rounds converge.
    if (pw <= snapW && ph <= snapH) break
    const grow = round >= 2 ? 1.25 : 1
    sx = uniformAxis(Math.max(snapW, Math.ceil(pw * grow))); sy = uniformAxis(Math.max(snapH, Math.ceil(ph * grow)))
  }
  result = result!
  const { positions } = result
  let { points } = result
  // A channel routing's hub buses (#563) share a trunk: the drawing reports them so the overlap is
  // read as one bus. Lattice buses below.
  if (result.router === 'channel' && result.groups) groups = result.groups
  if (result.router === 'lattice') {
    const boxes = sorted.map(nd => { const p = positions.get(nd.id)!; return { x: p.x, y: p.y, hw: nd.width / 2, hh: nd.height / 2 } })
    // Hub buses belong to the drawing that has them; a lattice bus draws as leads.
    if (result.groups) {
      groups = result.groups
      // Each hub bus draws as packed side-by-side leads, each ending on the hub, not one collapsed trunk (#546).
      if (result.hubOf) points = busLeads(points, groups, result.hubOf, boxes, edgeEnds)
    }
    // Every node side's ends laid out by one rule, inbound and outbound together (#550).
    if (options.sidePorts !== false) points = sidePorts(points, edgeEnds, boxes, groups, { clearance })
  }
  const routes = { points, fallbacks: result.fallbacks }
  // The grid lines every anchor sits on: the lattice's uniform pitch, or the channel router's rectilinear grid.
  let grid = result.lines
  if (!grid) {
    const span = (v: Int32Array, p: number, o: number) => {
      if (!n) return []
      const lo = Math.min(...Array.from(v)), hi = Math.max(...Array.from(v))
      return Array.from({ length: hi - lo + 1 }, (_, k) => o + (lo + k) * p)
    }
    grid = { x: span(col, result.pitch.w, result.origin.x), y: span(row, result.pitch.h, result.origin.y) }
  }

  const cols = n ? Math.max(...Array.from(col)) - Math.min(...Array.from(col)) + 1 : 0
  const rows = n ? Math.max(...Array.from(row)) - Math.min(...Array.from(row)) + 1 : 0
  placementKind = sketch ? 'sketch' : (coldNow()?.kind ?? 'layered')
  return {
    positions,
    routes: routes.points,
    groups,
    cell: result.pitch,
    grid,
    origin: result.origin,
    stats: {
      components: components + (isolates ? 1 : 0), rows, cols,
      fallbackRoutes: routes.fallbacks, droppedEdges: dropped,
      sketch, pinnedNodes: pinned.filter(Boolean).length, busEdges: groups.filter(g => g !== undefined).length, router: result.router,
      ...(anchorGrid && (firstPin >= 0 || sketch) ? { anchorGrid } : {}), ...(held >= 0 ? { heldPin: sorted[held].id } : {}),
    },
  }
}

/**
 * The orthogonal layout as a class, so a caller can specialise it by subclassing. The engine keeps the
 * semantics (a page is an anchor that takes a grid cell and forms the layered tree, its non-page
 * structural children fan to its right; structural edges are the tree; navigation routes route last);
 * a subclass supplies what counts as which, and the numbers:
 *
 * ```ts
 * class NavMapLayout extends OrthogonalLayout<NavMapNode, NavMapEdge> {
 *   protected defaultOptions() { return { viewWrap: 4, busTreeEdges: false } }
 *   protected isPageNode(n: NavMapNode) { return n.kind === 'page' }
 *   protected isStructural(e: NavMapEdge) { return e.kind === 'contains' }
 *   protected isNavigationRoute(e: NavMapEdge) { return e.kind === 'route' }
 * }
 * ```
 *
 * Every default below is what `orthogonalLayout()` always did, which is a thin wrapper over this class.
 * Nodes and edges carry whatever else the subclass needs; the engine reads only `LayoutNode` and
 * `LayoutEdge` fields. `layout()` is pure and deterministic: the instance holds no state between calls.
 */
export class OrthogonalLayout<N extends LayoutNode = LayoutNode, E extends OrthogonalLayoutEdge = OrthogonalLayoutEdge> {
  /** The options this instance was built with (they win over `defaultOptions()`). */
  readonly options: OrthogonalLayoutOptions

  constructor(options: OrthogonalLayoutOptions = {}) {
    this.options = options
  }

  /** A subclass's own numbers and switches (`viewWrap`, `lanes`, `scope`, ...); constructor options override them. */
  protected defaultOptions(): OrthogonalLayoutOptions {
    return {}
  }

  /** Whether `node` is a page: an anchor in the layered tree, whose non-page structural children fan to its right. Default: the `isPageNode` option by id, else every node. */
  protected isPageNode(node: N): boolean {
    const fromOptions = this.resolveOptions().isPageNode
    return fromOptions ? fromOptions(node.id) : true
  }

  /** Whether `edge` is a parent -> child tree edge (shapes the layering; may share a trunk with `busTreeEdges`). Default: `edge.structural`. */
  protected isStructural(edge: E): boolean {
    return Boolean(edge.structural)
  }

  /** Whether `edge` is a user-flow route (routed last, with a higher crossing penalty). Default: `edge.navigationRoute`. */
  protected isNavigationRoute(edge: E): boolean {
    return Boolean(edge.navigationRoute)
  }

  /** The options in force: `defaultOptions()` under the constructor's. */
  resolveOptions(): OrthogonalLayoutOptions {
    return { ...this.defaultOptions(), ...this.options }
  }

  /** Places and routes the graph. Routes come back index-aligned with `edges`. */
  layout(nodes: readonly N[], edges: readonly E[]): OrthogonalLayoutResult {
    const byId = new Map<string, N>()
    for (const nd of nodes) byId.set(nd.id, nd)
    const classified = edges.map(e => ({
      source: e.source,
      target: e.target,
      structural: this.isStructural(e),
      navigationRoute: this.isNavigationRoute(e),
    }))
    const options = this.resolveOptions()
    const isPageNode = (id: string) => { const nd = byId.get(id); return nd ? this.isPageNode(nd) : true }
    return runOrthogonalLayout(nodes, classified, { ...options, isPageNode })
  }
}

/** Lays out a graph with the default `OrthogonalLayout`; the same as `new OrthogonalLayout(options).layout(nodes, edges)`. */
export function orthogonalLayout(
  nodes: readonly LayoutNode[],
  edges: readonly OrthogonalLayoutEdge[],
  options: OrthogonalLayoutOptions = {},
): OrthogonalLayoutResult {
  return new OrthogonalLayout(options).layout(nodes, edges)
}

/**
 * The pitch of a uniform grid at least 90% of the values sit on (within 0.5 px), or null. Candidate
 * pitches are the 8 smallest gaps between neighbouring distinct values; a dragged node or two off the
 * grid does not hide it.
 */
function uniformPitch(values: number[]): number | null {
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

/** One axis of a snap grid: cell index i sits at pos(i); index(v) is the cell nearest v. `pitch` when uniform. */
interface Axis { pos(i: number): number; index(v: number): number; pitch?: number; lines?: readonly number[] }

function uniformAxis(p: number): Axis {
  return { pitch: p, pos: i => i * p, index: v => Math.round(v / p) }
}

/** A rectilinear axis: cells lo .. lo + at.length - 1 at `at` (ascending), `base` apart beyond them. */
function tableAxis(lo: number, at: readonly number[], base: number): Axis {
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
 * `snap`'s origin, or from 0) and every tile's coordinate (`tile`: cells at odd tiles, channel
 * middles at even ones).
 */
function gridAxis(lo: number, half: number[], chan: number[], snap: Axis | null, weight?: number[], hold = -1): { at: number[]; tile: number[] } {
  const m = half.length
  // Cumulative minimum offsets: cell k is at least D[k] past cell 0.
  const D = new Array<number>(m).fill(0)
  for (let k = 1; k < m; k++) D[k] = D[k - 1] + half[k - 1] + chan[k] + half[k]
  let at: number[]
  if (!snap) at = D.slice()
  else if (hold >= 0 && hold < m) {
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
  if (m === 0) { tile[0] = 0; return { at, tile } }
  // Whole pixels, keeping every minimum gap (the pooled means are fractional).
  for (let k = 0; k < m; k++) at[k] = k === 0 ? Math.round(at[0]) : Math.max(Math.round(at[k]), Math.ceil(at[k - 1] + D[k] - D[k - 1] - 1e-9))
  tile[0] = at[0] - half[0] - chan[0] / 2
  for (let k = 0; k < m; k++) {
    tile[2 * k + 1] = at[k]
    if (k + 1 < m) tile[2 * k + 2] = (at[k] + half[k] + at[k + 1] - half[k + 1]) / 2
  }
  tile[2 * m] = at[m - 1] + half[m - 1] + chan[m] / 2
  return { at, tile }
}

/** Port-line offsets from a cell centre: 0, then +-step, +-2step ... up to `max` each side, 3 px inside `half`. */
function portOffsets(half: number, step: number, max: number): number[] {
  const out = [0]
  for (let k = 1; k <= max && k * step <= half - 3; k++) { out.push(-k * step); out.push(k * step) }
  return out.sort((a, b) => a - b)
}

function safeBool(fn: (id: string) => boolean, id: string): boolean {
  try { return Boolean(fn(id)) } catch { return true }
}

/** Nearest free cell to (c, r) by Manhattan distance, ties broken by `dist` (a contested pin: the cell nearest where it is pinned, #588), then column, then row. */
function nearestFreeCell(c: number, r: number, occupied: Map<string, number>, dist?: (c: number, r: number) => number): [number, number] {
  for (let d = 1; d < 10000; d++) {
    const cands: Array<[number, number]> = []
    for (let dc = -d; dc <= d; dc++) { const dr = d - Math.abs(dc); cands.push([c + dc, r + dr]); if (dr !== 0) cands.push([c + dc, r - dr]) }
    cands.sort((a, b) => (dist ? dist(a[0], a[1]) - dist(b[0], b[1]) : 0) || a[0] - b[0] || a[1] - b[1])
    for (const [cc, rr] of cands) if (!occupied.has(`${cc},${rr}`)) return [cc, rr]
  }
  return [c, r]
}

/** Sketch placement: positioned nodes keep their snapped cells; new nodes take the free cell nearest their neighbors. */
function placeSketch(
  n: number, adj: number[][], nodes: readonly LayoutNode[], positioned: boolean[], pinned: boolean[],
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
    void nodes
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

// ─── placement ─────────────────────────────────────────────────────────────
// ─── placement ────────────────────────────────────────────────────────────────

type Forest = ReturnType<typeof buildStructuralForest>
/** A cold placement candidate: every node's cell. */
interface Placement { col: Int32Array; row: Int32Array; kind: 'layered' | 'refined' | 'stress' }

function placeComponents(
  n: number, adj: number[][], gap: number, sweeps: number,
  forest: Forest | null, index: Map<string, number>, pageOf: (i: number) => boolean, nodes: readonly LayoutNode[],
  viewWrap: number, refine: { cw: number; ch: number; pairCount: Map<string, number> } | null,
): { placements: Placement[]; refineVariants: (() => Placement[]) | null; components: number; isolates: number } {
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
    const local = layoutComponent(m, adj, sweeps, forest, index, pageOf, nodes, viewWrap)
    layered.push(local)
    let ok = false
    if (refine && !local.fanned && m.length <= REFINE_MAX_NODES) {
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
  if (refine && refinable.some(Boolean)) refineVariants = () => {
    const budget = { left: REFINE_BUDGET }
    const kinds = 1 + STRESS_OCCUPANCIES.length
    const variant: Array<Array<Local | null>> = Array.from({ length: kinds }, () => [])
    const proxy = new Float64Array(kinds)
    let todo = refinable.filter(Boolean).length
    connected.forEach((m, k) => {
      if (!refinable[k]) { for (let j = 0; j < kinds; j++) variant[j].push(null); return }
      const share = budget.left / todo--
      const r = refineComponent(m, adj, layered[k], forest, index, nodes, refine.cw, refine.ch, refine.pairCount, budget, share)
      for (let j = 0; j < kinds; j++) { variant[j].push(r.variants[j]); proxy[j] += r.variants[j]?.score ?? r.base }
    })
    placementWork = REFINE_BUDGET - budget.left
    const same = (a: Placement, b: Placement) => a.col.every((c, i) => c === b.col[i]) && a.row.every((r, i) => r === b.row[i])
    const out: Array<{ p: Placement; score: number }> = []
    for (let j = 0; j < kinds; j++) {
      if (!variant[j].some(Boolean)) continue
      const p = pack(variant[j].map((v, k) => v ?? layered[k]), j === 0 ? 'refined' : 'stress')
      if (!placements.some(q => same(p, q)) && !out.some(q => same(p, q.p))) out.push({ p, score: proxy[j] })
    }
    return out.sort((x, y) => x.score - y.score).map(x => x.p)
  }
  return { placements, refineVariants, components: connected.length, isolates: isolates.length }
}

let placementWork = 0
let placementKind: Placement['kind'] | 'sketch' = 'layered'
/** Proxy work the last orthogonalLayout call's refinement spent (orthogonalRefine.ts); for tests and profiling. @internal */
export function lastPlacementWork(): number { return placementWork }
/** Which cold placement the last orthogonalLayout call kept ('sketch' for a sketch); for tests and profiling. @internal */
export function lastPlacement(): Placement['kind'] | 'sketch' { return placementKind }

/**
 * The refined variants of one component's cells (orthogonalRefine.ts): the refinement started from
 * the layered cells, and from each stress seed, out of a shared work budget (`share` of it at most
 * for this component). A variant whose proxy score does not beat the layered cells' is null.
 * Structural children stay below their parents.
 */
function refineComponent(
  m: number[], adj: number[][], local: { col: Map<number, number>; row: Map<number, number> },
  forest: Forest | null, index: Map<string, number>, nodes: readonly LayoutNode[], cw: number, ch: number,
  pairCount: Map<string, number>, budget: { left: number }, share: number,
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
  const toMaps = (col: Int32Array, row: Int32Array) => ({ col: new Map(m.map((g, k) => [g, col[k]])), row: new Map(m.map((g, k) => [g, row[k]])) })
  const fresh = () => ({ n: m.length, edges, weight, width: m.map(g => nodes[g].width), height: m.map(g => nodes[g].height), col: Int32Array.from(m.map(g => local.col.get(g)!)), row: Int32Array.from(m.map(g => local.row.get(g)!)), structural, cw, ch })
  // The layered cells' own proxy score (no moves): a variant that does not beat it is not routed.
  const base = refineGrid(fresh(), 0).score
  // Successive halving: every start (the layered cells, each stress seed) gets an eighth of the
  // share, then the one with the best proxy score continues with what is left of it.
  const starts: Array<ReturnType<typeof fresh> | null> = [fresh()]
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

function layoutComponent(
  members: number[], adj: number[][], sweeps: number,
  forest: Forest | null, index: Map<string, number>, pageOf: (i: number) => boolean, nodes: readonly LayoutNode[],
  viewWrap = 0,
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
  for (let r = 1; r < rows; r++) assign(r, r - 1)
  for (let r = rows - 2; r >= 0; r--) assign(r, r + 1)
  for (let r = 1; r < rows; r++) assign(r, r - 1)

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

// ─── routing ──────────────────────────────────────────────────────────────────

interface RouterOptions { clearance: number; laneSpacing: number; lanes: number; bendPenalty: number; crossingPenalty: number; stopOnFallback?: boolean; capBends?: boolean; hubOf?: ReadonlyMap<number, number> }

interface Box { x: number; y: number; hw: number; hh: number }

function routeAll(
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
): { points: Point[][]; fallbacks: number } {
  const n = nodes.length
  const points: Point[][] = edgeEnds.map(() => [])
  if (n === 0) return { points, fallbacks: 0 }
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
  const portY = portOffsets(maxHH, Math.max(8, Math.round(o.laneSpacing / 2)), 3)

  const xsSet = new Set<number>(), ysSet = new Set<number>()
  for (let c = minCol - 1; c <= maxCol; c++) for (const off of laneOffsets) xsSet.add(origin.x + c * cw + cw / 2 + off)
  for (let r = minRow - 1; r <= maxRow; r++) for (const off of laneOffsets) ysSet.add(origin.y + r * ch + ch / 2 + off)
  for (let c = minCol; c <= maxCol; c++) for (const off of portX) xsSet.add(origin.x + c * cw + off)
  for (let r = minRow; r <= maxRow; r++) for (const off of portY) ysSet.add(origin.y + r * ch + off)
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
  const gScore = new Float64Array(W * H * 4)
  const cameFrom = new Int32Array(W * H * 4)
  const seenGen = new Uint32Array(W * H * 4), closedGen = new Uint32Array(W * H * 4)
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

  const busSlot = new Map<number, Slot>()
  const routeOne = (ei: number): Commit | null => {
    const [s, t] = edgeEnds[ei]!
    const g = groups[ei]
    const shared = g !== undefined ? busSlot.get(g) : undefined
    const hub = hubEnd(ei)
    const sSlots = shared && hub === s ? [shared] : slotsOf[s].filter(sl => !sl.used)
    const tSlots = shared && hub === t ? [shared] : slotsOf[t].filter(sl => !sl.used)
    const declared = g !== undefined && o.hubOf?.has(g) === true
    const myToken = tokenOf(ei)
    const crossingPenalty = edgeClass[ei] === 2 ? 2 * o.crossingPenalty : o.crossingPenalty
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
      const v = Math.floor(state / 4), dir = state % 4
      const tslot = targetByVertex.get(v)
      // Arriving at a target stub vertex heading toward the box (the stub direction is the side's inward normal).
      if (tslot && dir === ((tslot.side + 2) % 4)) { goal = state; break }
      const ix = v % W, iy = Math.floor(v / W)
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (dir + 2) % 4) continue // no U-turns
        const nix = ix + DIRS[nd].dx, niy = iy + DIRS[nd].dy
        if (nix < 0 || niy < 0 || nix >= W || niy >= H) continue
        const segKey = nd === 0 ? vid(ix, iy) : nd === 2 ? vid(nix, iy) : nd === 1 ? vid(ix, iy) : vid(ix, niy)
        const horizontal = nd === 0 || nd === 2
        const used = horizontal ? hUsed[segKey] : vUsed[segKey]
        if ((horizontal ? hBlocked[segKey] : vBlocked[segKey]) || (used >= 0 && used !== myToken)) continue
        const straight = nd === dir
        let cost = horizontal ? Math.abs(xs[nix] - xs[ix]) : Math.abs(ys[niy] - ys[iy])
        // A declared bus is one trunk: following a segment its group already draws is cheap, so the
        // members merge into it instead of running beside it on a lane of their own.
        if (declared && used === myToken) cost *= 0.25
        if (!straight) cost += o.bendPenalty * bendScale
        // Passing straight through a vertex that another route crosses perpendicularly.
        if (straight && (horizontal ? throughV[v] : throughH[v])) cost += crossingPenalty
        // Turning on a vertex with through-traffic makes a T-junction; cheap but not free.
        if (!straight && (throughV[v] || throughH[v])) cost += o.bendPenalty / 2
        const nv = vid(nix, niy)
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
    const c = routeOne(ei)
    if (!c) {
      fallbacks++
      // A trial that is abandoned on its first fallback (a refined placement) needs no more routes.
      if (o.stopOnFallback) return { points, fallbacks }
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
    if (!o.capBends || !c || groups[ei] !== undefined || pathOf(c).length - 2 <= 4) continue
    applyUsage(ei, c, -1)
    bendScale = 4
    const alt = routeOne(ei)
    bendScale = 1
    if (alt && pathOf(alt).length - 2 <= 4) { commits[ei] = alt; applyUsage(ei, alt, 1) }
    else applyUsage(ei, c, 1)
  }
  commits.forEach((c, ei) => { if (c) points[ei] = pathOf(c) })

  // Dropped edges (self-loops, unknown endpoints) get a degenerate but finite two-point route.
  edgeEnds.forEach((e, i) => { if (!e) points[i] = [{ x: 0, y: 0 }, { x: 0, y: 0 }] })
  return { points, fallbacks }
}

function fallbackRoute(a: Box, b: Box): Point[] {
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

function mergeCollinear(pts: Point[]): Point[] {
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
