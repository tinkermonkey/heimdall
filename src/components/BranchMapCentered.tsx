import React, { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useControllable } from '../hooks/useControllable'
import { bandPosition, inNoDrag, useBranchMapViewport, useCanvasMeasure } from '../hooks/useBranchMapViewport'
import { layerPaletteColor } from '../utils/layered/buildLayeredIndex'
import {
  CENTERED_BRANCH_MAP_TEXT,
  chooseCenteredFold,
  countDroppedWork,
  droppedWorkIds,
  withoutDroppedWork,
  foldCenteredHistory,
  layoutCenteredBranchMap,
  routeCenteredBranchMap,
  wrapCenteredNodeText,
} from '../utils/branchMap'
import type {
  BranchMapData,
  BranchMapStation,
  BranchMapWidthMode,
  CenteredBranchMapMeasureText,
  CenteredBranchMapNode,
  CenteredBranchMapOptions,
  CenteredBranchMapTextRole,
  CenteredTextRun,
} from '../utils/branchMap'
import type { Point } from '../utils/graph'
import { GraphToolbar, type GraphToolbarPosition } from './GraphToolbar'
import type { BranchMapCenteredItem } from './BranchMap'
import './BranchMap.css'
import './BranchMapCentered.css'
import { compareText } from '../utils/layoutInput'
import { headHitRect, LINE_HIT_HALF } from './branchMapHeadHit'

/** The centered layout of `BranchMap` (`layout="centered"`): one project, its trunk down the middle and a lane beside it for every line. */
export interface BranchMapCenteredProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onSelect'> {
  layout: 'centered'
  /**
   * The project: groups, stations, lines, `now` and `fold` (see `layoutCenteredBranchMap`). The first
   * group is drawn, or `layoutOptions.group`. Memoize it: a new object re-runs the layout.
   */
  data: BranchMapData
  /** The selected station, task or line id (controlled). A workstream's head selects its line. Unset: the map keeps its own. */
  selectedId?: string | null
  /** Click, Enter or Space on an item selects it (again clears); Escape and a click on empty canvas clear. */
  onSelect?: (id: string | null, item: BranchMapCenteredItem | null) => void
  /** The hovered or keyboard-focused item (controlled). Unset: the map keeps its own. */
  hoveredId?: string | null
  onHoverChange?: (id: string | null, item: BranchMapCenteredItem | null) => void
  /** Hover detail, drawn in a floating box beside the item. Unset: native tooltips from each item's `<title>`. */
  renderTooltip?: (item: BranchMapCenteredItem) => React.ReactNode
  /**
   * History folded into one plate at the top of the trunk (controlled). Folded is the default; the
   * map shows a control to show all of it when there is history to fold. The fold is `data.fold`,
   * or without one what `chooseCenteredFold` picks.
   */
  foldHistory?: boolean
  /** Initial `foldHistory` when uncontrolled. Default true. */
  defaultFoldHistory?: boolean
  onFoldHistoryChange?: (folded: boolean) => void
  /**
   * Dropped work drawn (controlled): the lines with `status: 'dropped'` and the stations that are
   * dropped. Shown is the default, as drawn before. When there is dropped work the map shows a
   * control beside the fold's, "Hide dropped (N)" / "Show dropped (N)", N its lines plus stations.
   * Hidden leaves them out of the layout, the fold's summary and the line weights (see
   * `withoutDroppedWork`); a wait on them is dropped, a line that forked from one forks from Now,
   * and one that ended at one is left open.
   */
  showDropped?: boolean
  /** Initial `showDropped` when uncontrolled. Default true. */
  defaultShowDropped?: boolean
  onShowDroppedChange?: (show: boolean) => void
  /**
   * `'tasks'` draws each line as wide as the tasks it carries (see `routeCenteredBranchMap`), on one
   * scale for the whole map, from its lightest lane to its heaviest line; any other value draws every lane one width. Off by default, per graph.
   * The page draws the legend, "Width = tasks carried, min to max", from `CenteredBranchMapScene.weights`.
   */
  width?: BranchMapWidthMode
  /** The narrowest and widest line with `width="tasks"`, in px. Default 2 and 18. Memoize it. */
  lineWidth?: { min?: number; max?: number }
  /** Width, margins, plate size and the like, as `layoutCenteredBranchMap` takes them. `measureText` overrides the canvas measure. Memoize it. */
  layoutOptions?: CenteredBranchMapOptions
  /** Where the view opens when not fitted to the page (`autoHeight` off): `'top'` (default), or `'fit'` to fit the whole map in the view. `'top'` is read when the map mounts. */
  initialView?: 'top' | 'fit'
  /** Shows the built-in zoom, lock and fullscreen toolbar, the same `GraphToolbar` as `GraphCanvas`. Default true. */
  showToolbar?: boolean
  /** Where the built-in toolbar sits. Default `'bottom-right'`; with `autoHeight` it moves to the bottom edge, on the same side. */
  toolbarPosition?: GraphToolbarPosition
  /** Ancestor element to request/exit the Fullscreen API on instead of the map's own root. */
  fullscreenContainerRef?: React.RefObject<HTMLElement | null>
  /** Freezes pan and zoom (controlled); the toolbar's lock button reports through `onLockedChange`. Unset: the map keeps its own, seeded from `defaultLocked`. */
  locked?: boolean
  /** Initial `locked` when uncontrolled. Default true with `autoHeight`, else false. */
  defaultLocked?: boolean
  onLockedChange?: (locked: boolean) => void
  /**
   * Fits the map to the container's width and gives it the height of its content, so the page scrolls
   * and the map needs no pan or zoom; it opens locked (see `BranchMapProps.autoHeight`). Default true
   * here. Off: the map fills its container and pans and zooms.
   */
  autoHeight?: boolean
}

