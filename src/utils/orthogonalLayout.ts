import type { LayoutNode, LayoutEdge } from './graphLayout'
import type { Point } from './graph'
import { buildStructuralForest } from './graphHierarchy'
import { routeChannels, type ChannelRouting } from './orthogonalChannelRouter'
import { busLeads } from './orthogonalBus'
import { planPorts, portLineStep, type PortPlan } from './orthogonalPorts'
import { refineGrid, stressSeed, drawingStats, crossingBar, MAX_BENDS_BAR, WORK_LIMIT } from './orthogonalRefine'
import { AnchorSnap, gridAxis, packedChannels, placeSketch, tableAxis, uniformAxis, uniformPitch, type AnchorGridKind, type Axis } from './orthogonalSnap'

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
 * (ux-navigation's shape; `viewWrap` wraps a long fan onto extra lines of that row band). A page
 * map (pages told apart from their views) is placed by its page tree alone (#559): within a tree
 * each page's row is its depth, so navigation routes never decide position, and each page sits over
 * its last child page, its other children to its left one bend away. The trees are packed onto
 * shelves, and pages with no parent or child go in a block after them. Components sit on shelves,
 * isolates in a wrapped block beneath. Every
 * node owns a cell, so zero overlap is a property of the occupancy map; anchors are cell centers
 * at `origin + (col·cw, row·ch)`.
 *
 * Grid refinement (orthogonalRefine.ts). The layering fixes rows by hop distance before any edge is
 * considered, so a hub's leaves land a row below it, side by side, where all but one need a
 * two-bend Z. For a graph the lattice router takes (at most 150 edges), each sparse component (at
 * most 150 nodes, 2 edges per node; a page map's views included, which may then leave their page's
 * row for a cell beside or below it, #559) is also refined: nodes move between cells while a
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
  /** A user-flow route: routed after every other edge, at the same crossing price (#559). */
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
   * Declare bus groups for a full node, reported in `groups`. Default true. On either router the port plan
   * buses a side only when its node cannot hold its ends: one port per side, direction and class
   * (orthogonalPorts.ts, #587). A side holding ends the router could not reach from their own ports is bused
   * too, and the drawing planned and routed again (#590). With false nothing is bused: a full node's ends
   * stack on its lines (`stats.stackedEnds`).
   */
  hubBuses?: boolean
  /**
   * @deprecated No effect since #587: every lattice drawing's ports come from one port step before routing
   * (`planPorts`, orthogonalPorts.ts), which replaced the #550 post-pass this switched off.
   */
  sidePorts?: boolean
  /**
   * The grid the previous run of this layout drew: its result's `grid`, passed back when every node is
   * pinned at that run's output (#606), or positioned there in a sketch (#633). Anchors all on its lines are
   * read on it, so a line a drag emptied and a node a drag left alone keep their cells and no node moves. Read
   * only when every node is pinned or (with no pins) positioned, a node
   * is off the base lattice's lines (#627), and each sits on the grid's lines; otherwise ignored (a drag, a cold
   * layout, a grid with an empty or unsorted axis). Pass it only with the same nodes at the same sizes as
   * the run that drew it: after a resize its lines are another cell's, and the run reads them anyway.
   * GraphCanvas passes it back on exactly those terms. It belongs to one run: `orthogonalLayout()` reads
   * it here, and `OrthogonalLayout.layout` takes it as its third argument; one given to the
   * `OrthogonalLayout` constructor (or `defaultOptions()`) is ignored, so a kept engine can't carry a
   * stale grid into a later run.
   */
  drawnGrid?: OrthogonalLayoutResult['grid']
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
  /**
   * Lattice edges that could not be routed from their planned ports and were routed from any free port
   * instead (#587): the port rule's exceptions. 0 is the goal; the channel router does not report it.
   */
  portExceptions?: number
  /**
   * Edge ends the port plan put on a line another end of their side already holds, because the node was
   * too full for them even after turning ends round its corners and busing (#625; `PortPlan.stacked`,
   * orthogonalPorts.ts). Either router: both route from the plan (#587). 0 is the goal.
   */
  stackedEnds: number
  /** Which router drew the edges: 'lattice' (exact, small graphs) or 'channel' (see orthogonalLayout). */
  router: 'lattice' | 'channel'
  /**
   * The grid anchored input (pins, or a sketch) was read on (#588): 'lattice' (the base lattice, at
   * any offset), 'cold' (the cold layout's rectilinear grid), 'own' (the lines the pins themselves sit
   * on: a drag's output), 'drawn' (the previous run's grid, `drawnGrid`: a still re-run, #606) or
   * 'uniform' (no grid: snapped at a uniform pitch). Absent for a cold layout.
   */
  anchorGrid?: AnchorGridKind
  /**
   * Which run was kept when the layout read the pins twice (#597 review): one pin sat off the cold
   * grid on one axis only and the cold read moved another pin, so the pins' own lines were tried too.
   * 'cold' or 'own': the run kept (the one that moved fewer pins). Absent when the layout ran once.
   */
  anchorRetry?: 'cold' | 'own'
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
/** A drawing's bends: the most on one edge, and the total over the edges it routes. */
export type DrawingBends = { max: number; total: number }
/**
 * Whether a cold lattice drawing that routed every edge, but some from a free port instead of their planned ones to
 * get under the bend bar (offPlan) or some still over it, gives way to the channel drawing of the same graph (#621): only when the
 * channel leaves nothing unrouted, has fewer max bends and no more bends in all (so no more per edge: both route
 * the same edges). Austin's narrow rule (2026-12-15): preferring the channel on any such tie raised bends per edge
 * on 4 of the 7 fixtures it changed.
 */
export function keepChannel(lattice: DrawingBends, channel: DrawingBends, channelUnrouted: number): boolean {
  return channelUnrouted === 0 && channel.max < lattice.max && channel.total <= lattice.total
}
// The bend bar: the lattice router reroutes an edge with more bends than this (capBends), from any free port if it must.
const BEND_BAR = 4
// Placement + routing rounds for pinned or sketched input whose pitch widens (see the routing section).
const MAX_SNAP_ROUNDS = 8

const DIRS = [
  { dx: 1, dy: 0 }, // 0 right
  { dx: 0, dy: 1 }, // 1 down
  { dx: -1, dy: 0 }, // 2 left
  { dx: 0, dy: -1 }, // 3 up
]

/** Whether the engine holds `nd` where it is: `pinned` with a finite position. */
const isPinned = (nd: LayoutNode) => Boolean(nd.pinned) && Number.isFinite(nd.x) && Number.isFinite(nd.y)

/**
 * Lays out the graph, reading anchored input twice when one read cannot tell (#597 review). One pin off
 * the cold grid on one axis only is either a node dropped onto a line or a pin a drag's gap pushed
 * along it: the cold grid suits the first, the pins' own lines the second. When the cold read moves
 * another pin, the own grid is tried too, and the run that moves fewer pins wins (ties: cold).
 */
function layoutAnchored(
  nodes: readonly LayoutNode[],
  edges: readonly OrthogonalLayoutEdge[],
  options: OrthogonalLayoutOptions,
): OrthogonalLayoutResult {
  // Both reads take the same nodes, edges and options: the cold placement and its grid are made once.
  const share: ColdShare = {}
  const cold = runOrthogonalLayout(nodes, edges, options, undefined, share)
  if (cold.offPin === undefined) return cold.result
  const offPin = cold.offPin
  const moved = (r: OrthogonalLayoutResult) => nodes.filter(nd => {
    const p = r.positions.get(nd.id)
    return nd.id !== offPin && isPinned(nd) && !!p && (Math.abs(p.x - nd.x) > 0.5 || Math.abs(p.y - nd.y) > 0.5)
  }).length
  const movedCold = moved(cold.result)
  if (movedCold === 0) return cold.result
  const coldKind = placementKind, coldWork = placementWork
  const own = runOrthogonalLayout(nodes, edges, options, 'own', share).result
  const kept = moved(own) < movedCold ? own : cold.result
  // lastPlacement() and lastPlacementWork() describe the run kept.
  if (kept !== own) { placementKind = coldKind; placementWork = coldWork }
  return { ...kept, stats: { ...kept.stats, anchorRetry: kept === own ? 'own' : 'cold' } }
}

type LatticeRouted = { points: Point[][]; fallbacks: number; exceptions: number; offPlan?: number; groups: Array<number | undefined>; hubOf: ReadonlyMap<number, number>; stacked: number }
/** The cold placement: positions ignored but pins, the lattice routing of it when one was made. */
type Cold = { col: Int32Array; row: Int32Array; components: number; isolates: number; kind: Placement['kind']; routed: LatticeRouted | null }
/**
 * What two runs on the same input share: the cold placement (with its refinement work) and the grid it draws on.
 * Valid only between runs given the same nodes, edges and options (layoutAnchored's two reads): neither the cold
 * placement nor its grid reads `force`, the one argument the two runs differ in.
 */
interface ColdShare { cold?: { cold: Cold; work: number }; axes?: { x: Axis; y: Axis; tracksV: number; tracksH: number } }

/**
 * One run of the engine. `force: 'own'` reads pins on their own grid. `offPin` is the id of the one pin
 * the run read off the cold grid on one axis only, when it chose the cold grid for them
 * (AnchorGridDecision.offPin): `layoutAnchored` then decides whether to try the own grid.
 */
function runOrthogonalLayout(
  nodes: readonly LayoutNode[],
  edges: readonly OrthogonalLayoutEdge[],
  options: OrthogonalLayoutOptions,
  force?: 'own',
  share?: ColdShare,
): { result: OrthogonalLayoutResult; offPin?: string } {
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
  // A page map: a page tree whose pages are told apart from their views. Its rows and columns come
  // from the page tree alone (#559), so navigation routes do not decide position.
  const pageMap = forest !== null && isPage !== undefined && sorted.some((_, i) => !pageOf(i))
  // A page map's shared views (more than one page parent) and each one's first parent: the grid
  // refinement keeps them in their layered cells, so the view stays in its first parent's fan, beside
  // it (Austin, 2026-12-15, #559: "Yes, fix in iteration 2"; moved, storefront's Add to Cart Drawer
  // dropped to the bottom with both parents' edges looping into it).
  const besideCell = new Map<number, number>()
  if (pageMap) {
    const parents = new Map<string, number>()
    for (const e of edges) if (e.structural && index.has(e.source) && index.has(e.target) && pageOf(index.get(e.source)!)) parents.set(e.target, (parents.get(e.target) ?? 0) + 1)
    for (const [id, k] of parents) {
      const v = index.get(id)!, p = forest!.parentOf.get(id)
      if (k > 1 && !pageOf(v) && p !== undefined && index.has(p)) besideCell.set(v, index.get(p)!)
    }
  }
  // A page map's root pages stay on the top row through the refinement, so no tree's root reads as
  // another tree's child (#559 iteration 3: the change judge saw Storefront under Admin Dashboard).
  const pageMapRoots = pageMap ? new Set(sorted.flatMap((nd, i) => (pageOf(i) && !forest!.parentOf.has(nd.id) ? [i] : []))) : null

  // ─── placement + routing ───────────────────────────────────────────────────
  const col = new Int32Array(n), row = new Int32Array(n)
  const pinned = sorted.map(isPinned)
  const positioned = sorted.map(nd => Number.isFinite(nd.x) && Number.isFinite(nd.y))
  // The anchor snap stage (orthogonalSnap.ts, #605): which grid anchored input sits on, the held pin, contested pins.
  const anchorSnap = new AnchorSnap(sorted, pinned, { cell: { w: cw, h: ch }, clearance, lanes, laneSpacing, drawn: options.drawnGrid })
  const firstPin = anchorSnap.firstPin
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
  // Every lattice drawing routes from one port plan (#587, orthogonalPorts.ts): each end's side and port,
  // decided before routing from cells, boxes and classes, with the buses it declares.
  const portPlan = (c: Int32Array, r: Int32Array, center: Point[], g: Array<number | undefined>, busEnds?: ReadonlySet<number>): PortPlan => planPorts({
    boxes: sorted.map((nd, i) => ({ x: center[i].x, y: center[i].y, hw: nd.width / 2, hh: nd.height / 2 })),
    col: c, row: r, edgeEnds, slotClass, groups: g, buses: options.hubBuses !== false, lanes, busEnds,
  })
  const latticeRoute = (center: Point[], c: Int32Array, r: Int32Array, origin: Point, g: Array<number | undefined>, ro: RouterOptions): LatticeRouted => {
    let plan = portPlan(c, r, center, g)
    let lr = routeAll(sorted, center, edgeEnds, c, r, cw, ch, origin, edgeClass, plan.groups, { ...ro, hubOf: plan.hubOf, ports: plan })
    // An edge the router cannot reach from its planned ports: the plan is made again with its sides bused,
    // as a full side's are (#590, "bus rather than cross a node"), and kept when fewer edges leave it.
    const busEnds = new Set<number>()
    for (let round = 0; round < 2 && options.hubBuses !== false && lr.unreached.length; round++) {
      const before = busEnds.size
      for (const ei of lr.unreached) { busEnds.add(ei * 2); busEnds.add(ei * 2 + 1) }
      if (busEnds.size === before) break
      const plan2 = portPlan(c, r, center, g, busEnds)
      // No side had two such ends to bus: the plan is the same, and so would its routing be.
      if (plan2.groups.every((x, i) => x === plan.groups[i])) break
      const lr2 = routeAll(sorted, center, edgeEnds, c, r, cw, ch, origin, edgeClass, plan2.groups, { ...ro, hubOf: plan2.hubOf, ports: plan2 })
      if (lr2.fallbacks + lr2.exceptions >= lr.fallbacks + lr.exceptions) break
      plan = plan2; lr = lr2
    }
    return { ...lr, groups: plan.groups, hubOf: plan.hubOf, stacked: plan.stacked }
  }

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
    if (share?.cold) { placementWork = share.cold.work; cold = share.cold.cold; return cold }
    const st = placeComponents(n, adj, componentGap, sweeps, forest, index, pageOf, sorted, viewWrap, refine ? { cw, ch, pairCount } : null, pageMap, ch / cw, besideCell, pageMapRoots)
    // The layered placement is routed first (lattice router, base pitch, unpinned). A layered drawing
    // the lattice cannot route cleanly is kept as it is (a hub over the lattice's port capacity: every
    // candidate falls back there too). Otherwise the refined candidates, cheapest proxy score first, are
    // routed the same way, whether or not the layered drawing breaks a vision bar (#587: with ports
    // planned before routing, layered drawings pass the bars more often while a refined placement still
    // draws them with far fewer bends; Austin, 2026-12-14: "always try refinement for now", provisional). A
    // candidate with a fallback is out; of the rest the one breaking fewest bars wins, then the
    // lowest drawingScore, provided it is no worse than the layered drawing on max bends and
    // crossings; the layered placement on a tie.
    // The layered drawing is routed in full (fallbacks included): when it is kept, the routing
    // below reuses it, so a graph the lattice cannot route pays for one lattice attempt (with its bus
    // re-plans, up to three routings).
    const routeTrial = (p: Placement, stopOnFallback: boolean) => {
      const center = sorted.map((_, i) => ({ x: p.col[i] * cw, y: p.row[i] * ch }))
      return latticeRoute(center, p.col, p.row, { x: 0, y: 0 }, edges.map(() => undefined), { clearance, laneSpacing, lanes, bendPenalty, crossingPenalty, stopOnFallback, capBends: true })
    }
    const layered = st.placements[0]
    let pick: { p: Placement; routed: LatticeRouted | null; score: number; over: number } = { p: layered, routed: null, score: Infinity, over: Infinity }
    if (st.refineVariants) {
      const lr0 = routeTrial(layered, false)
      pick.routed = lr0
      if (lr0.fallbacks + lr0.exceptions === 0) {
        const s0 = drawingStats(lr0.points, edgeEnds, layered.col, layered.row, cw, ch)
        pick = { p: layered, routed: lr0, score: s0.score, over: s0.barsBroken }
        for (const p of st.refineVariants()) {
          const lr = routeTrial(p, true)
          if (lr.fallbacks + lr.exceptions > 0) continue
          const s = drawingStats(lr.points, edgeEnds, p.col, p.row, cw, ch)
          // On a page map, a candidate may raise max bends or crossings over a layered drawing within
          // that bar when it breaks fewer bars and stays within both (#559: docs-app's layered drawing
          // breaks bends and crossings; the candidate meeting both has 3 max bends to the layered 2).
          const fewer = pageMap && s.barsBroken < s0.barsBroken
          if (s.maxBends > s0.maxBends && s0.maxBends <= MAX_BENDS_BAR && !(fewer && s.maxBends <= MAX_BENDS_BAR)) continue
          if (s.crossings > s0.crossings && s0.crossings <= crossingBar(s0.drawn) && !(fewer && s.crossings <= crossingBar(s.drawn))) continue
          if (s.barsBroken < pick.over || (s.barsBroken === pick.over && s.score < pick.score - 1e-9)) pick = { p, routed: lr, score: s.score, over: s.barsBroken }
          // Cheapest proxy first: the first candidate that breaks no bar is taken (review of prototype 2:
          // each further trial is a full lattice routing, and the later ones rarely win).
          if (pick.over === 0 && pick.p !== layered) break
        }
      }
    }
    cold = { col: pick.p.col, row: pick.p.row, components: st.components, isolates: st.isolates, kind: pick.p.kind, routed: pick.routed }
    if (share) share.cold = { cold, work: placementWork }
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
  const channelRoute = (c: Int32Array, r: Int32Array, plan: PortPlan, channelRoom?: (vertical: boolean, cell: number) => number): ChannelRouting => routeChannels({
    col: c, row: r, hw: sorted.map(nd => nd.width / 2), hh: sorted.map(nd => nd.height / 2),
    edgeEnds, order: routeOrder(c, r, plan.groups), edgeClass, groups: plan.groups, hubOf: plan.hubOf, ports: plan.ports, gaps: plan.gaps, overflow: true, refine: false, maxW, maxH, clearance, laneSpacing, lanes,
    portX: portOffsets(maxW / 2, PORT_PITCH, Infinity), portY: portOffsets(maxH / 2, PORT_PITCH, Infinity),
    bendPenalty, crossingPenalty, channelRoom,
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
    // Pins held on a grid (#596, #597, #600): a channel packs extra tracks before it pushes a pin.
    const minX = heavy >= 0 ? packedChannels(routing.channelTracksV, lanes, laneSpacing) : undefined
    const minY = heavy >= 0 ? packedChannels(routing.channelTracksH, lanes, laneSpacing) : undefined
    return {
      minCol: routing.minCol, minRow: routing.minRow,
      x: gridAxis(routing.minCol, halfX.slice(0, m).map(h => h + clearance), chanX, snapX, weights(m, anchors.map(i => c[i] - routing.minCol), heavy >= 0 ? c[heavy] - routing.minCol : -1), heavy >= 0 ? c[heavy] - routing.minCol : -1, minX),
      y: gridAxis(routing.minRow, halfY.slice(0, q).map(h => h + clearance), chanY, snapY, weights(q, anchors.map(i => r[i] - routing.minRow), heavy >= 0 ? r[heavy] - routing.minRow : -1), heavy >= 0 ? r[heavy] - routing.minRow : -1, minY),
    }
  }
  // The channel routing of cells (c, r) with tree buses g (#587): every end from the port plan, as on the
  // lattice. The plan decides each end's side and port and declares the buses before routing (a side buses only
  // when its node cannot hold its ends); the router leaves and enters every cell by those sides, on those lines,
  // and draws what its capacity cannot hold over capacity (overflow), around every node. When edges overflow,
  // the plan is made again with the sides holding their ends bused (busEnds, as on the lattice: #590, "bus rather
  // than cross a node"), and kept when fewer edges overflow. Only the routing kept has its lines refined.
  const unrouted = (rt: ChannelRouting) => rt.failed.length + rt.overflow.length
  // The last routing, by its cells and groups: pinned input routes the cold layout's cells twice (coldGrid,
  // then the layout on that grid), and the second is the first's result.
  type ChannelRun = { routing: ChannelRouting; groups: Array<number | undefined>; hubOf: ReadonlyMap<number, number>; stacked: number }
  type Room = (vertical: boolean, cell: number) => number
  let lastChannel: { c: Int32Array; r: Int32Array; g: Array<number | undefined>; room?: Room; run: ChannelRun } | null = null
  const sameList = (a: ArrayLike<unknown>, b: ArrayLike<unknown>) => {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
    return true
  }
  const channelRouting = (c: Int32Array, r: Int32Array, g: Array<number | undefined>, room?: Room): ChannelRun => {
    const last = lastChannel
    if (last && last.room === room && sameList(last.c, c) && sameList(last.r, r) && sameList(last.g, g)) return last.run
    const run = channelRoutingOf(c, r, g, room)
    lastChannel = { c: c.slice(), r: r.slice(), g: g.slice(), room, run }
    return run
  }
  // The tracks each channel of a held grid holds before it pushes a pin (#596), from the snap axes: the gap
  // between two cells' places less their nodes and clearance, packed as `packedChannels` packs it.
  const heldRoom = (c: Int32Array, r: Int32Array, sx: Axis, sy: Axis): Room => {
    const halfAt = (vertical: boolean) => {
      const at = new Map<number, number>()
      for (let i = 0; i < n; i++) {
        const k = vertical ? c[i] : r[i], h = (vertical ? sorted[i].width : sorted[i].height) / 2
        at.set(k, Math.max(at.get(k) ?? 0, h))
      }
      return at
    }
    const halfX = halfAt(true), halfY = halfAt(false)
    const packed = Math.min(laneSpacing, portLineStep(laneSpacing))
    return (vertical, cell) => {
      const half = vertical ? halfX : halfY, axis = vertical ? sx : sy
      const a = half.get(cell - 1), b = half.get(cell)
      if (a === undefined || b === undefined) return Infinity
      const gap = axis.pos(cell) - axis.pos(cell - 1) - a - b - 2 * clearance
      return gap >= lanes * laneSpacing ? Math.max(lanes, Math.floor(gap / packed + 1e-9)) : Math.floor(gap / laneSpacing + 1e-9)
    }
  }
  // Tracks a routing puts in the held grid's channels past their room: each one pushes a pin.
  const pastRoom = (rt: ChannelRouting, room: Room) => {
    let past = 0
    rt.channelTracksH.forEach((t, k) => { past += Math.max(0, t - room(false, rt.minRow + k)) })
    rt.channelTracksV.forEach((t, k) => { past += Math.max(0, t - room(true, rt.minCol + k)) })
    return past
  }
  // On a held grid the routing is made as for any input, and made again keeping to the grid's room only when
  // it would push a pin (#596). The room routing is kept only when it fits the room: a drawing that pushed
  // a pin is then drawn from the free routing, which a still re-run on the grid it drew makes again, while
  // a room routing that pushed would be made anew against the pushed grid's room, and differ (#606).
  // The free routing of the last cells and groups: a call with a held grid's room starts from it too. It is
  // handed out shared, and a later call may refine() it in place: refinement keeps every channel's track count,
  // which is all pastRoom reads, so a reuse after it chooses as before.
  let lastFree: { c: Int32Array; r: Int32Array; g: Array<number | undefined>; run: ChannelRun } | null = null
  const freeRouting = (c: Int32Array, r: Int32Array, g: Array<number | undefined>): ChannelRun => {
    const last = lastFree
    if (last && sameList(last.c, c) && sameList(last.r, r) && sameList(last.g, g)) return last.run
    const run = channelRoutingIn(c, r, g)
    lastFree = { c: c.slice(), r: r.slice(), g: g.slice(), run }
    return run
  }
  // Only the routing returned is refined: refinement moves lines within their channels and leaves every
  // channel's track count, which is all the choice reads.
  const channelRoutingOf = (c: Int32Array, r: Int32Array, g: Array<number | undefined>, room?: Room): ChannelRun => {
    const free = freeRouting(c, r, g)
    const room2 = room && pastRoom(free.routing, room) > 0 ? channelRoutingIn(c, r, g, room) : null
    const kept = room2 && pastRoom(room2.routing, room!) === 0 ? room2 : free
    kept.routing.refine()
    return kept
  }
  const channelRoutingIn = (c: Int32Array, r: Int32Array, g: Array<number | undefined>, room?: Room): ChannelRun => {
    // The plan reads cells (order, shapes) and sizes; the base pitch stands in for the grid the routing draws.
    const center = sorted.map((_, i) => ({ x: c[i] * cw, y: r[i] * ch }))
    let plan = portPlan(c, r, center, g)
    let routing = channelRoute(c, r, plan, room)
    const busEnds = new Set<number>()
    for (let round = 0; round < 2 && options.hubBuses !== false && unrouted(routing) > 0; round++) {
      const before = busEnds.size
      for (const ei of [...routing.overflow, ...routing.failed]) { busEnds.add(ei * 2); busEnds.add(ei * 2 + 1) }
      if (busEnds.size === before) break
      const plan2 = portPlan(c, r, center, g, busEnds)
      if (plan2.groups.every((x, i) => x === plan.groups[i])) break
      const again = channelRoute(c, r, plan2, room)
      if (unrouted(again) >= unrouted(routing)) break
      plan = plan2; routing = again
    }
    return { routing, groups: plan.groups, hubOf: plan.hubOf, stacked: plan.stacked }
  }
  // The grid the cold placement draws on when the channel router takes it, as snap axes: input that
  // sits on it (this engine's own output, re-run as a sketch or pinned) keeps every cell.
  let coldAxes: { x: Axis; y: Axis; tracksV: number; tracksH: number } | null = null
  const coldGrid = () => {
    if (coldAxes) return coldAxes
    if (share?.axes) { coldPlacement(); coldAxes = share.axes; return coldAxes }
    const cp = coldPlacement()
    const g = treeBusGroups(cp.col, cp.row)
    const { routing } = channelRouting(cp.col, cp.row, g)
    const grid = rectGrid(routing, cp.col, cp.row, null, null)
    coldAxes = { x: tableAxis(grid.minCol, grid.x.at, cw), y: tableAxis(grid.minRow, grid.y.at, ch), tracksV: routing.tracksV, tracksH: routing.tracksH }
    if (share) share.axes = coldAxes
    return coldAxes
  }
  // The uniform grid at pitch (pw, ph), on the router's cells (a sketch or pins it does not fit).
  const uniformGrid = (routing: ChannelRouting, pw: number, ph: number) => {
    const m = routing.channelTracksV.length - 1, q = routing.channelTracksH.length - 1
    const axis = (lo: number, k: number, p: number) => {
      const at = Array.from({ length: k }, (_, j) => (lo + j) * p)
      const tile = Array.from({ length: 2 * k + 1 }, (_, t) => (lo + (t - 1) / 2) * p)
      return { at, tile, scale: tile.map(() => 1) }
    }
    return { minCol: routing.minCol, minRow: routing.minRow, x: axis(routing.minCol, m, pw), y: axis(routing.minRow, q, ph) }
  }
  // The grid the anchored input (pins, else a sketch's positioned nodes) sits on, decided once (#588;
  // AnchorSnap.decideGrid). Input on the base lattice is left to the lattice router; if the lattice cannot
  // route it and it sits on the cold layout's grid too (a channel-routed drawing whose gaps all came out
  // at the base pitch: a star's row of leaves), it is drawn on that grid, as the cold layout drew it
  // (round 0 below); otherwise pins it cannot route after a drag are drawn on the lattice's lines
  // (latticeInput). Input on the cold layout's rectilinear grid, or on its own (a drag's output), snaps
  // to that grid and is drawn on it in one round (rectSnap). Input on no grid snaps at a uniform pitch.
  const anchors = [...Array(n).keys()].filter(i => (firstPin >= 0 ? pinned[i] : sketchLike && positioned[i]))
  const uniformSketch = firstPin < 0 && uniformPitch(posOf('x')) !== null && uniformPitch(posOf('y')) !== null
  const decision = anchorSnap.decideGrid(anchors, uniformSketch, routable, EXACT_ROUTE_MAX_EDGES, coldGrid, force)
  const onLattice = decision.onLattice
  // Pins on the base lattice (the lattice router's own output, re-run): if a drag leaves a cell set
  // the lattice cannot route, the channel router draws them on the rectilinear grid at the lattice's
  // lines, holding their cells, instead of widening a uniform pitch under every node (#588 review).
  const latticeInput = onLattice && firstPin >= 0
  let anchorGrid: AnchorGridKind | undefined = decision.anchorGrid
  let rectSnap = false
  if (decision.grid) { sx = decision.grid.x; sy = decision.grid.y; rectSnap = true }
  type Routed = { pitch: { w: number; h: number }; origin: Point; positions: Map<string, Point>; points: Point[][]; fallbacks: number; exceptions?: number; offPlan?: number; router: 'lattice' | 'channel'; groups?: Array<number | undefined> | null; hubOf?: ReadonlyMap<number, number> | null; lines?: { x: number[]; y: number[] }; stacked: number }
  let result: Routed | null = null
  let held = firstPin
  // Snap rounds. Anchored input on a rectilinear grid (decided above) is drawn on the cells it snaps
  // to there, in one round (#588). Anchored input on no grid, on a channel-routed layout whose pitch
  // widened past the snap pitch, is snapped again at the wider pitch, so pins land on their nearest
  // cell of the grid they are drawn on (the held pin exactly), not on a cell of a narrower grid
  // scaled up.
  // The lattice drawing of input on the lattice and on the cold grid (round 0), kept to compare with
  // the channel drawing on the cold grid (round 1) by the cold layout's own rule.
  let latticeTried: Routed | null = null
  // A lattice drawing the router choice compares with the channel's (#621): an edge routed from a free port to get
  // under the bend bar (offPlan), or still over it.
  const overBar = (r: Routed) => (r.offPlan ?? 0) > 0 || drawingBends(r.points, edgeEnds).max > BEND_BAR
  for (let round = 0; round < MAX_SNAP_ROUNDS; round++) {
    // Origin: the held pin sits exactly on its pin; otherwise (0, 0).
    const h = anchorSnap.heldPin(sx, sy)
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
      ;({ components, isolates } = placeSketch(n, adj, positioned, pinned, snap, col, row, pinDist, offGrid))
    } else {
      // Cold placement does not depend on the pitch: computed once, pins re-applied each round.
      const cp = coldPlacement()
      col.set(cp.col); row.set(cp.row)
      components = cp.components; isolates = cp.isolates
      // Pins override cold placement (orthogonalSnap.ts): each pinned node takes the cell it snaps to.
      anchorSnap.placePins(col, row, snap, pinDist, offGrid)
    }

    // The nodes the input anchors to their snapped cell: a sketch's positioned nodes, and pins that
    // got the cell they snap to (a contested pin may have had to take a neighbouring one).
    const anchorsHere = [...Array(n).keys()].filter(i => (sketch ? positioned[i] : pinned[i]) && (() => { const [c, r] = snap(i); return col[i] === c && row[i] === r })())

    groups = treeBusGroups(col, row)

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
      // Ports, buses and routes from one plan (#587): the hub buses a crowded side needs are declared
      // before routing, not inferred from a first drawing and routed again.
      const lr = reuse ?? latticeRoute(center, col, row, origin, groups, routerOptions)
      lattice = { pitch: { w: cw, h: ch }, origin, positions, points: lr.points, fallbacks: lr.fallbacks, exceptions: lr.exceptions, offPlan: lr.offPlan, router: 'lattice' as const, groups: lr.groups, hubOf: lr.hubOf, stacked: lr.stacked }
    }
    // An edge drawn off its planned ports (an exception) counts as a fallback here: the channel router is
    // tried, and the lattice drawing kept only when the channel's is no better (#587 review 2).
    // A cold lattice drawing that left an edge off its planned ports or over the bend bar is compared with the
    // channel's by bends (keepChannel, #621); anchored input keeps it, so a re-run of the lattice's output does not
    // switch routers.
    if (lattice && lattice.fallbacks + (lattice.exceptions ?? 0) === 0 && (firstPin >= 0 || sketch || !overBar(lattice))) { result = lattice; break }
    if (lattice && onLattice && round === 0) {
      const cg = coldGrid()
      if (anchorSnap.onAxes(cg, anchors)) { latticeTried = lattice; sx = cg.x; sy = cg.y; rectSnap = true; anchorGrid = 'cold'; continue }
    }
    // The grid (#444). A cold layout, and anchored input (pins, a sketch) that sits on the cold
    // layout's own grid (this engine's output, re-run), draw on a rectilinear grid: each column and
    // row sized to its own nodes and channels, anchored cells kept as near their snapped places as
    // that allows. Other anchored input (a sketch of its own, pins set anywhere) keeps the uniform
    // grid it snapped to, widened to the busiest channel, as before: pins hold best on even spacing.
    const anchored = firstPin >= 0 || sketch
    const rect = !anchored || rectSnap || latticeInput
    // A pin held on the grid it sits on: the routes keep to the room that grid's channels have (#596).
    const room = rect && anchored && held >= 0 ? heldRoom(col, row, sx, sy) : undefined
    const { routing, groups: channelGroups, hubOf: channelHubOf, stacked: channelStacked } = channelRouting(col, row, groups, room)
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
    const points = routing.geometry(grid.x.tile.map(v => v + o2.x), grid.y.tile.map(v => v + o2.y), grid.x.scale, grid.y.scale).map(mergeCollinear)
    // An edge with no route at all (no path even over capacity) gets a direct L; counted in stats.
    for (const ei of routing.failed) { const [s0, t0] = edgeEnds[ei]!; points[ei] = fallbackRoute(boxes[s0], boxes[t0]) }
    // Dropped edges (self-loops, unknown endpoints) get a degenerate but finite two-point route.
    edgeEnds.forEach((e, i) => { if (!e) points[i] = [{ x: 0, y: 0 }, { x: 0, y: 0 }] })
    const lines = { x: grid.x.at.map(v => v + o2.x), y: grid.y.at.map(v => v + o2.y) }
    const channel: Routed = { pitch: { w: cw, h: ch }, origin: o2, positions, points, fallbacks: unrouted(routing), router: 'channel', lines, groups: channelGroups, hubOf: channelHubOf, stacked: channelStacked }
    const lat = lattice ?? latticeTried
    if (!lat) result = channel
    else if (lat.fallbacks + (lat.exceptions ?? 0) === 0) result = keepChannel(drawingBends(lat.points, edgeEnds), drawingBends(channel.points, edgeEnds), channel.fallbacks) ? channel : lat
    else result = keepLattice(lat.fallbacks + (lat.exceptions ?? 0), channel.fallbacks, routing.failed.length) ? lat : channel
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
  const laidOut: OrthogonalLayoutResult = {
    positions,
    routes: routes.points,
    groups,
    cell: result.pitch,
    grid,
    origin: result.origin,
    stats: {
      components: components + (isolates ? 1 : 0), rows, cols,
      fallbackRoutes: routes.fallbacks, droppedEdges: dropped, stackedEnds: result.stacked,
      sketch, pinnedNodes: pinned.filter(Boolean).length, busEdges: groups.filter(g => g !== undefined).length, router: result.router,
      ...(result.router === 'lattice' ? { portExceptions: (result.exceptions ?? 0) + (result.offPlan ?? 0) } : {}),
      ...(anchorGrid && (firstPin >= 0 || sketch) ? { anchorGrid } : {}), ...(held >= 0 ? { heldPin: sorted[held].id } : {}),
    },
  }
  return decision.offPin === undefined ? { result: laidOut } : { result: laidOut, offPin: sorted[decision.offPin].id }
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

  /** Whether `edge` is a user-flow route (routed last). Default: `edge.navigationRoute`. */
  protected isNavigationRoute(edge: E): boolean {
    return Boolean(edge.navigationRoute)
  }

  /** The options in force: `defaultOptions()` under the constructor's. */
  resolveOptions(): OrthogonalLayoutOptions {
    return { ...this.defaultOptions(), ...this.options }
  }

  /**
   * Places and routes the graph. Routes come back index-aligned with `edges`. `drawnGrid`: the `grid`
   * of the run whose positions come back as pins, read as OrthogonalLayoutOptions.drawnGrid (#606).
   */
  layout(nodes: readonly N[], edges: readonly E[], drawnGrid?: OrthogonalLayoutResult['grid']): OrthogonalLayoutResult {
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
    // The drawn grid is this run's argument only: a constructor's would outlive the run that drew it.
    return layoutAnchored(nodes, classified, { ...options, isPageNode, drawnGrid })
  }
}

/** Lays out a graph with the default `OrthogonalLayout`; the same as `new OrthogonalLayout(options).layout(nodes, edges, options.drawnGrid)`. */
export function orthogonalLayout(
  nodes: readonly LayoutNode[],
  edges: readonly OrthogonalLayoutEdge[],
  options: OrthogonalLayoutOptions = {},
): OrthogonalLayoutResult {
  const { drawnGrid, ...engineOptions } = options
  return new OrthogonalLayout(engineOptions).layout(nodes, edges, drawnGrid)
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

// ─── placement ────────────────────────────────────────────────────────────────

type Forest = ReturnType<typeof buildStructuralForest>
/** A cold placement candidate: every node's cell. */
interface Placement { col: Int32Array; row: Int32Array; kind: 'layered' | 'refined' | 'stress' }

function placeComponents(
  n: number, adj: number[][], gap: number, sweeps: number,
  forest: Forest | null, index: Map<string, number>, pageOf: (i: number) => boolean, nodes: readonly LayoutNode[],
  viewWrap: number, refine: { cw: number; ch: number; pairCount: Map<string, number> } | null, pageMap = false, cellRatio = 1,
  beside: ReadonlyMap<number, number> = new Map(), pageMapRoots: ReadonlySet<number> | null = null,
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
  if (refine && refinable.some(Boolean)) refineVariants = () => {
    const budget = { left: REFINE_BUDGET }
    const kinds = 1 + STRESS_OCCUPANCIES.length
    const variant: Array<Array<Local | null>> = Array.from({ length: kinds }, () => [])
    const proxy = new Float64Array(kinds)
    let todo = refinable.filter(Boolean).length
    connected.forEach((m, k) => {
      if (!refinable[k]) { for (let j = 0; j < kinds; j++) variant[j].push(null); return }
      const share = budget.left / todo--
      const r = refineComponent(m, adj, layered[k], forest, index, nodes, refine.cw, refine.ch, refine.pairCount, budget, share, beside, pageMapRoots)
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
  pairCount: Map<string, number>, budget: { left: number }, share: number, beside: ReadonlyMap<number, number> = new Map(), pageMapRoots: ReadonlySet<number> | null = null,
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
  const fresh = () => ({ n: m.length, edges, weight, width: m.map(g => nodes[g].width), height: m.map(g => nodes[g].height), col: Int32Array.from(m.map(g => local.col.get(g)!)), row: Int32Array.from(m.map(g => local.row.get(g)!)), structural, cw, ch, beside: Int32Array.from(m.map(g => { const p = beside.get(g); return p !== undefined && at.has(p) ? at.get(p)! : -1 })), top: pageMapRoots ? Uint8Array.from(m.map(g => (pageMapRoots.has(g) ? 1 : 0))) : undefined })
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

// ─── routing ──────────────────────────────────────────────────────────────────

interface RouterOptions { clearance: number; laneSpacing: number; lanes: number; bendPenalty: number; crossingPenalty: number; stopOnFallback?: boolean; capBends?: boolean; hubOf?: ReadonlyMap<number, number>; ports?: PortPlan }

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

/** The bends of a drawing's routed edges (dropped edges, with no ends, left out). */
function drawingBends(points: readonly Point[][], edgeEnds: ReadonlyArray<unknown>): DrawingBends {
  let max = 0, total = 0
  points.forEach((pl, i) => {
    if (!edgeEnds[i]) return
    const b = Math.max(0, mergeCollinear(pl).length - 2)
    total += b
    if (b > max) max = b
  })
  return { max, total }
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
