import { REFINE_BUDGET as REFINE_BUDGET_, REFINE_REACH as REFINE_REACH_, overlaps as overlaps_, type Run, type RouterState } from './orthogonalChannelState'
import { comparePortLeads as comparePortLeads_, type PortLead } from './orthogonalPorts'
// Bound once, at module load: a hot loop reads a local, not the imported binding (a module-object lookup under vitest's transform).
const REFINE_BUDGET = REFINE_BUDGET_
const REFINE_REACH = REFINE_REACH_
const overlaps = overlaps_
const comparePortLeads = comparePortLeads_

/**
 * The line refinement and the port order from the final tracks (#563, #587, #618, #630), after the stub order:
 * crossing counts exact per tile, a run moved to another line of its family (or swapped with the run on it) whenever
 * that strictly lowers the crossings of the runs it moves. `refine` runs once, when the caller asks (or at once, by
 * default); `reach` reads how far each cell row's and column's port lines reach, which a routing made with
 * `refine: false` still needs.
 */
export function createRefiner(state: RouterState): { refine: () => void; reach: () => void } {
  const { inp, E, NT, TX, minCol, minRow, s, ports, paths, runsOf, families, famKeys, failedSet, heldTurns, orderOf, jogged, turnClass, sharedStubs, lineReachX, lineReachY, allowedLines } = state
  const ordered = (moved: Run[]) => moved.every(r => (orderOf.get(r) ?? []).every(([lo, hi]) => lo.line < hi.line))

  // ─── exact crossing refinement ─────────────────────────────────────────────
  // The ranking above decides each family alone, so a fan's port lines and its channel tracks can
  // disagree. With every line now known, count crossings exactly (a horizontal and a vertical run
  // can only cross in a tile both cover) and move a run to another line of its family, or swap it
  // with the run on that line, whenever that strictly lowers the crossings of the runs it moves.
  // Channel runs stay inside their cluster's lines, so no channel needs more tracks.
  const pw = inp.maxW + 2 * inp.clearance + Math.max(inp.lanes, state.tracksV) * s
  const ph = inp.maxH + 2 * inp.clearance + Math.max(inp.lanes, state.tracksH) * s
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
      // The same rule (`comparePortLeads`) with the turn's class from the paths and how far out each turn's track is now.
      const lead = (x: typeof list[number]): PortLead => ({ sign: x.cls, dist: depth(x), at: x.stub.pin, edge: x.stub.edge })
      const dealt = [...list].sort((u, w) => comparePortLeads(lead(u), lead(w)))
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
  return { refine, reach }
}
