import { describe, expect, it } from 'vitest'
import { branchMapScene, layoutBranchMap, type BranchMapData, type BranchMapScene } from '../branchMap'
import { BRANCH_MAP_META, branchMapGroupMeta, branchMapGroupOfId, branchMapGroupToggle, branchMapMetaWidth } from '../branchMap/header'
import { LINK_CLEAR, linkName, orderLinks, routeLink, type LinkWorld } from '../branchMap/links'
import { archRow } from '../branchMap/route'
import { branchMapGateLink, branchMapNarrowGroups } from '../../test-pages/fixtures/branchMapCases'
import { branchMapSample } from '../../test-pages/fixtures/branchMapSample'
import { houseToBranchMap } from '../../test-pages/branchMap/houseBranchMapAdapter'
import { houseOrganizingSnapshot } from '../../test-pages/fixtures/houseOrganizingSnapshot'

type Box = { x: number; y: number; width: number; height: number }

/** Whether the axis-aligned segment a-b passes through the interior of the box. */
const segmentCrosses = (a: { x: number; y: number }, b: { x: number; y: number }, box: Box) =>
  Math.min(a.x, b.x) < box.x + box.width && Math.max(a.x, b.x) > box.x && Math.min(a.y, b.y) < box.y + box.height && Math.max(a.y, b.y) > box.y

/** Every (link, label) pair where a segment of the link runs through the label's box. */
function linksThroughLabels(scene: BranchMapScene): string[] {
  const hits: string[] = []
  for (const k of scene.links) {
    for (let i = 1; i < k.points.length; i++) {
      for (const b of scene.labels) if (segmentCrosses(k.points[i - 1], k.points[i], b)) hits.push(`${k.id} through ${b.role} label "${b.text}"`)
    }
  }
  return hits
}

const world = (boxes: Box[] = [], columns: number[] = []): LinkWorld => ({ boxes, marks: [], columns })

describe('routeLink', () => {
  it('runs straight down when nothing is in the way', () => {
    const r = routeLink({ p: { x: 10, y: 0 }, dir: 'down' }, { p: { x: 10, y: 100 }, dir: 'down' }, world())
    expect(r).toEqual([{ x: 10, y: 0 }, { x: 10, y: 100 }])
  })

  it('leaves and arrives vertically, with a straight lead at each end', () => {
    const r = routeLink({ p: { x: 10, y: 0 }, dir: 'down' }, { p: { x: 90, y: 100 }, dir: 'down' }, world())!
    expect(r[0]).toEqual({ x: 10, y: 0 })
    expect(r[r.length - 1]).toEqual({ x: 90, y: 100 })
    expect(r[1].x).toBe(10)
    expect(r[1].y).toBeGreaterThan(5)
    expect(r[r.length - 2].x).toBe(90)
    expect(r[r.length - 2].y).toBeLessThan(95)
  })

  it('goes around a box across its way, along the gutter', () => {
    // A wide label fills the way across; the only free column is x = 150.
    const wall: Box = { x: 30, y: 40, width: 100, height: 20 }
    const r = routeLink({ p: { x: 10, y: 0 }, dir: 'down' }, { p: { x: 90, y: 100 }, dir: 'down' }, world([wall], [150]))!
    expect(r).not.toBeNull()
    for (let i = 1; i < r.length; i++) expect(segmentCrosses(r[i - 1], r[i], wall)).toBe(false)
    // Clear of the box by the link clearance, not grazing it.
    for (let i = 1; i < r.length; i++) {
      const grown = { x: wall.x - LINK_CLEAR + 0.01, y: wall.y - LINK_CLEAR + 0.01, width: wall.width + 2 * LINK_CLEAR - 0.02, height: wall.height + 2 * LINK_CLEAR - 0.02 }
      expect(segmentCrosses(r[i - 1], r[i], grown)).toBe(false)
    }
  })

  it('arches over the top for a link that leaves upward', () => {
    const r = routeLink({ p: { x: 10, y: 50 }, dir: 'up' }, { p: { x: 90, y: 50 }, dir: 'down' }, world([{ x: 0, y: 0, width: 200, height: 4 }]))!
    expect(r[1].y).toBeLessThan(50)
    expect(r[r.length - 2].y).toBeLessThan(50)
  })

  it('finds no route when the ends are walled in', () => {
    const r = routeLink({ p: { x: 10, y: 0 }, dir: 'down' }, { p: { x: 90, y: 100 }, dir: 'down' }, world([{ x: -1000, y: 40, width: 3000, height: 20 }]))
    expect(r).toBeNull()
  })
})

