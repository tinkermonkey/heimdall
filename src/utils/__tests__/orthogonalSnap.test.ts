import { describe, it, expect } from 'vitest'
import { OrthogonalLayout, orthogonalLayout, type OrthogonalLayoutEdge, type OrthogonalLayoutResult } from '../orthogonalLayout'
import { portLineStep } from '../orthogonalPorts'
import { AnchorSnap, channelRoomOf, gridAxis, packedChannels, tableAxis } from '../orthogonalSnap'
import type { LayoutNode } from '../graphLayout'
import dataModelLabelled from './fixtures/still-rerun-data-model-cross-labelled.json'
import miserablesNarrow from './fixtures/still-rerun-miserables-narrow.json'
import mixedHubLabelled from './fixtures/still-rerun-mixed-size-hub-labelled.json'
import motivationIntra from './fixtures/dr-spec-motivation-intra.json'
import apmIntra from './fixtures/dr-spec-apm-intra.json'

// Seeded sparse graphs with hubs (the layout loop's probe generator, as in orthogonalLayout.test.ts).
function hubGraph(n: number, extra: number, seed: number, w: number, h: number): { nodes: LayoutNode[]; edges: OrthogonalLayoutEdge[] } {
  let x = seed >>> 0
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32 }
  const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(3, '0')}`)
  const edges: OrthogonalLayoutEdge[] = ids.slice(1).map((id, i) => ({ source: ids[Math.floor(rnd() * (i + 1) * rnd())], target: id }))
  const seen = new Set(edges.map(e => `${e.source}|${e.target}`))
  while (edges.length < n - 1 + extra) {
    const a = ids[Math.floor(rnd() * rnd() * n)], b = ids[Math.floor(rnd() * n)]
    if (a === b || seen.has(`${a}|${b}`) || seen.has(`${b}|${a}`)) continue
    seen.add(`${a}|${b}`); edges.push({ source: a, target: b })
  }
  return { nodes: ids.map(id => ({ id, x: 0, y: 0, width: w, height: h })), edges }
}

// GraphCanvas pins every node at the last layout's output; a drag moves one of them.
const pinAt = (nodes: LayoutNode[], res: OrthogonalLayoutResult, drag?: [number, number, number]) =>
  nodes.map((nd, i) => {
    const p = { ...nd, ...res.positions.get(nd.id)!, pinned: true }
    return drag && i === drag[0] ? { ...p, x: p.x + drag[1], y: p.y + drag[2] } : p
  })
const moved = (a: OrthogonalLayoutResult, b: OrthogonalLayoutResult, skip?: string) =>
  [...a.positions.keys()].filter(id => id !== skip && (a.positions.get(id)!.x !== b.positions.get(id)!.x || a.positions.get(id)!.y !== b.positions.get(id)!.y))

describe('gridAxis with pins: a channel packs its tracks before it pushes a cell (#596)', () => {
  // Three cells 100 apart, 10 each side: the channels between them have 80 px.
  const snap = tableAxis(0, [0, 100, 200], 100)
  const half = [10, 10, 10]

  it('keeps every cell where a channel fits at its packed width, and scales its tracks to the room it has', () => {
    // Channel 1 needs 96 px at full spacing (6 tracks of 16), 48 packed (6 of 8): it fits in 80.
    const r = gridAxis(0, half, [64, 96, 64, 64], snap, undefined, 0, [64, 64, 64, 64])
    expect(r.at).toEqual([0, 100, 200])
    expect(r.scale[2]).toBeCloseTo(80 / 96)
    expect(r.scale[4]).toBe(1)
  })

  it('pushes the cells past a channel by what it lacks at its packed width', () => {
    // 12 tracks: 192 px at full spacing, 96 packed; 80 px of room, so cell 1 moves 16 px. Cell 2 keeps
    // its place: the 84 px left between them is the 64 px channel it needs (#444: only as far as needed).
    const r = gridAxis(0, half, [64, 192, 64, 64], snap, undefined, 0, [64, 96, 64, 64])
    expect(r.at).toEqual([0, 116, 200])
    expect(r.scale[2]).toBe(0.5)
  })

  it('packs nothing without pins: a cold grid sizes each channel to its tracks at full spacing', () => {
    const r = gridAxis(0, half, [64, 96, 64, 64], snap, undefined, -1, [64, 64, 64, 64])
    expect(r.at[1] - r.at[0]).toBeGreaterThanOrEqual(116)
    expect(r.scale.every(s => s === 1)).toBe(true)
  })
})

describe('orthogonalLayout pinned drags hold every other node (#596, #597, #600)', () => {
  // #596: with viewWrap, a drag above the grid's top row took the sketch path and moved other nodes
  // when a channel gained a track; a drag inside the grid did the same.
  it('moves no other node when a node is dragged above the grid with viewWrap (#596)', () => {
    // 60 nodes, 119 edges: one the channel router draws (#587: the lattice routes the sparser graph this
    // test used before).
    const { nodes, edges } = hubGraph(60, 60, 1, 48, 20)
    const e2 = edges.map((e, i) => ({ ...e, structural: i < nodes.length - 1 }))
    const opt = { viewWrap: 4, isPageNode: (id: string) => id < 'n020' }
    const cold = orthogonalLayout(nodes, e2, opt)
    expect(cold.stats.router).toBe('channel')
    for (const drag of [[59, 300, -157], [59, 140, 60]] as Array<[number, number, number]>) {
      const r = orthogonalLayout(pinAt(nodes, cold, drag), e2, opt)
      expect(moved(cold, r, nodes[59].id)).toEqual([])
    }
  }, 30_000)

  // #597: a chain of drags at 48 x 20 cards; the pinned re-run with nothing dragged ("still") after
  // the third drag moved 4 nodes: a pin a drag pushed off the cold grid snapped back onto it.
  it('keeps every node on a still re-run after a chain of drags at 48 x 20 (#597)', () => {
    const { nodes, edges } = hubGraph(17, 10, 49, 48, 20)
    let prev = orthogonalLayout(nodes, edges)
    for (const drag of [[5, -288, -256], [0, -250, -186], [12, -119, 226]] as Array<[number, number, number]>) {
      const still = orthogonalLayout(pinAt(nodes, prev), edges)
      expect(moved(prev, still)).toEqual([])
      prev = orthogonalLayout(pinAt(nodes, prev, drag), edges)
    }
    const still = orthogonalLayout(pinAt(nodes, prev), edges)
    expect(moved(prev, still)).toEqual([])
  }, 30_000)

  // #600: a drag that sent a lattice drawing to the channel router widened single row gaps by 240 px
  // on a 114 px pitch, 53 nodes moving up to 400 px. Held channels now pack their extra tracks first:
  // no gap between two lines of held nodes grows by a whole cell pitch.
  it('widens no gap by a whole cell pitch when a drag sends a lattice drawing to the channel router (#600)', () => {
    // #587: the graph this test used before (hubGraph(62, 34, 21)) goes to the channel router cold now, and
    // hubGraph(40, 16, 5)'s drag stays on the lattice once its unreached ends bus.
    const { nodes, edges } = hubGraph(40, 16, 11, 138, 30)
    const cold = orthogonalLayout(nodes, edges)
    expect(cold.stats.router).toBe('lattice')
    const dragged = nodes[3].id
    const r = orthogonalLayout(pinAt(nodes, cold, [3, -103, 277]), edges)
    expect(r.stats.router).toBe('channel')
    for (const [axis, pitch] of [['x', cold.cell.w], ['y', cold.cell.h]] as const) {
      // The lines the held nodes sat on, each still shared by all its nodes, and how far apart they moved.
      const lines = new Map<number, number[]>()
      for (const [id, p] of cold.positions) if (id !== dragged) lines.set(p[axis], [...(lines.get(p[axis]) ?? []), r.positions.get(id)![axis]])
      const keys = [...lines.keys()].sort((a, b) => a - b)
      for (let j = 1; j < keys.length; j++) {
        const a = lines.get(keys[j - 1])!, b = lines.get(keys[j])!
        if (new Set(a).size > 1 || new Set(b).size > 1) continue
        expect(b[0] - a[0] - (keys[j] - keys[j - 1])).toBeLessThan(pitch)
      }
    }
  }, 30_000)

  // The layout loop's drag fuzz graphs (probes/fuzz.mjs): a hub graph of 12-121 nodes; every fifth seed
  // from 3 on with viewWrap and the tree edges structural, mixed card sizes.
  function fuzzGraph(s: number): { nodes: LayoutNode[]; edges: OrthogonalLayoutEdge[]; opt: { viewWrap?: number; isPageNode?: (id: string) => boolean } } {
    let x = (s * 104729) >>> 0
    const r = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32 }
    const n = 12 + Math.floor(r() * 110)
    const g = hubGraph(n, Math.floor(r() * n * (r() < 0.3 ? 2.5 : 0.9)), s, 48, 20)
    const kind = s % 5
    const W = [48, 100.5, 138, 201, 63.5], H = [20, 24.5, 30, 41, 17.5]
    if (kind === 3) {
      const ids = g.nodes.map(nd => nd.id)
      return {
        nodes: g.nodes.map(nd => ({ ...nd, width: W[Math.floor(r() * 5)], height: H[Math.floor(r() * 5)] })),
        edges: g.edges.map((e, i) => ({ ...e, structural: i < n - 1 })),
        opt: { viewWrap: 4, isPageNode: (id: string) => id < ids[Math.floor(n / 3)] },
      }
    }
    return { ...g, opt: {} }
  }
  // The #596 review's corner drops: the least connected node X beyond the bottom-right corner, then the
  // most connected H into the bottom row beside X's column. Returns both outputs and the second input.
  function cornerDrops(s: number) {
    const { nodes, edges, opt } = fuzzGraph(s)
    const deg = new Map(nodes.map(nd => [nd.id, 0]))
    for (const e of edges) { deg.set(e.source, deg.get(e.source)! + 1); deg.set(e.target, deg.get(e.target)! + 1) }
    const byDeg = nodes.map(nd => nd.id).sort((a, b) => deg.get(b)! - deg.get(a)! || (a < b ? -1 : 1))
    const H = byDeg[0], X = byDeg[byDeg.length - 1]
    const cold = orthogonalLayout(nodes, edges, opt)
    const xs = [...cold.positions.values()].map(p => p.x), ys = [...cold.positions.values()].map(p => p.y)
    const maxX = Math.max(...xs), maxY = Math.max(...ys)
    const pin1 = nodes.map(nd => ({ ...nd, ...cold.positions.get(nd.id)!, pinned: true, ...(nd.id === X ? { x: maxX + 1.3 * cold.cell.w, y: maxY + 1.4 * cold.cell.h } : {}) }))
    const r1 = orthogonalLayout(pin1, edges, opt)
    const x1 = r1.positions.get(X)!
    const pin2 = nodes.map(nd => ({ ...nd, ...r1.positions.get(nd.id)!, pinned: true, ...(nd.id === H ? { x: x1.x - 0.5 * cold.cell.w, y: maxY + 10 } : {}) }))
    const r2 = orthogonalLayout(pin2, edges, opt)
    return { nodes, edges, opt, H, r1, r2, pin2 }
  }

  // #597 review: packing left one single-node row pushed along one axis (n066, 442 -> 474). A pin off the
  // cold grid on one axis only looks like a node dropped onto a line; read on the cold grid, the re-run
  // snapped it back and moved 28 nodes. The layout tries the pins' own lines too and keeps the run that
  // moves fewer (anchorRetry 'own'). Since #587 the drag's routes keep to the room the held grid has, so
  // this drag pushes no pin and the still re-run reads its output with no retry.
  it('keeps every node on a still re-run after a drag pushed one pin along one axis', () => {
    const { nodes, edges, opt, r2 } = cornerDrops(28)
    const still = orthogonalLayout(nodes.map(nd => ({ ...nd, ...r2.positions.get(nd.id)!, pinned: true })), edges, opt)
    expect(moved(r2, still)).toEqual([])
    expect(still.stats.anchorRetry).toBeUndefined()
  }, 30_000)

  // #597 review: on a small graph every node counts as lined, so the own grid can merge two rows and fit
  // too few pins; the layout then fell to the uniform pitch and moved 16 of 17 nodes, the held pin too.
  // Pins the own grid does not fit stay on the cold grid when they fit it.
  it('keeps a small graph on the cold grid when its own grid does not fit the pins', () => {
    const { H, r1, r2, pin2 } = cornerDrops(15)
    expect(r2.stats.anchorGrid).not.toBe('uniform')
    // The own grid was tried and did not fit: no second run that would draw the same.
    expect(r2.stats.anchorRetry).toBeUndefined()
    const held = pin2.filter(nd => nd.id !== H).map(nd => nd.id).sort()[0]
    expect(r2.positions.get(held)).toEqual(r1.positions.get(held))
    expect(moved(r1, r2, H).length).toBeLessThanOrEqual(2)
  }, 30_000)

  // #597 review, spec/structural/data-model-cross at 48 x 20 cards: packing left the drag's rows 136, 240
  // and 344, one base pitch apart, so every pin but the one in row 0 also sat on the lattice. Read as a
  // lattice drawing, the still re-run snapped that pin 32 px. The cold grid fits every pin: it is read on it.
  it('reads a drag\'s output on the cold grid when the lattice fits all but one of its pins', () => {
    const full: Record<string, string> = {
      arr: 'data-model.arrayschema', num: 'data-model.numericschema', obj: 'data-model.objectschema', ref: 'data-model.reference',
      def: 'data-model.schemadefinition', str: 'data-model.stringschema', json: 'data-model.jsonschema', comp: 'data-model.schemacomposition',
      prop: 'data-model.schemaproperty', goal: 'motivation.goal', api: 'api.schema', bo: 'business.businessobject', do: 'application.dataobject',
    }
    const nodes: LayoutNode[] = Object.values(full).map(id => ({ id, x: 0, y: 0, width: 48, height: 20 }))
    const edges: OrthogonalLayoutEdge[] = [
      ['arr', 'num'], ['arr', 'obj'], ['arr', 'ref'], ['arr', 'def'], ['arr', 'str'], ['json', 'arr'], ['json', 'obj'], ['json', 'comp'],
      ['json', 'def'], ['obj', 'prop'], ['comp', 'arr'], ['comp', 'num'], ['comp', 'obj'], ['comp', 'def'], ['comp', 'str'], ['json', 'goal'],
      ['json', 'api'], ['obj', 'bo'], ['obj', 'do'], ['obj', 'goal'], ['def', 'bo'], ['def', 'do'],
    ].map(([source, target]) => ({ source: full[source], target: full[target] }))
    const cold = orthogonalLayout(nodes, edges)
    const r1 = orthogonalLayout(pinAt(nodes, cold, [10, 140, 60]), edges)
    const still = orthogonalLayout(nodes.map(nd => ({ ...nd, ...r1.positions.get(nd.id)!, pinned: true })), edges)
    expect(moved(r1, still)).toEqual([])
  }, 30_000)
})

describe('AnchorSnap reading a drag\'s output (#597)', () => {
  const opt = { cell: { w: 200, h: 100 }, clearance: 10, lanes: 4, laneSpacing: 16 }
  const at = (id: string, x: number, y: number): LayoutNode => ({ id, x, y, width: 48, height: 20, pinned: true })
  // A 4 x 3 grid at x 0..600, y 0..200, every cell filled.
  const full = () => [0, 200, 400, 600].flatMap((x, i) => [0, 100, 200].map((y, j) => at(`n${i}${j}`, x, y)))
  const cold = { x: tableAxis(0, [0, 200, 400, 600], 200), y: tableAxis(0, [0, 100, 200], 100) }
  const snapOf = (nodes: LayoutNode[]) => new AnchorSnap(nodes, nodes.map(() => true), opt)

  it('leaves out of its lines a node alone in both its row and its column, when such nodes are few', () => {
    const nodes = [...full(), at('z', 900, 350)]
    const snap = snapOf(nodes)
    const idx = nodes.map((_, i) => i)
    expect(snap.lined(idx)).toEqual(idx.slice(0, -1))
    // Two alone in thirteen are more than a tenth: every node counts.
    const two = [...full().slice(0, 11), at('y', 1100, 450), at('z', 900, 350)]
    expect(snapOf(two).lined(two.map((_, i) => i))).toEqual(two.map((_, i) => i))
  })

  it('reads one pin off the cold grid inside its outer lines as the node just dropped, and no more', () => {
    const idx = full().map((_, i) => i)
    const drop = (x: number, y: number) => snapOf(full().map((nd, i) => (i === 4 ? { ...nd, x, y } : nd)))
    expect(drop(250, 130).droppedOnly(cold, idx)).toBe(true)
    expect(drop(250, 330).droppedOnly(cold, idx)).toBe(false)
    const two = snapOf(full().map((nd, i) => (i === 4 ? { ...nd, x: 250, y: 130 } : i === 7 ? { ...nd, x: 450, y: 30 } : nd)))
    expect(two.droppedOnly(cold, idx)).toBe(false)
  })
})

// #606: a drag chain on a real fixture, each run given the grid the one before drew (as GraphCanvas does).
// `drags`: [id, dx, dy], or [id, 'onto', other] for a drop exactly onto another node's place.
interface ChainFixture {
  nodes: Array<{ id: string; width: number; height: number }>
  edges: Array<Array<string | boolean>>
  drags: Array<Array<string | number>>
}
function replay(f: ChainFixture, passGrid: boolean) {
  const edges: OrthogonalLayoutEdge[] = f.edges.map(([source, target, structural]) =>
    ({ source: source as string, target: target as string, ...(structural === undefined ? {} : { structural: structural as boolean }) }))
  const run = (nodes: LayoutNode[], prev?: OrthogonalLayoutResult) => orthogonalLayout(nodes, edges, passGrid && prev ? { drawnGrid: prev.grid } : {})
  const repin = (prev: OrthogonalLayoutResult) => f.nodes.map(nd => ({ ...nd, ...prev.positions.get(nd.id)!, pinned: true }))
  const runs = [run(f.nodes.map(nd => ({ ...nd, x: 0, y: 0 })))]
  for (const [id, a, b] of f.drags as Array<[string, number | 'onto', number | string]>) {
    const prev = runs[runs.length - 1]
    const to = a === 'onto' ? prev.positions.get(b as string) ?? null : null
    if (!to && a === 'onto') throw new Error(`no node ${b}`)
    runs.push(run(repin(prev).map(p => (p.id !== id ? p : to ? { ...p, ...to } : { ...p, x: p.x + (a as number), y: p.y + (b as number) })), prev))
  }
  const last = runs[runs.length - 1]
  return { runs, last, still: run(repin(last), last), edges, repin }
}

describe('orthogonalLayout re-run given the grid it drew (#606)', () => {
  // Spec data-model cross-layer graph, labelled cards: the second drag empties the column at x 825. Re-run
  // without the drawn grid: 13 nodes moved.
  it('keeps every node on a still re-run after a drag empties a column (spec data-model, labelled cards)', () => {
    const { last, still } = replay(dataModelLabelled as ChainFixture, true)
    expect(moved(last, still)).toEqual([])
    expect(still.stats.anchorGrid).toBe('drawn')
  }, 30_000)

  // Les Misérables, narrow cards: the third drag empties the row at y 1968. Re-run without the drawn grid: 12 nodes moved.
  it('keeps every node on a still re-run after a drag empties a row (Les Misérables, narrow cards)', () => {
    const { last, still } = replay(miserablesNarrow as ChainFixture, true)
    expect(moved(last, still)).toEqual([])
    expect(still.stats.anchorGrid).toBe('drawn')
  }, 30_000)

  // The seeded mixed-size hub graph of orthogonalLayout.test.ts's drag test, labelled cards, its hub dropped into the bottom row (the
  // loop's Stage 3 hub-drop). The drag kept a routing in the held grid's room that still pushed two tracks past it;
  // the still re-run, reading a room of its own, routed otherwise and moved n001 and n098 (#587).
  it('keeps every node on a still re-run after a hub drop (mixed-size hub, labelled cards)', () => {
    const { last, still } = replay(mixedHubLabelled as ChainFixture, true)
    expect(moved(last, still)).toEqual([])
    expect(still.stats.anchorGrid).toBe('drawn')
  }, 30_000)

  // A drag puts a pin off the drawn grid: it is read as without one, so the drag's own result is unchanged.
  it('reads a drag as it would without the drawn grid', () => {
    const f = dataModelLabelled as ChainFixture
    const given = replay(f, true), without = replay(f, false)
    for (let i = 1; i < given.runs.length; i++) {
      expect(given.runs[i].stats.anchorGrid).not.toBe('drawn')
      expect([...given.runs[i].positions]).toEqual([...without.runs[i].positions])
    }
  }, 30_000)

  // OrthogonalLayout.layout takes it as its third argument, the way GraphCanvas hands it to a layoutEngine.
  it('reads the drawn grid given to OrthogonalLayout.layout', () => {
    const { last, edges, repin } = replay(dataModelLabelled as ChainFixture, false)
    const still = new OrthogonalLayout().layout(repin(last), edges, last.grid)
    expect(moved(last, still)).toEqual([])
    expect(still.stats.anchorGrid).toBe('drawn')
  }, 30_000)

  // A drawn grid belongs to one run: one given to the constructor would outlive it (a kept engine after a
  // resize reads another cell's lines), so it is ignored.
  it('ignores a drawn grid given to the OrthogonalLayout constructor', () => {
    const { last, edges, repin } = replay(dataModelLabelled as ChainFixture, false)
    const still = new OrthogonalLayout({ drawnGrid: last.grid }).layout(repin(last), edges)
    expect(still.stats.anchorGrid).not.toBe('drawn')
  }, 30_000)
})

describe('AnchorSnap reading pins on the drawn grid (#606)', () => {
  const opt = { cell: { w: 200, h: 100 }, clearance: 10, lanes: 4, laneSpacing: 16 }
  const at = (id: string, x: number, y: number): LayoutNode => ({ id, x, y, width: 48, height: 20, pinned: true })
  // A 4 x 3 grid at x 0..600, y 0..200 whose column at x 400 a drag emptied.
  const pins = () => [0, 200, 600].flatMap((x, i) => [0, 100, 200].map((y, j) => at(`n${i}${j}`, x, y)))
  const cold = { x: tableAxis(0, [0, 200, 600], 200), y: tableAxis(0, [0, 100, 200], 100) }
  const drawn = { x: [0, 200, 400, 600], y: [0, 100, 200] }
  const decide = (nodes: LayoutNode[], d: { x: number[]; y: number[] } | undefined, force?: 'own') =>
    new AnchorSnap(nodes, nodes.map(() => true), { ...opt, drawn: d }).decideGrid(nodes.map((_, i) => i), false, 20, 0, () => cold, force)

  it('reads pins all on the drawn grid on it, the emptied line kept', () => {
    const r = decide(pins(), drawn)
    expect(r.anchorGrid).toBe('drawn')
    expect(r.grid!.x.pos(r.grid!.x.index(400))).toBe(400)
  })

  // A node alone in both its row and its column is left out of the own grid's lines (lined); the drawn grid keeps them.
  it('reads a node alone in its row and column on the drawn grid, its lines kept', () => {
    const nodes = [...[0, 200, 400, 600].flatMap((x, i) => [0, 100, 200].map((y, j) => at(`n${i}${j}`, x, y))), at('z', 900, 350)]
    const r = decide(nodes, { x: [0, 200, 400, 600, 900], y: [0, 100, 200, 350] })
    expect(r.anchorGrid).toBe('drawn')
    expect(r.grid!.x.pos(r.grid!.x.index(900))).toBe(900)
    expect(r.grid!.y.pos(r.grid!.y.index(350))).toBe(350)
  })

  it('reads pins as without the drawn grid when a node is not pinned', () => {
    const nodes = pins()
    const snap = new AnchorSnap(nodes, nodes.map((_, i) => i !== 4), { ...opt, drawn })
    expect(snap.decideGrid(nodes.map((_, i) => i).filter(i => i !== 4), false, 20, 0, () => cold).anchorGrid).not.toBe('drawn')
  })

  // #633: a sketch (every node positioned, none pinned) of a drag's output, given the grid it drew. Read without it,
  // a still re-run of a channel drawing could land on the lattice and be redrawn there, moving nodes.
  it('reads a sketch of every node on the drawn grid on it, and a sketch missing a node as without it', () => {
    const nodes = pins().map(nd => ({ ...nd, pinned: false }))
    const sketch = (ns: LayoutNode[], anchors: number[]) =>
      new AnchorSnap(ns, ns.map(() => false), { ...opt, drawn }).decideGrid(anchors, false, 20, 0, () => cold)
    const r = sketch(nodes, nodes.map((_, i) => i))
    expect(r.anchorGrid).toBe('drawn')
    expect(r.grid!.x.pos(r.grid!.x.index(400))).toBe(400)
    expect(sketch(nodes, nodes.map((_, i) => i).filter(i => i !== 4)).anchorGrid).not.toBe('drawn')
  })

  it('reads a pin off the drawn grid (a drag) as without it', () => {
    const dragged = pins().map((nd, i) => (i === 4 ? { ...nd, x: 250, y: 130 } : nd))
    expect(decide(dragged, drawn).anchorGrid).toBe(decide(dragged, undefined).anchorGrid)
    expect(decide(dragged, drawn).anchorGrid).not.toBe('drawn')
  })

  // #627: a drawing the channel router drew with all but a pin on base-lattice lines. Read on the lattice, a still
  // re-run redrew it with the lattice router, whose rows are not the channel drawing's, and moved a node.
  describe('pins nearly all on the lattice (#627)', () => {
    // 12 pins on the 200 x 100 lattice and one at x 850, between its lines; the drawn grid has a line there.
    const nodes = () => [...[0, 200, 400, 600].flatMap((x, i) => [0, 100, 200].map((y, j) => at(`n${i}${j}`, x, y))), at('z', 850, 100)]
    const wide = { x: [0, 200, 400, 600, 850], y: [0, 100, 200] }
    const latticeDecide = (ns: LayoutNode[], d: { x: number[]; y: number[] } | undefined) =>
      new AnchorSnap(ns, ns.map(() => true), { ...opt, drawn: d }).decideGrid(ns.map((_, i) => i), false, 20, 150, () => cold)

    it('reads a still re-run on the drawn grid, not the lattice', () => {
      expect(latticeDecide(nodes(), undefined).anchorGrid).toBe('lattice')
      const r = latticeDecide(nodes(), wide)
      expect(r.anchorGrid).toBe('drawn')
      expect(r.onLattice).toBe(false)
      expect(r.grid!.x.pos(r.grid!.x.index(850))).toBe(850)
    })

    it('leaves pins all on lattice lines, and a drag off the drawn grid, to the lattice', () => {
      const onLines = nodes().map(nd => (nd.id === 'z' ? { ...nd, x: 800 } : nd))
      expect(latticeDecide(onLines, { x: [0, 200, 400, 600, 800], y: [0, 100, 200] }).anchorGrid).toBe('lattice')
      // n11 dropped at x 800: a lattice line the drawn grid lacks.
      const dragged = nodes().map(nd => (nd.id === 'n11' ? { ...nd, x: 800, y: 200 } : nd))
      expect(latticeDecide(dragged, wide).anchorGrid).toBe('lattice')
    })
  })

  // #633: a sketch that looks uniform (most of its rows a pitch apart) used to skip the drawn grid: read as a sketch of
  // its own uniform grid, it was redrawn by the lattice router and its nodes moved.
  it('reads a sketch that looks uniform on the drawn grid, and leaves one on the lattice\'s lines to the lattice', () => {
    const sketchDecide = (ns: LayoutNode[], d: { x: number[]; y: number[] }) =>
      new AnchorSnap(ns, ns.map(() => false), { ...opt, drawn: d }).decideGrid(ns.map((_, i) => i), true, 20, 150, () => cold)
    // Rows at 0, 146 and 308 (a channel drawing's): off the 100 px lattice's lines.
    const rows = [0, 200, 400, 600].flatMap((x, i) => [0, 146, 308].map((y, j) => ({ ...at(`n${i}${j}`, x, y), pinned: false })))
    const r = sketchDecide(rows, { x: [0, 200, 400, 600], y: [0, 146, 308] })
    expect(r.anchorGrid).toBe('drawn')
    expect(r.grid!.y.pos(r.grid!.y.index(146))).toBe(146)
    // Every node on the lattice's lines: left to the lattice router, as a uniform sketch always was.
    const onLattice = pins().map(nd => ({ ...nd, pinned: false }))
    const l = sketchDecide(onLattice, drawn)
    expect(l.anchorGrid).not.toBe('drawn')
    expect(l.onLattice).toBe(false)
  })

  it('ignores a drawn grid with an empty, unsorted or non-finite axis, and the own-grid retry', () => {
    expect(decide(pins(), { x: [], y: [0, 100, 200] }).anchorGrid).not.toBe('drawn')
    expect(decide(pins(), { x: [0, 400, 200, 600], y: [0, 100, 200] }).anchorGrid).not.toBe('drawn')
    expect(decide(pins(), { x: [0, 200, NaN, 600], y: [0, 100, 200] }).anchorGrid).not.toBe('drawn')
    expect(decide(pins(), drawn, 'own').anchorGrid).not.toBe('drawn')
  })
})

describe('channelRoomOf (#630)', () => {
  const spacings = [8, 12, 16, 24]
  const lanes = 4

  it('holds at least the tracks packedChannels made room for, and exactly them where the tracks set the width', () => {
    for (const s of spacings) {
      for (let t = 0; t <= 40; t++) {
        const room = channelRoomOf(packedChannels([t], lanes, s)[0], lanes, s)
        expect(room).toBeGreaterThanOrEqual(t)
        // Where the tracks set the width, the room is exactly them.
        if (t > lanes && t * Math.min(s, portLineStep(s)) >= lanes * s) expect(room).toBe(t)
      }
    }
  })

  it('never narrows a channel below the lanes a cold layout gives it, and counts whole lanes in a narrower held one', () => {
    for (const s of spacings) {
      expect(channelRoomOf(packedChannels([0], lanes, s)[0], lanes, s)).toBeGreaterThanOrEqual(lanes)
      expect(channelRoomOf(2 * s, lanes, s)).toBe(2)
      expect(channelRoomOf(2 * s - 0.5, lanes, s)).toBe(1)
      expect(channelRoomOf(0, lanes, s)).toBe(0)
    }
  })

  it('grows with the gap', () => {
    for (const s of spacings) {
      let last = -1
      for (let g = 0; g <= 40 * s; g += 1) {
        const room = channelRoomOf(g, lanes, s)
        expect(room).toBeGreaterThanOrEqual(last)
        last = room
      }
    }
  })
})

// #633: a sketch (every node positioned, none pinned) of the engine's own channel output, given the grid it drew. The DR
// spec's motivation layer at the layout loop's card profiles: default 138 x 30, narrow 48 x 20, wide 280 x 20, and
// labelled (each card 6 px a character of its label plus 30, 48 to 280 wide, 20 tall).
describe('orthogonalLayout re-run of a sketch of its own channel output, given the grid it drew (#633)', () => {
  // A card's size under each profile, from its label.
  const profiles: Array<[string, (label: string) => { width: number; height: number }]> = [
    ['default', () => ({ width: 138, height: 30 })],
    ['narrow', () => ({ width: 48, height: 20 })],
    ['wide', () => ({ width: 280, height: 20 })],
    ['labelled', label => ({ width: Math.min(280, Math.max(48, 6 * label.length + 30)), height: 20 })],
  ]
  type Fixture = { nodes: string[]; edges: string[][]; labels: Record<string, string> }
  const cards = (f: Fixture, size: (label: string) => { width: number; height: number }): LayoutNode[] =>
    f.nodes.map(id => ({ id, x: 0, y: 0, ...size(f.labels[id]) }))
  const edges: OrthogonalLayoutEdge[] = motivationIntra.edges.map(([source, target]) => ({ source, target }))
  const sketchOf = (nodes: LayoutNode[], res: OrthogonalLayoutResult) => nodes.map(nd => ({ ...nd, ...res.positions.get(nd.id)! }))

  // Its rows sit 146 and 162 apart at default cards, which reads as a uniform grid: the drawn grid was skipped, and it was
  // redrawn on a uniform pitch, by the lattice router at default cards (9 nodes moved) and the channel router at narrow (3).
  it.each(profiles)('keeps every node of a sketch of its cold output (%s cards)', (_, size) => {
    const nodes = cards(motivationIntra, size)
    const cold = orthogonalLayout(nodes, edges)
    expect(cold.stats.router).toBe('channel')
    for (const scope of ['sketch', 'auto'] as const) {
      const again = orthogonalLayout(sketchOf(nodes, cold), edges, { scope, drawnGrid: cold.grid })
      expect(again.stats.anchorGrid).toBe('drawn')
      expect(again.stats.router).toBe('channel')
      expect(again.stats.heldPin).toBeUndefined()
      expect(moved(cold, again)).toEqual([])
    }
  }, 30_000)

  // A node dropped exactly onto another's place under scope 'auto': not a sketch (two nodes on one cell), laid out
  // cold as without the drawn grid. Holding the dropped node's input place shifted every node 162 px (PR #795 review).
  it('lays out a stacked auto-scope input as without holding a sketch node', () => {
    const nodes = cards(motivationIntra, profiles[0][1])
    const cold = orthogonalLayout(nodes, edges)
    const stacked = sketchOf(nodes, cold).map((nd, i, all) => (i === 0 ? { ...nd, x: all[1].x, y: all[1].y } : nd))
    const again = orthogonalLayout(stacked, edges, { scope: 'auto', drawnGrid: cold.grid })
    expect(again.stats.sketch).toBe(false)
    expect(moved(cold, again, nodes[0].id)).toEqual([])
  }, 30_000)

  // A drag's output (the grid it drew passed back) re-run as a sketch: read on the drawn grid but held by no cell, its
  // channels routed free of the grid's room and widened, and every cell moved (motivation, before: 4 of 20 drags moved
  // nodes at default cards, 10 at narrow, 7 at wide, 9 labelled, up to every node). Held as pins are, none moves.
  // apm-intra's drawings are the lattice's and moved none before either: it guards the lattice's side.
  const drags: Array<[number, number]> = [[37, 53], [-160, 90]]
  for (const [name, f] of [['motivation', motivationIntra], ['apm', apmIntra]] as const) {
    it.each(profiles)(`keeps every node of a sketch of each drag's output (${name}, %s cards)`, (_, size) => {
      const nodes = cards(f, size)
      const fEdges: OrthogonalLayoutEdge[] = f.edges.map(([source, target]) => ({ source, target }))
      const cold = orthogonalLayout(nodes, fEdges)
      for (let i = 0; i < nodes.length; i++) for (const drag of drags) {
        const out = orthogonalLayout(pinAt(nodes, cold, [i, ...drag]), fEdges, { drawnGrid: cold.grid })
        const again = orthogonalLayout(sketchOf(nodes, out), fEdges, { scope: 'sketch', drawnGrid: out.grid })
        expect(again.stats.heldPin).toBeUndefined()
        expect(moved(out, again)).toEqual([])
      }
    }, 60_000)
  }
})
