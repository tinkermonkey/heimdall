import { comparePortLeads as comparePortLeads_ } from './orthogonalPorts'
import { famKey as famKey_, nearestLine as nearestLine_, type End, type PlannedEnd, type Run, type RouterState, type SideEnd } from './orthogonalChannelState'
// Bound once, at module load: a hot loop reads a local, not the imported binding (a module-object lookup under vitest's transform).
const comparePortLeads = comparePortLeads_
const famKey = famKey_
const nearestLine = nearestLine_

/**
 * Port order from the paths, after the path search (#587, #630): each side's ends keep the plan's lines and are
 * dealt out by where each path turns first. Ends whose path turns toward the side's low end (left, or up) take its
 * lowest lines, then those going straight on (when their lines stay free along the way), then those turning high;
 * within each, the plan's order (`comparePortLeads`). Two ends in the other order cross by their first turns
 * whatever lines the channel gives them. Bus members keep their lines. Leaves `ports` dealt and `turnClass`.
 */
export function dealPortsFromPaths(state: RouterState): void {
  const { inp, E, ports, paths, turnClass, lineHeld, lineOfEnd } = state
  // Each planned end's first turn: -1 toward the side's low end, 0 straight on, +1 high (key edge * 2 + end).
  const sideEnds = new Map<number, SideEnd[]>()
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
      ;(sideEnds.get(key) ?? sideEnds.set(key, []).get(key)!).push({ ei, k, sign: turn, dist: 0, at: pp[k].offset, edge: ei })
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
    const order = (list: typeof all) => [...list].sort(comparePortLeads)
    // Ends going straight on, between the others, when each new line is free along their straight run;
    // else they keep their lines (the search kept those runs off other stubs' lines).
    let list = all
    const offsets0 = all.map(x => x.at).sort((u, w) => u - w)
    const ideal = order(all)
    const pitch = (o: number) => lineOfEnd({ side: ports[all[0].ei]![all[0].k].side, offset: o })
    if (ideal.some((x, j) => x.sign === 0 && x.at !== offsets0[j] && straightHeld(x.ei, x.k, pitch(offsets0[j])))) list = all.filter(x => x.sign !== 0)
    if (list.length < 2) continue
    const offsets = list.map(x => x.at).sort((u, w) => u - w)
    const dealt = order(list)
    dealt.forEach((x, j) => {
      const pp = ports[x.ei]!
      const end = { side: pp[x.k].side, offset: offsets[j] }
      ports[x.ei] = x.k === 0 ? [end, pp[1]] : [pp[0], end]
    })
  }
}

/**
 * The runs of every path (#630): consecutive moves in one direction, each with its low and high ends, grouped into
 * families (one channel, or one row's or column's port lines) that share lines. A straight edge whose two ports are on
 * different lines jogs between them in the first channel it crosses. Leaves `runsOf`, `families`, `jogged`.
 */
export function buildRuns(state: RouterState): void {
  const { inp, E, TX, paths, overflowSet, planned, runsOf, families, jogged } = state
  // Straight edges split into a jog between their two ports' lines (below).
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
    const pp = planned(ei)!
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
    for (const run of runs) {
      const key = famKey(run.horizontal, run.fam)
      ;(families.get(key) ?? families.set(key, []).get(key)!).push(run)
    }
    runsOf[ei] = runs
  }
}
