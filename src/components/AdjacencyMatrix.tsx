import React, { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from './Button'
import type { GraphEdge, GraphNodeData } from './GraphCanvas'
import { GraphEdgeInspector } from './GraphEdgeInspector'
import { Icon } from './Icon'
import { LayeredGraphContext, useLayeredGraph, type LayeredGraphState, type UseLayeredGraphOptions } from '../hooks/useLayeredGraph'
import { nodeClickSelection } from '../utils/layered/clickSelect'
import { orderAcrossLayers, type NodeOrder } from '../utils/layered/layout'
import { linkPredicateLabel, upperFirst } from '../utils/layered/labels'
import { isLinkVisible } from '../utils/layered/filters'
import {
  clusterOrder,
  layerMatrixCells,
  linkEdgeMetadata,
  matrixCellName,
  matrixCellStep,
  matrixCells,
  matrixGridIndex,
  matrixGridRows,
  matrixWindow,
  type LayerMatrixCell,
  nextMatrixWindow,
  type MatrixWindow,
} from '../utils/layered/matrix'
import type { LinkEmphasis } from '../utils/layered/emphasis'
import type { BuildLayeredIndexOptions, IndexedLink, IndexedNode, LayeredIndex } from '../utils/layered/types'
import './AdjacencyMatrix.css'
import { compareText } from '../utils/layoutInput'

export interface AdjacencyMatrixProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onSelect'> {
  /** State from `useLayeredGraph`. Unset: the enclosing `LayeredGraphContext`, else the matrix builds its own from `nodes`, `edges` and `layering`. */
  graph?: LayeredGraphState
  /** Standalone data (ignored when `graph` or a context is present). */
  nodes?: readonly GraphNodeData[]
  edges?: readonly GraphEdge[]
  /** Standalone layering (ignored when `graph` or a context is present). Memoize it. */
  layering?: BuildLayeredIndexOptions
  /** Standalone options passed to `useLayeredGraph` (selection, follow, filters, label mode). */
  graphOptions?: Omit<UseLayeredGraphOptions, 'nodes' | 'edges' | 'layering'>
  /**
   * Node order within each layer, for rows and columns alike. Default `coupled-x` (nodes linked
   * across layers sit at similar positions in every block); `degree` when the graph has no layout.
   * `cluster`: within each layer, Louvain communities over its own links, together (deterministic).
   */
  order?: NodeOrder | 'cluster'
  /** Cell size in px, or `auto` (fits about 820px of cells, clamped to 10–18). Default `auto`. */
  cellSize?: number | 'auto'
  /** Width of the row-label column in px. Default 210. */
  labelWidth?: number
  /** Link count in the corner of each cross-layer block. Default true. */
  showBlockCounts?: boolean
  /** Legend of the predicate codes shown in cells. Default true. */
  showCodeLegend?: boolean
  /**
   * Called when a cell is clicked; replaces the default, which selects the link's source node.
   * `link` is the cell's drawn link: in a symmetric cell holding both directions, the reached one,
   * else row → column. `links` holds every link in the cell, row → column first. Show it with
   * `GraphEdgeInspector` and `linkEdgeMetadata(index, link)`.
   */
  onCellSelect?: (link: IndexedLink, links: readonly IndexedLink[]) => void
  /** @deprecated Use `onCellSelect` (same arguments). Ignored when `onCellSelect` is set. */
  onLinkSelect?: (link: IndexedLink, links: readonly IndexedLink[]) => void
  /** Outline the cell holding this link, e.g. the one shown in an inspector. */
  selectedLinkId?: string | null
  /**
   * Merge `A→B` and `B→A` into one cell above the diagonal, for an undirected reading. With
   * `aggregate="layer"`, both directions add into the upper triangle. Default false.
   */
  symmetric?: boolean
  /** `layer`: a layers-by-layers heat map of link counts, the overview for many layers. Default `none`. */
  aggregate?: 'none' | 'layer'
  /**
   * Called when a heat-map cell is clicked (`aggregate="layer"`). Unset: a cross-layer cell toggles
   * the layer-pair filter and a diagonal cell toggles the layer focus.
   */
  onLayerCellSelect?: (cell: LayerMatrixCell) => void
  /**
   * Above this many nodes, only the rows and columns in view render, and the row and column labels
   * stick to the edges while the cells scroll. The scroll area is capped at
   * `--adjacency-matrix-max-height` (default 80vh). Default 150.
   */
  virtualizeAbove?: number
}

export type { LayerMatrixCell }

const EMPTY_NODES: GraphNodeData[] = []
const EMPTY_EDGES: GraphEdge[] = []
const EMPTY_LAYERING: BuildLayeredIndexOptions = { layerBy: '' }

const MIN_HEADER_HEIGHT = 60
const PAD = 40
// JetBrains Mono advance width, in em.
const MONO_CHAR_EM = 0.6

const CAPTION_PX = 10.5

/** Header height and SVG size for `n` rows and columns of `cs` px, with rotated column labels and a caption below. */
function frame(maxChars: number, fs: number, labelWidth: number, n: number, cs: number, caption: string) {
  // Rotated column labels (-60°) reach up by ~0.87 and right by ~0.5 of their length.
  const maxLabelPx = maxChars * fs * MONO_CHAR_EM
  const TH = Math.max(MIN_HEADER_HEIGHT, Math.ceil(maxLabelPx * 0.87) + 24)
  const width = Math.max(
    labelWidth + n * cs + Math.max(PAD, Math.ceil(maxLabelPx * 0.5) + 16),
    labelWidth + Math.ceil(caption.length * CAPTION_PX * MONO_CHAR_EM) + 8,
  )
  return { TH, width, height: TH + n * cs + PAD }
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

const activateOnKey = (e: React.KeyboardEvent, run: () => void) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    run()
  }
}

