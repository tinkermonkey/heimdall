import type { Point } from './graph'

/**
 * Orthogonal edge routing over a cell grid in two stages: a path search that decides which
 * channels and empty cells each edge passes through, then an assignment that gives every straight
 * run of every route its own line. The same split as libavoid's orthogonal connector routing
 * (path search, then nudging; Wybrow, Marriott and Stuckey 2009) and yFiles' EdgeRouter (path
 * search over partition cells, then segment coordinate assignment).
 *
 * The plane is a grid of tiles: cell tiles (one per grid cell; a node's cell is closed to every
 * edge but its own), channel tiles between neighboring rows or columns, and junction tiles where
 * two channels meet. A route moves tile to tile. Along a channel it uses a channel track; through
 * an empty cell (or across a channel, in line with a row or column of cells) it uses one of that
 * row's or column's port lines, the lines a node side's ports sit on.
 *
 * Port lines are fixed (`portX` per column, `portY` per row), so the search treats them as hard
 * capacity: a tile carries at most as many routes along a row or column as there are lines, and a
 * node side at most as many as its own ports. Channel tracks are not fixed: a channel holds as many
 * tracks as the routes through it need, at a soft cost past `lanes`, and the caller sizes each
 * channel from its own track count (`channelTracksV`, `channelTracksH`: a rectilinear grid, as
 * yFiles' partition grid; #444). So a route never has to cross a node or share a line for want of
 * room, and the search never exhausts the plane looking for a free lane.
 *
 * Assignment is interval coloring per line family (one channel, or one row's or column's port
 * lines): two runs whose tile spans overlap get different lines. Within a family, runs are ranked
 * so that a run whose ends turn toward the low side sits on the low side of the runs it overlaps
 * (fewer crossings, nested fans), and each overlap cluster is centred on the channel's middle.
 *
 * With a port plan (`ports`, orthogonalPorts.ts; #587) every end's side, and the set of lines its side's
 * ends hold, are decided before routing: a route leaves its source by the planned side and enters its target
 * by its planned side, and its first and last runs lie on lines of their side's planned set, pinned before
 * the line sweep. Which of a side's ends holds which of those lines is the router's: dealt in the order the
 * paths turn before the sweep, and dealt again by the final tracks in `refine()`, kept only when crossings
 * do not rise (the rule's step 4, read from the drawn paths). No end leaves its side's planned lines. A planned stub keeps its lines in its tile (`reserved`), a straight run keeps off another
 * edge's stub line, and two facing stubs on one line are put in order by the tracks their turns take.
 * A planned detour runs along the gap the plan chose (`gaps`). A route over capacity
 * may overuse a through line but never takes a port; a path with no free line shares one, as overflow.
 * On a grid held by pins, `channelRoom` says how many tracks each channel has before it pushes a pin.
 *
 * Deterministic: edges in the given order, heap ties by state index, families in index order.
 */

export interface ChannelRouteInput {
  col: Int32Array
  row: Int32Array
  /** Half width and half height per node. */
  hw: number[]
  hh: number[]
  edgeEnds: Array<[number, number] | null>
  /** Edge indices in routing order (edges missing here are not routed). */
  order: number[]
  /** 0 = structural, 1 = relational, 2 = navigation route. Every class pays the same crossing price (#559). */
  edgeClass: number[]
  /** Bus group per edge: members may share lines with each other. */
  groups: Array<number | undefined>
  /**
   * Group id -> the node whose port its members share (a hub bus, orthogonalBus.ts). A group not
   * listed is a tree bus: its members share their source's port (the parent's).
   */
  hubOf?: ReadonlyMap<number, number>
  /**
   * Planned ports per edge (`planPorts`, orthogonalPorts.ts; #587): [source, target], each a side (0 right,
   * 1 bottom, 2 left, 3 top) and an offset from the side's middle on one of `portX` (top, bottom) or `portY`
   * (left, right). With ports a route leaves its source cell by the source's side and enters its target cell
   * by the target's; its first and last runs lie on lines of their side's planned set, fixed before the line
   * sweep. The router deals a side's lines among its ends (by the paths' turns, then by the final tracks in
   * `refine()`), so an end may take another planned line of its side, never one off it. Without, each end takes a free side and line (as before #587).
   */
  ports?: ReadonlyArray<readonly [PlannedEnd, PlannedEnd] | null>
  /**
   * A planned detour's gap per edge (`PortPlan.gaps`): between rows (`row`, `at` a row index + 0.5) or
   * columns. The route runs along it: a move along that axis in any other gap or row costs `GAP_STRAY`
   * bends a tile, so the U or Z the plan chose is the one drawn where the gap is open.
   */
  gaps?: ReadonlyArray<{ row: boolean; at: number } | undefined>
  /** Route edges that find no path within capacity over it (`overflow`) instead of leaving them failed. */
  overflow?: boolean
  /**
   * The tracks each channel holds before it pushes a pin (#596), for input held on a grid: `(false, r)` the
   * horizontal channel just above cell row r, `(true, c)` the vertical channel just left of cell column c.
   * A route that would carry a channel past its room pays congestion from there, not from the busiest
   * channel, so the routes keep to the room the held grid has where they can.
   */
  channelRoom?: (vertical: boolean, cell: number) => number
  /**
   * Run the crossing refinement of the line assignment now (default true). With false it runs when
   * `refine()` is called: a trial routing that only counts failures and the sides routes meet skips
   * it, the work most of a large routing's time goes to (#563). Refinement moves runs between lines
   * of their own channel or port lines only, so it changes neither tracks nor sides.
   */
  refine?: boolean
  maxW: number
  maxH: number
  clearance: number
  laneSpacing: number
  lanes: number
  /** Port-line offsets from the cell centre, ascending: columns (x) and rows (y). */
  portX: number[]
  portY: number[]
  bendPenalty: number
  crossingPenalty: number
}

/** One planned edge end: its node side and its offset from the side's middle (orthogonalPorts.ts' PlannedPort). */
export interface PlannedEnd { side: number; offset: number }

export interface ChannelRouting {
  /** Most tracks any vertical / horizontal channel needs. */
  tracksV: number
  tracksH: number
  /** The first cell column and row the grid spans (the lowest `col` and `row`). */
  minCol: number
  minRow: number
  /**
   * Tracks each channel needs (0 when nothing runs along it): `channelTracksV[k]` is the vertical
   * channel just left of cell column `minCol + k` (k = 0 .. columns, the last one right of the last
   * column); `channelTracksH[k]` the horizontal channel just above cell row `minRow + k`.
   */
  channelTracksV: Int32Array
  channelTracksH: Int32Array
  /**
   * Per cell column (row), the farthest port line from its centre that a route along it uses, in
   * px (0 when none does): with the column's widest node, what its cells must leave room for.
   */
  lineReachX: Float64Array
  lineReachY: Float64Array
  /** Edge indices that got no route at all (no path even over capacity); the caller draws a fallback. A path always gets lines. */
  failed: number[]
  /**
   * Edge indices routed over capacity (#563): no path fit the port lines and node sides left, so
   * each took the path that overuses the fewest, around every node, sharing a line or a port with
   * another route where it had to. Also an edge whose path left a run no free line (#587): it shares the
   * line it overlaps least, and never a planned port's. Drawn, but counted with `failed` as edges the
   * capacity could not hold.
   */
  overflow: number[]
  /** Pairs of other edges' runs fixed on one planned port line where they overlap (#587): 0 when the plan's lines hold. */
  portClashes: number
  /**
   * Polylines (port to port) for the routed edges; [] for failed or unrouted edges. `tileX[t]` is
   * the x of tile column t: odd t the centre of cell column `minCol + (t - 1) / 2`, even t the
   * middle of the channel left of it (t = 0) or between its neighbours; `tileY` likewise.
   * `scaleX[t]` / `scaleY[t]` (default 1) scale an even tile's track spacing: a channel on a held
   * grid packs its tracks closer rather than push a pin (#596).
   */
  geometry(tileX: ArrayLike<number>, tileY: ArrayLike<number>, scaleX?: ArrayLike<number>, scaleY?: ArrayLike<number>): Point[][]
  /** Run the line refinement of a routing made with `refine: false`, in place (no-op once run). */
  refine(): void
}

const DX = [1, 0, -1, 0]
const DY = [0, 1, 0, -1]
// A route that would make its channel the busiest yet pays this share of a bend per route over the
// current busiest (with one uniform pitch, which that widened; #444 keeps the pricing): a free neighboring channel is preferred, a bend is not
// traded for it. 0.5 measured best of 0 / 0.5 / 1 on the Stage 1/2 and Stage 3 fixtures.
const CONGESTION = 0.5
// A planned detour's run along any gap or row but its own costs this many bends a tile.
const GAP_STRAY = 8
// Past a held channel's room a track pushes a pin (#596): congestion there costs this many times more.
const HELD_ROOM = 16
// Refinement tries at most this many lines on each side of a run's current one.
const REFINE_REACH = 8
// Refinement evaluates at most this many moves per run in all.
const REFINE_BUDGET = 60
// An overflow route's relaxed search: each port line or node side taken past its capacity costs this
// many bends, so it takes room from other routes only where no free path exists.
const OVERUSE = 50
// Vision item 2's bar on bends per edge, and the extra cost (in bends) of each bend past it.
const MAX_BENDS = 4
const EXCESS_BEND = 3
const BEND_BUCKETS = MAX_BENDS + 2
// A search past ENCLOSURE_CHECK closed states asks whether its source is closed in (closedIn,
// below), flooding at most ENCLOSURE_TILES states; both counted, not timed, so routes stay
// deterministic. Searches that succeed rarely get that far (spec/all's 99th percentile: 858).
const ENCLOSURE_CHECK = 1000
const ENCLOSURE_TILES = 8192