// The fonts the labels are drawn in (BranchMapCentered.css), for measuring them.
const textFonts = (sans: string): Record<CenteredBranchMapTextRole, string> => ({
  plate: `600 ${CENTERED_BRANCH_MAP_TEXT.plate.size}px ${sans}`,
  station: `500 ${CENTERED_BRANCH_MAP_TEXT.station.size}px ${sans}`,
  head: `600 ${CENTERED_BRANCH_MAP_TEXT.head.size}px ${sans}`,
  task: `400 ${CENTERED_BRANCH_MAP_TEXT.task.size}px ${sans}`,
})
const fontsFor = (sans: string, _mono: string) => textFonts(sans)

/** Room above the first row for the fold control. */
const TOP_BAND = 34
const DRAG_PX = 4
/** Width of one character of a control's label (10px mono, letter-spaced), for sizing its box. */
const CONTROL_CHAR_WIDTH = 7.3
const REVEAL_MARGIN = 40
const DOT_R = 5
const HEAD_HALF = 5
/** A dot or head square is at least half the line's width plus this. */
const DOT_GROW = 2.5
const PLATE_TEXT_X = 40
const PLATE_TEXT_PAD = 52
const PROGRESS_HEIGHT = 3
/** Width of the dashes down the middle of a planned trunk band. */
const PLANNED_DASH_WIDTH = 1.5

/** Dashes of a dashed, dotted, planned or set-aside lane grow with the line, so they read on a thick one (weights on). */
function laneDash(style: string | undefined, width: number): string | undefined {
  if (style === 'dashed') return `${r1(Math.max(7, width * 2.3))} ${r1(Math.max(4, width * 1.3))}`
  if (style === 'dotted') return `${r1(width)} ${r1(width * 1.5 + 1)}`
  return undefined
}

const r1 = (v: number) => Math.round(v * 10) / 10
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// Bundlers replace `process.env.NODE_ENV` but often leave `process` undefined, so read it guarded.
const isDevBuild = () => {
  try {
    return process.env.NODE_ENV !== 'production'
  } catch {
    return false
  }
}

const withoutFold = (data: BranchMapData): BranchMapData => {
  const { fold: _fold, ...rest } = data
  return rest
}

interface NavItem {
  id: string
  x: number
  y: number
  /** Lanes sort before the nodes on them. */
  rank: number
}

const stationIsDone = (s: BranchMapStation | undefined) => s?.status === 'done'

/** One line of drawn text: runs of one tone each, as `wrapCenteredRuns` breaks them. */
function Runs({ lines, x, top, lineHeight, anchor }: { lines: CenteredTextRun[][]; x: number; top: number; lineHeight: number; anchor: 'start' | 'end' | 'middle' }) {
  return (
    <>
      {lines.map((runs, i) => (
        <tspan key={i} x={r1(x)} y={r1(top + lineHeight * (i + 0.5))} dominantBaseline="central" textAnchor={anchor}>
          {runs.map((run, j) => (
            <tspan key={j} className={run.tone === 'label' ? undefined : `branch-map-centered__tone-${run.tone}`}>
              {run.text}
            </tspan>
          ))}
        </tspan>
      ))}
    </>
  )
}

/**
 * The centered branch map of one project: `layoutCenteredBranchMap` and `routeCenteredBranchMap`
 * drawn as plates on a trunk, lanes with their dots, and the Now tag, with the history folded
 * unless asked for. Direct manipulation (selection, hover, keyboard, the fold control, pan and zoom
 * when not fitted to the page) is shared with the columns layout. Every colour is a token: the
 * project takes its group's `--graph-layer-<n>`.
 */
