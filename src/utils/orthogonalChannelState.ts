import type { PortLead } from './orthogonalPorts'

/**
 * The channel router's shared state (#630): the tile grid, the capacities, the planned stubs and every
 * phase's output. `routeChannels` builds it once and hands it to each phase in turn
 * (path search, port order from the paths, runs, line assignment, stub order, refinement), so a phase
 * reads what the ones before it left and adds its own. The phases run in that order and share the failed and
 * overflow lists, which later phases add to; a phase takes the scalars one before it settles (`tracksV`,
 * `portClashes`, `failedSet`) from the state when it starts, never earlier. The tile tables only the path search
 * reads (`cx`, `cy`, `capH`, `useH`, ...) are on the state because it is built in one place; they could move into
 * `createPathSearch`.
 */

// The router's input types live here, with the state built from them, and are re-exported by orthogonalChannelRouter.ts.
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
  /** Bus group per edge: members may share lines with each other (the plan's, `PortPlan.groups`). */
  groups: Array<number | undefined>
  /**
   * Planned ports per edge (`planPorts`, orthogonalPorts.ts; #587): [source, target], each a side (0 right,
   * 1 bottom, 2 left, 3 top) and an offset from the side's middle on one of `portX` (top, bottom) or `portY`
   * (left, right); null for an edge not drawn. A route leaves its source cell by the source's side and enters
   * its target cell by the target's; its first and last runs lie on lines of their side's planned set, fixed
   * before the line sweep. The router deals a side's lines among its ends (by the paths' turns, then by the
   * final tracks in `refine()`), so an end may take another planned line of its side, never one off it.
   */
  ports: ReadonlyArray<readonly [PlannedEnd, PlannedEnd] | null>
  /**
   * A planned detour's gap per edge (`PortPlan.gaps`): between rows (`row`, `at` a row index + 0.5) or
   * columns. The route runs along it: a move along that axis in any other gap or row costs `GAP_STRAY`
   * bends a tile, so the U or Z the plan chose is the one drawn where the gap is open.
   */
  gaps?: ReadonlyArray<{ row: boolean; at: number } | undefined>
  /**
   * A page map's drawing (#636), routed by two rules of its own. Rip-up keeps a re-route only when it bends no more
   * than the path it replaces, as well as crossing less: on sitemap-500 the re-routes traded a tree edge's one bend
   * for three to skip a crossing the tiles estimate, 128 bends in all, and drew more crossings, not fewer. And a run
   * along the ring of tiles outside every cell costs `OUTSIDE` times its length more, but on the edge's own detour
   * gap there: sitemap-500's route from p92 ran round the left of the drawing, 2.7 times the distance between its
   * ends. Every edge class alike (#559). Other drawings keep neither: on a dense random graph (36 nodes, 90 edges)
   * the first draws 11% more crossings and the second 30% more.
   */
  pageMap?: boolean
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

export const DX = [1, 0, -1, 0]
export const DY = [0, 1, 0, -1]
// A route that would make its channel the busiest yet pays this share of a bend per route over the
// current busiest (with one uniform pitch, which that widened; #444 keeps the pricing): a free neighboring channel is preferred, a bend is not
// traded for it. 0.5 measured best of 0 / 0.5 / 1 on the Stage 1/2 and Stage 3 fixtures.
export const CONGESTION = 0.5
// A planned detour's run along any gap or row but its own costs this many bends a tile.
export const GAP_STRAY = 8
// A page map's run along the ring of tiles outside every cell costs this many times its length more (#636; ChannelRouteInput.pageMap).
export const OUTSIDE = 2
// Past a held channel's room a track pushes a pin (#596): congestion there costs this many times more.
export const HELD_ROOM = 16
// Refinement tries at most this many lines on each side of a run's current one.
export const REFINE_REACH = 8
// Refinement evaluates at most this many moves per run in all.
export const REFINE_BUDGET = 60
// An overflow route's relaxed search: each port line or node side taken past its capacity costs this
// many bends, so it takes room from other routes only where no free path exists.
export const OVERUSE = 50
// Vision item 2's bar on bends per edge, and the extra cost (in bends) of each bend past it.
export const MAX_BENDS = 4
export const EXCESS_BEND = 3
export const BEND_BUCKETS = MAX_BENDS + 2
// A search past ENCLOSURE_CHECK closed states asks whether its source is closed in (closedIn,
// below), flooding at most ENCLOSURE_TILES states; both counted, not timed, so routes stay
// deterministic. Searches that succeed rarely get that far (spec/all's 99th percentile: 858).
export const ENCLOSURE_CHECK = 1000
export const ENCLOSURE_TILES = 8192

