import { overlaps as overlaps_, type End, type Run, type RouterState } from './orthogonalChannelState'
// Bound once, at module load: a hot loop reads a local, not the imported binding (a module-object lookup under vitest's transform).
const overlaps = overlaps_

/**
 * Line assignment (#630): interval colouring per line family (one channel, or one row's or column's port lines).
 * Two runs whose tile spans overlap get different lines. Within a family, runs are ranked so that a run whose ends turn
 * toward the low side sits on the low side of the runs it overlaps (fewer crossings, nested fans), and each overlap
 * cluster is centred on the channel's middle. Leaves each run's `line`, the tracks every channel needs
 * (`channelTracksV`, `channelTracksH`, `tracksV`, `tracksH`), the stubs two sides share (`sharedStubs`, `stackedStubs`),
 * `failedSet`, and the edges a run had no free line for in `overflow` (or `failed`).
 */
export function assignLines(state: RouterState): void {
  const { inp, nX, nY, runsOf, families, overflowSet, overflow, failed, sharedStubs, stackedStubs, channelTracksV, channelTracksH, allowedLines, sameBus } = state
  // Two stubs of one node side on one line: ends the plan stacked (PortPlan.stacked, reported as such).
  const portNode = (r: Run) => (r.a.port !== r.b.port ? (r.a.port ? r.a.node : r.b.node) : -1)
  const stackedWith = (r: Run, q: Run) => portNode(r) >= 0 && portNode(r) === portNode(q)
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

  const famKeys = (state.famKeys = [...families.keys()].sort((p, q) => p - q))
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
      if (horizontal) { state.tracksH = Math.max(state.tracksH, need); channelTracksH[fam / 2] = need } else { state.tracksV = Math.max(state.tracksV, need); channelTracksV[fam / 2] = need }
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
  state.failedSet = new Set(failed)
}
