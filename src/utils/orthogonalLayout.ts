import type { LayoutNode, LayoutEdge } from './graphLayout'
import type { Point } from './graph'
import { buildStructuralForest } from './graphHierarchy'
import { routeChannels, type ChannelRouting } from './orthogonalChannelRouter'
import { BEND_BAR, drawingBends, fallbackRoute, mergeCollinear, routeAll, type Box, type DrawingBends, type RouterOptions } from './orthogonalLattice'
import { placeComponents, type Placement } from './orthogonalPlacement'
import { busLeads } from './orthogonalBus'
import { planAndRoute, planPorts, type PortPlan } from './orthogonalPorts'
import { drawingStats, crossingBar, MAX_BENDS_BAR } from './orthogonalRefine'
import { AnchorSnap, channelRoomOf, gridAxis, packedChannels, placeSketch, tableAxis, uniformAxis, uniformPitch, type AnchorGridKind, type Axis } from './orthogonalSnap'
import { cleanLayoutGraph, perInputEdge } from './layoutInput'

/**
 * The engine's modules (#630): this file orchestrates one call (`runOrthogonalLayout`: normalize, place, snap, route,
 * assemble) and holds the `OrthogonalLayout` class and the public types; `orthogonalPlacement.ts` places the cells
 * (layering, ordering, shelves, the refinement's candidates); `orthogonalLattice.ts` is the lattice router;
 * `orthogonalPorts.ts` plans every edge end's port and the plan, route and re-plan loop both routers share;
 * `orthogonalChannelRouter.ts` (and the `orthogonalChannel*` phase modules it calls) is the channel router;
 * `orthogonalSnap.ts` reads anchored input; `orthogonalRefine.ts` scores and improves a placement.
 *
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
   * Channel router only (#630, surfaced from `ChannelRouting.portClashes`): pairs of stubs the router could not keep
   * apart on one planned line (two facing sides the plan left on one line), each drawn as an overflow route. 0 is the
   * goal; the lattice router does not report it.
   */
  portClashes?: number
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
  /**
   * One polyline per input edge (same index), source box boundary to target box boundary. An edge the engine
   * drops (a self-loop, or an edge with an unknown end; counted in `stats.droppedEdges`) gets an empty route (#570).
   */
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


// Port lines for the channel router: every 8 px along a side (vision item 8's minimum spacing), so a
// 138 x 30 card offers 17 + 17 + 3 + 3 ports. The lattice router keeps its 16 px / 3-a-side lines.
const PORT_PITCH = 8
// The lattice router routes graphs up to this many edges (the lattice router: orthogonalLattice.ts).
const EXACT_ROUTE_MAX_EDGES = 150
/**
 * Which drawing a graph the lattice could not route in full keeps: the one with fewer unrouted edges, and on a tie
 * the lattice's, unless fewer of the channel's are direct Ls (`channelFailed`; the rest are overflow routes, which go
 * around the nodes). Every lattice fallback is a direct L.
 */
export function keepLattice(latticeFallbacks: number, channelUnrouted: number, channelFailed: number): boolean {
  return latticeFallbacks < channelUnrouted || (latticeFallbacks === channelUnrouted && channelFailed >= latticeFallbacks)
}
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
// Placement + routing rounds for pinned or sketched input whose pitch widens (see runOrthogonalLayout).
const MAX_SNAP_ROUNDS = 8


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
  if (cold.offPin === undefined) { lastPlacementInfo = cold.placement; return cold.result }
  const offPin = cold.offPin
  const moved = (r: OrthogonalLayoutResult) => nodes.filter(nd => {
    const p = r.positions.get(nd.id)
    return nd.id !== offPin && isPinned(nd) && !!p && (Math.abs(p.x - nd.x) > 0.5 || Math.abs(p.y - nd.y) > 0.5)
  }).length
  const movedCold = moved(cold.result)
  if (movedCold === 0) { lastPlacementInfo = cold.placement; return cold.result }
  const ownRun = runOrthogonalLayout(nodes, edges, options, 'own', share)
  const own = ownRun.result
  const kept = moved(own) < movedCold ? own : cold.result
  // lastPlacement() and lastPlacementWork() describe the run kept.
  lastPlacementInfo = kept === own ? ownRun.placement : cold.placement
  return { ...kept, stats: { ...kept.stats, anchorRetry: kept === own ? 'own' : 'cold' } }
}

