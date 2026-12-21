// Cell building for AdjacencyMatrix: node cells (directed or symmetric), the layer heat map, the
// cluster order, and a link's GraphEdgeInspector metadata.
import type { GraphEdgeMetadata } from '../../components/GraphEdgeInspector'
import { louvainCluster, type ClusterTreeNode } from '../graphClustering'
import { linkPredicateLabel } from './labels'
import { orderAcrossLayers } from './layout'
import type { IndexedLink, IndexedNode, LayeredIndex } from './types'
import { compareText } from '../layoutInput'

/**
 * Row and column order for `order="cluster"`: within each layer, Louvain communities over that
 * layer's own links (either direction), bigger communities first and nested communities kept
 * together. (Over every link, the communities are simply the layers.) Deterministic: Louvain runs
 * on degree order (degree, then label, then id) with edges sorted the same way, never on input
 * order, and ties go to the earlier node. Filters do not change it.
 */
export function clusterOrder(index: LayeredIndex): string[] {
  const byDegree = (a: IndexedNode, b: IndexedNode) =>
    b.degree - a.degree || compareText(a.label, b.label) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const base = orderAcrossLayers(index, null, byDegree)
  const pos = new Map(base.map((id, i) => [id, i]))
  const layerOf = (id: string) => index.nodeById.get(id)!.layerId

  const size = new Map<ClusterTreeNode, { n: number; first: number }>()
  const measure = (t: ClusterTreeNode): { n: number; first: number } => {
    let m = { n: 1, first: pos.get(t.id) ?? Infinity }
    if (t.children?.length) {
      m = { n: 0, first: Infinity }
      for (const c of t.children) {
        const cm = measure(c)
        m.n += cm.n
        m.first = Math.min(m.first, cm.first)
      }
    }
    size.set(t, m)
    return m
  }
  const walk = (t: ClusterTreeNode, out: string[]) => {
    if (!t.children?.length) {
      if (pos.has(t.id)) out.push(t.id)
      return
    }
    const kids = [...t.children].sort((a, b) => size.get(b)!.n - size.get(a)!.n || size.get(a)!.first - size.get(b)!.first)
    for (const k of kids) walk(k, out)
  }

  return index.layers.flatMap((layer) => {
    const ids = base.filter((id) => layerOf(id) === layer.id)
    const edges = index.links
      .filter((l) => !l.cross && layerOf(l.sourceId) === layer.id)
      .map((l) => ({ source: l.sourceId, target: l.targetId, s: pos.get(l.sourceId)!, t: pos.get(l.targetId)! }))
      .sort((a, b) => a.s - b.s || a.t - b.t)
    const tree = louvainCluster(ids, edges)
    measure(tree)
    const out: string[] = []
    walk(tree, out)
    return out
  })
}

/** A link as `GraphEdgeInspector` metadata: predicates as the title ("No predicate" without), layers and category as rows. */
export function linkEdgeMetadata(index: LayeredIndex, link: IndexedLink): GraphEdgeMetadata {
  const s = index.nodeById.get(link.sourceId)!
  const t = index.nodeById.get(link.targetId)!
  const sl = index.layerById.get(s.layerId)?.label ?? s.layerId
  const tl = index.layerById.get(t.layerId)?.label ?? t.layerId
  return {
    id: link.id,
    predicate: link.predicates.length ? linkPredicateLabel(link, index.catalog) : 'No predicate',
    sourceId: s.id,
    sourceTitle: s.label,
    targetId: t.id,
    targetTitle: t.label,
    metadata: {
      layers: link.cross ? `${sl} → ${tl}` : `within ${sl}`,
      category: link.primaryCategory,
      edges: link.edgeIds.length,
    },
  }
}

/** One node-matrix cell. */
export interface MatrixCell {
  /** Row and column positions in the node order. */
  r: number
  c: number
  /** The links drawn here: one, or two when a symmetric cell merges both directions (row → column first). */
  links: IndexedLink[]
}

/**
 * One cell per link at (source, target). With `symmetric`, a link below the diagonal moves to
 * (target, source), so `A→B` and `B→A` share one cell in the upper triangle.
 */
export function matrixCells(links: Iterable<IndexedLink>, at: ReadonlyMap<string, number>, symmetric: boolean): MatrixCell[] {
  const out: MatrixCell[] = []
  const byKey = new Map<string, MatrixCell>()
  for (const link of links) {
    let r = at.get(link.sourceId)
    let c = at.get(link.targetId)
    if (r === undefined || c === undefined) continue
    const forward = !symmetric || r <= c
    if (!forward) [r, c] = [c, r]
    const key = r + ':' + c
    const cell = byKey.get(key)
    if (!cell) {
      const next = { r, c, links: [link] }
      byKey.set(key, next)
      out.push(next)
    } else if (forward) cell.links.unshift(link)
    else cell.links.push(link)
  }
  return out
}

/** One layer heat-map cell. */
export interface LayerMatrixCell {
  /** Row layer: the links' source layer (either end when symmetric). */
  rowLayerId: string
  /** Column layer: the links' target layer (the other end when symmetric). */
  colLayerId: string
  /** Links counted in this cell. */
  linkCount: number
  /** The layer pair (`layerPairKey`) for a cross-layer cell; null on the diagonal. */
  pairKey: string | null
}

/**
 * Link counts per (source layer, target layer) over `layerIds`, in that order. With `symmetric`,
 * both directions add into the upper triangle. Only non-empty cells are returned.
 */