/** `nb`: the index, among its edge's runs, of the run this end turns into (-1 at a port). */
export interface End { port: boolean; sign: number; node: number; pos: number; nb: number }
export interface Run {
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

/** A routed path: the (tile, direction) states from the source cell to the target cell. */
export type Path = { states: number[] }

/** Each end carries its lead as the port rule orders it (`comparePortLeads`), with the end it belongs to. */
export type SideEnd = PortLead & { ei: number; k: 0 | 1 }

export interface RouterState {
  readonly inp: ChannelRouteInput
  /** Nodes and edges. */
  readonly n: number
  readonly E: number
  /** The first cell column and row the grid spans. */
  readonly minCol: number
  readonly minRow: number
  /** Tile columns, tile rows, tiles. */
  readonly TX: number
  readonly TY: number
  readonly NT: number
  readonly tileOf: Int32Array
  readonly occ: Int32Array
  /** The lane spacing, and the number of port lines on each axis. */
  readonly s: number
  readonly nX: number
  readonly nY: number
  /** Tile centres for path cost. */
  readonly cx: Float64Array
  readonly cy: Float64Array
  /** Port lines a node side may use. */
  readonly sideLines: (node: number, side: number) => number[]
  readonly sideCap: Int32Array
  readonly capH: (t: number) => number
  readonly capV: (t: number) => number
  /** A held grid's room per channel tile (tile * 2 + 1 when vertical), -1 where none is given; null without `channelRoom`. */
  readonly roomOf: Float64Array | null
  /** Routes along each tile per axis, and straight through it (crossing estimate). */
  readonly useH: Int32Array
  readonly useV: Int32Array
  readonly thruH: Int32Array
  readonly thruV: Int32Array
  readonly groupTiles: Map<number, Set<number>>
  /** An edge's planned ends: the plan's, until `dealPortsFromPaths` deals each side's lines again. */
  readonly ports: Array<readonly [PlannedEnd, PlannedEnd] | null>
  readonly planned: (ei: number) => readonly [PlannedEnd, PlannedEnd] | null
  readonly beside: (t: number, side: number) => number
  readonly stubOf: (ei: number, pp: readonly [PlannedEnd, PlannedEnd]) => { src: number; dstAdj: number; entry: number }
  readonly reserved: Int32Array
  readonly stubLines: Map<number, Map<number, number[]>>
  readonly runLines: Map<number, Map<number, number[]>>
  readonly lineOfEnd: (end: PlannedEnd) => number
  readonly lineHeld: (t: number, horizontal: boolean, line: number, ei: number) => boolean
  readonly room: (t: number, horizontal: boolean, g: number | undefined) => boolean
  readonly allowedLines: (r: Run) => boolean[]
  readonly sameBus: (x: Run, y: Run) => boolean