describe('link routes keep clear of labels', () => {
  const house = (projects: string[]) => branchMapScene(houseToBranchMap(houseOrganizingSnapshot, { projects, horizon: 'forward', widthBy: 'streams' }))

  it('a gate waited on by the next group: the link crosses no station label', () => {
    const scene = branchMapScene(branchMapGateLink)
    expect(scene.links).toHaveLength(1)
    expect(linksThroughLabels(scene)).toEqual([])
    // It leaves the gate downward and arrives at the waiting station from above.
    const k = scene.links[0]
    const gate = scene.stations.find((s) => s.id === 'plat-gate')!
    const waiting = scene.stations.find((s) => s.id === 'app-1')!
    expect(k.points[0].x).toBe(gate.x)
    expect(k.points[1].x).toBe(gate.x)
    expect(k.points[1].y).toBeGreaterThan(k.points[0].y)
    expect(k.points[k.points.length - 1]).toEqual({ x: waiting.x, y: waiting.y - 9 })
    expect(k.points[k.points.length - 2].x).toBe(waiting.x)
  })

  it('House data, Heimdall and DR Viewer: the gate and the milestone waiting on it', () => {
    const scene = house(['heimdall', 'dr_viewer'])
    expect(scene.links.some((k) => k.kind === 'dependency')).toBe(true)
    expect(linksThroughLabels(scene)).toEqual([])
  })

  it('House data, three projects and all seven: no dependency link or arch crosses a label', () => {
    for (const projects of [['heimdall', 'dr_viewer', 'context_studio'], houseOrganizingSnapshot.projects.map((p) => p.id)]) {
      const scene = house(projects)
      expect(scene.links.length).toBeGreaterThan(0)
      expect(linksThroughLabels(scene)).toEqual([])
    }
  })

  it('the sample: every link route is orthogonal and clear of labels', () => {
    const scene = branchMapScene(branchMapSample)
    for (const k of scene.links) {
      for (let i = 1; i < k.points.length; i++) expect(k.points[i].x === k.points[i - 1].x || k.points[i].y === k.points[i - 1].y, `${k.id} segment ${i}`).toBe(true)
    }
    expect(linksThroughLabels(scene)).toEqual([])
  })

  it('puts the label point on a horizontal stretch of the route', () => {
    for (const k of branchMapScene(branchMapGateLink).links) {
      const onStretch = k.points.some((p, i) => i > 0 && p.y === k.points[i - 1].y && k.mid.y === p.y && k.mid.x >= Math.min(p.x, k.points[i - 1].x) && k.mid.x <= Math.max(p.x, k.points[i - 1].x))
      expect(onStretch).toBe(true)
    }
  })
})