/** `nb`: the index, among its edge's runs, of the run this end turns into (-1 at a port). */
interface End { port: boolean; sign: number; node: number; pos: number; nb: number }
interface Run {
  edge: number
  horizontal: boolean
  /** Tile row (horizontal) or tile column (vertical) the run lies in. */
  fam: number
  /** An overflow route's run: placed after the others, on a line it may share. */
  over: boolean
  /** Inclusive tile span along the run's axis, endpoint cells excluded. */
  lo: number
  hi: number
  /** The run's low and high ends: a port (node side) or a turn toward the low (-1) or high (+1) side. */
  a: End
  b: End
  line: number
  /** Index within its edge's runs. */
  k: number
  /** Channel runs: the overlap cluster's lowest and highest line (refinement stays inside). */
  cmin: number
  cmax: number
  /** Refinement caches: the line's coordinate, and the port coordinate at either end (NaN: a turn). */
  c: number
  p0: number
  p1: number
  /** Refinement cache: the run's extent along its axis (its two ends' coordinates, low first), drawn in by the 1e-6 tolerance. */
  e0: number
  e1: number
  /** A run on a planned port's line (#587): the line, fixed before the sweep; -1 for any other run. */
  pin: number
}

export function routeChannels(inp: ChannelRouteInput): ChannelRouting {
  const n = inp.col.length
  const E = inp.edgeEnds.length
  const empty: ChannelRouting = { tracksV: 0, tracksH: 0, minCol: 0, minRow: 0, channelTracksV: new Int32Array(1), channelTracksH: new Int32Array(1), lineReachX: new Float64Array(0), lineReachY: new Float64Array(0), failed: [], overflow: [], portClashes: 0, geometry: () => inp.edgeEnds.map(() => []), refine: () => {} }
  if (n === 0) return empty
  let minCol = Infinity, maxCol = -Infinity, minRow = Infinity, maxRow = -Infinity
  for (let i = 0; i < n; i++) {
    minCol = Math.min(minCol, inp.col[i]); maxCol = Math.max(maxCol, inp.col[i])
    minRow = Math.min(minRow, inp.row[i]); maxRow = Math.max(maxRow, inp.row[i])
  }
  const TX = 2 * (maxCol - minCol + 1) + 1
  const TY = 2 * (maxRow - minRow + 1) + 1
  const NT = TX * TY
  const tileOf = new Int32Array(n)
  const occ = new Int32Array(NT).fill(-1)
  for (let i = 0; i < n; i++) {
    tileOf[i] = (2 * (inp.row[i] - minRow) + 1) * TX + 2 * (inp.col[i] - minCol) + 1
    occ[tileOf[i]] = i
  }
  const s = inp.laneSpacing
  const nX = inp.portX.length, nY = inp.portY.length
  // Port lines a node side may use: within the side, 3 px from its corners (as the lattice router).
  const sideLines = (node: number, side: number): number[] => {
    const offs = side % 2 === 1 ? inp.portX : inp.portY
    const half = side % 2 === 1 ? inp.hw[node] : inp.hh[node]
    const out: number[] = []
    offs.forEach((o, k) => { if (Math.abs(o) <= half - 3) out.push(k) })
    return out
  }
  const sideCap = new Int32Array(n * 4)
  for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) sideCap[i * 4 + d] = sideLines(i, d).length
  const sideUse = new Int32Array(n * 4)

  // Tile sizes for path cost: cells span the largest node plus clearance, channels `lanes` tracks.
  const cellW = inp.maxW + 2 * inp.clearance, cellH = inp.maxH + 2 * inp.clearance
  const chan = inp.lanes * s
  const cx = new Float64Array(TX), cy = new Float64Array(TY)
  for (let x = 1; x < TX; x++) cx[x] = cx[x - 1] + ((x % 2 ? cellW : chan) + ((x - 1) % 2 ? cellW : chan)) / 2
  for (let y = 1; y < TY; y++) cy[y] = cy[y - 1] + ((y % 2 ? cellH : chan) + ((y - 1) % 2 ? cellH : chan)) / 2

  // Along a cell row (odd tile row) a route uses a row port line; along a cell column, a column
  // port line. Elsewhere it is in a channel.
  // A gap between two vertically stacked nodes (or two side by side) carries only those two nodes'
  // facing stubs, which share the lines of the wider side: its capacity is that side's lines.
  const capHArr = new Float64Array(NT).fill(Infinity), capVArr = new Float64Array(NT).fill(Infinity)
  for (let t = 0; t < NT; t++) {
    const tx = t % TX, ty = (t / TX) | 0
    if (ty % 2 === 1) capHArr[t] = nY
    if (tx % 2 === 1) capVArr[t] = nX
    if (tx % 2 === 1 && ty % 2 === 0 && ty > 0 && ty < TY - 1) {
      const up = occ[t - TX], down = occ[t + TX]
      if (up >= 0 && down >= 0) capVArr[t] = Math.max(sideCap[up * 4 + 1], sideCap[down * 4 + 3])
    }
    if (tx % 2 === 0 && ty % 2 === 1 && tx > 0 && tx < TX - 1) {
      const left = occ[t - 1], right = occ[t + 1]
      if (left >= 0 && right >= 0) capHArr[t] = Math.max(sideCap[left * 4 + 0], sideCap[right * 4 + 2])
    }
  }
  const capH = (t: number) => capHArr[t]
  const capV = (t: number) => capVArr[t]
  // A held grid's room per channel tile (tile * 2 + 1 when vertical), at least `lanes`; -1 where none is given.
  let roomOf: Float64Array | null = null
  if (inp.channelRoom) {
    roomOf = new Float64Array(NT * 2).fill(-1)
    for (let t = 0; t < NT; t++) {
      const tx = t % TX, ty = (t / TX) | 0
      if (ty % 2 === 0) roomOf[t * 2] = Math.max(inp.lanes, inp.channelRoom(false, minRow + ty / 2))
      if (tx % 2 === 0) roomOf[t * 2 + 1] = Math.max(inp.lanes, inp.channelRoom(true, minCol + tx / 2))
    }
  }
  const useH = new Int32Array(NT), useV = new Int32Array(NT)
  const thruH = new Int32Array(NT), thruV = new Int32Array(NT)
  const groupTiles = new Map<number, Set<number>>()
  // Most routes over one channel tile so far, per axis (the pitch is set by the busiest channel).
  let busiestH = 0, busiestV = 0
  // Per bus group, how many of its members end on each side of its hub (node * 4 + side): the
  // first member there takes one of the side's ports, the others share it.
  const groupSides = new Map<number, Map<number, number>>()
  // The node whose port edge `ei`'s group shares: its hub, or for a tree bus its source.
  const hubEnd = (ei: number): number => {
    const g = inp.groups[ei]
    if (g === undefined) return -1
    return inp.hubOf?.get(g) ?? inp.edgeEnds[ei]![0]
  }

  // An edge's planned ends, when ports are given (#587). Its sides are decided: no side capacity applies.
  // The planned ends in use: the plan's, until the order of each side's ends is set from the paths (below).
  const ports: Array<readonly [PlannedEnd, PlannedEnd] | null> | null = inp.ports ? [...inp.ports] : null
  const planned = (ei: number) => ports?.[ei] ?? null
  // The tile next to a node's cell on one side: where a planned end's stub runs.
  const beside = (t: number, side: number) => {
    const nx = (t % TX) + DX[side], ny = ((t / TX) | 0) + DY[side]
    return nx < 0 || ny < 0 || nx >= TX || ny >= TY ? -1 : ny * TX + nx
  }
  // A planned end's stub (the move out of its source cell, and the move into its target cell's stub tile
  // along the port's axis, and the turn there) is not capacity-checked: the plan placed it on its own line.
  // The gap between two stacked nodes counts both sides' stubs against the wider side's lines, which the
  // plan's facing sides need not fit (#587).
  const stubOf = (ei: number) => {
    const pp = planned(ei)
    if (!pp) return null
    const [src, dst] = inp.edgeEnds[ei]!
    return { src: tileOf[src], dstAdj: beside(tileOf[dst], pp[1].side), entry: (pp[1].side + 2) % 4 }
  }
  // Lines the planned stubs hold in the tile beside their cell, per tile and axis (tile * 2 + 1 vertical):
  // reserved before any route is searched, so a through route never takes a line a stub routed later
  // needs (#587). A line two stubs share (bus mates, stacked ends, facing sides) counts once.
  const reserved = new Int32Array(NT * 2)
  // The edges whose stubs hold each line there (tile * 2 + axis -> line -> edges).
  const stubLines = new Map<number, Map<number, number[]>>()
  const lineOfEnd = (end: PlannedEnd) => nearestLine(end.side % 2 === 1 ? inp.portX : inp.portY, end.offset)
  if (inp.ports) {
    inp.ports.forEach((pp, ei) => {
      const ends = inp.edgeEnds[ei]
      if (!pp || !ends) return
      for (let k = 0; k < 2; k++) {
        const t = beside(tileOf[ends[k]], pp[k].side)
        if (t < 0) continue
        const key = t * 2 + (pp[k].side % 2 === 1 ? 1 : 0)
        const at = stubLines.get(key) ?? stubLines.set(key, new Map()).get(key)!
        const line = lineOfEnd(pp[k])
        ;(at.get(line) ?? at.set(line, []).get(line)!).push(ei)
      }
    })
    for (const [key, at] of stubLines) reserved[key] = at.size
  }
  // The lines a routed edge's first and last straight runs take on their way from or to their ports, per tile
  // they pass (tile * 2 + axis -> line -> edges): kept as routes are applied and taken back.
  const runLines = new Map<number, Map<number, number[]>>()
  // A planned end's straight run past its own stub tile stays on its port's line there: not across a tile
  // where another edge's stub holds that line, or another routed edge's straight run from or to its port runs
  // along it (two facing stubs a cell apart, #587). A bus mate's is its own.
  const lineHeld = (t: number, horizontal: boolean, line: number, ei: number) => {
    const key = t * 2 + (horizontal ? 0 : 1)
    const g = inp.groups[ei]
    const other = (e: number) => e !== ei && (g === undefined || inp.groups[e] !== g)
    return !!stubLines.get(key)?.get(line)?.some(other) || !!runLines.get(key)?.get(line)?.some(other)
  }
  const sideFree = (node: number, side: number, g: number | undefined) => {
    if (g !== undefined && (groupSides.get(g)?.get(node * 4 + side) ?? 0) > 0) return true
    return sideUse[node * 4 + side] < sideCap[node * 4 + side]
  }
  const room = (t: number, horizontal: boolean, g: number | undefined) => {
    if (g !== undefined && groupTiles.get(g)?.has(t * 2 + (horizontal ? 0 : 1))) return true
    return horizontal ? useH[t] + reserved[t * 2] < capH(t) : useV[t] + reserved[t * 2 + 1] < capV(t)
  }

  // ─── path search ───────────────────────────────────────────────────────────
  // Search states are (tile, direction, bends so far capped at BEND_BUCKETS - 1); paths keep (tile, direction).
  const NS = NT * 4 * BEND_BUCKETS
  const gScore = new Float64Array(NS)
  const cameFrom = new Int32Array(NS)
  const seen = new Int32Array(NS) // stamp: gScore valid
  const done = new Int32Array(NS) // stamp: closed
  let stamp = 0
  const heap = new StateHeap()

  type Path = { states: number[] }
  const paths: Array<Path | null> = inp.edgeEnds.map(() => null)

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
    const g = inp.groups[ei], hub = hubEnd(ei)
    const sT = tileOf[src], tT = tileOf[dst]
    const gs = hub === src ? g : undefined, gd = hub === dst ? g : undefined
    floodStamp++
    let head = 0, tail = 0
    // Enter tile nv moving nd; true when that reaches the target.
    const pp = planned(ei)
    const stub = stubOf(ei)
    // `fromSource`: the move out of the source cell (a planned stub, not capacity-checked).
    const enter = (nv: number, nd: number, fromSource = false): boolean => {
      if (nv === tT) return pp ? (nd + 2) % 4 === pp[1].side : sideFree(dst, (nd + 2) % 4, gd)
      if (occ[nv] >= 0) return false
      if (!(stub && (fromSource || (nv === stub.dstAdj && nd === stub.entry))) && !room(nv, nd % 2 === 0, g)) return false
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
      if (nv >= 0 && (pp ? d === pp[0].side : sideFree(src, d, gs)) && enter(nv, d, true)) return false
    }
    while (head < tail) {
      if (tail > ENCLOSURE_TILES) return false
      const st = floodQueue[head++]
      const v = st >> 1, axis = st & 1
      for (let nd = 0; nd < 4; nd++) {
        if (nd % 2 !== axis && !(stub && v === stub.dstAdj && nd === stub.entry) && !room(v, nd % 2 === 0, g)) continue // a turn needs room both ways
        const nv = step(v, nd)
        if (nv >= 0 && enter(nv, nd)) return false
      }
    }
    return true
  }

  // `relaxed`: port lines and node sides past their capacity cost OVERUSE each instead of being
  // closed (node cells stay closed), so the path found is the one needing the least room taken
  // from other routes (an overflow route, below).
  const search = (ei: number, relaxed = false): Path | null => {
    const [src, dst] = inp.edgeEnds[ei]!
    const g = inp.groups[ei]
    const hub = hubEnd(ei)
    const pp = planned(ei)
    const stub = stubOf(ei)
    const sT = tileOf[src], tT = tileOf[dst]
    if (sT === tT) return null // two nodes on one cell: never routed (the caller keeps cells distinct)
    const srcLine = pp ? lineOfEnd(pp[0]) : -1, dstLine = pp ? lineOfEnd(pp[1]) : -1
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
    // A planned detour's gap, as a tile row (along rows) or column; -1 for none. A bus member follows its bus.
    const gp = pp && g === undefined ? inp.gaps?.[ei] : undefined
    const gapTile = gp ? (gp.row ? 2 * (gp.at + 0.5 - minRow) : 2 * (gp.at + 0.5 - minCol)) : -1
    const ttx = tT % TX, tty = (tT / TX) | 0
    const h = (t: number) => Math.abs(cx[t % TX] - cx[ttx]) + Math.abs(cy[(t / TX) | 0] - cy[tty])
    stamp++
    heap.clear()
    for (let d = 0; d < 4; d++) {
      let g0 = 0
      if (pp) { if (d !== pp[0].side) continue }
      else if (!sideFree(src, d, hub === src ? g : undefined)) { if (!relaxed) continue; g0 = OVERUSE * inp.bendPenalty }
      const st = (sT * 4 + d) * BEND_BUCKETS
      seen[st] = stamp; gScore[st] = g0; cameFrom[st] = -1
      heap.push(g0 + h(sT), g0, st)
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
          if (pp) {
            if ((nd + 2) % 4 !== pp[1].side) continue
            if (!turn && runHeld(st, dstLine)) { if (!relaxed) continue; over++ }
          }
          else if (!sideFree(dst, (nd + 2) % 4, hub === dst ? g : undefined)) { if (!relaxed) continue; over++ }
        }
        else if (occ[nv] >= 0) continue
        else {
          if (pp && !turn && v !== sT && bends === 0 && lineHeld(nv, horizontal, srcLine, ei)) { if (!relaxed) continue; over++ }
          if (!(stub && (v === sT || (nv === stub.dstAdj && nd === stub.entry))) && !room(nv, horizontal, g)) { if (!relaxed) continue; over++ }
        }
        if (turn && v !== sT && !(stub && v === stub.dstAdj && nd === stub.entry) && !room(v, horizontal, g)) { if (!relaxed) continue; over++ }
        let cost = horizontal ? Math.abs(cx[nx] - cx[tx]) : Math.abs(cy[ny] - cy[ty])
        cost += over * OVERUSE * inp.bendPenalty
        if (gapTile >= 0 && horizontal === gp!.row && (gp!.row ? ny : nx) !== gapTile) cost += GAP_STRAY * inp.bendPenalty
        // Crossings: passing straight through a tile crosses every route that passes straight
        // through it the other way. Routes that turn in it cross or not by line order, which the
        // assignment below decides (pricing them here measured worse: more detours and bends).
        // A bend past MAX_BENDS (vision item 2: at most 4 on any edge) costs EXCESS_BEND bends more.
        if (turn && v !== sT) cost += inp.bendPenalty * (bends >= MAX_BENDS ? 1 + EXCESS_BEND : 1)
        // The move into a planned target's cell from its stub tile is priced like a turn: the routes it
        // passes there are crossed or not by line order, as any path into that side would (#587: a path that
        // turned in the stub tile and came back into it looped round its own source to skip the charge).
        else if (v !== sT && !(pp && nv === tT)) cost += crossPen * (horizontal ? thruV[v] : thruH[v])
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
    const [src, dst] = inp.edgeEnds[ei]!
    const seenTiles = g !== undefined ? (groupTiles.get(g) ?? groupTiles.set(g, new Set()).get(g)!) : null
    const use = (t: number, horizontal: boolean) => {
      if (seenTiles) { const k = t * 2 + (horizontal ? 0 : 1); if (seenTiles.has(k)) return; seenTiles.add(k) }
      if (horizontal) useH[t] += sign; else useV[t] += sign
      if (sign > 0 && horizontal && capH(t) === Infinity) busiestH = Math.max(busiestH, useH[t])
      if (sign > 0 && !horizontal && capV(t) === Infinity) busiestV = Math.max(busiestV, useV[t])
    }
    // A planned stub's own line is reserved above: the stub tiles count only the routes' other axis.
    const stub = stubOf(ei)
    for (let k = 1; k < st.length - 1; k++) {
      const t = st[k] >> 2, d = st[k] & 3, nd = st[k + 1] & 3
      const srcStub = !!stub && k === 1, dstStub = !!stub && t === stub.dstAdj && nd === stub.entry
      if (!srcStub && !(dstStub && d === nd)) use(t, d % 2 === 0)
      if (nd !== d && !dstStub) use(t, nd % 2 === 0)
      else if (d % 2 === 0) thruH[t] += sign; else thruV[t] += sign
    }
    // Node sides: a bus shares its hub's side (one port for the group); every other end takes a port.
    const hub = hubEnd(ei)
    const end = (node: number, key: number) => {
      if (node !== hub) { sideUse[key] += sign; return }
      const on = groupSides.get(g!) ?? groupSides.set(g!, new Map()).get(g!)!
      const before = on.get(key) ?? 0
      on.set(key, before + sign)
      if (before === 0 && sign > 0) sideUse[key] += 1
      else if (before === 1 && sign < 0) sideUse[key] -= 1
    }
    end(src, src * 4 + (st[0] & 3))
    end(dst, dst * 4 + (((st[st.length - 1] & 3) + 2) % 4))
    // The first and last straight runs, on their port lines, through every tile they pass (the one they turn
    // in too), past the stub tile: what lineHeld keeps a later edge's straight run off.
    const pp = planned(ei)
    if (!pp) return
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

  const failed: number[] = []
  for (const ei of inp.order) {
    if (!inp.edgeEnds[ei]) continue
    const p = search(ei)
    if (!p) { failed.push(ei); continue }
    paths[ei] = p
    apply(ei, p, 1)
  }
  // Rip-up and re-route: an early route committed to crossings before the routes it crosses
  // existed. Re-route each crossing edge against all the others; keep the new path only when it
  // crosses less. Two passes, in route order; bus members stay.
  for (let pass = 0; pass < 2; pass++) {
    let changed = false
    for (const ei of inp.order) {
      const p = paths[ei]
      if (!p || inp.groups[ei] !== undefined) continue
      apply(ei, p, -1)
      const before = crossingsOf(p)
      if (before === 0) { apply(ei, p, 1); continue }
      const alt = search(ei)
      if (alt && crossingsOf(alt) < before) { paths[ei] = alt; apply(ei, alt, 1); changed = true }
      else apply(ei, p, 1)
    }
    if (!changed) break
  }

  // Overflow routes (#563): an edge still without a path takes the one that overuses the fewest port
  // lines and node sides (relaxed search), around every node, after every other route; its runs take
  // their lines last and share one only where none is free. Counted as overflow, not routed.
  const overflow: number[] = []
  const noPath: number[] = []
  for (const ei of failed) {
    const p = inp.overflow ? search(ei, true) : null
    if (!p) { noPath.push(ei); continue }
    paths[ei] = p
    apply(ei, p, 1)
    overflow.push(ei)
  }
  const overflowSet = new Set(overflow)

  // Port order from the paths (#587): a side's ends keep the plan's lines, dealt out by where each path turns
  // first. Ends whose path turns toward the side's low end (left, or up) take its lowest lines, then those
  // going straight on (when their lines stay free along the way), then those turning high; within each, the
  // plan's order. Two ends in the other order
  // cross by their first turns whatever lines the channel gives them. Bus members keep their lines.
  // Each planned end's first turn: -1 toward the side's low end, 0 straight on, +1 high (key edge * 2 + end).
  const turnClass = new Map<number, number>()
  if (ports) {
    const sideEnds = new Map<number, Array<{ ei: number; k: 0 | 1; turn: number }>>()
    const sign = (d: number) => (d === 0 || d === 1 ? 1 : -1)
    for (let ei = 0; ei < E; ei++) {
      const pp = ports[ei], p = paths[ei]
      if (!pp || !p || inp.groups[ei] !== undefined) continue
      const st = p.states, L = st.length
      const [src, dst] = inp.edgeEnds[ei]!
      if (L < 3) continue
      const out = st[2] & 3, into = st[L - 2] & 3
      const ends: Array<[number, 0 | 1, number]> = [
        [src, 0, out === pp[0].side ? 0 : sign(out)],
        [dst, 1, into === (pp[1].side + 2) % 4 ? 0 : -sign(into)],
      ]
      for (const [node, k, turn] of ends) {
        turnClass.set(ei * 2 + k, turn)
        const key = node * 4 + pp[k].side
        ;(sideEnds.get(key) ?? sideEnds.set(key, []).get(key)!).push({ ei, k, turn })
      }
    }
    // Whether an end's straight run past its stub tile would cross another edge's stub on `line`.
    const straightHeld = (ei: number, k: 0 | 1, line: number) => {
      const st = paths[ei]!.states, L = st.length, d = st[k === 0 ? 1 : L - 1] & 3
      const horizontal = d % 2 === 0
      if (k === 0) { for (let j = 2; j < L - 1 && (st[j] & 3) === d; j++) if (lineHeld(st[j] >> 2, horizontal, line, ei)) return true }
      else for (let j = L - 3; j > 0 && (st[j + 1] & 3) === d; j--) if (lineHeld(st[j] >> 2, horizontal, line, ei)) return true
      return false
    }
    for (const all of sideEnds.values()) {
      const at = (x: { ei: number; k: 0 | 1 }) => ports[x.ei]![x.k].offset
      const order = (list: typeof all) => [...list].sort((u, w) => u.turn - w.turn || at(u) - at(w) || u.ei - w.ei || u.k - w.k)
      // Ends going straight on, between the others, when each new line is free along their straight run;
      // else they keep their lines (the search kept those runs off other stubs' lines).
      let list = all
      const offsets0 = all.map(at).sort((u, w) => u - w)
      const ideal = order(all)
      const pitch = (o: number) => lineOfEnd({ side: ports[all[0].ei]![all[0].k].side, offset: o })
      if (ideal.some((x, j) => x.turn === 0 && at(x) !== offsets0[j] && straightHeld(x.ei, x.k, pitch(offsets0[j])))) list = all.filter(x => x.turn !== 0)
      if (list.length < 2) continue
      const offsets = list.map(at).sort((u, w) => u - w)
      const dealt = order(list)
      dealt.forEach((x, j) => {
        const pp = ports[x.ei]!
        const end = { side: pp[x.k].side, offset: offsets[j] }
        ports[x.ei] = x.k === 0 ? [end, pp[1]] : [pp[0], end]
      })
    }
  }
  // Stubs fixed on one planned line over one tile, of two edges (not bus mates): two facing sides the plan
  // could not keep apart (a full side, #587). They are collinear, and stay apart only by where they turn.
  const sharedStubs: Array<[Run, Run]> = []
  // Stubs that share their line with a stacked end of their side (the plan's ends of a full node): their turn runs
  // take the channel tracks nearest the node, so the stem they share is as short as it can be.
  const stackedStubs = new Set<Run>()
  // Two stubs of one node side on one line: ends the plan stacked (PortPlan.stacked, reported as such).
  const portNode = (r: Run) => (r.a.port !== r.b.port ? (r.a.port ? r.a.node : r.b.node) : -1)
  const stackedWith = (r: Run, q: Run) => portNode(r) >= 0 && portNode(r) === portNode(q)
  let portClashes = 0
  failed.length = 0
  failed.push(...noPath)

  // ─── runs ──────────────────────────────────────────────────────────────────
  const runsOf: Array<Run[] | null> = inp.edgeEnds.map(() => null)
  const families = new Map<number, Run[]>()
  const famKey = (horizontal: boolean, fam: number) => (horizontal ? 0 : 1) + 2 * fam
  // Straight edges split into a jog between their two ports' lines (below).
  const jogged = new Set<number>()
  for (let ei = 0; ei < E; ei++) {
    const p = paths[ei]
    if (!p) continue
    const [src, dst] = inp.edgeEnds[ei]!
    const st = p.states
    const runs: Run[] = []
    // Group consecutive moves of one direction; a run covers the tiles it enters, plus the tile it
    // turned in (the first run starts at the source cell, which is excluded).
    let k = 1
    while (k < st.length) {
      const d = st[k] & 3
      let j = k
      while (j + 1 < st.length && (st[j + 1] & 3) === d) j++
      const horizontal = d % 2 === 0
      const startTile = st[k - 1] >> 2, endTile = st[j] >> 2
      const along = (t: number) => (horizontal ? t % TX : (t / TX) | 0)
      const fam = horizontal ? ((startTile / TX) | 0) : startTile % TX
      let from = along(startTile), to = along(endTile)
      if (k === 1) from += d < 2 ? 1 : -1 // leave the source cell out
      if (j === st.length - 1) to += d < 2 ? -1 : 1 // and the target cell
      // Ends in travel order: start (port or turn), finish (port or turn); sign is the side the
      // route continues to, perpendicular to this run.
      const prevD = k === 1 ? -1 : st[k - 1] & 3
      const nextD = j === st.length - 1 ? -1 : st[j + 1] & 3
      // Coming from direction prevD means the route is on the side opposite to prevD's motion.
      const startSign = prevD < 0 ? 0 : prevD === 1 || prevD === 0 ? -1 : 1
      const finishSign = nextD < 0 ? 0 : nextD === 1 || nextD === 0 ? 1 : -1
      const startEnd: End = { port: k === 1, sign: startSign, node: k === 1 ? src : -1, pos: from, nb: k === 1 ? -1 : runs.length - 1 }
      const finishEnd: End = { port: j === st.length - 1, sign: finishSign, node: j === st.length - 1 ? dst : -1, pos: to, nb: j === st.length - 1 ? -1 : runs.length + 1 }
      // `a` is the low end: on a run of one tile, the start when the route travels toward higher tiles.
      const [lo, hi, a, b] = from < to || (from === to && d < 2) ? [from, to, startEnd, finishEnd] : [to, from, finishEnd, startEnd]
      runs.push({ edge: ei, over: overflowSet.has(ei), horizontal, fam, lo, hi, a, b, line: 0, k: runs.length, cmin: 0, cmax: 0, c: 0, p0: NaN, p1: NaN, e0: NaN, e1: NaN, pin: -1 })
      k = j + 1
    }
    const pp = planned(ei)
    if (pp) {
      // The first and last runs lie on their planned ports' lines (#587). A straight edge whose two ports are
      // on different lines jogs between them in the first channel it crosses: one run on each line and a
      // run across the channel, which takes a track there like any other.
      const lineOf = (r: Run, end: PlannedEnd) => nearestLine(r.horizontal ? inp.portY : inp.portX, end.offset)
      const first = runs[0], last = runs[runs.length - 1]
      const la = lineOf(first, pp[0]), lb = lineOf(last, pp[1])
      if (runs.length === 1 && la !== lb) {
        jogged.add(ei)
        const r = runs[0], d = st[1] & 3, up = d < 2
        let jog = up ? r.lo : r.hi
        if (jog % 2 === 1) jog += up ? 1 : -1
        const toward = lb > la ? 1 : -1
        const startSide = up ? -1 : 1 // the side a run continuing in direction d came from
        const mk = (horizontal: boolean, fam: number, from: number, to: number, start: End, finish: End, k: number, pin: number, inc: boolean): Run => {
          const [lo, hi, a, b] = from < to || (from === to && inc) ? [from, to, start, finish] : [to, from, finish, start]
          return { edge: ei, over: overflowSet.has(ei), horizontal, fam, lo, hi, a, b, line: 0, k, cmin: 0, cmax: 0, c: 0, p0: NaN, p1: NaN, e0: NaN, e1: NaN, pin }
        }
        const srcEnd = up ? r.a : r.b, dstEnd = up ? r.b : r.a
        runs.length = 0
        runs.push(mk(r.horizontal, r.fam, srcEnd.pos, jog, srcEnd, { port: false, sign: toward, node: -1, pos: jog, nb: 1 }, 0, la, up))
        runs.push(mk(!r.horizontal, jog, r.fam, r.fam, { port: false, sign: startSide, node: -1, pos: r.fam, nb: 0 }, { port: false, sign: -startSide, node: -1, pos: r.fam, nb: 2 }, 1, -1, toward > 0))
        runs.push(mk(r.horizontal, r.fam, jog, dstEnd.pos, { port: false, sign: -toward, node: -1, pos: jog, nb: 1 }, dstEnd, 2, lb, up))
      } else {
        first.pin = la
        last.pin = lb
      }
    }
    for (const run of runs) {
      const key = famKey(run.horizontal, run.fam)
      ;(families.get(key) ?? families.set(key, []).get(key)!).push(run)
    }
    runsOf[ei] = runs
  }

  // ─── line assignment ───────────────────────────────────────────────────────
  // Crossing cost of putting run x on the low side of run y: an end of x that turns toward the
  // high side inside y's span crosses y, and so does an end of y turning low inside x's span.
  // Ends are compared by tile, and within one tile by the line they turn on when that is fixed (a turn into a
  // planned stub, #587: the ends of one side turn in one tile, in the order of their ports): a run's port end
  // reaches past its tile, into the cell.
  const endAt = (r: Run, e: End, low: boolean): number => {
    if (e.port) return e.pos + (low ? -0.5 : 0.5)
    const pin = e.nb >= 0 ? runsOf[r.edge]![e.nb].pin : -1
    if (pin < 0) return e.pos
    const n = r.horizontal ? nX : nY
    return e.pos + (pin + 1) / (n + 1) - 0.5
  }
  const inside = (x: Run, e: End, y: Run) => {
    const at = endAt(x, e, e === x.a)
    return at > endAt(y, y.a, true) && at < endAt(y, y.b, false)
  }
  const costLow = (x: Run, y: Run) =>
    (x.a.sign > 0 && inside(x, x.a, y) ? 1 : 0) + (x.b.sign > 0 && inside(x, x.b, y) ? 1 : 0) +
    (y.a.sign < 0 && inside(y, y.a, x) ? 1 : 0) + (y.b.sign < 0 && inside(y, y.b, x) ? 1 : 0)
  const overlaps = (x: Run, y: Run) => x.lo <= y.hi && y.lo <= x.hi
  const sameBus = (x: Run, y: Run) => inp.groups[x.edge] !== undefined && inp.groups[x.edge] === inp.groups[y.edge]

  // A run ending on a node side may use only that side's port lines.
  const allowedLines = (r: Run): boolean[] => {
    const lines = r.horizontal ? nY : nX
    const ok = new Array<boolean>(lines).fill(true)
    for (const e of [r.a, r.b]) {
      if (!e.port) continue
      const side = r.horizontal ? (e === r.a ? 0 : 2) : (e === r.a ? 1 : 3)
      const mine = new Set(sideLines(e.node, side))
      for (let k2 = 0; k2 < lines; k2++) if (!mine.has(k2)) ok[k2] = false
    }
    return ok
  }

  let tracksV = 0, tracksH = 0
  // Per channel (an even tile column or row, k = tile / 2), the tracks it needs.
  const channelTracksV = new Int32Array((TX + 1) / 2), channelTracksH = new Int32Array((TY + 1) / 2)
  const famKeys = [...families.keys()].sort((p, q) => p - q)
  for (const key of famKeys) {
    const runs = families.get(key)!
    const horizontal = key % 2 === 0
    const fam = key >> 1
    const fixed = horizontal ? fam % 2 === 1 : fam % 2 === 1
    // Rank: how much each run wants the low side, against every run it overlaps (bus mates excluded).
    runs.sort((p, q) => p.lo - q.lo || p.hi - q.hi || p.edge - q.edge)
    const want = new Float64Array(runs.length)
    for (let i = 0; i < runs.length; i++) {
      for (let j = i + 1; j < runs.length && runs[j].lo <= runs[i].hi; j++) {
        if (sameBus(runs[i], runs[j])) continue
        const d = costLow(runs[j], runs[i]) - costLow(runs[i], runs[j])
        want[i] += d; want[j] -= d
      }
    }
    const pref = (r: Run) => r.a.sign + r.b.sign
    const idx = runs.map((_, i) => i)
    idx.sort((p, q) => want[q] - want[p] || pref(runs[p]) - pref(runs[q]) || runs[p].lo - runs[q].lo || runs[p].edge - runs[q].edge)
    // Overlap clusters (connected spans), each centred on its own.
    const cluster = new Int32Array(runs.length)
    let c = -1, reach = -Infinity
    for (let i = 0; i < runs.length; i++) { if (runs[i].lo > reach) c++; cluster[i] = c; reach = Math.max(reach, runs[i].hi) }
    const clusterSize = new Int32Array(c + 1)
    for (let i = 0; i < runs.length; i++) clusterSize[cluster[i]]++
    const placed: number[] = []
    const lineOfRun = new Int32Array(runs.length)
    const rankInCluster = new Int32Array(runs.length)
    const counted = new Int32Array(c + 1)
    for (const i of idx) rankInCluster[i] = counted[cluster[i]]++
    if (!fixed) {
      // Channel: the left-edge algorithm (runs by span start, each on a free track), which uses
      // exactly as many tracks as the most runs over any one tile. Among the free tracks a run takes
      // the one nearest its rank's share of the cluster; refinement below fixes the order exactly.
      const density = new Int32Array(c + 1)
      {
        const evs: Array<[number, number, number]> = []
        for (let i = 0; i < runs.length; i++) { evs.push([runs[i].lo, 1, cluster[i]]); evs.push([runs[i].hi + 1, -1, cluster[i]]) }
        evs.sort((p, q) => p[0] - q[0] || p[1] - q[1])
        const cur = new Int32Array(c + 1)
        for (const [, d, cl] of evs) { cur[cl] += d; density[cl] = Math.max(density[cl], cur[cl]) }
      }
      const freeAt: number[][] = Array.from({ length: c + 1 }, (_, cl) => new Array<number>(density[cl]).fill(-Infinity)) // track -> span end
      const ownerAt: number[][] = Array.from({ length: c + 1 }, (_, cl) => new Array<number>(density[cl]).fill(-1)) // track -> bus group of its last run, or -1
      const mates = new Map<number, number>() // bus group -> track, per cluster key
      for (let i = 0; i < runs.length; i++) {
        const cl = cluster[i], r = runs[i]
        const g = inp.groups[r.edge]
        const mateKey = g !== undefined ? g * (c + 1) + cl : -1
        // A bus member shares its group's track only while no other route holds it over this span.
        if (mateKey >= 0 && mates.has(mateKey)) {
          const t = mates.get(mateKey)!
          if (freeAt[cl][t] < r.lo || ownerAt[cl][t] === g) {
            lineOfRun[i] = t; freeAt[cl][t] = Math.max(freeAt[cl][t], r.hi); ownerAt[cl][t] = g!
            continue
          }
        }
        const want01 = clusterSize[cl] > 1 ? rankInCluster[i] / (clusterSize[cl] - 1) : 0.5
        const target = want01 * (density[cl] - 1)
        let best = -1
        for (let t = 0; t < density[cl]; t++) if (freeAt[cl][t] < r.lo && (best < 0 || Math.abs(t - target) < Math.abs(best - target))) best = t
        if (best < 0) { best = freeAt[cl].length; freeAt[cl].push(-Infinity); ownerAt[cl].push(-1) } // a bus mate's extended span
        lineOfRun[i] = best; freeAt[cl][best] = r.hi; ownerAt[cl][best] = g ?? -1
        if (mateKey >= 0) mates.set(mateKey, best)
      }
      // Centre each cluster: lines are track indices relative to the channel middle.
      const lo = new Int32Array(c + 1).fill(1 << 30), hi = new Int32Array(c + 1).fill(-(1 << 30))
      for (let i = 0; i < runs.length; i++) { lo[cluster[i]] = Math.min(lo[cluster[i]], lineOfRun[i]); hi[cluster[i]] = Math.max(hi[cluster[i]], lineOfRun[i]) }
      for (let i = 0; i < runs.length; i++) {
        const mid = (lo[cluster[i]] + hi[cluster[i]]) / 2
        runs[i].line = lineOfRun[i] - mid
        runs[i].cmin = lo[cluster[i]] - mid; runs[i].cmax = hi[cluster[i]] - mid
      }
      let need = 0
      for (let k2 = 0; k2 <= c; k2++) need = Math.max(need, hi[k2] - lo[k2] + 1)
      if (horizontal) { tracksH = Math.max(tracksH, need); channelTracksH[fam / 2] = need } else { tracksV = Math.max(tracksV, need); channelTracksV[fam / 2] = need }
    } else {
      // Port lines: a fixed set, and a run ending on a node side may use only that side's lines,
      // which are the band of lines around the centre that fits the side. The bands are nested, so
      // the assignment is the left-edge sweep with the most constrained run first at each span
      // start, each run taking the OUTERMOST free line its band allows: the central lines stay free
      // for the narrow sides that can use nothing else. (Ranking by crossings here failed lines that
      // were there: a through route took a central line a narrow card needed.) Crossing order is
      // left to the exact refinement below.
      const lines = horizontal ? nY : nX
      const centre = (lines - 1) / 2
      const allowedOf = runs.map(r => allowedLines(r))
      const width = allowedOf.map(ok => ok.filter(Boolean).length)
      // Runs on planned ports first, each on its port's line: the sweep places the others round them.
      const pinned = (i: number) => Number(runs[i].pin < 0)
      const sweep = runs.map((_, i) => i).sort((p, q) => pinned(p) - pinned(q) || Number(runs[p].over) - Number(runs[q].over) || runs[p].lo - runs[q].lo || width[p] - width[q] || runs[p].edge - runs[q].edge)
      for (const i of sweep) {
        const r = runs[i]
        if (r.pin >= 0) {
          r.line = r.pin
          for (const j of placed) {
            if (runs[j].pin !== r.pin || !overlaps(r, runs[j]) || sameBus(r, runs[j]) || runs[j].edge === r.edge) continue
            if (stackedWith(r, runs[j])) { stackedStubs.add(r); stackedStubs.add(runs[j]) }
            else sharedStubs.push([r, runs[j]])
          }
          placed.push(i)
          continue
        }
        const ok = allowedOf[i]
        const taken = new Array<boolean>(lines).fill(false)
        let mateLine = -1
        for (const j of placed) {
          if (!overlaps(r, runs[j]) || runs[j].line < 0) continue
          if (sameBus(r, runs[j])) { mateLine = runs[j].line; continue }
          taken[runs[j].line] = true
        }
        let best = -1
        if (mateLine >= 0 && ok[mateLine] && !taken[mateLine]) best = mateLine
        if (best < 0) {
          const towardLow = r.a.sign + r.b.sign < 0
          for (let k2 = 0; k2 < lines; k2++) {
            if (!ok[k2] || taken[k2]) continue
            const d = Math.abs(k2 - centre), bd = best < 0 ? -1 : Math.abs(best - centre)
            if (best < 0 || d > bd + 1e-9 || (Math.abs(d - bd) < 1e-9 && (towardLow ? k2 < best : k2 > best))) best = k2
          }
        }
        if (best < 0) {
          // No free line: the run shares the allowed line it overlaps least, as an overflow run does, and
          // never a planned port's line where another will do. Its edge is drawn and counted as overflow
          // (#587: a path with no free line was left failed and drawn as a direct L through the nodes).
          let least = Infinity
          for (let k2 = 0; k2 < lines; k2++) {
            if (!ok[k2]) continue
            let shared = 0, port = 0
            for (const j of placed) if (runs[j].line === k2 && overlaps(r, runs[j])) { shared += Math.min(r.hi, runs[j].hi) - Math.max(r.lo, runs[j].lo) + 1; if (runs[j].pin >= 0) port = 1 }
            const cost = port * 1e9 + shared
            if (cost < least) { least = cost; best = k2 }
          }
          if (best >= 0 && !overflowSet.has(r.edge)) { overflowSet.add(r.edge); overflow.push(r.edge) }
        }
        if (best < 0) { failed.push(r.edge); r.line = -1 } else r.line = best
        placed.push(i)
      }
    }
  }
  // Runs of a failed edge leave their lines to nobody: they are simply not drawn.
  const failedSet = new Set(failed)

  // Two facing stubs on one line (sharedStubs) do not overlap when the one from the low side (the node above,
  // or on the left) turns into the channel between them before the other: its turn run on the lower line.
  // Each such pair is an order the refinement keeps; one the assignment left the wrong way round is swapped
  // when both runs fit on each other's lines, and counted when not (`portClashes`).
  const stubOrder: Array<[Run, Run]> = []
  // An edge whose stub shares a facing side's line over a tile is drawn on it: counted as overflow.
  const clash = (ei: number) => { portClashes++; if (!overflowSet.has(ei)) { overflowSet.add(ei); overflow.push(ei) } }
  for (const [p, q] of sharedStubs) {
    const turnOf = (r: Run) => { const rs = runsOf[r.edge]!; return r.k === 0 ? rs[1] : rs[r.k - 1] }
    // A stub from a right or bottom side (0, 1) leaves a node on its low side; one into such a side enters it.
    const lowOf = (r: Run) => planned(r.edge)![r.k === 0 ? 0 : 1].side < 2
    const lowP = lowOf(p), lowQ = lowOf(q)
    const tp = turnOf(p), tq = turnOf(q)
    if (lowP === lowQ || !tp || !tq || tp.horizontal !== tq.horizontal || tp.fam !== tq.fam || tp.fam % 2 !== 0) { clash(q.edge); continue }
    const [lo, hi] = lowP ? [tp, tq] : [tq, tp]
    if (lo.line > hi.line) {
      // Move one of them past the other: the low run to a free line above the high one, or the reverse,
      // nearest first, inside its cluster (which keeps the channel's track count).
      const free = (r: Run, L: number) => !families.get(famKey(r.horizontal, r.fam))!.some(x => x !== r && Math.abs(x.line - L) < 1e-9 && overlaps(x, r) && !sameBus(x, r))
      // The nearest free line from `from` toward `to` (`to` the cluster's edge; none when `from` is past it).
      const moveTo = (r: Run, from: number, to: number, step: 1 | -1) => {
        const was = r.line
        for (let L = from; step > 0 ? L <= to + 1e-9 : L >= to - 1e-9; L += step) {
          if (!free(r, L)) continue
          r.line = L
          if (stubOrder.every(([u, w]) => u.line < w.line)) return true
        }
        r.line = was
        return false
      }
      // Or trade lines with one run that holds a line past the other (each must fit on the other's line).
      const trade = (r: Run, better: (L: number) => boolean) => {
        const fam = families.get(famKey(r.horizontal, r.fam))!
        const cands = fam.filter(x => x !== lo && x !== hi && x.pin < 0 && inp.groups[x.edge] === undefined && better(x.line) && x.cmin === r.cmin && x.cmax === r.cmax)
        cands.sort((u, w) => Math.abs(u.line - r.line) - Math.abs(w.line - r.line) || u.edge - w.edge)
        for (const x of cands) {
          const fitsOn = (y: Run, L: number, other: Run) => !fam.some(z => z !== y && z !== other && Math.abs(z.line - L) < 1e-9 && overlaps(z, y) && !sameBus(z, y))
          if (!fitsOn(r, x.line, x) || !fitsOn(x, r.line, r)) continue
          const l = r.line; r.line = x.line; x.line = l
          if (stubOrder.every(([u, w]) => u.line < w.line)) return true
          x.line = r.line; r.line = l
        }
        return false
      }
      // A channel too full for either: a new track for the high run, past every run it must follow (the others
      // shift apart by half a track each way, keeping their order), and so on for any run that must follow it.
      const pairs = [...stubOrder, [lo, hi] as [Run, Run]]
      const insertAbove = (x: Run, floor: number, depth: number): boolean => {
        if (depth > 8) return false
        for (const [u, w] of pairs) if (w === x) floor = Math.max(floor, u.line)
        const { cmin, cmax } = x
        for (const y of families.get(famKey(x.horizontal, x.fam))!) {
          if (y.cmin !== cmin || y.cmax !== cmax) continue
          if (y !== x) y.line += y.line < floor + 0.25 ? -0.5 : 0.5
          y.cmin -= 0.5; y.cmax += 0.5
        }
        x.line = floor + 0.5
        const need = x.cmax - x.cmin + 1
        if (x.horizontal) { channelTracksH[x.fam / 2] = Math.max(channelTracksH[x.fam / 2], need); tracksH = Math.max(tracksH, need) }
        else { channelTracksV[x.fam / 2] = Math.max(channelTracksV[x.fam / 2], need); tracksV = Math.max(tracksV, need) }
        for (const [u, w] of pairs) if (u === x && w.line <= x.line && !insertAbove(w, x.line, depth + 1)) return false
        return true
      }
      if (!moveTo(lo, hi.line - 1, lo.cmin, -1) && !moveTo(hi, lo.line + 1, hi.cmax, 1) && !trade(hi, L => L > lo.line) && !trade(lo, L => L < hi.line)) insertAbove(hi, lo.line, 0)
    }
    if (lo.line > hi.line) { clash(hi.edge); continue }
    stubOrder.push([lo, hi])
  }
  // A stacked stub's turn run takes the free track of its channel nearest the node (#587): stacked ends share
  // their stem up to the first turn, which the sweep put on any track. Refinement keeps it there.
  const heldTurns = new Set<Run>()
  for (const st of stackedStubs) {
    const rs = runsOf[st.edge]
    const pp = planned(st.edge)
    if (!rs || !pp || st.lo !== st.hi || failedSet.has(st.edge)) continue
    const turn = st.k === 0 ? rs[1] : rs[st.k - 1]
    if (!turn || turn.fam % 2 === 1 || turn.pin >= 0 || heldTurns.has(turn)) continue
    // A larger line is farther from a right or bottom side (0, 1).
    const near = pp[st.k === 0 ? 0 : 1].side < 2 ? -1 : 1
    const fam = families.get(famKey(turn.horizontal, turn.fam))!
    const was = turn.line
    // A bus member's track is its mates' too: they move as one.
    const g = inp.groups[turn.edge]
    const movers = g === undefined ? [turn] : fam.filter(x => inp.groups[x.edge] === g && Math.abs(x.line - was) < 1e-9 && x.cmin === turn.cmin && x.cmax === turn.cmax)
    // Any of the channel's tracks will do, not only its cluster's (centred in the channel, a short cluster's
    // nearest track is mid-gap): only the cluster's runs overlap the turn, so the channel keeps its count.
    const need = turn.horizontal ? channelTracksH[turn.fam / 2] : channelTracksV[turn.fam / 2]
    const orderOk = (moved: Run[]) => stubOrder.every(([u, w]) => u.line < w.line || !(moved.includes(u) || moved.includes(w)))
    const on = (L: number, skip: Run[]) => fam.filter(x => !skip.includes(x) && Math.abs(x.line - L) < 1e-9 && movers.some(m => overlaps(x, m)))
    for (let k = Math.floor(Math.abs(was - near * (need - 1) / 2) + 1e-9); k >= 1; k--) {
      const L = was + near * k
      const there = on(L, movers)
      // Free, or held by one plain run that fits on the turn's track in exchange.
      const x = there.length === 1 && there[0].pin < 0 && inp.groups[there[0].edge] === undefined && !heldTurns.has(there[0]) ? there[0] : null
      if (there.length && !(x && !fam.some(z => z !== x && !movers.includes(z) && Math.abs(z.line - was) < 1e-9 && overlaps(z, x)))) continue
      for (const m of movers) m.line = L
      if (x) x.line = was
      if (orderOk(x ? [...movers, x] : movers)) {
        for (const m of movers) { m.cmin = Math.min(m.cmin, L); m.cmax = Math.max(m.cmax, L) }
        if (x) { x.cmin = Math.min(x.cmin, was); x.cmax = Math.max(x.cmax, was) }
        break
      }
      for (const m of movers) m.line = was
      if (x) x.line = L
    }
    for (const m of movers) heldTurns.add(m)
  }
  // A pair a later insertion could not keep in order (a chain too long) is a clash too.
  for (let i = stubOrder.length - 1; i >= 0; i--) if (stubOrder[i][0].line >= stubOrder[i][1].line) { clash(stubOrder[i][1].edge); stubOrder.splice(i, 1) }
  const orderOf = new Map<Run, Array<[Run, Run]>>()
  for (const pr of stubOrder) for (const r of pr) (orderOf.get(r) ?? orderOf.set(r, []).get(r)!).push(pr)
  const ordered = (moved: Run[]) => moved.every(r => (orderOf.get(r) ?? []).every(([lo, hi]) => lo.line < hi.line))

  // ─── exact crossing refinement ─────────────────────────────────────────────
  // The ranking above decides each family alone, so a fan's port lines and its channel tracks can
  // disagree. With every line now known, count crossings exactly (a horizontal and a vertical run
  // can only cross in a tile both cover) and move a run to another line of its family, or swap it
  // with the run on that line, whenever that strictly lowers the crossings of the runs it moves.
  // Channel runs stay inside their cluster's lines, so no channel needs more tracks.
  const pw = inp.maxW + 2 * inp.clearance + Math.max(inp.lanes, tracksV) * s
  const ph = inp.maxH + 2 * inp.clearance + Math.max(inp.lanes, tracksH) * s
  const coordOf = (r: Run): number => {
    const odd = r.fam % 2 === 1
    if (r.horizontal) return (minRow + (r.fam - 1) / 2) * ph + (odd ? inp.portY[r.line] : r.line * s)
    return (minCol + (r.fam - 1) / 2) * pw + (odd ? inp.portX[r.line] : r.line * s)
  }
  // Along-axis coordinate where a run starts / finishes: the neighbouring run's line, or the port.
  const portAlong = (r: Run, start: boolean): number => {
    const st = paths[r.edge]!.states
    const [src, dst] = inp.edgeEnds[r.edge]!
    if (start) {
      const d0 = st[0] & 3
      return r.horizontal ? inp.col[src] * pw + (d0 === 0 ? inp.hw[src] : -inp.hw[src]) : inp.row[src] * ph + (d0 === 1 ? inp.hh[src] : -inp.hh[src])
    }
    const dl = st[st.length - 1] & 3
    return r.horizontal ? inp.col[dst] * pw + (dl === 0 ? -inp.hw[dst] : inp.hw[dst]) : inp.row[dst] * ph + (dl === 1 ? -inp.hh[dst] : inp.hh[dst])
  }
  for (const runs of runsOf) {
    if (!runs) continue
    for (const r of runs) {
      r.c = coordOf(r)
      r.p0 = r.k === 0 ? portAlong(r, true) : NaN
      r.p1 = r.k === runs.length - 1 ? portAlong(r, false) : NaN
    }
  }
  const endAlong = (r: Run, start: boolean): number => {
    const v = start ? r.p0 : r.p1
    return Number.isNaN(v) ? runsOf[r.edge]![r.k + (start ? -1 : 1)].c : v
  }
  // Per tile, the horizontal and the vertical runs over it (built when the refinement runs).
  const hAt: Run[][] = [], vAt: Run[][] = []
  // A run's extent from its two ends: a port, or the neighbouring run's line.
  const ext = (r: Run) => {
    const u = endAlong(r, true), w = endAlong(r, false)
    r.e0 = Math.min(u, w) + 1e-6; r.e1 = Math.max(u, w) - 1e-6
  }
  // A run moves to line L: its coordinate changes, and so do its neighbours' extents (they end on it).
  const setLine = (r: Run, L: number) => {
    r.line = L; r.c = coordOf(r)
    const runs = runsOf[r.edge]!
    if (r.k > 0) ext(runs[r.k - 1])
    if (r.k + 1 < runs.length) ext(runs[r.k + 1])
  }
  // Crossings of the runs in `set` with every other run (a pair inside the set counted once). A
  // horizontal and a vertical run cross only in a tile both cover, where each one's coordinate lies
  // strictly inside the other's extent.
  const crossingsWith = (set: Set<Run>): number => {
    let total = 0
    for (const a of set) {
      const across = a.horizontal ? vAt : hAt
      const ac = a.c, a0 = a.e0, a1 = a.e1, edge = a.edge
      for (let q = a.lo; q <= a.hi; q++) {
        const list = across[a.horizontal ? a.fam * TX + q : q * TX + a.fam]
        for (let i = 0; i < list.length; i++) {
          const b = list[i]
          if (b.edge === edge || (!a.horizontal && set.has(b))) continue
          if (b.c > a0 && b.c < a1 && ac > b.e0 && ac < b.e1) total++
        }
      }
    }
    return total
  }
  const neighbourhood = (moved: Run[]): Set<Run> => {
    const set = new Set<Run>()
    for (const r of moved) {
      const runs = runsOf[r.edge]!
      set.add(r)
      if (r.k > 0) set.add(runs[r.k - 1])
      if (r.k + 1 < runs.length) set.add(runs[r.k + 1])
    }
    return set
  }
  const lineReachX = new Float64Array((TX - 1) / 2), lineReachY = new Float64Array((TY - 1) / 2)
  const reach = () => {
    lineReachX.fill(0); lineReachY.fill(0)
    for (const runs of runsOf) {
      if (!runs || failedSet.has(runs[0].edge)) continue
      for (const r of runs) {
        if (r.fam % 2 === 0 || r.line < 0) continue
        const k = (r.fam - 1) / 2
        if (r.horizontal) lineReachY[k] = Math.max(lineReachY[k], Math.abs(inp.portY[r.line]))
        else lineReachX[k] = Math.max(lineReachX[k], Math.abs(inp.portX[r.line]))
      }
    }
  }
  // The refinement, now or (`refine: false`) when the caller asks for it, once.
  // Port order from the tracks (#587): the lines a side's ends hold, dealt again once the channel lines are
  // final. Of the ends turning toward the side's low end, the nearest that end turns nearest the node; of those
  // turning high, the reverse; ends going straight on between them. Ends turning one way cross by their
  // leads in any other order. Kept only when it crosses no more. A side with stubs sharing a facing side's
  // line (sharedStubs, ordered by their turns) or a stub running on past its tile, and jogged or bus ends, keep
  // their lines.
  const dealByTracks = () => {
    if (!ports) return
    const clashed = new Set(sharedStubs.flat())
    const bySide = new Map<number, Array<{ stub: Run; turn: Run; cls: number }>>()
    for (let ei = 0; ei < E; ei++) {
      const rs = runsOf[ei], pp = ports[ei]
      if (!rs || !pp || rs.length < 2 || jogged.has(ei) || failedSet.has(ei) || inp.groups[ei] !== undefined) continue
      const [src, dst] = inp.edgeEnds[ei]!
      for (const k of [0, 1] as const) {
        const stub = k === 0 ? rs[0] : rs[rs.length - 1], turn = k === 0 ? rs[1] : rs[rs.length - 2]
        if (stub.pin < 0 || turn.fam % 2 === 1) continue
        const key = (k === 0 ? src : dst) * 4 + pp[k].side
        // A stub that runs on past its own tile holds its line there too: the side keeps its lines.
        if (stub.lo !== stub.hi) { (bySide.get(key) ?? bySide.set(key, []).get(key)!).push({ stub, turn, cls: NaN }); continue }
        const list = bySide.get(key) ?? bySide.set(key, []).get(key)!
        if (clashed.has(stub)) list.push({ stub, turn, cls: NaN })
        else list.push({ stub, turn, cls: turnClass.get(ei * 2 + k) ?? 0 })
      }
    }
    for (const [key, list] of bySide) {
      if (list.length < 2 || list.some(x => Number.isNaN(x.cls))) continue
      const out = key % 4 < 2 ? 1 : -1 // a larger line is farther from a right or bottom side
      const depth = (x: { turn: Run }) => x.turn.line * out
      const lines = list.map(x => x.stub.pin).sort((u, w) => u - w)
      const dealt = [...list].sort((u, w) => u.cls - w.cls || (u.cls < 0 ? depth(u) - depth(w) : u.cls > 0 ? depth(w) - depth(u) : 0) || u.stub.pin - w.stub.pin)
      if (dealt.every((x, j) => x.stub.pin === lines[j])) continue
      const set = neighbourhood(list.flatMap(x => [x.stub, x.turn]))
      const before = crossingsWith(set)
      const old = list.map(x => x.stub.pin)
      dealt.forEach((x, j) => { x.stub.pin = lines[j]; setLine(x.stub, lines[j]) })
      if (crossingsWith(set) > before) list.forEach((x, j) => { x.stub.pin = old[j]; setLine(x.stub, old[j]) })
    }
  }
  let refined = false
  const refine = () => {
    if (refined) return
    refined = true
    for (let t = 0; t < NT; t++) { hAt.push([]); vAt.push([]) }
    for (const runs of runsOf) {
      if (!runs) continue
      for (const r of runs) {
        ext(r)
        if (failedSet.has(r.edge)) continue
        for (let p = r.lo; p <= r.hi; p++) (r.horizontal ? hAt : vAt)[r.horizontal ? r.fam * TX + p : p * TX + r.fam].push(r)
      }
    }
    // Work bound: at most REFINE_BUDGET evaluated moves per run, counted (not timed), so the result
    // stays deterministic; spec/all's 1,393 edges otherwise spend seconds here.
    let work = 0
    const totalRuns = runsOf.reduce((a, r) => a + (r?.length ?? 0), 0)
    passes: for (let pass = 0; pass < 3; pass++) {
      let improved = false
      for (const key of famKeys) {
        // Every drawn run occupies its line; bus members stay where they are (their mates share them).
        const occupants = families.get(key)!.filter(r => !failedSet.has(r.edge))
        const runs = occupants.filter(r => inp.groups[r.edge] === undefined && r.pin < 0 && !heldTurns.has(r))
        const fixed = (key >> 1) % 2 === 1
        for (const p of runs) {
          // A run whose neighbourhood crosses nothing has nothing to gain. A move to an empty line
          // changes only p, so this count is its `before` (a move that is not kept is undone exactly).
          const base = crossingsWith(neighbourhood([p]))
          if (base === 0) continue
          const candidates: number[] = []
          if (fixed) { const ok = allowedLines(p); ok.forEach((v, k2) => { if (v && k2 !== p.line) candidates.push(k2) }) }
          else for (let l = p.cmin; l <= p.cmax + 1e-9; l++) if (Math.abs(l - p.line) > 1e-9) candidates.push(l)
          // Nearest lines first, at most REFINE_REACH on each side (a 70-track channel otherwise tries 70).
          candidates.sort((u, w) => Math.abs(u - p.line) - Math.abs(w - p.line) || u - w)
          candidates.splice(2 * REFINE_REACH)
          for (const L of candidates) {
            // Who is on line L over p's span? At most one run, which then takes p's line.
            const on = occupants.filter(r => r !== p && Math.abs(r.line - L) < 1e-9 && overlaps(r, p))
            if (on.length > 1 || (on[0] && (inp.groups[on[0].edge] !== undefined || on[0].pin >= 0 || heldTurns.has(on[0])))) continue
            const q = on[0]
            if (q) {
              if (fixed && !allowedLines(q)[p.line]) continue
              if (occupants.some(r => r !== q && r !== p && Math.abs(r.line - p.line) < 1e-9 && overlaps(r, q))) continue
              if (!fixed && (p.line < q.cmin - 1e-9 || p.line > q.cmax + 1e-9)) continue
            }
            const moved = q ? [p, q] : [p]
            const set = neighbourhood(moved)
            const before = q ? crossingsWith(set) : base
            const pl = p.line
            setLine(p, L); if (q) setLine(q, pl)
            const after = crossingsWith(set)
            const kept = after < before && ordered(moved)
            if (!kept) { setLine(p, pl); if (q) setLine(q, L) }
            if (++work > REFINE_BUDGET * totalRuns) break passes
            if (kept) { improved = true; break }
          }
        }
      }
      if (!improved) break
    }
    dealByTracks()
    reach()
  }

  if (inp.refine === false) reach()
  else refine()

  const geometry = (tileX: ArrayLike<number>, tileY: ArrayLike<number>, scaleX?: ArrayLike<number>, scaleY?: ArrayLike<number>): Point[][] => {
    const coord = (r: Run) => {
      const odd = r.fam % 2 === 1
      if (r.horizontal) return tileY[r.fam] + (odd ? inp.portY[r.line] : r.line * s * (scaleY?.[r.fam] ?? 1))
      return tileX[r.fam] + (odd ? inp.portX[r.line] : r.line * s * (scaleX?.[r.fam] ?? 1))
    }
    return inp.edgeEnds.map((ends, ei) => {
      const runs = runsOf[ei]
      if (!ends || !runs || failedSet.has(ei)) return []
      const [src, dst] = ends
      const nodeX = (i: number) => tileX[2 * (inp.col[i] - minCol) + 1]
      const nodeY = (i: number) => tileY[2 * (inp.row[i] - minRow) + 1]
      const st = paths[ei]!.states
      const d0 = st[0] & 3, dl = st[st.length - 1] & 3
      const pts: Point[] = []
      const first = runs[0], last = runs[runs.length - 1]
      // Source port: on the side the route leaves by, at the first run's line.
      pts.push(first.horizontal
        ? { x: nodeX(src) + (d0 === 0 ? inp.hw[src] : -inp.hw[src]), y: coord(first) }
        : { x: coord(first), y: nodeY(src) + (d0 === 1 ? inp.hh[src] : -inp.hh[src]) })
      for (let k = 0; k + 1 < runs.length; k++) {
        const p = runs[k], q = runs[k + 1]
        pts.push(p.horizontal ? { x: coord(q), y: coord(p) } : { x: coord(p), y: coord(q) })
      }
      // Target port: on the side the route arrives at.
      pts.push(last.horizontal
        ? { x: nodeX(dst) + (dl === 0 ? -inp.hw[dst] : inp.hw[dst]), y: coord(last) }
        : { x: coord(last), y: nodeY(dst) + (dl === 1 ? -inp.hh[dst] : inp.hh[dst]) })
      return pts
    })
  }
  return { tracksV, tracksH, minCol, minRow, channelTracksV, channelTracksH, lineReachX, lineReachY, failed: [...failedSet].sort((p, q) => p - q), overflow: overflow.filter(ei => !failedSet.has(ei)).sort((p, q) => p - q), portClashes, geometry, refine }
}

/** The index of the line in `lines` (ascending offsets) nearest `offset`: a planned port's own line. */
function nearestLine(lines: readonly number[], offset: number): number {
  let best = 0
  for (let k = 1; k < lines.length; k++) if (Math.abs(lines[k] - offset) < Math.abs(lines[best] - offset)) best = k
  return best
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