/**
 * Directed block adjacency matrix of a layered graph: one row and one column per node, grouped by
 * layer, one cell per link (row = source, column = target). Diagonal blocks hold links within a
 * layer, off-diagonal blocks the links between two layers. Every link is visible with no
 * crossings, so it stays legible on dense graphs where node-link drawings tangle. Cells take the
 * link's category style, or the amber reach ramp around the selection, and show predicate codes
 * per `predicateLabels`. `symmetric` folds both directions into the upper triangle; `aggregate="layer"`
 * collapses the matrix to a layers-by-layers heat map.
 */
export const AdjacencyMatrix = React.forwardRef<HTMLDivElement, AdjacencyMatrixProps>(
  (
    {
      graph,
      nodes,
      edges,
      layering,
      graphOptions,
      order,
      cellSize = 'auto',
      labelWidth = 210,
      showBlockCounts = true,
      showCodeLegend = true,
      onCellSelect,
      onLinkSelect,
      selectedLinkId,
      symmetric = false,
      aggregate = 'none',
      onLayerCellSelect,
      virtualizeAbove = 150,
      className = '',
      ...props
    },
    ref,
  ) => {
    const ctx = useContext(LayeredGraphContext)
    const external = graph ?? ctx
    const own = useLayeredGraph(
      external
        ? { nodes: EMPTY_NODES, edges: EMPTY_EDGES, layering: EMPTY_LAYERING, layout: false }
        : { ...graphOptions, nodes: nodes ?? EMPTY_NODES, edges: edges ?? EMPTY_EDGES, layering: layering ?? EMPTY_LAYERING },
    )
    const g = external ?? own
    const { index, filters, reach, layout, selectedIds, linkEmphasis } = g
    const [hover, setHover] = useState<{ row: string; col: string } | null>(null)

    const effectiveOrder = order ?? (layout ? 'coupled-x' : 'degree')
    // Louvain runs once per index, not on every layer toggle or layout update.
    const clustered = useMemo(() => (effectiveOrder === 'cluster' ? clusterOrder(index) : null), [index, effectiveOrder])
    const ordered = useMemo(
      () => clustered ?? orderAcrossLayers(index, layout, effectiveOrder as NodeOrder),
      [clustered, index, layout, effectiveOrder],
    )
    const ids = useMemo(
      () => ordered.filter((id) => !filters.hiddenLayers.includes(index.nodeById.get(id)!.layerId)),
      [ordered, index, filters.hiddenLayers],
    )
    const at = useMemo(() => new Map(ids.map((id, i) => [id, i])), [ids])
    const n = ids.length
    const cs = cellSize === 'auto' ? Math.max(10, Math.min(18, Math.floor(820 / Math.max(1, n)))) : cellSize
    const fs = Math.min(11, Math.round(cs * 0.66 * 10) / 10)
    const maxChars = ids.reduce((m, id) => Math.max(m, index.nodeById.get(id)!.displayLabel.length), 0)
    const LW = labelWidth
    const caption = symmetric
      ? `undirected · each pair above the diagonal · notch = both directions · ${n} × ${n}`
      : `row = source · column = target · ${n} × ${n}`
    const { TH, width, height } = frame(maxChars, fs, LW, n, cs, caption)
    const isAggregate = aggregate === 'layer'

    // layer spans along the axis
    const spans = useMemo(() => {
      const out: { layerId: string; start: number; end: number }[] = []
      ids.forEach((id, i) => {
        const layerId = index.nodeById.get(id)!.layerId
        const last = out[out.length - 1]
        if (last && last.layerId === layerId) last.end = i + 1
        else out.push({ layerId, start: i, end: i + 1 })
      })
      return out
    }, [ids, index])

    const blockCounts = useMemo(() => {
      const counts = new Map<string, number>()
      for (const l of index.links) {
        if (!linkEmphasis(l).visible) continue
        const key = index.nodeById.get(l.sourceId)!.layerId + '\u0000' + index.nodeById.get(l.targetId)!.layerId
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      return counts
    }, [index, linkEmphasis])

    const cells = useMemo(() => {
      if (isAggregate) return []
      const hasSelection = !!reach.originId
      const visible = index.links.filter((l) => linkEmphasis(l).visible)
      return matrixCells(visible, at, symmetric).map(({ r, c, links }) => {
        // A merged cell draws the reached direction, else row → column.
        const link = links.find((l) => linkEmphasis(l).highlighted) ?? links[0]
        const em = linkEmphasis(link)
        const opacity = em.highlighted ? 1 : hasSelection ? 0.25 : link.cross ? 0.95 : 0.7
        const more = link.predicates.length > 1 || links.some((l) => l !== link && l.predicates.length > 0)
        const code = em.label && link.predicates.length > 0 ? (index.predicateCodes.get(link.predicates[0]) ?? '') + (more ? '+' : '') : ''
        return { link, links, r, c, em, opacity, code }
      })
    }, [index, at, linkEmphasis, reach.originId, symmetric, isAggregate])

    const usedCodes = useMemo(() => {
      const seen = new Map<string, string>()
      for (const cell of cells) {
        if (!cell.code) continue
        for (const l of cell.links) for (const p of l.predicates) if (!seen.has(p)) seen.set(p, index.predicateCodes.get(p) ?? '')
      }
      return [...seen].sort((a, b) => compareText(a[0], b[0]))
    }, [cells, index])

    const nodeLabelClass = (node: IndexedNode) => {
      const em = g.nodeEmphasis(node)
      if (em.selected) return 'adjacency-matrix__label--selected'
      if (em.hop !== null) return em.followed ? 'adjacency-matrix__label--followed' : 'adjacency-matrix__label--reached'
      return reach.originId ? 'adjacency-matrix__label--dim' : ''
    }
    const selIndexes = selectedIds.map((id) => at.get(id)).filter((i): i is number => i !== undefined)
    const selectedCell = selectedLinkId ? cells.find((cell) => cell.links.some((l) => l.id === selectedLinkId)) : undefined
    // The hovered cell's row and column, if both are still drawn (a filter may have hidden them since).
    const hoverRow = hover ? at.get(hover.row) : undefined
    const hoverCol = hover ? at.get(hover.col) : undefined

    // ── virtualization: past `virtualizeAbove` nodes only the rows and columns in view render ──
    const virtual = !isAggregate && n > virtualizeAbove
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const win = useMatrixWindow(scrollRef, virtual, n, cs, LW, TH)
    // a focused row header stays rendered while scrolled away; by id, so a reorder keeps the right one
    const [focusedRowId, setFocusedRowId] = useState<string | null>(null)

    // ── roving focus: one Tab stop for the cells, arrow keys move between them ──
    const sorted = useMemo(() => [...cells].sort((a, b) => a.r - b.r || a.c - b.c), [cells])
    const [activeKey, setActiveKey] = useState<string | null>(null)
    // key of the grid cell with keyboard focus: its drawn cell shows the focus ring
    const [ring, setRing] = useState<string | null>(null)
    const activeCell = sorted.find((cell) => cell.links[0].id === activeKey) ?? sorted[0]
    const pendingFocus = useRef<string | null>(null)
    const cellActions = useRef<CellActions>(null!)
    // set while a pointer click hands focus to the grid: no keyboard ring or scroll then
    const pointerFocus = useRef(false)
    const rootRef = useRef<HTMLDivElement | null>(null)
    const setRoot = useCallback(
      (el: HTMLDivElement | null) => {
        rootRef.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      },
      [ref],
    )
    /**
     * Scroll the cell at (r, c) into view, clear of the sticky labels when virtual: by the least
     * amount, or centred on an axis where it is out of view (`center`).
     */
    const reveal = (r: number, c: number, center = false) => {
      const el = scrollRef.current
      if (!el) return
      const fit = (pos: number, scroll: number, sticky: number, size: number) => {
        if (pos >= scroll + sticky && pos + cs <= scroll + size) return scroll
        if (center) return pos - sticky - (size - sticky - cs) / 2
        return pos < scroll + sticky ? pos - sticky : pos + cs - size
      }
      el.scrollLeft = fit(LW + c * cs, el.scrollLeft, virtual ? LW : 0, el.clientWidth)
      el.scrollTop = fit(TH + r * cs, el.scrollTop, virtual ? TH : 0, el.clientHeight)
    }
    // Focus lives in the screen-reader grid; the drawn cell only shows it.
    const gridCell = (key: string) => rootRef.current?.querySelector<HTMLElement>(`.adjacency-matrix__a11y-cell[data-cell-key="${CSS.escape(key)}"]`)
    // Layout effect: focus moves in the same commit, so no key lands on <body> in between.
    useLayoutEffect(() => {
      const key = pendingFocus.current
      if (key) {
        pendingFocus.current = null
        gridCell(key)?.focus({ preventScroll: true })
        return
      }
      // The focused grid cell unmounted or remounted (a filter, a reorder), which fires no blur:
      // put focus back on the Tab stop, else drop the ring and the crosshair.
      if (ring === null) return
      const grid = rootRef.current?.querySelector('.adjacency-matrix__a11y')
      const lost = document.activeElement
      if (grid?.contains(lost)) return
      const stop = activeCell && (lost === null || lost === document.body) ? gridCell(activeCell.links[0].id) : null
      stop?.focus({ preventScroll: true })
      if (!stop || document.activeElement !== stop) {
        setRing(null)
        setHover(null)
      }
    })
    // `selectedLinkId` set from outside: bring its cell into view, once per id.
    const revealed = useRef<string | null>(null)
    useEffect(() => {
      if (!selectedLinkId || !selectedCell || revealed.current === selectedLinkId) return
      revealed.current = selectedLinkId
      reveal(selectedCell.r, selectedCell.c, true)
    })
    useEffect(() => {
      if (!selectedLinkId) revealed.current = null
    }, [selectedLinkId])

    if (isAggregate) {
      return (
        <div ref={ref} className={['adjacency-matrix', className].filter(Boolean).join(' ')} {...props}>
          <LayerHeatMap g={g} cellSize={cellSize} labelWidth={labelWidth} symmetric={symmetric} onLayerCellSelect={onLayerCellSelect} />
        </div>
      )
    }

    // what to draw: everything, or the window plus the Tab stop, a focused header and the selected cell
    const inRows = (r: number) => !virtual || (r >= win.r0 && r < win.r1) || ids[r] === focusedRowId
    // rotated column labels lean right, so labels from columns left of the window still show
    const colLead = Math.ceil((maxChars * fs * MONO_CHAR_EM * 0.5) / cs)
    const inCols = (c: number) => !virtual || (c >= win.c0 - colLead && c < win.c1)
    const drawn = virtual
      ? sorted.filter((cell) => (cell.r >= win.r0 && cell.r < win.r1 && cell.c >= win.c0 && cell.c < win.c1) || cell === activeCell)
      : cells

    const pick = (link: IndexedLink, links: readonly IndexedLink[]) => {
      const handler = onCellSelect ?? onLinkSelect
      if (handler) handler(link, links)
      else g.select(link.sourceId)
    }
    const onCellKey = (e: React.KeyboardEvent, cell: DrawnCell) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        pick(cell.link, cell.links)
        return
      }
      // Step from the newest target: keys pressed before focus lands still count.
      const from = (pendingFocus.current && sorted.find((x) => x.links[0].id === pendingFocus.current)) || cell
      const next = matrixCellStep(sorted, from, e.key)
      if (!next) return
      e.preventDefault()
      setActiveKey(next.links[0].id)
      pendingFocus.current = next.links[0].id
    }
    cellActions.current = {
      click: (cell) => {
        const key = cell.links[0].id
        setActiveKey(key)
        const before = document.activeElement
        pick(cell.link, cell.links)
        // a pointer click moves the Tab stop and focus here, unless the handler moved focus itself
        if (document.activeElement !== before) return
        pointerFocus.current = true
        gridCell(key)?.focus({ preventScroll: true })
        pointerFocus.current = false
      },
      key: onCellKey,
      hover: (cell) => setHover(cell ? { row: ids[cell.r], col: ids[cell.c] } : null),
      focus: (e, cell) => {
        const key = cell.links[0].id
        const keyboard = !pointerFocus.current && e.currentTarget.matches(':focus-visible')
        setActiveKey(key)
        setRing(keyboard ? key : null)
        setHover({ row: ids[cell.r], col: ids[cell.c] })
        if (!keyboard) return
        // the grid is visually hidden, so scroll the drawn cell into view instead
        reveal(cell.r, cell.c)
        rootRef.current?.querySelector(`.adjacency-matrix__cell[data-cell-key="${CSS.escape(key)}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      },
      blur: () => {
        setRing(null)
        setHover(null)
      },
    }

    const blocks = spans.map((rs) =>
      spans.map((csn) => {
        const diag = rs.layerId === csn.layerId
        // Symmetric: the blocks below the diagonal are empty, so they are left out.
        if (symmetric && rs.start > csn.start) return null
        const layer = index.layerById.get(rs.layerId)!
        const count =
          (blockCounts.get(rs.layerId + '\u0000' + csn.layerId) ?? 0) +
          (symmetric && !diag ? (blockCounts.get(csn.layerId + '\u0000' + rs.layerId) ?? 0) : 0)
        return (
          <g key={rs.layerId + '|' + csn.layerId}>
            <rect
              className="adjacency-matrix__block"
              x={LW + csn.start * cs}
              y={TH + rs.start * cs}
              width={(csn.end - csn.start) * cs}
              height={(rs.end - rs.start) * cs}
              style={{ fill: diag ? layer.color : 'rgb(var(--accent-primary))', fillOpacity: diag ? 0.08 : 0.03 }}
            />
            {showBlockCounts && !diag && (
              <text className="adjacency-matrix__block-count" x={LW + csn.end * cs - 4} y={TH + rs.end * cs - 5} textAnchor="end">
                {count}
              </text>
            )}
          </g>
        )
      }),
    )

    const bands = (
      <>
        {selIndexes.map((selIndex) => (
          <g key={selIndex} className="adjacency-matrix__band adjacency-matrix__band--selected">
            <rect x={LW} y={TH + selIndex * cs} width={n * cs} height={cs} />
            <rect x={LW + selIndex * cs} y={TH} width={cs} height={n * cs} />
          </g>
        ))}
        {hoverRow !== undefined && hoverCol !== undefined && (
          <g className="adjacency-matrix__band adjacency-matrix__band--hover">
            <rect x={LW} y={TH + hoverRow * cs} width={n * cs} height={cs} />
            <rect x={LW + hoverCol * cs} y={TH} width={cs} height={n * cs} />
          </g>
        )}
      </>
    )

    const headerBits = (id: string) => {
      const node = index.nodeById.get(id)!
      const layer = index.layerById.get(node.layerId)!
      const cls = ['adjacency-matrix__label', nodeLabelClass(node)].filter(Boolean).join(' ')
      const select = (additive = false) => g.setSelectedIds(nodeClickSelection(selectedIds, id, additive))
      return { node, layer, cls, select }
    }
    const rowHeader = (id: string, i: number) => {
      const { node, layer, cls, select } = headerBits(id)
      return {
        strip: <rect x={LW - 6} y={TH + i * cs + 1} width={3} height={cs - 2} style={{ fill: layer.color }} />,
        button: (
          <g
            className="adjacency-matrix__header"
            data-node-id={id}
            data-row={virtual ? i : undefined}
            role="button"
            tabIndex={0}
            aria-label={`${node.label}, ${layer.label} ${index.layerNoun}${selectedIds.includes(id) ? ', selected' : ''}`}
            onClick={(e) => select(e.shiftKey)}
            onKeyDown={(e) => activateOnKey(e, () => select(e.shiftKey))}
            onFocus={virtual ? () => setFocusedRowId(id) : undefined}
            onBlur={virtual ? () => setFocusedRowId(null) : undefined}
          >
            <title>{node.label}</title>
            {/* hit area and focus ring for the whole label cell */}
            <rect className="adjacency-matrix__header-box" x={2} y={TH + i * cs} width={LW - 10} height={cs} rx={4} />
            <text className={cls} x={LW - 10} y={TH + i * cs + cs / 2} textAnchor="end" dominantBaseline="central" style={{ fontSize: fs }}>
              {node.displayLabel}
            </text>
          </g>
        ),
      }
    }
    const colHeader = (id: string, i: number) => {
      const { node, layer, cls, select } = headerBits(id)
      return {
        strip: <rect x={LW + i * cs + 1} y={TH - 6} width={cs - 2} height={3} style={{ fill: layer.color }} />,
        label: (
          <g className="adjacency-matrix__header" data-col={virtual ? i : undefined} aria-hidden="true" onClick={(e) => select(e.shiftKey)}>
            <text
              className={cls}
              transform={`translate(${LW + i * cs + cs * 0.65} ${TH - 10}) rotate(-60)`}
              dominantBaseline="central"
              style={{ fontSize: fs }}
            >
              {node.displayLabel}
            </text>
          </g>
        ),
      }
    }

    const cellNodes = drawn.map((cell) => (
      <MatrixCellView
        key={cell.links[0].id}
        cell={cell}
        active={cell === activeCell}
        focused={ring === cell.links[0].id && cell === activeCell}
        index={index}
        LW={LW}
        TH={TH}
        cs={cs}
        actions={cellActions}
      />
    ))

    const selectedOutline = selectedCell && (
      <rect
        className="adjacency-matrix__cell-selected"
        data-testid="adjacency-matrix-selected-cell"
        x={LW + selectedCell.c * cs}
        y={TH + selectedCell.r * cs}
        width={cs}
        height={cs}
        rx={3}
      />
    )
    const captionNode = (
      <text className="adjacency-matrix__caption" x={LW} y={TH + n * cs + 20}>
        {caption}
      </text>
    )
    const groupLabel = symmetric
      ? `Adjacency matrix, ${n} by ${n}, undirected: each linked pair is one cell above the diagonal`
      : `Adjacency matrix, ${n} by ${n}: rows are link sources, columns link targets`
    const legend = showCodeLegend && usedCodes.length > 0 && (
      <div className="adjacency-matrix__legend">
        <span className="adjacency-matrix__legend-title">Cell codes</span>
        {usedCodes.map(([p, code]) => (
          <span key={p} className="adjacency-matrix__legend-item">
            <b>{code}</b> {index.catalog[p]?.label ?? p}
          </span>
        ))}
      </div>
    )
    const rootClass = ['adjacency-matrix', className].filter(Boolean).join(' ')

    // ── screen-reader grid: mirrors the drawn matrix (the window when virtual) and holds the focus ──
    const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i)
    const withActive = (list: number[], at: number | undefined) =>
      at === undefined || list.includes(at) ? list : [...list, at].sort((a, b) => a - b)
    const gridCols = virtual ? withActive(range(win.c0, win.c1), activeCell?.c) : range(0, n)
    const gridRows = matrixGridRows(virtual ? withActive(range(win.r0, win.r1), activeCell?.r) : range(0, n), virtual ? drawn : sorted)
    const nodeName = (id: string) => {
      const node = index.nodeById.get(id)!
      return `${node.label}, ${index.layerById.get(node.layerId)!.label} layer`
    }
    const nodeLabel = (i: number) => index.nodeById.get(ids[i])!.label
    const grid = (
      <div
        role="grid"
        className="adjacency-matrix__a11y heimdall-visually-hidden"
        aria-label={groupLabel}
        aria-rowcount={n + 1}
        aria-colcount={n + 1}
      >
        <div role="row" aria-rowindex={1}>
          {gridCols.map((c) => (
            <div key={ids[c]} role="columnheader" aria-colindex={matrixGridIndex(c)}>
              {nodeName(ids[c])}
            </div>
          ))}
        </div>
        {gridRows.map(({ r, cells: rowCells }) => (
          <div key={ids[r]} role="row" aria-rowindex={matrixGridIndex(r)}>
            <div role="rowheader" aria-colindex={1}>
              {nodeName(ids[r])}
            </div>
            {rowCells.map((cell) => (
              <MatrixGridCell
                key={cell.links[0].id}
                cell={cell}
                active={cell === activeCell}
                selected={cell === selectedCell}
                rowLabel={nodeLabel(cell.r)}
                colLabel={nodeLabel(cell.c)}
                index={index}
                actions={cellActions}
              />
            ))}
          </div>
        ))}
      </div>
    )

    if (virtual) {
      // Four SVGs in a grid: sticky corner, sticky column labels, sticky row labels, and the body.
      // Each keeps the full drawing's coordinates through its viewBox.
      const bodyW = width - LW
      const bodyH = height - TH
      return (
        <div ref={setRoot} className={rootClass} data-virtual="" {...props}>
          <div ref={scrollRef} className="adjacency-matrix__scroll adjacency-matrix__scroll--virtual">
            <div className="adjacency-matrix__grid" style={{ gridTemplateColumns: `${LW}px ${bodyW}px`, gridTemplateRows: `${TH}px ${bodyH}px` }}>
              <div className="adjacency-matrix__corner" />
              <svg className="adjacency-matrix__cols" width={bodyW} height={TH} viewBox={`${LW} 0 ${bodyW} ${TH}`} aria-hidden="true">
                {ids.map((id, i) => {
                  if (!inCols(i)) return null
                  const h = colHeader(id, i)
                  return (
                    <g key={id}>
                      {h.strip}
                      {h.label}
                    </g>
                  )
                })}
              </svg>
              <svg className="adjacency-matrix__rows" width={LW} height={bodyH} viewBox={`0 ${TH} ${LW} ${bodyH}`} role="group" aria-label="Rows">
                {ids.map((id, i) => {
                  if (!inRows(i)) return null
                  const h = rowHeader(id, i)
                  return (
                    <g key={id}>
                      {h.strip}
                      {h.button}
                    </g>
                  )
                })}
              </svg>
              <svg
                className="adjacency-matrix__svg adjacency-matrix__body"
                width={bodyW}
                height={bodyH}
                viewBox={`${LW} ${TH} ${bodyW} ${bodyH}`}
                aria-hidden="true"
                onMouseLeave={() => setHover(null)}
              >
                {blocks}
                {bands}
                {cellNodes}
                {selectedOutline}
                {captionNode}
              </svg>
            </div>
          </div>
          {grid}
          {legend}
        </div>
      )
    }

    return (
      <div ref={setRoot} className={rootClass} {...props}>
        <div ref={scrollRef} className="adjacency-matrix__scroll">
          <svg
            className="adjacency-matrix__svg"
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="group"
            aria-label="Rows"
            onMouseLeave={() => setHover(null)}
          >
            {/* blocks, then the selection and hover bands */}
            <g aria-hidden="true">
              {blocks}
              {bands}
            </g>

            {/* headers: row labels on the left, column labels rotated above */}
            {ids.map((id, i) => {
              const row = rowHeader(id, i)
              const col = colHeader(id, i)
              return (
                <g key={id}>
                  {row.strip}
                  {col.strip}
                  {row.button}
                  {col.label}
                </g>
              )
            })}

            {/* cells: drawing only, the grid below carries their semantics */}
            <g aria-hidden="true">
              {cellNodes}
              {selectedOutline}
              {captionNode}
            </g>
          </svg>
        </div>
        {grid}
        {legend}
      </div>
    )
  },
)

interface DrawnCell {
  link: IndexedLink
  links: IndexedLink[]
  r: number
  c: number
  em: LinkEmphasis
  opacity: number
  code: string
}

interface CellActions {
  click: (cell: DrawnCell) => void
  key: (e: React.KeyboardEvent, cell: DrawnCell) => void
  hover: (cell: DrawnCell | null) => void
  focus: (e: React.FocusEvent<HTMLElement>, cell: DrawnCell) => void
  blur: () => void
}

/** One sentence per link in a cell: `source predicate target`. */
const linkSentences = (links: readonly IndexedLink[], index: LayeredIndex) =>
  links.map((l) => {
    const predicate = l.predicates.length ? linkPredicateLabel(l, index.catalog) : l.primaryCategory
    return `${index.nodeById.get(l.sourceId)!.label} ${predicate} ${index.nodeById.get(l.targetId)!.label}`
  })

/**
 * One cell of the screen-reader grid: a focusable `gridcell` named by its row, column and links.
 * Memoized like the drawn cell, so scrolling re-renders only the cells entering the window.
 */
const MatrixGridCell = React.memo(function MatrixGridCell({
  cell,
  active,
  selected,
  rowLabel,
  colLabel,
  index,
  actions,
}: {
  cell: DrawnCell
  active: boolean
  selected: boolean
  rowLabel: string
  colLabel: string
  index: LayeredIndex
  actions: React.MutableRefObject<CellActions>
}) {
  const { links, c } = cell
  const bothWays = links.some((l) => l.sourceId !== links[0].sourceId)
  return (
    <div
      role="gridcell"
      className="adjacency-matrix__a11y-cell"
      data-cell-key={links[0].id}
      aria-colindex={matrixGridIndex(c)}
      tabIndex={active ? 0 : -1}
      onClick={() => actions.current.click(cell)}
      onKeyDown={(e) => actions.current.key(e, cell)}
      onFocus={(e) => actions.current.focus(e, cell)}
      onBlur={() => actions.current.blur()}
    >
      {matrixCellName(rowLabel, colLabel, linkSentences(links, index), bothWays, selected)}
    </div>
  )
})

/**
 * One drawn cell, for the pointer only (the grid holds focus and semantics). Memoized on the cell
 * (stable while only the scroll position changes), so scrolling a virtualized matrix re-renders
 * only the cells entering the window. Handlers go through `actions`, a ref the matrix refreshes
 * every render.
 */
const MatrixCellView = React.memo(function MatrixCellView({
  cell,
  active,
  focused,
  index,
  LW,
  TH,
  cs,
  actions,
}: {
  cell: DrawnCell
  active: boolean
  focused: boolean
  index: LayeredIndex
  LW: number
  TH: number
  cs: number
  actions: React.MutableRefObject<CellActions>
}) {
  const { link, links, r, c, em, opacity, code } = cell
  const both = links.length > 1
  return (
    <g
      className={both ? 'adjacency-matrix__cell adjacency-matrix__cell--both' : 'adjacency-matrix__cell'}
      data-link-id={link.id}
      data-cell-key={links[0].id}
      data-row={r}
      data-col={c}
      data-source-id={link.sourceId}
      onClick={() => actions.current.click(cell)}
      onMouseEnter={() => actions.current.hover(cell)}
    >
      {/* tooltip: one sentence per link */}
      <title>{linkSentences(links, index).join('\n')}</title>
      <rect
        x={LW + c * cs + 1}
        y={TH + r * cs + 1}
        width={cs - 2}
        height={cs - 2}
        rx={2}
        style={{ fill: em.color, fillOpacity: opacity, stroke: em.highlighted ? em.color : 'none', strokeWidth: 1.5 }}
      />
      {/* both directions: a notch in the lower-left corner */}
      {both && <path className="adjacency-matrix__both" d={`M${LW + c * cs + 1} ${TH + (r + 1) * cs - 1}v${-cs * 0.4}l${cs * 0.4} ${cs * 0.4}z`} />}
      {code && (
        <text
          className="adjacency-matrix__code"
          x={LW + c * cs + cs / 2}
          y={TH + r * cs + cs / 2}
          textAnchor="middle"
          dominantBaseline="central"
          style={{ fontSize: Math.min(8.5, cs * 0.48) }}
        >
          {code}
        </text>
      )}
      {active && <rect className={focused ? 'adjacency-matrix__cell-focus adjacency-matrix__cell-focus--on' : 'adjacency-matrix__cell-focus'} x={LW + c * cs - 1} y={TH + r * cs - 1} width={cs + 2} height={cs + 2} rx={3} />}
    </g>
  )
})

/** Tracks the scroll position of a virtualized matrix and returns the rows and columns to draw. */
function useMatrixWindow(ref: React.RefObject<HTMLDivElement | null>, enabled: boolean, n: number, cs: number, labelWidth: number, headerHeight: number) {
  const [win, setWin] = useState<MatrixWindow>({ r0: 0, r1: Math.min(n, 60), c0: 0, c1: Math.min(n, 120) })
  useLayoutEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    const update = () => {
      // Only the rows and columns in view; the window keeps an overscan margin and moves only when
      // the view gets within half of it (hysteresis), so most scroll frames don't re-render.
      const view = matrixWindow({ left: el.scrollLeft, top: el.scrollTop, width: el.clientWidth, height: el.clientHeight }, n, cs, labelWidth, headerHeight, 0)
      setWin((prev) => nextMatrixWindow(prev, view, n))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    ro?.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro?.disconnect()
    }
  }, [ref, enabled, n, cs, labelWidth, headerHeight])
  return win
}

AdjacencyMatrix.displayName = 'AdjacencyMatrix'

interface LayerHeatMapProps {
  g: LayeredGraphState
  cellSize: number | 'auto'
  labelWidth: number
  symmetric: boolean
  onLayerCellSelect?: (cell: LayerMatrixCell) => void
}

/**
 * `aggregate="layer"`: one row and column per visible layer, each cell the count of visible links
 * between the two layers, shaded by count. Counts ignore the layer-pair filter, so the overview
 * stays whole while the active pair is outlined.
 */
function LayerHeatMap({ g, cellSize, labelWidth, symmetric, onLayerCellSelect }: LayerHeatMapProps) {
  const { index, filters, focusedLayerId } = g
  const [hover, setHover] = useState<{ row: string; col: string } | null>(null)
  const layerIds = useMemo(
    () => index.layers.filter((l) => !filters.hiddenLayers.includes(l.id)).map((l) => l.id),
    [index, filters.hiddenLayers],
  )
  const { cells, max } = useMemo(() => {
    const shown = { ...filters, layerPair: null }
    return layerMatrixCells(index, layerIds, index.links.filter((l) => isLinkVisible(l, index, shown)), symmetric)
  }, [index, filters, layerIds, symmetric])

  const n = layerIds.length
  const cs = cellSize === 'auto' ? Math.max(40, Math.min(72, Math.floor(560 / Math.max(1, n)))) : Math.max(24, cellSize)
  const fs = 11
  const LW = labelWidth
  const maxChars = layerIds.reduce((m, id) => Math.max(m, index.layerById.get(id)!.label.length), 0)
  const total = cells.reduce((sum, c) => sum + c.linkCount, 0)
  const caption = `${symmetric ? 'undirected · each pair above the diagonal' : `row = source ${index.layerNoun} · column = target ${index.layerNoun}`} · ${n} × ${n} ${index.layerNoun}s · ${total} links`
  const { TH, width, height } = frame(maxChars, fs, LW, n, cs, caption)
  const label = (id: string) => index.layerById.get(id)!.label

  const hoverRow = hover ? layerIds.indexOf(hover.row) : -1
  const hoverCol = hover ? layerIds.indexOf(hover.col) : -1
  const focus = (id: string) => g.focusLayer(focusedLayerId === id ? null : id)
  const pick = (cell: LayerMatrixCell) => {
    if (onLayerCellSelect) onLayerCellSelect({ rowLayerId: cell.rowLayerId, colLayerId: cell.colLayerId, linkCount: cell.linkCount, pairKey: cell.pairKey })
    else if (cell.pairKey) g.setLayerPair(cell.pairKey)
    else focus(cell.rowLayerId)
  }
  const cellName = (cell: LayerMatrixCell) => {
    const row = label(cell.rowLayerId)
    const where = !cell.pairKey ? `Within ${row}` : symmetric ? `Between ${row} and ${label(cell.colLayerId)}` : `${row} to ${label(cell.colLayerId)}`
    return `${where}: ${plural(cell.linkCount, 'link')}`
  }

  return (
    <div className="adjacency-matrix__scroll">
      <svg
        className="adjacency-matrix__svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={
          symmetric
            ? `${upperFirst(index.layerNoun)} heat map, ${n} by ${n} ${index.layerNoun}s, undirected: link counts per ${index.layerNoun} pair above the diagonal`
            : `${upperFirst(index.layerNoun)} heat map, ${n} by ${n} ${index.layerNoun}s: rows are source ${index.layerNoun}s, columns target ${index.layerNoun}s`
        }
        onMouseLeave={() => setHover(null)}
      >
        {/* empty grid */}
        {layerIds.map((_, r) =>
          layerIds.map((__, c) =>
            symmetric && r > c ? null : (
              <rect key={r + ':' + c} className="adjacency-matrix__heat-empty" x={LW + c * cs + 1} y={TH + r * cs + 1} width={cs - 2} height={cs - 2} rx={3} />
            ),
          ),
        )}

        {/* No focus band: amber over the grey ramp reads as a different count. The header and the diagonal cell show the focus. */}
        {hoverRow >= 0 && hoverCol >= 0 && (
          <g className="adjacency-matrix__band adjacency-matrix__band--hover">
            <rect x={LW} y={TH + hoverRow * cs} width={n * cs} height={cs} />
            <rect x={LW + hoverCol * cs} y={TH} width={cs} height={n * cs} />
          </g>
        )}

        {/* headers: one per layer; a click toggles the layer focus */}
        {layerIds.map((id, i) => {
          const layer = index.layerById.get(id)!
          const focused = focusedLayerId === id
          const cls = ['adjacency-matrix__label', focused ? 'adjacency-matrix__label--selected' : ''].filter(Boolean).join(' ')
          return (
            <g key={id}>
              <rect x={LW - 6} y={TH + i * cs + 1} width={3} height={cs - 2} style={{ fill: layer.color }} />
              <rect x={LW + i * cs + 1} y={TH - 6} width={cs - 2} height={3} style={{ fill: layer.color }} />
              <g
                className="adjacency-matrix__header"
                role="button"
                tabIndex={0}
                aria-label={`${layer.label} ${index.layerNoun}, ${plural(layer.nodeIds.length, 'node')}${focused ? ', focused' : ''}`}
                onClick={() => focus(id)}
                onKeyDown={(e) => activateOnKey(e, () => focus(id))}
              >
                <rect className="adjacency-matrix__header-box" x={2} y={TH + i * cs} width={LW - 10} height={cs} rx={4} />
                <text className={cls} x={LW - 10} y={TH + i * cs + cs / 2} textAnchor="end" dominantBaseline="central" style={{ fontSize: fs }}>
                  {layer.label}
                </text>
              </g>
              <g className="adjacency-matrix__header" aria-hidden="true" onClick={() => focus(id)}>
                <text
                  className={cls}
                  transform={`translate(${LW + i * cs + cs / 2} ${TH - 10}) rotate(-60)`}
                  dominantBaseline="central"
                  style={{ fontSize: fs }}
                >
                  {layer.label}
                </text>
              </g>
            </g>
          )
        })}

        {/* cells, shaded by count (square root, so small counts still show) */}
        {cells.map((cell) => {
          const { r, c } = cell
          const level = 0.08 + 0.72 * Math.sqrt(cell.linkCount / max)
          const active = cell.pairKey ? cell.pairKey === filters.layerPair : cell.rowLayerId === focusedLayerId
          return (
            <g
              key={r + ':' + c}
              className={['adjacency-matrix__heat-cell', active ? 'adjacency-matrix__heat-cell--active' : ''].filter(Boolean).join(' ')}
              data-row-layer={cell.rowLayerId}
              data-col-layer={cell.colLayerId}
              role="button"
              tabIndex={0}
              aria-label={cellName(cell)}
              aria-pressed={onLayerCellSelect ? undefined : active}
              onClick={() => pick(cell)}
              onKeyDown={(e) => activateOnKey(e, () => pick(cell))}
              onMouseEnter={() => setHover({ row: cell.rowLayerId, col: cell.colLayerId })}
            >
              <title>{cellName(cell)}</title>
              <rect className="adjacency-matrix__header-box" x={LW + c * cs} y={TH + r * cs} width={cs} height={cs} rx={4} />
              <rect className="adjacency-matrix__heat" x={LW + c * cs + 1} y={TH + r * cs + 1} width={cs - 2} height={cs - 2} rx={3} style={{ fillOpacity: level }} />
              <text
                className={level > 0.5 ? 'adjacency-matrix__heat-count adjacency-matrix__heat-count--inverse' : 'adjacency-matrix__heat-count'}
                x={LW + c * cs + cs / 2}
                y={TH + r * cs + cs / 2}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ fontSize: Math.max(9, Math.min(13, cs * 0.3)) }}
              >
                {cell.linkCount}
              </text>
            </g>
          )
        })}

        <text className="adjacency-matrix__caption" x={LW} y={TH + n * cs + 20}>
          {caption}
        </text>
      </svg>
    </div>
  )
}

/**
 * @internal The explorer's link-panel state. Stores the clicked cell's link ids and re-reads them
 * from the index, keeping only links still drawn (a filter can hide them); the cell is dropped
 * when none are left, when `enabled` turns off, and when `resetKey` (the view) changes.
 */
export function useMatrixLinkPanel(g: LayeredGraphState, enabled: boolean, resetKey: unknown) {
  const [cell, setCell] = useState<{ ids: readonly string[]; at: number } | null>(null)
  useEffect(() => {
    setCell(null)
  }, [resetKey])
  const { index, linkEmphasis } = g
  const shown = useMemo(() => {
    if (!enabled || !cell) return null
    const links = cell.ids.map((id) => index.linkById.get(id)).filter((l): l is IndexedLink => !!l && linkEmphasis(l).visible)
    if (links.length === 0) return null
    const at = links.findIndex((l) => l.id === cell.ids[cell.at])
    return { links, at: at >= 0 ? at : Math.min(cell.at, links.length - 1) }
  }, [enabled, cell, index, linkEmphasis])
  return {
    enabled,
    shown,
    open: (link: IndexedLink, links: readonly IndexedLink[]) => setCell({ ids: links.map((l) => l.id), at: links.indexOf(link) }),
    step: (at: number) => setCell((c) => (c && shown ? { ids: c.ids, at: c.ids.indexOf(shown.links[at].id) } : c)),
    close: () => setCell(null),
  }
}

/**
 * @internal The explorer's link panel: one link of a matrix cell in a `GraphEdgeInspector`, with a
 * button to step to the other direction when a symmetric cell holds both. Escape or the close
 * button closes it and returns focus to the matrix's Tab-stop cell (the one clicked).
 */
export function MatrixLinkInspector({
  graph,
  links,
  at,
  onStep,
  onClose,
}: {
  graph: LayeredGraphState
  links: readonly IndexedLink[]
  at: number
  onStep: (at: number) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLElement | null>(null)
  const link = links[at]
  const next = links[(at + 1) % links.length]
  const label = (id: string) => graph.index.nodeById.get(id)?.label ?? id
  const titleId = useId()
  const cellKey = links.map((l) => l.id).join(' ')
  // It can open below the fold when the panel stacks under the scene.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [cellKey])
  const close = () => {
    // the matrix's Tab-stop grid cell (the one clicked) is always rendered, unlike a virtualized row header
    const scope = ref.current?.closest('.layered-graph-explorer') ?? document
    const stop = scope.querySelector<HTMLElement>('.adjacency-matrix__a11y-cell[tabindex="0"]')
    onClose()
    stop?.focus()
  }
  return (
    <section
      ref={ref}
      className="adjacency-matrix-link"
      aria-labelledby={titleId}
      data-testid="matrix-link-inspector"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="adjacency-matrix-link__bar">
        <span id={titleId} className="layered-control__eyebrow">
          {links.length > 1 ? `Link details, ${at + 1} of ${links.length}` : 'Link details'}
        </span>
        <Button variant="ghost" size="sm" icon aria-label="Close link details" className="adjacency-matrix-link__close" onClick={close}>
          <Icon name="x" size={14} />
        </Button>
      </div>
      {links.length > 1 && (
        <Button
          variant="ghost"
          size="sm"
          className="adjacency-matrix-link__step"
          title={`${label(next.sourceId)} → ${label(next.targetId)}`}
          onClick={() => onStep((at + 1) % links.length)}
        >
          <Icon name="reload" size={14} />
          <span className="adjacency-matrix-link__step-label">{`Reverse: ${label(next.sourceId)} → ${label(next.targetId)}`}</span>
        </Button>
      )}
      <GraphEdgeInspector edge={linkEdgeMetadata(graph.index, link)} onNodeSelect={(id) => graph.select(id)} />
    </section>
  )
}