export const CenteredBranchMap = React.forwardRef<HTMLDivElement, BranchMapCenteredProps>(
  (
    {
      layout: _layout,
      data,
      selectedId: selectedIdProp,
      onSelect,
      hoveredId: hoveredIdProp,
      onHoverChange,
      renderTooltip,
      foldHistory: foldProp,
      defaultFoldHistory,
      onFoldHistoryChange,
      showDropped: showDroppedProp,
      defaultShowDropped,
      onShowDroppedChange,
      width: widthMode = 'off',
      lineWidth,
      layoutOptions,
      initialView = 'top',
      showToolbar = true,
      toolbarPosition = 'bottom-right',
      fullscreenContainerRef,
      locked: lockedProp,
      defaultLocked,
      onLockedChange,
      autoHeight = true,
      style,
      className = '',
      onKeyDown,
      onPointerDown,
      onClick,
      ...props
    },
    ref,
  ) => {
    const uid = useId().replace(/:/g, '')
    const containerRef = useRef<HTMLDivElement | null>(null)
    const setRefs = useCallback(
      (el: HTMLDivElement | null) => {
        containerRef.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      },
      [ref],
    )

    const canvasMeasure = useCanvasMeasure(!layoutOptions?.measureText, fontsFor)
    const measure: CenteredBranchMapMeasureText | undefined = layoutOptions?.measureText ?? canvasMeasure

    // ---- Fold: the control shows all history, or folds it again ------------------------------------

    const group = layoutOptions?.group

    // ---- Dropped work: the control hides it or shows it again ---------------------------------------

    const [showDroppedWanted, setShowDropped] = useControllable<boolean>(showDroppedProp, defaultShowDropped ?? true, onShowDroppedChange)
    const droppedCount = useMemo(() => countDroppedWork(data, { group }), [data, group])
    const canHideDropped = droppedCount > 0
    const droppedShown = showDroppedWanted || !canHideDropped
    const visible = useMemo(() => (droppedShown ? data : withoutDroppedWork(data, { group })), [data, droppedShown, group])

    const [foldWanted, setFoldWanted] = useControllable<boolean>(foldProp, defaultFoldHistory ?? true, onFoldHistoryChange)
    const canFold = useMemo(() => visible.fold !== undefined || chooseCenteredFold(visible, { group }) !== undefined, [visible, group])
    const folded = foldWanted && canFold
    const shown = useMemo(() => (folded ? foldCenteredHistory(visible, { group }) : visible.fold ? withoutFold(visible) : visible), [visible, folded, group])

    const weighted = widthMode === 'tasks'
    const lineMin = lineWidth?.min
    const lineMax = lineWidth?.max
    const scene = useMemo(
      () =>
        routeCenteredBranchMap(
          layoutCenteredBranchMap(shown, {
            ...layoutOptions,
            top: layoutOptions?.top ?? TOP_BAND,
            measureText: measure,
          }),
          { width: weighted ? 'tasks' : 'off', minWidth: lineMin, maxWidth: lineMax },
        ),
      [shown, layoutOptions, measure, weighted, lineMin, lineMax],
    )

    const warnedIssues = useRef<unknown>(null)
    useEffect(() => {
      if (!scene.issues.length || !isDevBuild() || warnedIssues.current === scene.issues) return
      warnedIssues.current = scene.issues
      console.warn(`BranchMap: ${scene.issues.length} input issue(s) the layout worked around.`, scene.issues)
    }, [scene.issues])

    // ---- Lookups ------------------------------------------------------------------------------

    const index = useMemo(() => {
      const routeOf = new Map(scene.routes.map((r) => [r.id, r]))
      const nodeOf = new Map(scene.nodes.map((n) => [n.id, n]))
      const items = new Map<string, BranchMapCenteredItem>()
      for (const n of scene.nodes) if (n.kind === 'station' || n.kind === 'task') items.set(n.id, { kind: 'node', id: n.id, node: n })
      for (const l of scene.lanes) items.set(l.id, { kind: 'lane', id: l.id, lane: l, route: routeOf.get(l.id)! })
      // A head belongs to its lane: it selects the lane.
      const headOf = new Map<string, string>()
      for (const n of scene.nodes) if (n.kind === 'head' && n.lane) headOf.set(n.id, n.lane)
      const colors = new Map(data.groups.map((g, i) => [g.id, layerPaletteColor(g.color ?? i)]))
      const counts = new Map(
        scene.lanes.map((l) => {
          const tasks = l.nodes.map((id) => nodeOf.get(id)?.item).filter((it) => it?.kind === 'task')
          return [l.id, { done: tasks.filter((t) => t?.kind === 'task' && t.status === 'done').length, total: tasks.length }] as const
        }),
      )
      // How far a line takes the pointer from its centre: its hit stroke, or half its casing when that is wider (weighted lines).
      const lineReach = Math.max(LINE_HIT_HALF, ...scene.routes.map((r) => r.casing / 2))
      return { items, headOf, nodeOf, routeOf, colors, counts, lineReach }
    }, [scene, data.groups])
    const resolve = useCallback((id: string | null | undefined) => (id == null ? null : index.items.has(id) ? id : (index.headOf.get(id) ?? null)), [index])
    const itemOf = useCallback((id: string | null) => (id ? (index.items.get(id) ?? null) : null), [index])

    const [rawSelected, setSelected] = useControllable<string | null>(selectedIdProp, null, (id) => onSelect?.(id, itemOf(resolve(id))))
    const [rawHovered, setHovered] = useControllable<string | null>(hoveredIdProp, null, (id) => onHoverChange?.(id, itemOf(resolve(id))))
    const selected = resolve(rawSelected)
    // Hiding dropped work clears a selection inside it, so the parent hears it is gone (it would only resolve to nothing).
    const toggleDropped = () => {
      if (droppedShown && rawSelected != null && droppedWorkIds(data, { group }).has(rawSelected)) setSelected(null)
      setShowDropped(!droppedShown)
    }
    const hovered = resolve(rawHovered)

    const colorOf = (groupId: string) => index.colors.get(groupId) ?? layerPaletteColor(0)
    const projectColor = colorOf(scene.group)

    // ---- Selection context: everything not in it is dimmed -----------------------------------

    const related = useMemo(() => {
      if (!selected) return null
      const item = index.items.get(selected)
      const out = new Set<string>([selected])
      if (!item) return out
      const waitNeighbours = (id: string) => {
        for (const e of scene.edges) {
          if (e.kind !== 'wait') continue
          if (e.from === id) out.add(e.to)
          if (e.to === id) out.add(e.from)
        }
      }
      if (item.kind === 'lane') {
        if (item.lane.from) out.add(item.lane.from)
        if (item.lane.to) out.add(item.lane.to)
        for (const id of item.lane.nodes) {
          out.add(id)
          waitNeighbours(id)
        }
      } else {
        waitNeighbours(selected)
        if (item.node.lane) {
          out.add(item.node.lane)
          const lane = scene.lanes.find((l) => l.id === item.node.lane)
          if (lane?.from) out.add(lane.from)
          if (lane?.to) out.add(lane.to)
        }
        for (const l of scene.lanes) if (l.from === selected || l.to === selected) out.add(l.id)
      }
      return out
    }, [selected, index, scene])
    const dim = (...ids: (string | null)[]) => (related && !ids.some((id) => id !== null && related.has(id)) ? ' branch-map__dim' : '')

    // ---- Frame -------------------------------------------------------------------------------

    const frame = useMemo(() => ({ x: 0, y: 0, w: scene.bounds.width, h: scene.bounds.height }), [scene.bounds])

    // ---- Pan and zoom, fit and the toolbar ------------------------------------------------------

    const { transform, viewport, bind, panTo, getViewport, isFullscreen, autoFit, autoHeightPx, toolbarControls } = useBranchMapViewport({
      containerRef,
      frame,
      groupsKey: scene.group,
      canvasMeasure,
      initialView,
      autoHeight,
      showToolbar,
      fullscreenContainerRef,
      locked: lockedProp,
      defaultLocked,
      onLockedChange,
    })

    const toScreen = (p: Point) => ({ x: (p.x - frame.x) * viewport.zoom + viewport.x, y: (p.y - frame.y) * viewport.zoom + viewport.y })

    // ---- Text: the lines the layout counted --------------------------------------------------

    const textOf = useMemo(() => {
      const laneOf = new Map(scene.lanes.map((l) => [l.id, l]))
      const out = new Map<string, CenteredTextRun[][]>()
      for (const n of scene.nodes) {
        const role: CenteredBranchMapTextRole = n.kind === 'task' ? 'task' : n.kind === 'head' ? 'head' : n.onTrunk ? 'plate' : 'station'
        const width = n.onTrunk ? scene.options.plateWidth - PLATE_TEXT_PAD : (laneOf.get(n.lane ?? '')?.textWidth ?? n.box.width)
        out.set(n.id, wrapCenteredNodeText(n.item, n.text, n.kind === 'fold' ? scene.options.plateWidth - 24 : width, role, measure))
      }
      return out
    }, [scene, measure])

    // ---- Keyboard order: items top to bottom ---------------------------------------------------

    const anchorOf = useCallback(
      (id: string): Point | null => {
        const item = index.items.get(id)
        if (!item) return null
        if (item.kind === 'node') return { x: item.node.x, y: item.node.y }
        const first = index.nodeOf.get(item.lane.nodes[0])
        return first ? { x: first.x, y: first.y } : null
      },
      [index],
    )

    const nav = useMemo(() => {
      const list: NavItem[] = []
      for (const item of index.items.values()) {
        const at = anchorOf(item.id)
        if (at) list.push({ id: item.id, x: at.x, y: at.y, rank: item.kind === 'lane' ? 0 : 1 })
      }
      list.sort((a, b) => a.y - b.y || a.rank - b.rank || a.x - b.x || compareText(a.id, b.id))
      return { list, where: new Map(list.map((n, i) => [n.id, i])) }
    }, [index, anchorOf])

    const [focusId, setFocusId] = useState<string | null>(null)
    const itemEls = useRef(new Map<string, SVGGElement>())
    const elRef = (id: string) => (el: SVGGElement | null) => {
      if (el) itemEls.current.set(id, el)
      else itemEls.current.delete(id)
    }
    const tabStop = (focusId && nav.where.has(focusId) && focusId) || (selected && nav.where.has(selected) && selected) || nav.list[0]?.id || null

    // Pans so an item focused from the keyboard is on screen.
    const reveal = (id: string) => {
      const p = anchorOf(id)
      const el = containerRef.current
      if (!p || !el) return
      // Fitted to the page: everything is in the frame, so the page scrolls, not the map.
      if (autoFit) {
        itemEls.current.get(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        return
      }
      const v = getViewport()
      const sx = (p.x - frame.x) * v.zoom + v.x
      const sy = (p.y - frame.y) * v.zoom + v.y
      const m = REVEAL_MARGIN
      if (sx >= m && sx <= el.clientWidth - m && sy >= m && sy <= el.clientHeight - m) return
      panTo(el.clientWidth / 2 - (p.x - frame.x) * v.zoom, el.clientHeight / 2 - (p.y - frame.y) * v.zoom)
    }
    const moveFocus = (id: string | undefined) => {
      if (!id) return
      setFocusId(id)
      itemEls.current.get(id)?.focus({ preventScroll: true })
      reveal(id)
    }

    // ---- Actions ------------------------------------------------------------------------------

    const down = useRef<{ x: number; y: number } | null>(null)
    const dragged = (e: React.MouseEvent) => !!down.current && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > DRAG_PX

    const activate = (id: string) => setSelected(selected === id ? null : id)
    const pick = (id: string) => (e: React.MouseEvent) => {
      e.stopPropagation()
      if (!dragged(e)) activate(id)
    }
    const hoverProps = (id: string) => ({
      onPointerEnter: () => setHovered(id),
      onPointerLeave: () => setHovered(null),
    })
    const focusProps = (id: string) => ({
      role: 'button' as const,
      tabIndex: tabStop === id ? 0 : -1,
      'aria-pressed': selected === id,
      onFocus: () => {
        setFocusId(id)
        setHovered(id)
      },
      onBlur: () => {
        if (hovered === id) setHovered(null)
      },
      onKeyDown: (e: React.KeyboardEvent) => onItemKey(e, id),
    })

    const onItemKey = (e: React.KeyboardEvent, id: string) => {
      const at = nav.where.get(id)
      if (at === undefined) return
      const here = nav.list[at]
      let next: string | undefined
      switch (e.key) {
        case 'Enter':
        case ' ':
          e.preventDefault()
          e.stopPropagation()
          activate(id)
          return
        case 'ArrowDown':
          next = nav.list[Math.min(nav.list.length - 1, at + 1)]?.id
          break
        case 'ArrowUp':
          next = nav.list[Math.max(0, at - 1)]?.id
          break
        case 'Home':
          next = nav.list[0]?.id
          break
        case 'End':
          next = nav.list[nav.list.length - 1]?.id
          break
        case 'ArrowLeft':
        case 'ArrowRight': {
          // The nearest row first, then the nearest across, on the side the arrow points to.
          const sign = e.key === 'ArrowRight' ? 1 : -1
          let best: NavItem | undefined
          for (const n of nav.list) {
            if ((n.x - here.x) * sign <= 0) continue
            if (!best || Math.abs(n.y - here.y) < Math.abs(best.y - here.y) - 1 || (Math.abs(Math.abs(n.y - here.y) - Math.abs(best.y - here.y)) <= 1 && Math.abs(n.x - here.x) < Math.abs(best.x - here.x))) best = n
          }
          next = best?.id
          break
        }
        default:
          return
      }
      // Arrow keys move between items here; they pan only from the map itself.
      e.preventDefault()
      e.stopPropagation()
      moveFocus(next)
    }

    const onRootKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e)
      if (e.defaultPrevented) return
      if (e.key === 'Escape' && selected) {
        e.preventDefault()
        setSelected(null)
        return
      }
      bind.onKeyDown(e)
    }
    const onRootPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      onPointerDown?.(e)
      down.current = { x: e.clientX, y: e.clientY }
      if (inNoDrag(e)) return
      if (e.button === 0 && !e.defaultPrevented) bind.onPointerDown(e)
    }
    const onRootClick = (e: React.MouseEvent<HTMLDivElement>) => {
      onClick?.(e)
      if (!e.defaultPrevented && !inNoDrag(e) && !dragged(e) && selected) setSelected(null)
    }

    // ---- Accessible names and titles ----------------------------------------------------------

    const nameOf = (item: BranchMapCenteredItem): string => {
      if (item.kind === 'lane') {
        const l = item.lane.line
        const c = index.counts.get(item.id)
        // What its heads wait on, outside the map.
        const waits = l.items?.flatMap((i) => (i.kind === 'head' && i.waits ? [`, waits for ${i.waits}`] : [])).join('') ?? ''
        return `${l.label}, line, ${l.status}${item.route.end === 'dropped' ? ', dropped' : ''}${c && c.total ? `, ${c.done} of ${c.total} tasks done` : ''}${waits}`
      }
      const n = item.node
      if (n.station) return `${n.station.label}, ${n.station.kind}, ${n.station.status}${n.station.blocked ? ', blocked' : ''}${n.station.progress ? `, ${n.station.progress[0]} of ${n.station.progress[1]}` : ''}`
      const t = n.item
      if (t?.kind === 'task') return `${t.label}, task, ${t.status}${t.next ? ', next' : ''}${t.waits ? `, waits for ${t.waits}` : ''}`
      return n.text
    }
    const title = (item: BranchMapCenteredItem) => (renderTooltip ? null : <title>{nameOf(item)}</title>)

    // ---- Render -------------------------------------------------------------------------------

    const hoveredItem = itemOf(hovered)
    const hoverAnchor = hovered ? anchorOf(hovered) : null
    const tooltip = renderTooltip && hoveredItem && hoverAnchor ? renderTooltip(hoveredItem) : null
    const tipAt = hoverAnchor ? toScreen(hoverAnchor) : null

    const now = scene.nodes.find((n) => n.kind === 'now')
    const margin = scene.options.margin
    // The dropped control sits after the fold's (132 or 98 wide, 8 apart), or first when there is no fold control.
    const droppedLabel = `${droppedShown ? 'HIDE' : 'SHOW'} DROPPED (${droppedCount})`
    const droppedX = canFold ? margin - 6 + (folded ? 132 : 98) + 8 : margin - 6
    const width = scene.options.width
    const stationCount = scene.nodes.filter((n) => n.kind === 'station').length

    /** The dot of a task or a station on a lane. */
    const marker = (n: CenteredBranchMapNode, selectedHere: boolean) => {
      const st = n.station
      const t = n.item?.kind === 'task' ? n.item : undefined
      const mods = [
        st ? `branch-map-centered__dot--${st.kind} branch-map-centered__dot--${st.status}` : '',
        t ? `branch-map-centered__dot--task branch-map-centered__dot--${t.status}` : '',
        t?.next ? 'branch-map-centered__dot--next' : '',
        t?.waits ? 'branch-map-centered__dot--waiting' : '',
      ]
      // A dot grows with the line under it, so it stays visible on a thick one.
      const under = n.lane === null ? 0 : (index.routeOf.get(n.lane)?.nodeWidths[n.id] ?? 0)
      const r = Math.max(st ? DOT_R + 1 : DOT_R, under / 2 + DOT_GROW)
      return (
        <>
          <circle className="branch-map-centered__hit" cx={r1(n.x)} cy={r1(n.y)} r={11} />
          <circle className="branch-map__focus" cx={r1(n.x)} cy={r1(n.y)} r={r + 6} />
          {hovered === n.id && <circle className="branch-map__station-hover" cx={r1(n.x)} cy={r1(n.y)} r={r + 6} />}
          {selectedHere && <circle className="branch-map__ring" cx={r1(n.x)} cy={r1(n.y)} r={r + 5} />}
          {st?.kind === 'decision' ? (
            <path className={`branch-map-centered__dot ${mods.join(' ')}`} d={`M${r1(n.x)},${r1(n.y - r - 1)} L${r1(n.x + r + 1)},${r1(n.y)} L${r1(n.x)},${r1(n.y + r + 1)} L${r1(n.x - r - 1)},${r1(n.y)} Z`} />
          ) : (
            <circle className={`branch-map-centered__dot ${mods.join(' ')}`} cx={r1(n.x)} cy={r1(n.y)} r={r} />
          )}
          {st?.blocked && <circle className="branch-map__blocked" cx={r1(n.x + r)} cy={r1(n.y - r)} r={2.6} />}
        </>
      )
    }

    const plate = (n: CenteredBranchMapNode) => {
      const st = n.station!
      const lines = textOf.get(n.id) ?? []
      const top = n.box.y + 14
      const isSelected = selected === n.id
      const [met, total] = st.progress ?? [0, 0]
      const lh = CENTERED_BRANCH_MAP_TEXT.plate.lineHeight
      const barW = n.box.width - 16
      const meta = [st.status.replace('-', ' ').toUpperCase(), st.date].filter(Boolean).join(' · ')
      return (
        <g
          key={n.id}
          ref={elRef(n.id)}
          className={`branch-map-centered__plate branch-map-centered__plate--${st.kind} branch-map-centered__plate--${st.status}${dim(n.id)}`}
          style={{ color: projectColor }}
          data-station-id={n.id}
          aria-label={nameOf(index.items.get(n.id)!)}
          onClick={pick(n.id)}
          {...focusProps(n.id)}
          {...hoverProps(n.id)}
        >
          {title(index.items.get(n.id)!)}
          {st.kind === 'decision' && stationIsDone(st) && <rect className="branch-map-centered__plate-tint" x={r1(n.box.x)} y={r1(n.box.y)} width={n.box.width} height={n.box.height} rx={8} />}
          <rect className="branch-map-centered__plate-box" x={r1(n.box.x)} y={r1(n.box.y)} width={n.box.width} height={n.box.height} rx={8} />
          {hovered === n.id && <rect className="branch-map-centered__plate-hover" x={r1(n.box.x)} y={r1(n.box.y)} width={n.box.width} height={n.box.height} rx={8} />}
          {isSelected && <rect className="branch-map-centered__plate-ring" x={r1(n.box.x - 3)} y={r1(n.box.y - 3)} width={n.box.width + 6} height={n.box.height + 6} rx={10} />}
          <g transform={`translate(${r1(n.box.x + 20 - n.x)} ${r1(top + lh / 2 - n.y)})`}>{marker({ ...n, x: n.x, y: n.y }, false)}</g>
          <text className="branch-map-centered__plate-name">
            <Runs lines={lines} x={n.box.x + PLATE_TEXT_X} top={top} lineHeight={lh} anchor="start" />
          </text>
          <text className="branch-map-centered__meta" y={r1(top + lines.length * lh + 7.5)} dominantBaseline="central">
            <tspan x={r1(n.box.x + PLATE_TEXT_X)}>{meta}</tspan>
            {total > 0 && (
              <tspan x={r1(n.box.x + n.box.width - 12)} textAnchor="end">
                {`${met}/${total}`}
              </tspan>
            )}
          </text>
          {total > 0 && (
            <>
              <rect className="branch-map-centered__bar-track" x={r1(n.box.x + 8)} y={r1(n.box.y + n.box.height - 7)} width={barW} height={PROGRESS_HEIGHT} rx={1.5} />
              <rect className="branch-map-centered__bar" x={r1(n.box.x + 8)} y={r1(n.box.y + n.box.height - 7)} width={r1((barW * met) / total)} height={PROGRESS_HEIGHT} rx={1.5} />
            </>
          )}
        </g>
      )
    }

    return (
      <div
        ref={setRefs}
        className={['branch-map', 'branch-map--centered', autoHeight && !isFullscreen ? 'branch-map--auto-height' : '', autoFit ? 'branch-map--page' : '', className].filter(Boolean).join(' ')}
        style={autoHeight && !isFullscreen && autoHeightPx != null ? { ...style, height: autoHeightPx } : style}
        tabIndex={bind.tabIndex}
        role={bind.role}
        aria-label={`Branch map, ${scene.lanes.length} lines, ${stationCount} stations; Tab to the map items, arrow keys move between them, plus and minus zoom`}
        {...props}
        onKeyDown={onRootKeyDown}
        onPointerDown={onRootPointerDown}
        onClick={onRootClick}
      >
        {scene.nodes.length === 0 ? (
          <div className="branch-map__empty">No groups to show.</div>
        ) : (
          <svg className="branch-map__svg" width="100%" height="100%">
            <defs>
              <linearGradient id={`${uid}-tail`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity="0.7" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g transform={transform}>
              <g transform={`translate(${r1(-frame.x)} ${r1(-frame.y)})`}>
                {/* the fold control */}
                {canFold && (
                  <g
                    className="branch-map-centered__fold-control"
                    role="button"
                    tabIndex={0}
                    aria-pressed={!folded}
                    aria-label={folded ? 'Show all history' : 'Fold history'}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!dragged(e)) setFoldWanted(!folded)
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return
                      e.preventDefault()
                      e.stopPropagation()
                      setFoldWanted(!folded)
                    }}
                  >
                    <rect x={r1(margin - 6)} y={6} width={folded ? 132 : 98} height={20} rx={4} />
                    <text x={margin} y={16.5} dominantBaseline="central">
                      {folded ? 'SHOW ALL HISTORY' : 'FOLD HISTORY'}
                    </text>
                  </g>
                )}

                {/* the dropped control, beside the fold's */}
                {canHideDropped && (
                  <g
                    className="branch-map-centered__dropped-control"
                    role="button"
                    tabIndex={0}
                    aria-pressed={droppedShown}
                    aria-label={droppedShown ? `Hide dropped work (${droppedCount})` : `Show dropped work (${droppedCount})`}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!dragged(e)) toggleDropped()
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return
                      e.preventDefault()
                      e.stopPropagation()
                      toggleDropped()
                    }}
                  >
                    <rect x={droppedX} y={6} width={droppedLabel.length * CONTROL_CHAR_WIDTH + 18} height={20} rx={4} />
                    <text x={droppedX + 6} y={16.5} dominantBaseline="central">
                      {droppedLabel}
                    </text>
                  </g>
                )}

                {/* now: a faint rule across the page, landed above it and in play below */}
                {now && (
                  <g className="branch-map-centered__now-rule" aria-hidden="true">
                    <line x1={margin} x2={width - margin} y1={r1(now.y)} y2={r1(now.y)} />
                    <text x={margin} y={r1(now.y - 6)}>
                      LANDED
                    </text>
                    <text x={margin} y={r1(now.y + 14)}>
                      IN PLAY
                    </text>
                  </g>
                )}

                {/* trunk */}
                {scene.trunks.map((t) =>
                  weighted && t.planned ? (
                    // A planned piece is a pale band at the width it will carry, its dashes down the middle.
                    <g key={`${t.from}|${t.to}`} className={`branch-map-centered__trunk-planned${dim(t.from, t.to)}`} style={{ color: projectColor }}>
                      <path className="branch-map-centered__trunk-band" d={t.path} strokeWidth={t.width} />
                      <path className="branch-map-centered__trunk-dashes" d={t.path} strokeWidth={PLANNED_DASH_WIDTH} strokeDasharray={`${r1(4 + t.width / 3)} ${r1(3 + t.width / 4)}`} />
                    </g>
                  ) : (
                    <path
                      key={`${t.from}|${t.to}`}
                      className={`branch-map-centered__trunk${weighted ? ' branch-map-centered__trunk--weighted' : ''}${dim(t.from, t.to)}`}
                      style={{ color: projectColor }}
                      d={t.path}
                      strokeWidth={t.width}
                    />
                  ),
                )}

                {/* waits */}
                {scene.waits.map((w) => (
                  <g key={`${w.from}|${w.to}`} className={`branch-map-centered__wait${dim(w.from, w.to)}`} aria-hidden="true">
                    <path d={w.path} strokeWidth={w.width} />
                    <path className="branch-map-centered__wait-arrow" d={w.arrowPath} strokeWidth={w.width} />
                  </g>
                ))}

                {/* lanes */}
                {scene.routes.map((route) => {
                  const lane = index.items.get(route.id)
                  if (lane?.kind !== 'lane') return null
                  const line = lane.lane.line
                  const isSelected = selected === route.id
                  const mods = [
                    `branch-map-centered__lane--${line.status}`,
                    `branch-map-centered__lane--${line.style ?? 'solid'}`,
                    weighted ? 'branch-map-centered__lane--weighted' : '',
                    isSelected ? 'branch-map-centered__lane--selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                  return (
                    <g
                      key={route.id}
                      ref={elRef(route.id)}
                      className={`branch-map-centered__lane ${mods}${dim(route.id)}`}
                      style={{ color: colorOf(line.group) }}
                      data-line-id={route.id}
                      aria-label={nameOf(lane)}
                      onClick={pick(route.id)}
                      {...focusProps(route.id)}
                      {...hoverProps(route.id)}
                    >
                      {title(lane)}
                      {isSelected && <path className="branch-map__line-selection" d={route.path} strokeWidth={route.width + 8} />}
                      {hovered === route.id && <path className="branch-map__line-hover" d={route.path} strokeWidth={route.width + 8} />}
                      {route.segments.map((seg, i) => (
                        <path key={`c${i}`} className="branch-map-centered__casing" d={seg.path} strokeWidth={seg.casing} />
                      ))}
                      {route.segments.map((seg, i) => (
                        <path key={`s${i}`} className="branch-map-centered__stroke" d={seg.path} strokeWidth={seg.width} style={weighted ? { strokeDasharray: laneDash(line.status === 'set-aside' ? 'dotted' : line.status === 'planned' ? 'dashed' : line.style, seg.width) } : undefined} />
                      ))}
                      {route.tail && <path className="branch-map-centered__tail" d={route.tail.path} strokeWidth={route.tail.width} stroke={`url(#${uid}-tail)`} />}
                      {route.bar && <line className="branch-map-centered__bar-end" x1={route.bar.x1} x2={route.bar.x2} y1={r1(route.bar.y)} y2={r1(route.bar.y)} />}
                      <path className="branch-map__line-hit" d={route.path} />
                    </g>
                  )
                })}

                {/* plates on the trunk */}
                {scene.nodes
                  .filter((n) => n.onTrunk)
                  .map((n) => {
                    if (n.kind === 'now') {
                      return (
                        <g key={n.id} className="branch-map-centered__now" aria-hidden="true">
                          <rect x={r1(n.box.x)} y={r1(n.box.y)} width={n.box.width} height={n.box.height} rx={8} />
                          <text x={r1(n.x)} y={r1(n.y)} dominantBaseline="central" textAnchor="middle">
                            {n.text.toUpperCase()}
                          </text>
                        </g>
                      )
                    }
                    if (n.kind === 'fold') {
                      const s = scene.fold?.summary
                      const [label] = textOf.get(n.id) ?? []
                      const counts = [
                        [s?.stops ? plural(s.stops, 'stop', 'stops') : '', s?.decisions ? plural(s.decisions, 'decision', 'decisions') : ''],
                        [s?.lines ? plural(s.lines, 'line', 'lines') : '', s?.tasks ? plural(s.tasks, 'task', 'tasks') : ''],
                      ].map((row) => row.filter(Boolean).join(' · '))
                      const first = (label ?? []).map((r) => r.text).join('')
                      return (
                        <g key={n.id} className={`branch-map-centered__fold${dim(n.id)}`} style={{ color: projectColor }} aria-hidden="true">
                          <rect x={r1(n.box.x)} y={r1(n.box.y)} width={n.box.width} height={n.box.height} rx={8} />
                          <text className="branch-map-centered__fold-label" x={r1(n.x)} y={r1(n.box.y + 15)} dominantBaseline="central" textAnchor="middle">
                            {first}
                          </text>
                          {counts.map((c, i) => c && (
                            <text key={i} className="branch-map-centered__meta" x={r1(n.x)} y={r1(n.box.y + 30 + i * 12)} dominantBaseline="central" textAnchor="middle">
                              {c}
                            </text>
                          ))}
                        </g>
                      )
                    }
                    return plate(n)
                  })}

                {/* what is on the lanes: heads, tasks and stations, each with its label */}
                {scene.nodes
                  .filter((n) => !n.onTrunk)
                  .map((n) => {
                    const lane = scene.lanes.find((l) => l.id === n.lane)!
                    const lines = textOf.get(n.id) ?? []
                    const color = colorOf(lane.line.group)
                    const anchor = n.anchor === 'end' ? 'end' : 'start'
                    const x = anchor === 'end' ? n.box.x + n.box.width : n.box.x
                    if (n.kind === 'head') {
                      const lh = CENTERED_BRANCH_MAP_TEXT.head.lineHeight
                      const info = n.head
                      const isSub = lane.parent !== null && lane.nodes[0] === n.id
                      const meta = [
                        isSub ? 'SUB-WORKSTREAM' : '',
                        info && info.tasks[1] > 0 ? `${info.tasks[0]}/${info.tasks[1]} done` : isSub ? '' : lane.line.status.replace('-', ' '),
                        info && info.subs.length ? plural(info.subs.length, 'SUB', 'SUBS') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                      const top = n.y - (lines.length * lh + 16) / 2
                      const headHalf = Math.max(HEAD_HALF, (index.routeOf.get(lane.id)?.nodeWidths[n.id] ?? 0) / 2 + DOT_GROW)
                      // The whole head takes the click and the hover: its mark, its label's box and the gap between them, kept inside its column.
                      const hit = headHitRect({ x: n.x, y: n.y, half: headHalf }, n.box, lane.columnWidth, index.lineReach)
                      return (
                        <Fragment key={n.id}>
                          {/* Beside the head, not in it: the head's own bounds stay what is drawn. */}
                          <rect
                            className="branch-map-centered__head-hit"
                            data-head-hit-id={n.id}
                            x={r1(hit.x)}
                            y={r1(hit.y)}
                            width={r1(hit.width)}
                            height={r1(hit.height)}
                            onClick={pick(lane.id)}
                            {...hoverProps(lane.id)}
                          />
                          <g
                            className={`branch-map-centered__head branch-map-centered__lane--${lane.line.status}${dim(lane.id)}`}
                            style={{ color }}
                            data-head-id={n.id}
                            data-sub-workstream={isSub ? '' : undefined}
                            onClick={pick(lane.id)}
                            {...hoverProps(lane.id)}
                          >
                            <rect className="branch-map-centered__head-mark" x={r1(n.x - headHalf)} y={r1(n.y - headHalf)} width={headHalf * 2} height={headHalf * 2} rx={1.5} />
                            <text className="branch-map-centered__label branch-map-centered__label--head">
                              <Runs lines={lines} x={x} top={top} lineHeight={lh} anchor={anchor} />
                            </text>
                            <text className="branch-map-centered__meta branch-map-centered__label" x={r1(x)} y={r1(top + lines.length * lh + 8)} dominantBaseline="central" textAnchor={anchor}>
                              {meta}
                            </text>
                          </g>
                        </Fragment>
                      )
                    }
                    const item = index.items.get(n.id)
                    if (!item) return null
                    const isStation = n.kind === 'station'
                    const lh = CENTERED_BRANCH_MAP_TEXT[isStation ? 'station' : 'task'].lineHeight
                    const block = lines.length * lh + (isStation ? 18 : 0)
                    const top = n.y - block / 2
                    const done = n.item?.kind === 'task' ? n.item.status === 'done' : stationIsDone(n.station)
                    return (
                      <g
                        key={n.id}
                        ref={elRef(n.id)}
                        className={`branch-map-centered__node${done ? ' branch-map-centered__node--done' : ''}${dim(n.id)}`}
                        style={{ color }}
                        data-node-id={n.id}
                        data-station-id={isStation ? n.id : undefined}
                        data-task-id={isStation ? undefined : n.id}
                        aria-label={nameOf(item)}
                        onClick={pick(n.id)}
                        {...focusProps(n.id)}
                        {...hoverProps(n.id)}
                      >
                        {title(item)}
                        {marker(n, selected === n.id)}
                        <text className={`branch-map-centered__label branch-map-centered__label--${isStation ? 'station' : 'task'}${selected === n.id ? ' branch-map-centered__label--selected' : ''}`}>
                          <Runs lines={lines} x={x} top={top} lineHeight={lh} anchor={anchor} />
                        </text>
                        {isStation && n.station && (
                          <text className="branch-map-centered__meta branch-map-centered__label" x={r1(x)} y={r1(top + lines.length * lh + 9)} dominantBaseline="central" textAnchor={anchor}>
                            {[n.station.status.replace('-', ' ').toUpperCase(), n.station.date].filter(Boolean).join(' · ')}
                          </text>
                        )}
                      </g>
                    )
                  })}
              </g>
            </g>
          </svg>
        )}
        {tooltip != null && tipAt && (
          <div className="branch-map__tooltip" role="tooltip" style={{ left: r1(tipAt.x + 14), top: r1(tipAt.y + 10) }}>
            {tooltip}
          </div>
        )}
        {showToolbar && <GraphToolbar controls={toolbarControls} position={autoHeight && !isFullscreen ? bandPosition(toolbarPosition) : toolbarPosition} />}
      </div>
    )
  },
)

CenteredBranchMap.displayName = 'CenteredBranchMap'
