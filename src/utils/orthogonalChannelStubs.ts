import { famKey as famKey_, overlaps as overlaps_, type Run, type RouterState } from './orthogonalChannelState'
// Bound once, at module load: a hot loop reads a local, not the imported binding (a module-object lookup under vitest's transform).
const famKey = famKey_
const overlaps = overlaps_

/**
 * Stub order (#587, #630), after the line assignment: two facing stubs on one line (`sharedStubs`), then a stacked stub's
 * turn run held on the free track nearest its node. Leaves `stubOrder` (the pairs the refinement keeps in order),
 * `heldTurns`, `orderOf`, and `portClashes` (and the edges they overflow) for what no order could separate.
 */
export function orderStubs(state: RouterState): void {
  const { inp, runsOf, planned, families, overflowSet, overflow, sharedStubs, stackedStubs, failedSet, channelTracksV, channelTracksH, stubOrder, heldTurns, orderOf, sameBus } = state
  // Two facing stubs on one line (sharedStubs) do not overlap when the one from the low side (the node above,
  // or on the left) turns into the channel between them before the other: its turn run on the lower line.
  // Each such pair is an order the refinement keeps; one the assignment left the wrong way round is swapped
  // when both runs fit on each other's lines, and counted when not (`portClashes`).
  // An edge whose stub shares a facing side's line over a tile is drawn on it: counted as overflow.
  const clash = (ei: number) => { state.portClashes++; if (!overflowSet.has(ei)) { overflowSet.add(ei); overflow.push(ei) } }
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
        if (x.horizontal) { channelTracksH[x.fam / 2] = Math.max(channelTracksH[x.fam / 2], need); state.tracksH = Math.max(state.tracksH, need) }
        else { channelTracksV[x.fam / 2] = Math.max(channelTracksV[x.fam / 2], need); state.tracksV = Math.max(state.tracksV, need) }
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
  for (const pr of stubOrder) for (const r of pr) (orderOf.get(r) ?? orderOf.set(r, []).get(r)!).push(pr)
}