export function layerMatrixCells(
  index: LayeredIndex,
  layerIds: readonly string[],
  links: Iterable<IndexedLink>,
  symmetric: boolean,
): { cells: (LayerMatrixCell & { r: number; c: number })[]; max: number } {
  const at = new Map(layerIds.map((id, i) => [id, i]))
  const byKey = new Map<string, LayerMatrixCell & { r: number; c: number }>()
  let max = 0
  for (const link of links) {
    let r = at.get(index.nodeById.get(link.sourceId)!.layerId)
    let c = at.get(index.nodeById.get(link.targetId)!.layerId)
    if (r === undefined || c === undefined) continue
    if (symmetric && r > c) [r, c] = [c, r]
    const key = r + ':' + c
    let cell = byKey.get(key)
    if (!cell) {
      cell = { r, c, rowLayerId: layerIds[r], colLayerId: layerIds[c], linkCount: 0, pairKey: r === c ? null : link.pairKey }
      byKey.set(key, cell)
    }
    cell.linkCount++
    max = Math.max(max, cell.linkCount)
  }
  const cells = [...byKey.values()].sort((a, b) => a.r - b.r || a.c - b.c)
  return { cells, max }
}

/** Rows `[r0, r1)` and columns `[c0, c1)` of a virtualized matrix to render. */
export interface MatrixWindow {
  r0: number
  r1: number
  c0: number
  c1: number
}

/**
 * The rows and columns in view, plus `overscan` either side, for a matrix of `n` cells of `cs` px
 * whose sticky row labels take `labelWidth` px and sticky column labels `headerHeight` px.
 */
export function matrixWindow(
  scroll: { left: number; top: number; width: number; height: number },
  n: number,
  cs: number,
  labelWidth: number,
  headerHeight: number,
  overscan = 8,
): MatrixWindow {
  const clamp = (v: number) => Math.max(0, Math.min(n, v))
  return {
    r0: clamp(Math.floor(scroll.top / cs) - overscan),
    r1: clamp(Math.ceil((scroll.top + scroll.height - headerHeight) / cs) + overscan),
    c0: clamp(Math.floor(scroll.left / cs) - overscan),
    c1: clamp(Math.ceil((scroll.left + scroll.width - labelWidth) / cs) + overscan),
  }
}

/**
 * 1-based ARIA position (`aria-rowindex` / `aria-colindex`) of matrix row or column `i` in the
 * screen-reader grid, where position 1 is the header row or the row-header column.
 */
export const matrixGridIndex = (i: number) => i + 2

/**
 * Accessible name of a matrix grid cell: its row and column, how they are linked, and one sentence
 * per link, e.g. `Row A, column B, linked: A serves B`.
 */
export function matrixCellName(row: string, col: string, sentences: readonly string[], bothWays: boolean, selected = false): string {
  const state = bothWays ? 'linked both ways' : sentences.length > 1 ? `${sentences.length} links` : 'linked'
  return `Row ${row}, column ${col}, ${state}: ${sentences.join('; ')}${selected ? ', selected' : ''}`
}

/**
 * The screen-reader grid's body rows: each row in `rows` once, in order, with its cells from
 * `sorted` (row-major) in column order. Rows without cells keep an empty list.
 */
export function matrixGridRows<T extends { r: number; c: number }>(rows: Iterable<number>, sorted: readonly T[]): { r: number; cells: T[] }[] {
  const byRow = new Map<number, T[]>()
  for (const r of [...new Set(rows)].sort((a, b) => a - b)) byRow.set(r, [])
  for (const cell of sorted) byRow.get(cell.r)?.push(cell)
  return [...byRow].map(([r, cells]) => ({ r, cells }))
}

/**
 * Keyboard move between drawn cells (sorted row-major). Left and Right step through every cell in
 * reading order; Up and Down go to the nearest row above or below that has a cell, at the closest
 * column (the left one on a tie); Home and End go to the row's first and last cell. Null: no move.
 */
export function matrixCellStep<T extends { r: number; c: number }>(sorted: readonly T[], from: T, key: string): T | null {
  const i = sorted.indexOf(from)
  if (i < 0) return null
  if (key === 'ArrowRight') return sorted[i + 1] ?? null
  if (key === 'ArrowLeft') return sorted[i - 1] ?? null
  const row = (r: number) => sorted.filter((x) => x.r === r)
  if (key === 'Home') return row(from.r)[0] ?? null
  if (key === 'End') return row(from.r).at(-1) ?? null
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null
  const down = key === 'ArrowDown'
  let target: number | undefined
  for (const x of sorted) {
    if (down ? x.r > from.r : x.r < from.r) target = down ? (target === undefined ? x.r : Math.min(target, x.r)) : Math.max(target ?? -1, x.r)
  }
  if (target === undefined) return null
  return row(target).reduce<T | null>((best, x) => (!best || Math.abs(x.c - from.c) < Math.abs(best.c - from.c) ? x : best), null)
}

/**
 * The window to render next, given the one rendered (`prev`) and the rows and columns in view
 * (`view`, no overscan). Keeps `prev` while the view stays more than `overscan / 2` inside its
 * edges (hysteresis); otherwise recentres with `overscan` either side.
 */
export function nextMatrixWindow(prev: MatrixWindow, view: MatrixWindow, n: number, overscan = 16): MatrixWindow {
  const margin = overscan / 2
  const tight = (lo: number, hi: number, vlo: number, vhi: number) =>
    vlo < lo || vhi > hi || (lo > 0 && vlo - lo < margin) || (hi < n && hi - vhi < margin)
  if (!tight(prev.r0, prev.r1, view.r0, view.r1) && !tight(prev.c0, prev.c1, view.c0, view.c1)) return prev
  const clamp = (v: number) => Math.max(0, Math.min(n, v))
  return { r0: clamp(view.r0 - overscan), r1: clamp(view.r1 + overscan), c0: clamp(view.c0 - overscan), c1: clamp(view.c1 + overscan) }
}
