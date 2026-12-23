import { OrthogonalLayout, type OrthogonalLayoutEdge, type OrthogonalLayoutResult } from '../../orthogonalLayout'
import type { LayoutNode } from '../../graphLayout'
import star from '../fixtures/pinned-measures/star.json'
import specAll from '../fixtures/pinned-measures/spec-all.json'
import specStructuralAll from '../fixtures/pinned-measures/spec-structural-all.json'
import sitemap500 from '../fixtures/pinned-measures/sitemap-500.json'
import {
  boxOverlaps, heldPinOf, pinAt, pinnedDragOf, pinnedDragViolations, pinnedGapGrowth, pinsMoved, node11Drag, routesOk, stillMoved,
  type Drag, type DragViolations, type GapGrowth,
} from './pinnedMeasures'

/**
 * The graphs the pinned measures run on (fixtures/pinned-measures/README.md) laid out as the layout loop's Stage 3 lays
 * them out and GraphCanvas lays out its own: every card one size, every node pinned at the last run's output, a drag or
 * a changed node set on top. Test-only.
 */
export type FixtureName = 'star' | 'spec-all' | 'spec-structural-all' | 'sitemap-500'
/**
 * The card sizes the loop runs: its default 138 x 30, `narrow`, the smallest cards GraphCanvas renders (48 x 20), and
 * `wide`, the widest (280 x 20). The loop's `labelled` profile (each card as wide as its label) needs the labels the
 * trimmed fixtures drop, so it is not here.
 */
export type CardProfile = 'default' | 'narrow' | 'wide'
const CARDS: Record<CardProfile, { width: number; height: number }> = {
  default: { width: 138, height: 30 },
  narrow: { width: 48, height: 20 },
  wide: { width: 280, height: 20 },
}

/** A trimmed loop fixture (fixtures/pinned-measures/README.md; `scripts/bench-layout/fixtures` uses the same shape). */
export interface FixtureFile {
  nodes: string[]
  pages?: string[]
  edges: string[][]
}
const FIXTURES: Record<FixtureName, FixtureFile> = {
  star,
  'spec-all': specAll,
  'spec-structural-all': specStructuralAll,
  'sitemap-500': sitemap500,
}

/** A page map: the loop's fixtures with `meta.layoutEngine: "page-map"` draw through this subclass (viewWrap 4, as the docs showcase and navMapAcceptance.test.ts). */
type PageNode = LayoutNode & { page?: boolean }
type PageEdge = OrthogonalLayoutEdge & { label?: string }
class PageMapLayout extends OrthogonalLayout<PageNode, PageEdge> {
  protected defaultOptions() { return { viewWrap: 4 } }
  protected isPageNode(n: PageNode) { return Boolean(n.page) }
  protected isStructural(e: PageEdge) { return e.label === 'contains' }
  protected isNavigationRoute(e: PageEdge) { return e.label === 'navigatesTo' }
}

export type Grid = OrthogonalLayoutResult['grid']

export interface Scenario {
  name: string
  cards: CardProfile
  /** Every node unplaced, at the card size. */
  nodes: PageNode[]
  edges: PageEdge[]
  ids: string[]
  /** Lays `nodes` out; `drawnGrid` is the grid of the run whose output they are pinned at (a still re-run, #606). */
  layout(nodes: readonly PageNode[], edges: readonly PageEdge[], drawnGrid?: Grid): OrthogonalLayoutResult
}

export function scenarioOf(name: FixtureName, cards: CardProfile): Scenario {
  return scenarioFromFixture(name, FIXTURES[name], cards)
}

/** `scenarioOf` for a fixture that is not one of the four above (the layout benchmark's, scripts/bench-layout). */
export function scenarioFromFixture(name: string, f: FixtureFile, cards: CardProfile): Scenario {
  const size = CARDS[cards]
  const pages = new Set(f.pages ?? [])
  const pageMap = f.pages !== undefined
  // The loop gives a page map (and nothing else) unplaced NaN nodes with their page flag; the others sit at 0, 0, unpinned.
  const nodes: PageNode[] = f.nodes.map(id => ({ id, x: pageMap ? NaN : 0, y: pageMap ? NaN : 0, ...size, ...(pageMap ? { page: pages.has(id) } : {}) }))
  const edges: PageEdge[] = f.edges.map(([source, target, label]) => ({ source, target, ...(label ? { label } : {}) }))
  // An engine per run, as the loop builds one: nothing carries over from one layout to the next.
  const engine = () => (pageMap ? new PageMapLayout() : new OrthogonalLayout<PageNode, PageEdge>())
  return { name, cards, nodes, edges, ids: f.nodes, layout: (ns, es, grid) => engine().layout(ns, es, grid) }
}

const cache = new Map<string, OrthogonalLayoutResult>()
/** The first run, from nothing placed (cached: the same layout feeds every scenario on the fixture). */
export function coldRun(s: Scenario): OrthogonalLayoutResult {
  const key = `${s.name}@${s.cards}`
  let run = cache.get(key)
  if (!run) { run = s.layout(s.nodes, s.edges); cache.set(key, run) }
  return run
}

