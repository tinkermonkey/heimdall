import type { Point } from './graph'
import { createRouterState } from './orthogonalChannelState'
import { routeEdges } from './orthogonalChannelSearch'
import { dealPortsFromPaths, buildRuns } from './orthogonalChannelRuns'
import { assignLines } from './orthogonalChannelLines'
import { orderStubs } from './orthogonalChannelStubs'
import { createRefiner } from './orthogonalChannelRefine'
import { makeGeometry } from './orthogonalChannelGeometry'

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
 * Every end's side, and the set of lines its side's ends hold, are decided before routing, by the port plan
 * (`ports`, orthogonalPorts.ts; #587): a route leaves its source by the planned side and enters its target
 * by its planned side, and its first and last runs lie on lines of their side's planned set, pinned before
 * the line sweep. Which of a side's ends holds which of those lines is the router's: dealt in the order the
 * paths turn before the sweep, and dealt again by the final tracks in `refine()`, kept only when crossings
 * do not rise (the rule's step 4, `comparePortLeads`, read from the drawn paths). No end leaves its side's planned lines. A planned stub keeps its lines in its tile (`reserved`), a straight run keeps off another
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

/**
 * Routes every edge in phases over one shared state (`orthogonalChannelState.ts`, #630): path search with rip-up and
 * overflow (`orthogonalChannelSearch.ts`), port order from the paths and the runs of each path (`orthogonalChannelRuns.ts`),
 * line assignment (`orthogonalChannelLines.ts`), the order of stubs two sides share (`orthogonalChannelStubs.ts`), then the
 * crossing refinement (`orthogonalChannelRefine.ts`) and the geometry (`orthogonalChannelGeometry.ts`).
 */
export function routeChannels(inp: ChannelRouteInput): ChannelRouting {
  const empty: ChannelRouting = { tracksV: 0, tracksH: 0, minCol: 0, minRow: 0, channelTracksV: new Int32Array(1), channelTracksH: new Int32Array(1), lineReachX: new Float64Array(0), lineReachY: new Float64Array(0), failed: [], overflow: [], portClashes: 0, geometry: () => inp.edgeEnds.map(() => []), refine: () => {} }
  if (inp.col.length === 0) return empty
  const st = createRouterState(inp)
  routeEdges(st)
  dealPortsFromPaths(st)
  buildRuns(st)
  assignLines(st)
  orderStubs(st)
  const refiner = createRefiner(st)
  if (inp.refine === false) refiner.reach()
  else refiner.refine()
  return {
    tracksV: st.tracksV, tracksH: st.tracksH, minCol: st.minCol, minRow: st.minRow, channelTracksV: st.channelTracksV, channelTracksH: st.channelTracksH,
    lineReachX: st.lineReachX, lineReachY: st.lineReachY, failed: [...st.failedSet].sort((p, q) => p - q),
    overflow: st.overflow.filter(ei => !st.failedSet.has(ei)).sort((p, q) => p - q), portClashes: st.portClashes,
    geometry: makeGeometry(st), refine: refiner.refine,
  }
}
