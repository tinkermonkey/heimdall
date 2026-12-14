import { describe, it, expect } from 'vitest'
import { orthogonalLayout, type OrthogonalLayoutEdge, type OrthogonalLayoutResult } from '../orthogonalLayout'
import { gridAxis, tableAxis } from '../orthogonalSnap'
import type { LayoutNode } from '../graphLayout'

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
    const { nodes, edges } = hubGraph(60, 40, 1, 48, 20)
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
    const { nodes, edges } = hubGraph(62, 34, 21, 138, 30)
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
})