/** Every node pinned at `from`'s positions, then `drag` applied: what GraphCanvas feeds the layout after a drop. Returns the fed nodes and the run. */
export function dragRun(s: Scenario, drag: Drag, from: OrthogonalLayoutResult = coldRun(s)): { fed: PageNode[]; run: OrthogonalLayoutResult } {
  const fed = pinAt(s.nodes, from.positions, drag)
  return { fed, run: s.layout(fed, s.edges) }
}

export interface DragMeasures {
  drag: Drag
  run: OrthogonalLayoutResult
  /** The pin that must hold exactly (the first by id other than the dragged node). */
  held: string
  /** `pinned-drag-held` before overlaps: lost + extra cell changes + pins moved back toward the held pin. */
  violations: DragViolations
  /** Boxes that overlap in the drag's output (`pinned-drag-held` adds these to the violations). */
  overlaps: number
  /** Every edge is routed in the drag's output (the loop fails `pinned-drag-held` when one is not). */
  routed: boolean
  /** `pinned-drag-gap`: the widest growth of a gap between lines of held nodes, in pitches of its axis. */
  gap: GapGrowth
  /** Pins other than the dragged node that sit more than half a pixel from where they were fed. */
  pinsMoved: number
}

/** Drags from `before`'s output and reads what the drag did (see the helper's header for the loop checks each field is). */
export function measureDrag(s: Scenario, drag: Drag, before: OrthogonalLayoutResult = coldRun(s)): DragMeasures {
  const { fed, run } = dragRun(s, drag, before)
  const held = heldPinOf(s.ids, drag.dragged)!
  return {
    drag, run, held,
    violations: pinnedDragViolations(before, run, drag.dragged, held),
    overlaps: boxOverlaps(s.nodes, run.positions),
    routed: routesOk(run.routes, s.edges.length),
    gap: pinnedGapGrowth(before, run, drag.dragged, held),
    pinsMoved: pinsMoved(fed.filter(n => n.id !== drag.dragged), run.positions),
  }
}

/**
 * A chain of drags, each fed at the last run's output with every node pinned (a user dragging again and again).
 * Each step is a node and a shift; the first starts from the cold run.
 */
export function dragChain(s: Scenario, steps: readonly (readonly [id: string, dx: number, dy: number])[]): DragMeasures[] {
  const out: DragMeasures[] = []
  let before = coldRun(s)
  for (const [id, dx, dy] of steps) {
    const p = before.positions.get(id)
    if (!p) throw new Error(`dragChain: ${id} is not placed`)
    const m = measureDrag(s, { kind: 'by', dragged: id, to: { x: p.x + dx, y: p.y + dy } }, before)
    out.push(m)
    before = m.run
  }
  return out
}

/** The nodes a still re-run of `run` moves: every node pinned at its output, nothing dragged, given the grid it drew (`pinned-still-held`, #606). */
export function stillRerun(s: Scenario, run: OrthogonalLayoutResult): string[] {
  const again = s.layout(pinAt(s.nodes, run.positions), s.edges, run.grid)
  return stillMoved(run.positions, again.positions)
}

const hubDrops = new Map<string, DragMeasures>()
/** The hub dropped into the bottom row (the loop's `hub-drop`; a graph without a hub gets the 11th node moved by (140, 60)), from the cold run. Cached: #622 and #623 read the same drop. */
export function hubDropRun(s: Scenario): DragMeasures {
  const key = `${s.name}@${s.cards}`
  let m = hubDrops.get(key)
  if (!m) {
    const cold = coldRun(s)
    m = measureDrag(s, pinnedDragOf(s.ids, s.edges, 'hub-drop', cold) ?? node11Drag(s.ids, cold), cold)
    hubDrops.set(key, m)
  }
  return m
}

/**
 * A changed node set over a drawn layout (#623): every node pinned at `run`'s output, then one node removed (the middle
 * one by sorted id, with its edges), or three added unpinned (copies of the first node, each joined by an edge copied from the
 * first edge to a node picked by sorted id, `sorted[(i * 7) % length]`, as the loop's scaling probe does). The pins fed, and the layout.
 */
export function removeNode(s: Scenario, run: OrthogonalLayoutResult): { fed: PageNode[]; run: OrthogonalLayoutResult; removed: string } {
  const sorted = [...s.ids].sort()
  const removed = sorted[Math.floor(sorted.length / 2)]
  const fed = pinAt(s.nodes, run.positions).filter(n => n.id !== removed)
  return { fed, removed, run: s.layout(fed, s.edges.filter(e => e.source !== removed && e.target !== removed)) }
}
export function addNodes(s: Scenario, run: OrthogonalLayoutResult, count = 3): { fed: PageNode[]; run: OrthogonalLayoutResult; added: string[] } {
  const sorted = [...s.ids].sort()
  const pinned = pinAt(s.nodes, run.positions)
  const added = Array.from({ length: count }, (_, i) => ({ ...s.nodes[0], id: `new-${i}`, x: NaN, y: NaN, pinned: false }))
  const edges = [...s.edges, ...added.map((a, i) => ({ ...s.edges[0], source: sorted[(i * 7) % sorted.length], target: a.id }))]
  return { fed: pinned, added: added.map(a => a.id), run: s.layout([...pinned, ...added], edges) }
}
