import { describe, expect, it } from 'vitest'
import { compoundLayout, resolveCompoundParents, type CompoundEdge, type CompoundNode } from './compoundLayout'

const leaf = (id: string, parentId?: string, width = 100, height = 40): CompoundNode => ({ id, parentId, width, height })
const group = (id: string, parentId?: string): CompoundNode => ({ id, parentId, width: 0, height: 0 })

// Three levels: sys > (web > (ui, api), db) plus an outside user and mail.
const NODES: CompoundNode[] = [
  leaf('user'),
  group('sys'),
  group('web', 'sys'),
  leaf('ui', 'web'),
  leaf('api', 'web'),
  leaf('db', 'sys'),
  leaf('mail'),
]
const EDGES: CompoundEdge[] = [
  { source: 'user', target: 'ui' },
  { source: 'ui', target: 'api' },
  { source: 'api', target: 'db' },
  { source: 'api', target: 'mail' },
]

type Rect = { l: number; t: number; r: number; b: number }
type Result = ReturnType<typeof compoundLayout>
const leafRect = (res: Result, id: string): Rect => {
  const p = res.positions.get(id)!
  const n = NODES.find((x) => x.id === id)!
  return { l: p.x - n.width / 2, r: p.x + n.width / 2, t: p.y - n.height / 2, b: p.y + n.height / 2 }
}
const groupRect = (res: Result, id: string): Rect => {
  const g = res.groups.get(id)!
  return { l: g.x - g.width / 2, r: g.x + g.width / 2, t: g.y - g.height / 2, b: g.y + g.height / 2 }
}
const contains = (o: Rect, i: Rect) => i.l >= o.l && i.r <= o.r && i.t >= o.t && i.b <= o.b
const overlap = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
const onBorder = (r: Rect, p: { x: number; y: number }) =>
  p.x >= r.l - 0.01 && p.x <= r.r + 0.01 && p.y >= r.t - 0.01 && p.y <= r.b + 0.01 &&
  (Math.abs(p.x - r.l) < 0.01 || Math.abs(p.x - r.r) < 0.01 || Math.abs(p.y - r.t) < 0.01 || Math.abs(p.y - r.b) < 0.01)
const segRects = (pts: Array<{ x: number; y: number }>): Rect[] =>
  pts.slice(1).map((q, k) => ({
    l: Math.min(pts[k].x, q.x), r: Math.max(pts[k].x, q.x), t: Math.min(pts[k].y, q.y), b: Math.max(pts[k].y, q.y),
  }))

