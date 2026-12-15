import type { Point } from './graph'
import type { Run, RouterState } from './orthogonalChannelState'

/** The routing's polylines (port to port) for any tile positions (#444, #596): each run's line placed on its tile's coordinate. */
export function makeGeometry(state: RouterState): (tileX: ArrayLike<number>, tileY: ArrayLike<number>, scaleX?: ArrayLike<number>, scaleY?: ArrayLike<number>) => Point[][] {
  const { inp, s, minCol, minRow, paths, runsOf, failedSet } = state
  return (tileX: ArrayLike<number>, tileY: ArrayLike<number>, scaleX?: ArrayLike<number>, scaleY?: ArrayLike<number>): Point[][] => {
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
}