  // ─── what the phases leave ────────────────────────────────────────────────────────────────────
  /** Path search: each edge's path, the edges that got none, the ones routed over capacity. */
  readonly paths: Array<Path | null>
  readonly failed: number[]
  readonly overflow: number[]
  readonly overflowSet: Set<number>
  /** Port order: each planned end's first turn (key edge * 2 + end): -1 toward the side's low end, 0 straight on, +1 high. */
  readonly turnClass: Map<number, number>
  /** Runs: each edge's runs, the families of runs sharing lines, and the straight edges that jog between two lines. */
  readonly runsOf: Array<Run[] | null>
  readonly families: Map<number, Run[]>
  readonly jogged: Set<number>
  /** Line assignment: the family keys in order, tracks per channel and the busiest, the stubs two sides share. */
  famKeys: number[]
  tracksV: number
  tracksH: number
  readonly channelTracksV: Int32Array
  readonly channelTracksH: Int32Array
  /** Stubs fixed on one planned line over one tile, of two edges (not bus mates): two facing sides the plan could not keep apart. */
  readonly sharedStubs: Array<[Run, Run]>
  /** Stubs that share their line with a stacked end of their side. */
  readonly stackedStubs: Set<Run>
  /** Pairs of other edges' runs fixed on one planned port line where they overlap. */
  portClashes: number
  failedSet: Set<number>
  /** Stub order: the pairs the refinement keeps in order, the stacked turns it keeps in place, each run's pairs. */
  readonly stubOrder: Array<[Run, Run]>
  readonly heldTurns: Set<Run>
  readonly orderOf: Map<Run, Array<[Run, Run]>>
  /** Per cell column (row), the farthest port line a route along it uses. */
  readonly lineReachX: Float64Array
  readonly lineReachY: Float64Array
}

export function createRouterState(inp: ChannelRouteInput): RouterState {
  const n = inp.col.length
  const E = inp.edgeEnds.length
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
  // An edge's planned ends (#587). Its sides are decided: no side capacity applies. The ends in use are
  // the plan's, until the order of each side's ends is set from the paths (below). An edge the plan gave no
  // ports (two nodes on one cell) is never routed.
  const ports: Array<readonly [PlannedEnd, PlannedEnd] | null> = [...inp.ports]
  const planned = (ei: number) => ports[ei]
  // The tile next to a node's cell on one side: where a planned end's stub runs.
  const beside = (t: number, side: number) => {
    const nx = (t % TX) + DX[side], ny = ((t / TX) | 0) + DY[side]
    return nx < 0 || ny < 0 || nx >= TX || ny >= TY ? -1 : ny * TX + nx
  }
  // A planned end's stub (the move out of its source cell, and the move into its target cell's stub tile
  // along the port's axis, and the turn there) is not capacity-checked: the plan placed it on its own line.
  // The gap between two stacked nodes counts both sides' stubs against the wider side's lines, which the
  // plan's facing sides need not fit (#587).
  const stubOf = (ei: number, pp: readonly [PlannedEnd, PlannedEnd]) => {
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
  const room = (t: number, horizontal: boolean, g: number | undefined) => {
    if (g !== undefined && groupTiles.get(g)?.has(t * 2 + (horizontal ? 0 : 1))) return true
    return horizontal ? useH[t] + reserved[t * 2] < capH(t) : useV[t] + reserved[t * 2 + 1] < capV(t)
  }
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
  const sameBus = (x: Run, y: Run) => inp.groups[x.edge] !== undefined && inp.groups[x.edge] === inp.groups[y.edge]
  return {
    inp, n, E, minCol, minRow, TX, TY, NT, tileOf, occ, s, nX, nY, cx, cy, sideLines, sideCap, capH, capV, roomOf,
    useH, useV, thruH, thruV, groupTiles, ports, planned, beside, stubOf, reserved, stubLines, runLines, lineOfEnd, lineHeld, room,
    allowedLines, sameBus,
    paths: inp.edgeEnds.map(() => null), failed: [], overflow: [], overflowSet: new Set(), turnClass: new Map(),
    runsOf: inp.edgeEnds.map(() => null), families: new Map(), jogged: new Set(),
    famKeys: [], tracksV: 0, tracksH: 0,
    channelTracksV: new Int32Array((TX + 1) / 2), channelTracksH: new Int32Array((TY + 1) / 2),
    sharedStubs: [], stackedStubs: new Set(), portClashes: 0, failedSet: new Set(),
    stubOrder: [], heldTurns: new Set(), orderOf: new Map(),
    lineReachX: new Float64Array((TX - 1) / 2), lineReachY: new Float64Array((TY - 1) / 2),
  }
}

export const famKey = (horizontal: boolean, fam: number) => (horizontal ? 0 : 1) + 2 * fam
export const overlaps = (x: Run, y: Run) => x.lo <= y.hi && y.lo <= x.hi

/** The index of the line in `lines` (ascending offsets) nearest `offset`: a planned port's own line. */
export function nearestLine(lines: readonly number[], offset: number): number {
  let best = 0
  for (let k = 1; k < lines.length; k++) if (Math.abs(lines[k] - offset) < Math.abs(lines[best] - offset)) best = k
  return best
}