describe('compoundLayout', () => {
  const res = compoundLayout(NODES, EDGES)

  it('places children inside their parent, at every level', () => {
    expect(contains(groupRect(res, 'web'), leafRect(res, 'ui'))).toBe(true)
    expect(contains(groupRect(res, 'web'), leafRect(res, 'api'))).toBe(true)
    expect(contains(groupRect(res, 'sys'), groupRect(res, 'web'))).toBe(true)
    expect(contains(groupRect(res, 'sys'), leafRect(res, 'db'))).toBe(true)
  })

  it('sizes a parent to fit its children, with room for the label strip', () => {
    const web = groupRect(res, 'web')
    expect(leafRect(res, 'ui').t - web.t).toBeGreaterThanOrEqual(28 + 20)
    expect(web.b - leafRect(res, 'api').b).toBeGreaterThanOrEqual(20)
  })

  it('grows a group to the width it declares and keeps its children centred', () => {
    const out = compoundLayout([{ id: 'g', width: 400, height: 0 }, leaf('a', 'g')], [])
    expect(out.groups.get('g')!.width).toBe(400)
    expect(out.positions.get('a')!.x).toBeCloseTo(out.groups.get('g')!.x, 5)
  })

  it('reports every open group with its depth', () => {
    expect([...res.groups.keys()].sort()).toEqual(['sys', 'web'])
    expect(res.groups.get('sys')!.depth).toBe(0)
    expect(res.groups.get('web')!.depth).toBe(1)
  })

  it('keeps nodes and unrelated groups apart', () => {
    expect(overlap(groupRect(res, 'sys'), leafRect(res, 'user'))).toBe(false)
    expect(overlap(groupRect(res, 'sys'), leafRect(res, 'mail'))).toBe(false)
    expect(overlap(groupRect(res, 'web'), leafRect(res, 'db'))).toBe(false)
    expect(overlap(leafRect(res, 'ui'), leafRect(res, 'api'))).toBe(false)
  })

  it('routes every edge, attached to both endpoints, across boundaries', () => {
    EDGES.forEach((e, i) => {
      const pts = res.routes[i]
      expect(pts.length).toBeGreaterThanOrEqual(2)
      expect(onBorder(leafRect(res, e.source), pts[0])).toBe(true)
      expect(onBorder(leafRect(res, e.target), pts[pts.length - 1])).toBe(true)
    })
  })

  it('never routes through a node that is not an endpoint', () => {
    EDGES.forEach((e, i) => {
      for (const n of NODES.filter((x) => x.width > 0 && x.id !== e.source && x.id !== e.target)) {
        for (const seg of segRects(res.routes[i])) expect(overlap(seg, leafRect(res, n.id))).toBe(false)
      }
    })
  })

  it('avoids the interior of an unrelated group when a way around exists', () => {
    const out = compoundLayout(NODES, [{ source: 'mail', target: 'user' }])
    for (const seg of segRects(out.routes[0])) expect(overlap(seg, groupRect(out, 'sys'))).toBe(false)
  })

  it('treats a collapsed group as one node and lifts edges onto it', () => {
    const out = compoundLayout(NODES, EDGES, { collapsed: new Set(['sys']) })
    expect([...out.groups.keys()]).toEqual([])
    expect(out.positions.has('sys')).toBe(true)
    expect(out.positions.has('ui')).toBe(false)
    expect(out.routes[0].length).toBeGreaterThanOrEqual(2)
    expect(out.routes[1]).toEqual([])
  })

  it('supports an edge whose endpoint is an open group', () => {
    const out = compoundLayout(NODES, [{ source: 'user', target: 'web' }])
    const pts = out.routes[0]
    expect(pts.length).toBeGreaterThanOrEqual(2)
    expect(onBorder(groupRect(out, 'web'), pts[pts.length - 1])).toBe(true)
  })

  it('is deterministic', () => {
    expect(compoundLayout(NODES, EDGES)).toEqual(compoundLayout(NODES, EDGES))
  })

  it('flows to the right when asked', () => {
    const e = [{ source: 'a', target: 'b' }]
    const right = compoundLayout([leaf('a'), leaf('b')], e, { direction: 'right' })
    expect(right.positions.get('b')!.x).toBeGreaterThan(right.positions.get('a')!.x)
    const down = compoundLayout([leaf('a'), leaf('b')], e)
    expect(down.positions.get('b')!.y).toBeGreaterThan(down.positions.get('a')!.y)
  })

  it('tolerates unknown parents, parent cycles and edges to unknown nodes', () => {
    const out = compoundLayout([leaf('x', 'ghost'), leaf('p', 'q'), leaf('q', 'p')], [{ source: 'x', target: 'nope' }])
    expect(out.positions.size).toBe(3)
    expect(out.routes[0]).toEqual([])
  })

  it('wraps a wide unconnected set into several layers', () => {
    const many = Array.from({ length: 13 }, (_, i) => leaf(`n${i}`))
    const ys = new Set([...compoundLayout(many, []).positions.values()].map((p) => p.y))
    expect(ys.size).toBe(3)
  })

  it('resolves parents the way the layout does: unknown, self and cyclic parents are top level', () => {
    const parents = resolveCompoundParents([leaf('a', 'b'), leaf('b', 'a'), leaf('c', 'c'), leaf('d', 'ghost'), leaf('e', 'f'), leaf('f')])
    expect([...parents]).toEqual([['a', undefined], ['b', undefined], ['c', undefined], ['d', undefined], ['e', 'f'], ['f', undefined]])
  })
})