type LatticeRouted = { points: Point[][]; fallbacks: number; exceptions: number; offPlan?: number; groups: Array<number | undefined>; hubOf: ReadonlyMap<number, number>; stacked: number }
/** The cold placement: positions ignored but pins, the lattice routing of it when one was made. */
type Cold = { col: Int32Array; row: Int32Array; components: number; isolates: number; kind: Placement['kind']; routed: LatticeRouted | null; work: number }
/**
 * What two runs on the same input share: the cold placement (it keeps its refinement work) and the grid it draws on.
 * Valid only between runs given the same nodes, edges and options (layoutAnchored's two reads): neither the cold
 * placement nor its grid reads `force`, the one argument the two runs differ in.
 */
interface ColdShare { cold?: Cold; axes?: { x: Axis; y: Axis; tracksV: number; tracksH: number } }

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
): { result: OrthogonalLayoutResult; placement: PlacementInfo; offPin?: string } {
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
  // A page map's root pages and the nodes of other trees an edge joins them to (RefineInput.rootLinks):
  // the refinement keeps such a root at or above such a node, or out of its column, never where the edge
  // would come straight down into it like a contains line and the root would read as that node's child
  // (#638: storefront's Storefront under Admin Dashboard; Austin's ruling, column only). Roots are not pinned to the top
  // row (#559 iterations 3 and 4 tried that and stretched storefront past its fit-to-view bar).
  const rootLinks: Array<[number, number]> = []
  const treeIndex = new Map<number, number>()
  if (pageMap) {
    const treeOf = (i: number): number => {
      let id = sorted[i].id
      for (let p = forest!.parentOf.get(id), hops = 0; p !== undefined && index.has(p) && hops < n; p = forest!.parentOf.get(id), hops++) id = p
      return index.get(id)!
    }
    const tree = sorted.map((_, i) => treeOf(i))
    tree.forEach((t, i) => { if (pageOf(t)) treeIndex.set(i, t) })
    const isRoot = (i: number) => pageOf(i) && tree[i] === i
    const seen = new Set<string>()
    for (const ends of edgeEnds) {
      if (!ends) continue
      for (const [r, u] of [ends, [ends[1], ends[0]]] as Array<[number, number]>) {
        if (!isRoot(r) || tree[u] === r || seen.has(`${r}|${u}`)) continue
        seen.add(`${r}|${u}`); rootLinks.push([r, u])
      }
    }
  }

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
  // An edge the router cannot reach from its planned ports: the plan is made again with its sides bused, as a
  // full side's are (#590, "bus rather than cross a node"), and kept when fewer edges leave it (planAndRoute).
  const latticeRoute = (center: Point[], c: Int32Array, r: Int32Array, origin: Point, g: Array<number | undefined>, ro: RouterOptions): LatticeRouted => {
    const { plan, routed: lr } = planAndRoute({
      plan: busEnds => portPlan(c, r, center, g, busEnds),
      route: p => routeAll(sorted, center, edgeEnds, c, r, cw, ch, origin, edgeClass, p.groups, { ...ro, hubOf: p.hubOf, ports: p }),
      unreached: lr => lr.unreached,
      cost: lr => lr.fallbacks + lr.exceptions,
      enabled: options.hubBuses !== false,
    })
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
  let components = 0, isolates = 0, sketch = false
  let groups: Array<number | undefined> = edges.map(() => undefined)
  // The cold placement (positions ignored but pins), computed once on first use.
  const coldPlacement = () => {
    if (cold) return cold
    if (share?.cold) { cold = share.cold; return cold }
    const st = placeComponents(n, adj, componentGap, sweeps, forest, index, pageOf, sorted, viewWrap, refine ? { cw, ch, pairCount } : null, pageMap, ch / cw, besideCell, rootLinks, treeIndex)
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
    cold = { col: pick.p.col, row: pick.p.row, components: st.components, isolates: st.isolates, kind: pick.p.kind, routed: pick.routed, work: st.used.work }
    if (share) share.cold = cold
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
    edgeEnds, order: routeOrder(c, r, plan.groups), edgeClass, groups: plan.groups, ports: plan.ports, gaps: plan.gaps, overflow: true, refine: false, pageMap, maxW, maxH, clearance, laneSpacing, lanes,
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
  // One routing cache (#630): the plain routing of the last cells and groups (`lastFree`, below). Pinned input routes the
  // cold layout's cells twice (coldGrid, then the layout on that grid), and the second is the first's result.
  type ChannelRun = { routing: ChannelRouting; groups: Array<number | undefined>; hubOf: ReadonlyMap<number, number>; stacked: number }
  type Room = (vertical: boolean, cell: number) => number
  const sameList = (a: ArrayLike<unknown>, b: ArrayLike<unknown>) => {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
    return true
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
    return (vertical, cell) => {
      const half = vertical ? halfX : halfY, axis = vertical ? sx : sy
      const a = half.get(cell - 1), b = half.get(cell)
      if (a === undefined || b === undefined) return Infinity
      return channelRoomOf(axis.pos(cell) - axis.pos(cell - 1) - a - b - 2 * clearance, lanes, laneSpacing)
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
    const { plan, routed: routing } = planAndRoute({
      plan: busEnds => portPlan(c, r, center, g, busEnds),
      route: p => channelRoute(c, r, p, room),
      unreached: rt => [...rt.overflow, ...rt.failed],
      cost: unrouted,
      enabled: options.hubBuses !== false,
    })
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
    const { routing } = channelRoutingOf(cp.col, cp.row, g)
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
  type Routed = { pitch: { w: number; h: number }; origin: Point; positions: Map<string, Point>; points: Point[][]; fallbacks: number; exceptions?: number; offPlan?: number; portClashes?: number; router: 'lattice' | 'channel'; groups?: Array<number | undefined> | null; hubOf?: ReadonlyMap<number, number> | null; lines?: { x: number[]; y: number[] }; stacked: number }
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
    const { routing, groups: channelGroups, hubOf: channelHubOf, stacked: channelStacked } = channelRoutingOf(col, row, groups, room)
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
    // Dropped edges (self-loops, unknown endpoints) are not drawn: their route stays empty (#570).
    edgeEnds.forEach((e, i) => { if (!e) points[i] = [] })
    const lines = { x: grid.x.at.map(v => v + o2.x), y: grid.y.at.map(v => v + o2.y) }
    const channel: Routed = { pitch: { w: cw, h: ch }, origin: o2, positions, points, fallbacks: unrouted(routing), portClashes: routing.portClashes, router: 'channel', lines, groups: channelGroups, hubOf: channelHubOf, stacked: channelStacked }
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
      if (result.hubOf) points = busLeads(points, groups, result.hubOf, boxes, edgeEnds, clearance)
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
  const placement: PlacementInfo = { kind: sketch ? 'sketch' : (coldNow()?.kind ?? 'layered'), work: coldNow()?.work ?? 0 }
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
      ...(result.router === 'lattice' ? { portExceptions: (result.exceptions ?? 0) + (result.offPlan ?? 0) } : { portClashes: result.portClashes ?? 0 }),
      ...(anchorGrid && (firstPin >= 0 || sketch) ? { anchorGrid } : {}), ...(held >= 0 ? { heldPin: sorted[held].id } : {}),
    },
  }
  return decision.offPin === undefined ? { result: laidOut, placement } : { result: laidOut, placement, offPin: sorted[decision.offPin].id }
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
 * `LayoutEdge` fields. `layout()` is deterministic and the instance holds no state between calls; the module
 * records only the last call's placement, for the `@internal` test hooks `lastPlacement()` and `lastPlacementWork()`.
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
  layout(rawNodes: readonly N[], rawEdges: readonly E[], drawnGrid?: OrthogonalLayoutResult['grid']): OrthogonalLayoutResult {
    // Duplicate ids (the first copy is kept), self-loops, unknown ends and unplaced pins: see
    // layoutInput.ts. Parallel edges are kept: each is routed and drawn as its own line.
    const clean = cleanLayoutGraph(rawNodes, rawEdges, { parallelEdges: 'keep' })
    const { nodes, edges } = clean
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
    const result = layoutAnchored(nodes, classified, { ...options, isPageNode, drawnGrid })
    if (edges === rawEdges) return result
    // Back to one route (and bus group) per input edge; an edge the cleaning dropped gets an empty route (#570).
    const dropped = clean.edgeIndex.filter(i => i < 0).length
    return {
      ...result,
      routes: perInputEdge(result.routes, clean.edgeIndex, r => r, () => []),
      groups: clean.edgeIndex.map(i => (i < 0 ? undefined : result.groups[i])),
      stats: { ...result.stats, droppedEdges: result.stats.droppedEdges + dropped },
    }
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

export { rowPairCrossings } from './orthogonalPlacement'
export type { DrawingBends } from './orthogonalLattice'

/** Which cold placement a call kept, and the proxy work its refinement spent (orthogonalRefine.ts). Made per run (#630), not kept in module state. */
interface PlacementInfo { kind: Placement['kind'] | 'sketch'; work: number }
// The last call's, for the two test hooks below: set once, when a call returns.
let lastPlacementInfo: PlacementInfo = { kind: 'layered', work: 0 }
/** Proxy work the last orthogonalLayout call's refinement spent (orthogonalRefine.ts); for tests and profiling. @internal */
export function lastPlacementWork(): number { return lastPlacementInfo.work }
/** Which cold placement the last orthogonalLayout call kept ('sketch' for a sketch); for tests and profiling. @internal */
export function lastPlacement(): PlacementInfo['kind'] { return lastPlacementInfo.kind }