describe('group headers', () => {
  it('words the meta line from the counts', () => {
    expect(branchMapGroupMeta({ lines: 2, stops: 1, decisions: 1, blocked: 1, bundled: 0 })).toBe('2 LINES · 1 STOP · 1 DECISION · 1 BLOCKED')
    expect(branchMapGroupMeta({ lines: 1, stops: 3, decisions: 0, blocked: 0, bundled: 4 })).toBe('1 LINE · 3 STOPS · 4 BUNDLED')
  })

  it('offers expand for bundled lines and collapse for an expanded bundle', () => {
    expect(branchMapGroupToggle({ bundled: 0 }, 0)).toBeNull()
    expect(branchMapGroupToggle({ bundled: 3 }, 0)).toBe('expand')
    expect(branchMapGroupToggle({ bundled: 0 }, 1)).toBe('collapse')
  })

  it('reads the group an expanded id belongs to', () => {
    expect(branchMapGroupOfId('g1', ['g1', 'g2'])).toBe('g1')
    expect(branchMapGroupOfId('more:g2', ['g1', 'g2'])).toBe('g2')
    expect(branchMapGroupOfId('bundle:g1:start:s9', ['g1', 'g2'])).toBe('g1')
    expect(branchMapGroupOfId('bundle:g1-b:start:s9', ['g1', 'g1-b'])).toBe('g1-b')
    expect(branchMapGroupOfId('x', ['g1'])).toBeNull()
  })

  /** The groups' headers (meta line and toggle) fit their own column, so none reaches the next group. */
  function expectHeadersApart(data: BranchMapData, expanded: string[] = []) {
    const layout = layoutBranchMap(data, { expanded })
    for (const [i, g] of layout.groups.entries()) {
      const toggle = branchMapGroupToggle(g.counts, expanded.filter((e) => branchMapGroupOfId(e, layout.groups.map((q) => q.id)) === g.id).length)
      const meta = branchMapMetaWidth(branchMapGroupMeta(g.counts), toggle)
      expect(g.width, `${g.id} column holds its meta line`).toBeGreaterThanOrEqual(meta)
      const name = layout.labels.find((b) => b.role === 'group' && b.target === g.id)!
      expect(g.width, `${g.id} column holds its name`).toBeGreaterThanOrEqual(name.width)
      const next = layout.groups[i + 1]
      if (next) expect(g.x + Math.max(meta, name.width), `${g.id} header ends before ${next.id}`).toBeLessThan(next.x)
    }
  }

  it('two narrow groups side by side: the left meta line ends before the right group starts', () => {
    const layout = layoutBranchMap(branchMapNarrowGroups)
    const [ops, web] = layout.groups
    expect(branchMapGroupMeta(ops.counts)).toBe('2 LINES · 1 STOP · 1 DECISION · 1 BLOCKED')
    const meta = branchMapGroupMeta(ops.counts).length * BRANCH_MAP_META.charWidth
    // The stations and lines alone are narrower than the meta line: that was the overlap.
    const content = Math.max(...layout.labels.filter((b) => b.group === ops.id && b.role !== 'group').map((b) => b.x + b.width)) - ops.x
    expect(meta).toBeGreaterThan(content + layout.options.groupGap)
    expect(ops.x + meta).toBeLessThan(web.x)
    expectHeadersApart(branchMapNarrowGroups)
  })

  it('every sample and fixture keeps its headers apart, bundled and expanded', () => {
    expectHeadersApart(branchMapSample)
    expectHeadersApart(branchMapGateLink)
    expectHeadersApart(branchMapSample, ['borealis', 'bundle:cirrus:start:c-s1'])
    expectHeadersApart(houseToBranchMap(houseOrganizingSnapshot, { projects: houseOrganizingSnapshot.projects.map((p) => p.id), horizon: 'all', widthBy: 'streams' }))
  })

  it('widens a column for the toggle after the meta line', () => {
    const data = houseToBranchMap(houseOrganizingSnapshot, { projects: ['documentation_robotics'], horizon: 'forward', widthBy: 'streams' })
    const bundled = layoutBranchMap(data).groups[0]
    expect(bundled.counts.bundled).toBeGreaterThan(0)
    expect(bundled.width).toBeGreaterThanOrEqual(branchMapMetaWidth(branchMapGroupMeta(bundled.counts), 'expand'))
  })
})

describe('link keyboard helpers', () => {
  it('orders links top to bottom, then left to right, then by id', () => {
    const at = (id: string, x: number, y: number) => ({ id, mid: { x, y } })
    expect(orderLinks([at('c', 5, 20), at('b', 9, 10), at('a', 9, 10), at('d', 1, 10)]).map((k) => k.id)).toEqual(['d', 'a', 'b', 'c'])
  })
  it('does not reorder its input', () => {
    const input = [{ id: 'b', mid: { x: 0, y: 2 } }, { id: 'a', mid: { x: 0, y: 1 } }]
    orderLinks(input)
    expect(input[0].id).toBe('b')
  })
  it('names a link by its kind and ends, then its label', () => {
    expect(linkName('dependency', 'Ship', 'Build')).toBe('Depends on: Ship → Build')
    expect(linkName('provides', 'A start', 'B', 'v2')).toBe('Provides: A start → B, v2')
  })
})

describe('archRow', () => {
  it('puts the first arch its rise above the ends', () => {
    expect(archRow([], 100, 10, 50)).toBe(74)
  })

  it('lifts each arch over a shared stretch to its own row', () => {
    const taken: { y: number; x1: number; x2: number }[] = []
    const rows = [0, 1, 2].map(() => {
      const y = archRow(taken, 100, 10, 50)
      taken.push({ y, x1: 10, x2: 50 })
      return y
    })
    expect(new Set(rows).size).toBe(3)
    expect(rows[0]).toBeGreaterThan(rows[1])
    expect(rows[1]).toBeGreaterThan(rows[2])
  })

  it('leaves arches over separate stretches on the same row', () => {
    expect(archRow([{ y: 74, x1: 10, x2: 50 }], 100, 60, 90)).toBe(74)
  })
})
