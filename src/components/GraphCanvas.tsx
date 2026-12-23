import React, {
  useState,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useId,
  useImperativeHandle,
  useContext,
} from "react";
import {
  computeEdgePath,
  computeFitViewport,
  edgeAccessibleName,
  extendBoundingBoxByCircles,
  extendBoundingBoxByRects,
  extendBoundingBoxByPoints,
  edgeLabelSize,
  findClearLabelPosition,
  edgeLabelRequest,
  placeEdgeLabelsJointly,
  DEFAULT_QUADRATIC_CURVATURE,
  type BoundingBox,
  type EdgeEndpointRect,
  type EdgeLabelRequest,
  type Point,
  type EdgeAnchor,
} from "../utils/graph";
import { polylineToRoutedEdge, onBusBranch, type RoutedEdge } from "../utils/routedEdge";
import { busBranches, busBandHeads } from "../utils/orthogonalBus";
import {
  forceLayout,
  clusteredForceLayout,
  finitePositions,
} from "../utils/graphLayout";
import { organicLayout } from "../utils/organicLayout";
import { orthogonalLayout, type OrthogonalLayout, type OrthogonalLayoutEdge } from "../utils/orthogonalLayout";
import { drawnGridFor, recordDrawnGrid, type DrawnGridRecord } from "../utils/orthogonalDrawnGrid";
import type { LayoutNode } from "../utils/graphLayout";
import { compoundLayout, resolveCompoundParents } from "../utils/compoundLayout";
import {
  galaxyLayout,
  galaxyEffectiveWeights,
  galaxyBodyRadii,
  galaxySystemCircles,
  GalaxyLayoutSession,
  GALAXY_UNWEIGHTED_MIN_RADIUS,
  type GalaxyLayoutNode,
} from "../utils/galaxyLayout";
import { yieldToPaint } from "../utils/yieldToPaint";
import { radialTreeLayout, type RingGeometry } from "../utils/radialTreeLayout";
import {
  buildStructuralForest,
  structuralDescendants,
  galaxyGroupMap,
} from "../utils/graphHierarchy";
import type { RevealEdges } from "../utils/edgeReveal";
import { usePanZoom } from "../hooks/usePanZoom";
import { useGalaxySimulation } from "../hooks/useGalaxySimulation";
import { useOverlayEscape } from "../hooks/useOverlayEscape";
import {
  GraphCanvasContext,
  GraphToolbarActionsContext,
  useGraphCanvas,
  type GraphGroupRect,
  type GraphGroupsHandle,
  type GraphSetViewportOptions,
  type GraphViewport,
  type GraphViewportCause,
  type GraphViewportHandle,
  type GraphViewportSnapshot,
} from "./GraphCanvasContext";
import GraphNode from "./GraphNode";
import { GraphEdgeShape } from "./GraphEdgeShape";
import { GraphToolbar, type GraphToolbarPosition } from "./GraphToolbar";
import { GraphCollapseControl, collapseControlCorridor, pointInCollapseControlCorridor } from "./GraphCollapseControl";
import { computeTooltipPosition, type TooltipPosition, type TooltipRect } from "./tooltipPlacement";
import { Popover } from "./Popover";
import { StatusBadge } from "./Badge";
import { LayeredGraphContext, useLayeredGraph, type LayeredGraphState, type UseLayeredGraphOptions } from "../hooks/useLayeredGraph";
import { isLinkVisible } from "../utils/layered/filters";
import { arrowHeadPoints, linkPredicateLabel } from "../utils/layered/labels";
import { edgeLabelPriority, placeEdgeLabels, defaultPillSize, type LabelBox, type PlacedEdgeLabel } from "../utils/layered/edgeLabels";
import type { BuildLayeredIndexOptions, IndexedLink, IndexedNode, LayeredIndex } from "../utils/layered/types";
import type { LinkEmphasis, NodeEmphasis } from "../utils/layered/emphasis";
import { curveEndBoxes, laneBundleCurve, laneBundler, laneNavIndex, laneNavMove, laneNavTarget, layoutLanes, laneLinkCurve, retraceLaneGutters, routeLaneGutters, type LaneGutterTrack, laneTagRoom, laneTitleBox, placeLaneTags, retraceLabels, type LaneLayout, type LaneLayoutOptions, type LaneLinkCurve, type LaneNodeLabels, type LaneTagCandidate } from "../utils/laneLayout";
import { containsAcrossPortals } from "../hooks/useDropdownPortal";
import { OVERLAY_ROOT_ATTR } from "../hooks/useOverlayPortal";
import "./Tooltip.css";
import "./GraphCanvas.css";
import "../styles/utilities.css";
import "./GraphEdge.css";

export type {
  GraphCanvasContextValue,
  GraphGroupRect,
  GraphGroupsHandle,
  GraphSetViewportOptions,
  GraphViewport,
  GraphViewportCause,
  GraphViewportHandle,
  GraphViewportSnapshot,
} from "./GraphCanvasContext";
export { useGraphCanvas } from "./GraphCanvasContext";

// ─── Constants ────────────────────────────────────────────────────────────────

/** Default nodeTooltip/edgeTooltip hover show delay in milliseconds (see GraphCanvasProps.tooltipDelay).
 *  Matches the Tooltip component's own default `delay`. */
const DEFAULT_TOOLTIP_DELAY_MS = 200;

/**
 * How long the layout must stay busy before the built-in "Laying out…" chip shows, so a fast
 * layout never flickers it. Applied as the chip's CSS animation-delay rather than a JS timer: a
 * synchronous layout blocks the main thread, so a timer could not fire until the layout was
 * already done, but a compositor-driven opacity animation still runs.
 */
const LAYOUT_INDICATOR_DELAY_MS = 150;

/** What GraphCanvas's layout is doing. See GraphCanvasProps.onLayoutStateChange. */
export type GraphLayoutState = "idle" | "computing" | "simulating";

/** Layouts whose positions come from an engine run (everything but "manual"). */
const isEngineLayout = (layout: GraphCanvasProps["layout"]): boolean =>
  layout === "force" ||
  layout === "organic" ||
  layout === "orthogonal" ||
  layout === "galaxy" ||
  layout === "force-clustered" ||
  layout === "radial-tree" ||
  layout === "compound";

/** An element a key is typed into (#768). */
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * A key pressed on an editable element belongs to that element: the arrows, `+`, `-`, `=` and `_` move its
 * caret, type its text and drive its IME, so the canvas does not pan or zoom for them. (A key pressed inside
 * a popover is told apart by the popover layer's own handler, which also sees what a popover portals out.)
 */
const isEditableTarget = (target: EventTarget | null): boolean =>
  typeof (target as Element | null)?.closest === "function" && (target as Element).closest(EDITABLE_SELECTOR) !== null;

/** Sanitize an ID for use as an HTML id attribute. Replaces invalid characters with underscores. */
const sanitizeId = (id: string): string =>
  id.replace(/[^\w:.-]/g, "_");

/** Generate deterministic tooltip ID for a node. */
const nodeTooltipId = (nodeId: string): string => `tooltip-node-${sanitizeId(nodeId)}`;

/** Generate deterministic tooltip ID for an edge. */
const edgeTooltipId = (edgeId: string): string => `tooltip-edge-${sanitizeId(edgeId)}`;

// ─── Public data types ────────────────────────────────────────────────────────

export interface GraphNodeData {
  id: string;
  label: string;
  kind?: string;
  domainColor?: string;
  /** Explicit position. When omitted with layout="force", the engine places the node. */
  x?: number;
  y?: number;
  /**
   * layout="compound" only: the id of the node that contains this one. A node with children is a
   * group, drawn as a rectangle (see `GraphGroupRect`) sized to fit them; nesting can go any depth.
   * A group listed in `collapsedNodeIds` is drawn as an ordinary node instead and hides its
   * descendants. An unknown id, or one that would make a cycle, puts the node at the top level.
   * Ignored by every other layout.
   */
  parentId?: string;
  /**
   * layout="galaxy" only (ignored by every other layout): the node's size weight, e.g. a budget
   * figure or headcount. Galaxy draws each node as a round body whose AREA is proportional to its
   * weight, and orbits each parent's children heaviest-first. A node without a weight weighs the
   * sum of its structural children; when no node has one, every node weighs its subtree leaf
   * count. Not related to `GraphEdge.weight`, which is an edge's stroke width.
   */
  weight?: number;
  /**
   * Free-form data about the node. GraphCanvas ignores it; the layered views read one attribute
   * as each node's layer (`layerBy`) and `description` as inspector text.
   */
  attributes?: Readonly<Record<string, GraphAttributeValue | readonly GraphAttributeValue[]>>;
}

/** A node or edge attribute value; arrays hold multi-valued attributes. */
export type GraphAttributeValue = string | number | boolean | null;

/** A node as `layoutEngine` receives it: the caller's `GraphNodeData` plus the canvas's placement fields. */
export type GraphEngineNode = GraphNodeData & LayoutNode;

/** An edge as `layoutEngine` receives it: the caller's `GraphEdge` plus the engine's `source`, `target` and classification. */
export type GraphEngineEdge = GraphEdge & OrthogonalLayoutEdge;

export interface GraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  variant?: "default" | "hot" | "irrelevant";
  /** 0-100. Maps to a 1-8px stroke width via a square-root curve. Unset renders the current variant default. */
  weight?: number;
  /** 0-1. Applied to the line and arrow marker independently of the label background. Default 1. */
  opacity?: number;
  /** A single number (equal dash/gap) or a [dash, gap] tuple. Overrides variant-based dashing. */
  strokeDash?: number | [number, number];
  /** Pins the source endpoint to a side of the node instead of facing the target's center. Default 'auto'. */
  sourceAnchor?: EdgeAnchor;
  /** Pins the target endpoint to a side of the node instead of facing the source's center. Default 'auto'. */
  targetAnchor?: EdgeAnchor;
  /** Overrides the default curve strength (0.22, used for both auto/auto and anchored endpoints). */
  curvature?: number;
  /** Free-form data about the edge. GraphCanvas ignores it; the layered views can read a link category from it (`linkCategoryBy`). */
  attributes?: Readonly<Record<string, GraphAttributeValue | readonly GraphAttributeValue[]>>;
}

/** Props that a custom node component receives from renderNode. */
export interface BaseGraphNodeComponentProps {
  id: string;
  label: string;
  selected?: boolean;
  onSelect?: (id: string) => void;
  /** Called when the node is clicked with a nodePopover configured. */
  onPopoverOpen?: (triggeringElement: HTMLElement) => void;
}

/**
 * Hierarchy info passed as renderNode's third argument, derived from structural edges (see
 * GraphCanvas's isStructuralEdge). Lets a custom node renderer show a collapse/expand affordance
 * without recomputing the hierarchy itself. Only meaningful when the caller also passes
 * onToggleCollapse — without it there's nothing to toggle, so onToggleCollapse is undefined.
 */
export interface GraphNodeHierarchyMeta {
  /** Whether this node has at least one structural child. */
  hasChildren: boolean;
  /** Whether this node is currently in collapsedNodeIds. */
  collapsed: boolean;
  /** Total structural descendants currently hidden because this node is collapsed. 0 when expanded. */
  hiddenDescendantCount: number;
  /** Toggles this node's collapsed state. Undefined if the caller didn't pass onToggleCollapse. */
  onToggleCollapse?: () => void;
}

// ─── Internal edge component ──────────────────────────────────────────────────

/** Height of an open group's label strip; matches compoundLayout's default headerHeight. */
const GROUP_HEADER_H = 28;
/** The width an open group's label strip needs: the uppercase 11px mono label, its padding, and
 *  the collapse button when there is one. An estimate; the strip clips nothing if it is a little off. */
const groupLabelWidth = (label: string, withToggle: boolean): number =>
  Math.ceil(label.length * 8.5) + 24 + (withToggle ? 32 : 0);
const NO_GROUPS: ReadonlyMap<string, GraphGroupRect> = new Map();
const DEFAULT_NODE_W = 138;
const DEFAULT_NODE_H = 30;
// Wide by default — a caller with a graph that spans thousands of px should be able to zoom out
// far enough to see it all in frame. Narrower limits are still useful (e.g. a small fixed-size
// diagram where zooming out past the content is pointless), so both are also exposed as props.
const DEFAULT_MIN_ZOOM = 0.05;
const DEFAULT_MAX_ZOOM = 8;
// Screen-space pixels of pointer movement before a node pointerdown is treated as a drag rather
// than a click — below this, it's just an imprecise click and should still fire onSelect.
const DRAG_THRESHOLD = 3;

export type EdgeGeometry = {
  path: string;
  mid: { x: number; y: number };
  labelPos: { x: number; y: number };
  /** True when GraphCanvas does not draw this edge's label right now: it has no spot clear of the
   *  nodes and the other labels (shown again when the edge or an endpoint is hovered or selected),
   *  or a node drag is moving its route (placed again when the drag ends). */
  labelHidden?: boolean;
  angle: number;
  selected: boolean;
  hovered: boolean;
};

// Safe wrapper to catch errors from consumer-provided callbacks during render phase
/**
 * Reorders each labelled route's `labelAnchors` so the first is the best: clear of every node by
 * the label margin and of the labels already placed (two labels on parallel tracks stagger along
 * the run instead of printing over each other); failing that, clear of the nodes at least.
 */
function chooseLabelAnchors(
  items: ReadonlyArray<{ edge: GraphEdge; route: RoutedEdge }>,
  nodeBoxes: ReadonlyArray<{ x: number; y: number; w: number; h: number }>,
  labelMaxWidth?: number,
): void {
  const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const { edge, route: r } of items) {
    if (!edge.label || !r.labelAnchors?.length) continue;
    const size = edgeLabelSize(edge.label, labelMaxWidth);
    const apart = (p: { x: number; y: number }, o: { x: number; y: number; w: number; h: number }, margin: number) =>
      Math.abs(p.x - o.x) >= (size.width + o.w) / 2 + margin || Math.abs(p.y - o.y) >= (size.height + o.h) / 2 + margin;
    const clearOfNodes = (p: { x: number; y: number }) => nodeBoxes.every((o) => apart(p, o, EDGE_LABEL_MARGIN));
    const clear = (p: { x: number; y: number }) => clearOfNodes(p) && placedLabels.every((o) => apart(p, o, 2));
    const pick = r.labelAnchors.find(clear) ?? r.labelAnchors.find(clearOfNodes) ?? r.labelAnchors[0];
    r.labelAnchors = [pick, ...r.labelAnchors.filter((a) => a !== pick)];
    placedLabels.push({ x: pick.x, y: pick.y, w: size.width, h: size.height });
  }
}

function safeRenderEdgeCallback(
  renderEdge: (edge: GraphEdge, geometry: EdgeGeometry) => React.ReactNode,
  edge: GraphEdge,
  geometry: EdgeGeometry,
): React.ReactNode {
  try {
    return renderEdge(edge, geometry);
  } catch (error) {
    console.error("Error in renderEdge callback:", error);
    return null;
  }
}

function safeRenderNodeCallback(
  renderNode: (
    node: GraphNodeData,
    selected: boolean,
    hierarchy?: GraphNodeHierarchyMeta,
    props?: {
      nodeId: string;
      tooltipId?: string;
      onSelect?: (id: string) => void;
      onPopoverOpen?: (triggeringElement: HTMLElement) => void;
    },
  ) => React.ReactNode,
  node: GraphNodeData,
  selected: boolean,
  hierarchy?: GraphNodeHierarchyMeta,
  props?: {
    nodeId: string;
    tooltipId?: string;
    onSelect?: (id: string) => void;
    onPopoverOpen?: (triggeringElement: HTMLElement) => void;
  },
): React.ReactNode {
  try {
    return renderNode(node, selected, hierarchy, props);
  } catch (error) {
    console.error("Error in renderNode callback:", error);
    return null;
  }
}

// layout="galaxy" boundary discs: one per group head (galaxyGroupHeads: a root with several
// children hands each child its own disc). galaxyGroupMap also files such a delegating root under
// its first child's group (needed by the old group separation); for drawing that is wrong — the
// disc stretches from the child out to the root and covers half the galaxy — so the delegating
// root belongs to no disc.
function galaxyDiscGroups(
  roots: readonly string[],
  childrenOf: ReadonlyMap<string, string[]>,
): Map<string, string> {
  const { groupHeads, leafToGroup } = galaxyGroupMap(roots, childrenOf);
  const heads = new Set(groupHeads);
  for (const root of roots) if (!heads.has(root)) leafToGroup.delete(root);
  return leafToGroup;
}

function safeIsStructuralEdge(
  isStructuralEdge: ((edge: GraphEdge) => boolean) | undefined,
  edge: GraphEdge,
): boolean {
  if (!isStructuralEdge) return true;
  try {
    return isStructuralEdge(edge);
  } catch (error) {
    console.error("Error in isStructuralEdge callback:", error);
    return true;
  }
}

function safeIsPageNode(
  isPageNode: ((node: GraphNodeData) => boolean) | undefined,
  node: GraphNodeData,
): boolean {
  if (!isPageNode) return true;
  try {
    return isPageNode(node);
  } catch (error) {
    console.error("Error in isPageNode callback:", error);
    return true;
  }
}

type InternalEdgeProps = GraphEdge & {
  /** edgeLabelMaxWidth: the label wraps to this outer width. */
  labelMaxWidth?: number;
  /** Endpoint node labels for the accessible name; each falls back to its id. */
  sourceLabel?: string;
  targetLabel?: string;
  selected?: boolean;
  hovered?: boolean;
  onSelect?: (id: string) => void;
  onHoverStart?: (id: string) => void;
  onHoverEnd?: (id: string) => void;
  renderEdge?: (edge: GraphEdge, geometry: EdgeGeometry) => React.ReactNode;
  onPopoverOpen?: (id: string, triggeringElement: SVGElement) => void;
  hasPopover?: boolean;
  popoverOpen?: boolean;
  popoverPanelId?: string;
  tooltipId?: string;
  preRoutedEdge?: RoutedEdge;
  /** This edge's route and where GraphCanvas's joint placement put its label
   *  (placeEdgeLabelsJointly), when it placed one. */
  placedLabel?: PlacedEdgeLabelGeometry;
  /** Why the label is not drawn right now (it stays in the DOM, hidden, marked with
   *  data-label-state): no clear spot and not in focus, or its route is moving in a drag. */
  labelHidden?: EdgeLabelHiddenState;
};

// Margin (px, in graph space) kept clear around an edge label when steering it away from nodes.
const EDGE_LABEL_MARGIN = 6;

/** What an edge needs to draw its path: the inputs GraphEdgeInternal routes from. */
interface EdgeRouteInput {
  sourceId: string;
  targetId: string;
  sourceAnchor?: EdgeAnchor;
  targetAnchor?: EdgeAnchor;
  curvature?: number;
  preRoutedEdge?: RoutedEdge;
}

/** The drawn path of one edge: the pre-routed route or a bezier. Shared by
 *  GraphEdgeInternal (to draw it) and the joint label placement (to put labels on it). */
function edgeRouteGeometry(
  e: EdgeRouteInput,
  getNodeRect: (id: string) => EdgeEndpointRect | null,
): (ReturnType<typeof computeEdgePath> & { isPolyline?: boolean }) | RoutedEdge | null {
  if (e.preRoutedEdge) return e.preRoutedEdge;
  const src = getNodeRect(e.sourceId);
  const tgt = getNodeRect(e.targetId);
  if (!src || !tgt) return null;
  return computeEdgePath(src, tgt, { sourceAnchor: e.sourceAnchor, targetAnchor: e.targetAnchor, curvature: e.curvature });
}

/** Why GraphCanvas does not draw a label: "no-room", it has no spot clear of the nodes and the
 *  other labels and nothing focuses it; "drag", a node drag is moving its route. */
type EdgeLabelHiddenState = "no-room" | "drag";

/** An edge's route and its placed label, as GraphCanvas's joint placement hands it to GraphEdgeInternal. */
interface PlacedEdgeLabelGeometry {
  route: NonNullable<ReturnType<typeof edgeRouteGeometry>>;
  labelPos: Point;
  label?: string;
  /** Set when the label is not drawn at rest: no clear spot ("no-room"), or its route moved
   *  mid-drag ("drag"). */
  state?: EdgeLabelHiddenState;
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y);
}

/** Whether an edge's label shows only while the edge or an endpoint is in focus. The caller's
 *  `labelOnlyInFocus` predicate decides (a page -> view fan edge, a route drawn with all the others:
 *  a label on every one collides with the next edge's and with the boxes it passes; an edge revealed
 *  by hovering an endpoint is in focus and keeps its label, as does any edge that is hovered or
 *  selected). Galaxy: a structural edge is an orbit link — the geometry already says "contains" —
 *  and labels on every orbit link buried the bodies (the original charts draw none). */
function labelHiddenOutOfFocus(
  layout: string | undefined,
  structural: boolean,
  edge: GraphEdge,
  predicate: ((edge: GraphEdge) => boolean) | undefined,
): boolean {
  if (layout === "galaxy" && structural) return true;
  if (!predicate) return false;
  try {
    return predicate(edge);
  } catch (error) {
    console.error("Error in labelOnlyInFocus callback:", error);
    return false;
  }
}

/** Layout hints for a labelled edge under layout="organic": the label's footprint padded by the
 *  clear margin on every side, where the bowed edge carries it (bezierPath bows the midpoint by
 *  min(80, 0.22 x length) / 2 to the left of source->target; the preferred length stands in for
 *  the final one), and a preferred center-to-center length that leaves room for the label between
 *  the two cards, averaged over edge directions (beside a horizontal edge the label's width and the
 *  cards' widths count; beside a vertical one, the heights). */
function organicLabelHints(
  label: string,
  source: { width: number; height: number } | undefined,
  target: { width: number; height: number } | undefined,
  labelMaxWidth?: number,
): { length: number; label: { width: number; height: number; offset: number } } {
  const { width, height } = edgeLabelSize(label, labelMaxWidth);
  const sw = source?.width ?? DEFAULT_NODE_W, sh = source?.height ?? DEFAULT_NODE_H;
  const tw = target?.width ?? DEFAULT_NODE_W, th = target?.height ?? DEFAULT_NODE_H;
  const horizontal = (sw + tw) / 2 + width;
  const vertical = (sh + th) / 2 + height;
  const k = 2 / Math.PI;
  const length = k * horizontal + (1 - k) * vertical + 2 * EDGE_LABEL_MARGIN;
  return {
    length,
    label: {
      width: width + 2 * EDGE_LABEL_MARGIN,
      height: height + 2 * EDGE_LABEL_MARGIN,
      offset: Math.min(80, length * DEFAULT_QUADRATIC_CURVATURE) / 2,
    },
  };
}

function GraphEdgeInternal({
  id,
  sourceId,
  targetId,
  sourceLabel,
  targetLabel,
  label,
  labelMaxWidth,
  variant = "default",
  weight,
  opacity,
  strokeDash,
  sourceAnchor,
  targetAnchor,
  curvature,
  selected,
  hovered,
  onSelect,
  onHoverStart,
  onHoverEnd,
  renderEdge,
  onPopoverOpen,
  hasPopover,
  popoverOpen,
  popoverPanelId,
  tooltipId,
  preRoutedEdge,
  placedLabel,
  labelHidden,
}: InternalEdgeProps) {
  const { getNodeRect, nodeRects } = useGraphCanvas();

  const result = useMemo(() => {
    // GraphCanvas places every drawn label at once (placeEdgeLabelsJointly), so labels clear each
    // other as well as the nodes; the single-edge choice below is the fallback for an edge it did
    // not place.
    if (label && placedLabel) return { ...placedLabel.route, labelPos: placedLabel.labelPos };
    // If this is a pre-routed navigation edge from batch routing, use that directly
    if (preRoutedEdge) {
      let labelPos = preRoutedEdge.mid;
      if (label) {
        // The route's own anchors first (orthogonal: straight-segment midpoints, longest first),
        // taking the first that clears every node by the label margin; else the generic sampler.
        const size = edgeLabelSize(label, labelMaxWidth);
        const halfW = size.width / 2 + EDGE_LABEL_MARGIN, halfH = size.height / 2 + EDGE_LABEL_MARGIN;
        const clearAnchor = (preRoutedEdge.labelAnchors ?? []).find((p) =>
          nodeRects.every((o) => Math.abs(p.x - o.x) >= halfW + o.width / 2 || Math.abs(p.y - o.y) >= halfH + o.height / 2),
        );
        labelPos = clearAnchor ?? findClearLabelPosition(preRoutedEdge.labelPath ?? preRoutedEdge.points, size, nodeRects, EDGE_LABEL_MARGIN, preRoutedEdge.isPolyline);
      }
      return { ...preRoutedEdge, labelPos };
    }

    const src = getNodeRect(sourceId);
    const tgt = getNodeRect(targetId);
    if (!src || !tgt) return null;

    const path = computeEdgePath(src, tgt, {
      sourceAnchor,
      targetAnchor,
      curvature,
    });

    const labelPos = label
      ? findClearLabelPosition(
          path.points,
          edgeLabelSize(label, labelMaxWidth),
          nodeRects,
          EDGE_LABEL_MARGIN,
          (path as any).isPolyline,
        )
      : path.mid;
    return { ...path, labelPos };
  }, [
    preRoutedEdge,
    label,
    labelMaxWidth,
    placedLabel,
    nodeRects,
    getNodeRect,
    sourceId,
    targetId,
    sourceAnchor,
    targetAnchor,
    curvature,
  ]);

  if (!result) return null;

  const classNames = [
    "graph-edge",
    variant !== "default" && `graph-edge--${variant}`,
    selected && "selected",
  ]
    .filter(Boolean)
    .join(" ");
  const interactive = !!onSelect || !!hasPopover || !!tooltipId;

  const edgeData: GraphEdge = {
    id,
    sourceId,
    targetId,
    label,
    variant,
    weight,
    opacity,
    strokeDash,
    sourceAnchor,
    targetAnchor,
    curvature,
  };

  const handleClick = interactive
    ? (e: React.MouseEvent) => {
        e.stopPropagation();
        if (hasPopover && onPopoverOpen) {
          onPopoverOpen(id, e.currentTarget as SVGElement);
        }
        if (onSelect) {
          onSelect(id);
        }
      }
    : undefined;

  return (
    <g
      className={classNames}
      role={interactive ? "button" : "presentation"}
      aria-hidden={interactive ? undefined : true}
      aria-pressed={interactive ? !!selected : undefined}
      aria-haspopup={hasPopover ? "dialog" : undefined}
      {...(hasPopover && { 'aria-expanded': !!popoverOpen })}
      {...(hasPopover && popoverPanelId && { 'aria-controls': popoverPanelId })}
      {...(interactive && tooltipId && { 'aria-describedby': tooltipId })}
      // SVG <text> inside GraphEdgeShape isn't reliably surfaced as this element's accessible name
      // by assistive tech, and a label-less edge has nothing at all — without this a screen reader
      // announces a bare "button".
      aria-label={
        interactive
          ? edgeAccessibleName(label, sourceLabel || sourceId, targetLabel || targetId)
          : undefined
      }
      tabIndex={interactive ? 0 : undefined}
      onClick={handleClick}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (hasPopover && onPopoverOpen) {
                  onPopoverOpen(id, e.currentTarget as SVGElement);
                }
                if (onSelect) {
                  onSelect(id);
                }
              }
            }
          : undefined
      }
      onPointerEnter={onHoverStart ? () => onHoverStart(id) : undefined}
      onPointerLeave={onHoverEnd ? () => onHoverEnd(id) : undefined}
      data-testid={`graph-edge-${id}`}
      data-edge-id={id}
    >
      {renderEdge ? (
        <>
          {safeRenderEdgeCallback(renderEdge, edgeData, {
            path: result.d,
            mid: result.mid,
            labelPos: result.labelPos,
            ...(labelHidden && { labelHidden: true }),
            angle: result.angle,
            selected: !!selected,
            hovered: !!hovered,
          })}
          {/* Always render hit target for interactivity, even with custom renderEdge */}
          <path
            className="graph-edge__hit"
            d={result.d}
            onClick={handleClick}
          />
        </>
      ) : (
        <GraphEdgeShape
          id={id}
          d={result.d}
          mid={result.labelPos}
          label={label}
          labelMaxWidth={labelMaxWidth}
          labelHidden={labelHidden}
          variant={variant}
          weight={weight}
          opacity={opacity}
          strokeDash={strokeDash}
          bandHead={(result as { bandHead?: Point[] }).bandHead}
          onSelect={onSelect}
        />
      )}
    </g>
  );
}

// ─── layout="layer-lanes" helpers ─────────────────────────────────────────────

// Stable empty defaults for `nodes` / `edges`, so an omitted prop doesn't re-run every memo.
const NO_NODES: GraphNodeData[] = [];
const NO_EDGES: GraphEdge[] = [];
// Inputs for the internal useLayeredGraph when GraphCanvas isn't drawing lanes from its own data:
// stable constants, so the idle hook builds one empty index and never recomputes.
const NO_LAYERED_GRAPH: UseLayeredGraphOptions = { nodes: [], edges: [], layering: { layerBy: "" }, layout: false };
const DEFAULT_LANE_LAYERING: BuildLayeredIndexOptions = { layerBy: "kind", missingValue: "layer" };

/** A lane link as drawn: the bundled link, its framework emphasis and its curve. */
interface LaneLinkItem {
  link: IndexedLink;
  em: LinkEmphasis;
  curve: LaneLinkCurve;
  /** Drawn on a shared trunk (intraLinks 'bundled'). */
  bundled?: boolean;
}

interface LaneNodeProps {
  id: string;
  label: string;
  /** Accessible name. */
  ariaLabel: string;
  /** Hover title: the full, untruncated label. */
  fullLabel: string;
  /** Layer color (any CSS color). */
  color: string;
  tint: "selected" | "followed" | "reached" | "none";
  selected: boolean;
  /** nodeLabels 'reached': a compact chip without its label (a name tag is drawn beside it). */
  compact?: boolean;
  /** Reports keyboard focus (the node's id) and blur (null). */
  onFocusChange?: (id: string | null) => void;
  /** Roving focus: false takes the node out of the Tab order (arrow keys reach it). Default true. */
  tabStop?: boolean;
  /** Arrow keys, Home and End; returns true when it handled the key. */
  onNavigate?: (id: string, key: string) => boolean;
  /** Id of the keyboard hint, added to aria-describedby. */
  hintId?: string;
  onSelect?: (id: string) => void;
  onPopoverOpen?: (triggeringElement: HTMLElement) => void;
  popoverOpen?: boolean;
  popoverPanelId?: string;
  tooltipId?: string;
}

/** Tag candidates for lane nodes: the selection first, then by hop; `pinned` ones are forced. */
function laneTagCandidates(
  index: LayeredIndex,
  emphasis: (n: IndexedNode) => NodeEmphasis,
  lanes: LaneLayout,
  rectOf: (id: string) => LabelBox | null,
  ids: readonly string[],
  pinned: boolean,
): LaneTagCandidate[] {
  const bandOf = new Map(lanes.bands.map((b) => [b.layerId, b]));
  const out: LaneTagCandidate[] = [];
  for (const id of ids) {
    const ln = index.nodeById.get(id);
    const box = rectOf(id);
    if (!ln || !box) continue;
    const em = emphasis(ln);
    const forced = pinned || em.selected;
    out.push({ id, text: ln.displayLabel, box, priority: forced ? 0 : 1 + (em.hop ?? 0), forced, within: bandOf.get(ln.layerId) });
  }
  return out;
}

/** A placed lane name tag, with its tint and layer color. */
type LaneTag = PlacedEdgeLabel & { tint: "selected" | "followed" | "none"; color: string };

function decorateLaneTags(index: LayeredIndex, emphasis: (n: IndexedNode) => NodeEmphasis, tags: PlacedEdgeLabel[]): LaneTag[] {
  return tags.map((t) => {
    const ln = index.nodeById.get(t.id)!;
    const em = emphasis(ln);
    return {
      ...t,
      tint: em.selected ? "selected" : em.followed ? "followed" : "none",
      color: index.layerById.get(ln.layerId)?.color ?? "rgb(var(--canvas-fg-3))",
    };
  });
}

/** The first px of every undimmed link at the given nodes, as obstacles for their name tags. */
function laneLinkEnds(items: readonly LaneLinkItem[], ids: readonly string[]): LabelBox[] {
  const at = new Set(ids);
  const out: LabelBox[] = [];
  for (const { link, curve, em } of items) {
    // A faded link (off the reach) may pass under a tag; covering it costs little.
    if (em.opacity < 0.5) continue;
    if (at.has(link.sourceId)) out.push(...curveEndBoxes(curve, 0));
    if (at.has(link.targetId)) out.push(...curveEndBoxes(curve, 1));
  }
  return out;
}

/** layout="layer-lanes" default node: a monospace box with its layer's color bar. */
function LaneNode({ id, label, ariaLabel, fullLabel, color, tint, selected, compact, onFocusChange, tabStop = true, onNavigate, hintId, onSelect, onPopoverOpen, popoverOpen, popoverPanelId, tooltipId }: LaneNodeProps) {
  const activate = (el: HTMLElement) => {
    try { onSelect?.(id); } catch (err) { console.error("onSelect failed:", err); }
    try { onPopoverOpen?.(el); } catch (err) { console.error("onPopoverOpen failed:", err); }
  };
  const interactive = !!onSelect || !!onPopoverOpen;
  return (
    <div
      className={["graph-lane-node", compact && "graph-lane-node--compact", tint !== "none" && `graph-lane-node--${tint}`].filter(Boolean).join(" ")}
      style={{ "--graph-lane-color": color } as React.CSSProperties}
      data-no-drag
      title={fullLabel}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? (tabStop ? 0 : -1) : undefined}
      aria-label={ariaLabel}
      aria-pressed={onSelect ? selected : undefined}
      aria-haspopup={onPopoverOpen ? "dialog" : undefined}
      {...(onPopoverOpen && { "aria-expanded": !!popoverOpen })}
      {...(onPopoverOpen && popoverPanelId && { "aria-controls": popoverPanelId })}
      {...((tooltipId || hintId) && { "aria-describedby": [tooltipId, hintId].filter(Boolean).join(" ") })}
      onClick={(e) => {
        e.stopPropagation();
        activate(e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          activate(e.currentTarget);
        } else if (!e.altKey && !e.ctrlKey && !e.metaKey && onNavigate?.(id, e.key)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onFocus={onFocusChange && ((e) => e.target === e.currentTarget && onFocusChange(id))}
      onBlur={onFocusChange && ((e) => e.target === e.currentTarget && onFocusChange(null))}
    >
      {!compact && <span className="graph-lane-node__label">{label}</span>}
    </div>
  );
}

// ─── Hover tooltip overlay ────────────────────────────────────────────────────

/** Gap between a hover tooltip card and the box it explains, in px (Tooltip's default offset). */
const GRAPH_TOOLTIP_OFFSET = 6;
/** Minimum gap between a hover tooltip card and the edge of the visible canvas, in px. */
const GRAPH_TOOLTIP_MARGIN = 4;

/** The drawn label box for an edge: the default edge's label background, or a layer-lanes pill. */
const edgeLabelSelector = (edgeId: string): string => {
  const id = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(edgeId) : edgeId.replace(/["\\]/g, "\\$&");
  return `[data-edge-id="${id}"] .graph-edge__label-bg, .graph-lane-pill[data-link-id="${id}"] .graph-lane-pill__bg`;
};

interface GraphTooltipOverlayProps {
  tooltipId: string;
  content: React.ReactNode;
  /** Set for an edge tooltip: anchors to that edge's drawn label when it has one. */
  edgeId?: string;
  /** Fallback anchor box, in canvas-local px (the node box, or the edge midpoint as a point). */
  anchor: TooltipRect;
}

/**
 * The nodeTooltip/edgeTooltip hover card. Positioned beside its anchor with computeTooltipPosition
 * (above, else below, right, left; clamped to the visible canvas). An edge's anchor is its label's
 * box as actually drawn, measured from the DOM so it matches whatever label placement chose. Runs
 * every render (GraphCanvas re-renders on pan/zoom/drag), before paint, so it follows the graph.
 * Measures through its own layer element rather than GraphCanvas's containerRef: GraphCanvas's
 * root ref callback is re-attached on every commit, after this child's layout effect has run.
 */
function GraphTooltipOverlay({ tooltipId, content, edgeId, anchor }: GraphTooltipOverlayProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<TooltipPosition | null>(null);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    const card = cardRef.current;
    if (!layer || !card) return;

    // Screen px -> the layer's own px (it fills the canvas's padding box), dividing out any CSS
    // scale a host ancestor applies.
    const lr = layer.getBoundingClientRect();
    const sx = layer.offsetWidth > 0 ? lr.width / layer.offsetWidth : 1;
    const sy = layer.offsetHeight > 0 ? lr.height / layer.offsetHeight : 1;
    const toLocalX = (x: number) => (x - lr.left) / sx;
    const toLocalY = (y: number) => (y - lr.top) / sy;

    let box = anchor;
    const canvas = layer.closest(".graph-canvas");
    if (edgeId && canvas) {
      const label = canvas.querySelector(edgeLabelSelector(edgeId));
      if (label) {
        const r = label.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          box = { left: toLocalX(r.left), right: toLocalX(r.right), top: toLocalY(r.top), bottom: toLocalY(r.bottom) };
        }
      }
    }

    // The visible part of the canvas: its own box, cut to the browser viewport.
    const visible: TooltipRect = {
      left: Math.max(0, toLocalX(0)),
      top: Math.max(0, toLocalY(0)),
      right: Math.min(layer.offsetWidth, toLocalX(window.innerWidth)),
      bottom: Math.min(layer.offsetHeight, toLocalY(window.innerHeight)),
    };
    // Once the anchor is panned out of view, the card goes with it (clipped like any other canvas
    // content) instead of being clamped in, explaining something that can't be seen.
    const anchorVisible =
      box.right >= visible.left && box.left <= visible.right && box.bottom >= visible.top && box.top <= visible.bottom;
    const bounds: TooltipRect = anchorVisible
      ? visible
      : { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

    // Unrounded size (offsetWidth/offsetHeight round), in local px.
    const cardRect = card.getBoundingClientRect();
    const next = computeTooltipPosition({
      anchor: box,
      card: { width: cardRect.width / sx, height: cardRect.height / sy },
      bounds,
      placement: "top",
      offset: GRAPH_TOOLTIP_OFFSET,
      margin: GRAPH_TOOLTIP_MARGIN,
    });
    setPos((prev) =>
      prev && prev.left === next.left && prev.top === next.top && prev.placement === next.placement ? prev : next,
    );
  });

  return (
    <div ref={layerRef} className="graph-tooltip-layer">
      <div
        ref={cardRef}
        role="tooltip"
        id={tooltipId}
        className={["tooltip", "graph-tooltip", pos && `graph-tooltip--${pos.placement}`].filter(Boolean).join(" ")}
        data-placement={pos?.placement}
        style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? undefined : "hidden" }}
      >
        {content}
      </div>
    </div>
  );
}

// ─── GraphCanvas ──────────────────────────────────────────────────────────────

export interface GraphCanvasProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onSelect"
> {
  /**
   * The nodes to draw. Required for every layout except `layout="layer-lanes"` with a
   * `layeredGraph` prop or an enclosing `LayeredGraphContext`, which supply the drawn graph.
   */
  nodes?: GraphNodeData[];
  /**
   * The edges to draw. Optional in the same cases as `nodes`; there, each drawn link copies its
   * first source edge's fields from here when given (for `edgeTooltip`, `renderEdge`).
   */
  edges?: GraphEdge[];
  selectedNodeId?: string;
  onNodeSelect?: (nodeId: string) => void;
  /** Called with a node's id on pointer-enter and undefined on pointer-leave (or when hover
   *  moves off without landing on another node). Mirrors the hoveredNodeId state GraphCanvas
   *  already tracks internally for relational-edge visibility (see isStructuralEdge) — this
   *  just exposes it. A custom renderNode's own hover handling (if any) keeps working
   *  unchanged, since this fires from the node's own <g> wrapper, one level above renderNode's
   *  content. */
  onNodeHover?: (nodeId: string | undefined) => void;
  /**
   * Renders content in a positioned overlay near a hovered node — shown while the node is
   * hovered (see onNodeHover/hoveredNodeId) and hidden on hover-end. Independent of renderNode:
   * works with the default GraphNode and with a custom renderNode that has no hover handling of
   * its own. Positioned via the same world-to-screen conversion the graph's own pan/zoom
   * transform uses, so it tracks the node correctly as the canvas is panned or zoomed; panning it
   * outside the canvas hides it the same way any other canvas content does (the container's own
   * overflow: hidden). Internally rendered with the Tooltip component in 'hover' trigger mode or
   * Popover component in 'click' trigger mode (see nodeTooltipTrigger). In controlled (`open`)
   * mode. Only one of nodeTooltip/edgeTooltip renders at a time, tied to current hover or active
   * click state — node takes priority in the (practically unreachable, hover is a single pointer)
   * case both hoveredNodeId and hoveredEdgeId are set at once.
   */
  nodeTooltip?: (node: GraphNodeData) => React.ReactNode;
  /**
   * Specifies whether nodeTooltip should be triggered by hover or click. Default: 'hover'.
   * - 'hover': tooltip triggered on hover. For interactive nodes (with onNodeSelect or nodePopover),
   *   aria-describedby links the trigger to tooltip content.
   * - 'click': interactive popover behavior (role="dialog", supports buttons/links/content interaction)
   * When 'click', the tooltip content is rendered using Popover (same as nodePopover) for full
   * accessibility and interactivity, providing a migration path from Tooltip to Popover without
   * needing to rename the prop. Choose 'click' to support interactive content like buttons or links
   * in your tooltip.
   */
  nodeTooltipTrigger?: 'hover' | 'click';
  /**
   * Same as nodeTooltip, for a hovered or clicked edge instead. A hover tooltip sits beside the
   * edge's drawn label (wherever label placement put it) so it never covers the label it explains,
   * or beside the path midpoint when the edge has no visible label. Like nodeTooltip, it tries
   * above first, then below, then right, then left, taking the first side with room inside the
   * visible canvas, and is clamped into it.
   */
  edgeTooltip?: (edge: GraphEdge) => React.ReactNode;
  /**
   * Specifies whether edgeTooltip should be triggered by hover or click. Default: 'hover'.
   * See nodeTooltipTrigger for behavior details.
   */
  edgeTooltipTrigger?: 'hover' | 'click';
  /**
   * How long, in ms, the pointer must rest on a node or edge before its hover nodeTooltip/
   * edgeTooltip shows. Default 200 (the Tooltip component's own default `delay`). Lengthen it when
   * nodes or edges are also click targets (onNodeSelect/onEdgeSelect), so the tooltip doesn't
   * pop up over what the user is aiming at. Has no effect on 'click'-triggered tooltips.
   */
  tooltipDelay?: number;
  /**
   * Pan (preserving the current zoom level — never re-fits/re-zooms) to keep
   * `selectedNodeId` centered whenever it changes to a resolvable node. Off by
   * default: `selectedNodeId` otherwise only drives highlighting (and, with
   * `isStructuralEdge` set, which non-structural edges reveal) — it has no
   * effect on the viewport at all. Turn this on when selection can originate
   * from OUTSIDE the canvas (a sidebar, a nav tree, a search result) and so
   * may pick something currently off-screen; a plain click on a node already
   * on screen doesn't need it, though the pan still fires and is harmless
   * there too (usually a no-op nudge, since a clicked node was already
   * visible). Skipped before the initial mount center/fit below has run (that
   * effect owns the very first frame) and while pan/zoom is locked, same as
   * every other automatic viewport change GraphCanvas makes.
   */
  centerOnSelect?: boolean;
  /**
   * Render the HTML content for each node. GraphCanvas wraps it in a foreignObject
   * and positions it via an SVG <g> transform. If omitted, the default GraphNode is used.
   * The third argument carries structural-hierarchy info (see GraphNodeHierarchyMeta) — read it
   * to render your own collapse/expand affordance; ignore it if you don't need one.
   * Additional props passed: nodeId (string), tooltipId (optional), onSelect (optional), onPopoverOpen (optional).
   *
   * Tip: memoize with useCallback to avoid unnecessary re-measurements.
   *
   * The node's box is the measured margin box of what this returns. Keep it in flow: CSS such as
   * `position: absolute` on it collapses the measurement to 0x0 and the node falls back to the
   * default box (a development build warns once per node).
   */
  renderNode?: (
    node: GraphNodeData,
    selected: boolean,
    hierarchy?: GraphNodeHierarchyMeta,
    props?: {
      nodeId: string;
      tooltipId?: string;
      onSelect?: (id: string) => void;
      onPopoverOpen?: (triggeringElement: HTMLElement) => void;
    },
  ) => React.ReactNode;
  /**
   * Render custom SVG content for each edge. If omitted, the default GraphEdgeShape is used.
   * Receives the edge data and a geometry object containing the computed path (SVG d string),
   * curve midpoint, collision-cleared label position, tangent angle, and selection/hover state.
   * The geometry info lets you draw decorators, arrow customizations, or other SVG overlays on top
   * of or instead of the default line rendering. The owning <g> element handles hover/select
   * styling and event handlers independently of your content.
   *
   * Tip: memoize with useCallback to avoid unnecessary re-computations.
   */
  renderEdge?: (edge: GraphEdge, geometry: EdgeGeometry) => React.ReactNode;
  /**
   * Renders interactive content in a positioned popover anchored to a clicked/focused node — shown
   * when the node is clicked or when focused and Enter/Space is pressed, and closed on Escape,
   * canvas background click, or click outside the graph container.
   * Independent of renderNode and nodeTooltip: works with the default GraphNode, a custom
   * renderNode, and/or a nodeTooltip on the same node. Unlike nodeTooltip (which uses
   * role="tooltip" and is pointer-events: none), popover content is inside a dialog
   * (role="dialog") that accepts pointer interaction on the panel itself — e.g. a link
   * or button inside the popover can be clicked.
   * Positioned via the same world-to-screen conversion the graph's own pan/zoom transform uses,
   * so it tracks the node correctly as the canvas is panned or zoomed. Only one of
   * nodePopover/edgePopover renders at a time; opening a new one closes any previously open
   * popover.
   */
  nodePopover?: (node: GraphNodeData) => React.ReactNode;
  /**
   * Same as nodePopover, for a clicked/focused edge instead — positioned at the edge path's
   * midpoint.
   */
  edgePopover?: (edge: GraphEdge) => React.ReactNode;
  /** 'manual' relies on explicit x/y per node. 'force' runs a spring layout for nodes without
   *  explicit coordinates. 'organic' is its successor: stress majorization with guaranteed
   *  overlap removal (see utils/organicLayout.ts), deterministic, no overlaps, nodeMargin honored
   *  as a hard minimum gap. 'orthogonal' places nodes on a cell grid (layered from a BFS spanning
   *  tree) and routes every edge as an axis-parallel polyline that never crosses a node or shares
   *  a segment with another edge (see utils/orthogonalLayout.ts); its routes replace the bezier
   *  paths. 'galaxy' arranges nodes as a radial hierarchy of orbits, built from
   *  structural edges (see isStructuralEdge). 'force-clustered' additionally groups nodes into
   *  nested bubbles by graph structure (see clusteredForceLayout in utils/graphLayout) before
   *  running the same spring simulation within each bubble — larger canvas, less-even
   *  distribution, by design. Nodes with x and y are pinned under any of these layouts.
   *  'galaxy', 'force-clustered', and 'radial-tree' all draw boundary circles per top-level group
   *  (see showClusterBoundaries) — one per root subtree for 'galaxy' and 'radial-tree', one per
   *  top-level Louvain cluster for 'force-clustered'. 'radial-tree' arranges each structural tree as a
   *  centered radial hierarchy with descendants on depth rings, and multiple trunks packed without
   *  overlap. 'layer-lanes' draws a layered graph as swimlanes, one lane per layer (see
   *  layering / layeredGraph and laneOptions): nodes packed into rows in the framework's lane
   *  order, links within a layer as arcs, links between layers as curves across the gap, with
   *  the layered framework's emphasis (reach hop ramp, dimming, category dash), arrowheads and
   *  predicate pills. Under it the drawn nodes and links are the layered index's node instances
   *  and bundled links, and selection is the layered state's (see layeredGraph).
   *  'compound' lays out nested nodes (`GraphNodeData.parentId`): a node with children is a group,
   *  drawn as a labelled rectangle sized to fit them, at any depth, with edges routed as
   *  orthogonal polylines that cross a group's border only where an endpoint is inside it (see
   *  utils/compoundLayout.ts). A group in `collapsedNodeIds` is drawn as a single node. Nodes are
   *  not draggable under it. See `showGroups`, `compoundDirection` and `onGroupRects`. */
  layout?: "manual" | "force" | "organic" | "orthogonal" | "galaxy" | "force-clustered" | "radial-tree" | "layer-lanes" | "compound";
  /**
   * layout="layer-lanes" only. Shared layered state from `useLayeredGraph`, so selection,
   * follow, filters and predicate-label mode are shared with other views (AdjacencyMatrix,
   * HivePlot, chrome). Unset: the enclosing `LayeredGraphContext`, else GraphCanvas builds its
   * own from `nodes`, `edges` and `layering`. With shared state, the drawn graph is the state's
   * index, not `nodes`/`edges`; `selectedNodeId` is ignored and a node click calls the state's
   * `select` (clicking the selection again, the background, or Escape clears it).
   */
  layeredGraph?: LayeredGraphState;
  /**
   * layout="layer-lanes" only, standalone (no `layeredGraph` and no `LayeredGraphContext`): the
   * layering of `nodes` (`layerBy`, multi/missing-value policies, layer order, categories).
   * Memoize it. Default `{ layerBy: 'kind', missingValue: 'layer' }`.
   */
  layering?: BuildLayeredIndexOptions;
  /**
   * layout="layer-lanes" only, standalone: options passed to the internal `useLayeredGraph`
   * (`defaultSelectedId`, `follow`, `filters`, `predicateLabels`, `layout`, …). Memoize nested
   * objects.
   */
  layeredGraphOptions?: Omit<UseLayeredGraphOptions, "nodes" | "edges" | "layering">;
  /**
   * layout="layer-lanes" only: `orientation` ('horizontal' default, 'vertical'), `order`
   * (lane order, default 'coupled-x'), `maxRowWidth` (px before a lane wraps, default 1120;
   * a column's height when vertical, default 640), `intraLinks` ('arc' default; 'bundled' runs
   * a row's links along one shared trunk, with the selection's reach and a hovered node's links
   * drawn as arcs; 'none'),
   * `skipLayerRouting` ('direct' default; 'gutter' routes links that skip a lane down a side
   * gutter outside the lanes) and `nodeLabels` ('all' or 'reached'; default from the layered state's `nodeLabels`: 'all' when
   * on). 'reached' draws the default node as a 24px chip and names only the selection, its
   * reach, and the hovered and focused nodes, in tags beside their chips; a custom `renderNode`
   * is unaffected.
   */
  laneOptions?: LaneLayoutOptions;
  /**
   * layout="force" | "organic" | "galaxy". Extra breathing room kept clear around each node's own footprint,
   * on top of what's needed to just avoid overlap — this is what leaves room for an edge to be
   * visible between two connected nodes instead of their boxes settling nearly flush, which with
   * substantial cards (renderNode content) could otherwise read as if edges were missing
   * entirely. Defaults differ by engine: "force" defaults to each node's own rendered width
   * (scales sensibly for both compact chips and larger cards with no configuration — see
   * ForceLayoutOptions.nodeMargin). "galaxy" leaves it unset by default and uses its own gap
   * (0.6 × the median body radius, at least 12 px); a number given here REPLACES that gap, so
   * 0 means systems and bodies touch — see GalaxyLayoutOptions.nodeMargin. "organic" passes it
   * through as OrganicLayoutOptions.minimumNodeDistance, a guaranteed smallest box-to-box gap
   * (default 24 px, not the node's width). Pass a fixed number for any engine to use the same
   * margin for every node.
   */
  nodeMargin?: number;
  /**
   * layout="galaxy" | "force-clustered" | "radial-tree" only, no effect otherwise. Shows a `.graph-cluster-boundary`
   * circle around each top-level group the engine produced — galaxy's independent root subtrees,
   * force-clustered's top-level Louvain clusters, or radial-tree's trunk root points — same visual
   * language either way, so a caller can switch between the engines without the "what groups with
   * what" affordance disappearing. Default true, except layout="galaxy", where it defaults to false
   * (grouping reads from orbits and colour, as in the original galaxy charts; galaxy's discs, when
   * shown, are the smallest circle enclosing each planet's system).
   */
  showClusterBoundaries?: boolean;
  /** layout="compound" only: draw each open group's rectangle and label. Default true. Turn off to
   *  draw the groups yourself from `onGroupRects`. */
  showGroups?: boolean;
  /** layout="compound" only: how layers flow, 'down' (default) or 'right'. */
  compoundDirection?: "down" | "right";
  /**
   * Wrap edge labels to this outer width in px (padding included): a longer label breaks after a
   * space or `- _ / . :` and the pill grows taller, not wider. Layout, label placement and
   * collision avoidance use the wrapped size. Unset (default), labels stay on one line. Every layout.
   */
  edgeLabelMaxWidth?: number;
  /** layout="compound" only: called with every open group's rectangle each time a layout lands,
   *  so a consumer can draw or hit-test the groups. Centre x/y and size in world coordinates, like
   *  a node's rect. Also available as `groupRects` from useGraphCanvas(). Read through a ref, so
   *  an inline arrow is fine. */
  onGroupRects?: (rects: ReadonlyMap<string, GraphGroupRect>) => void;
  /** layout="compound" only, with `onNodeSelect`: a group's label strip is a keyboard target, a
   *  `role="button"` named by the group's label, pressed when it is `selectedNodeId`; Enter or
   *  Space calls `onNodeSelect(groupId)`. By default every strip is its own Tab stop. Pass this to
   *  roving focus instead: the one group id that stays in the Tab order (`null`: none does), the
   *  rest take focus by arrow key or `focusGroup`. Leave it unset to keep every strip a Tab stop. */
  groupTabStopId?: string | null;
  /** layout="compound" only: a group's strip took keyboard focus (its group id) or lost it
   *  (`null`). For the app's own roving-focus state, e.g. the last focused item. Read through a ref. */
  onGroupFocus?: (groupId: string | null) => void;
  /** layout="compound" only: a key other than Enter or Space pressed on a focused group strip, so
   *  an app's arrow-key scheme can include groups (move focus with `focusGroup` from
   *  `useGraphCanvas()`, or onto one of your own cards). Call `event.preventDefault()` to handle
   *  the key: the canvas then doesn't pan on it (an arrow key pans otherwise). Read through a ref. */
  onGroupKeyDown?: (groupId: string, event: React.KeyboardEvent<SVGElement>) => void;
  /**
   * layout="radial-tree" only, no effect otherwise. Shows concentric rings marking each occupied
   * hierarchy depth level per trunk, centered on that trunk's layout origin. Purely visual — does
   * not affect node placement, edge routing, or interaction. Default false.
   */
  showHierarchyRings?: boolean;
  /**
   * Classifies an edge as structural (defines the parent/child hierarchy, source = parent) vs.
   * relational (rendered but layout-irrelevant). Meaningful with layout="galaxy" and "radial-tree" —
   * both use structural edges to compute the hierarchy; galaxy builds it for orbit placement and
   * radial-tree builds it for hierarchy depth and trunk construction via buildStructuralForest.
   * When omitted, every edge is treated as structural — the same as before this prop existed.
   *
   * Also controls edge visibility: with this prop set, a non-structural edge (line, marker, and
   * label alike) doesn't render at all unless it touches the hovered or selected node, or
   * showAllRelations is set — it's not just dimmed, so it also isn't clickable while hidden. This
   * works under any layout, not just "galaxy".
   */
  isStructuralEdge?: (edge: GraphEdge) => boolean;
  /**
   * Curvature applied to structural edges (page-to-page hierarchy and page-to-view composition).
   * 0 produces straight lines; 0.22 (default) produces the standard curve. Values > 0 increase
   * curve intensity. Only applied to structural edges that don't have their own curvature override.
   * Default 0.22.
   */
  structuralEdgeCurvature?: number;
  /**
   * Classifies a node as a page (returns true) or view (returns false) for layout="orthogonal": pages
   * form the layered tree, a page's non-page structural children fan to its right in the same row.
   * When omitted, every node is a page. With `layoutEngine`, the engine's own `isPageNode` decides.
   */
  isPageNode?: (node: GraphNodeData) => boolean;
  /**
   * Draws through this layout engine instead of the built-in orthogonal one: an `OrthogonalLayout`
   * (or a subclass of it, which supplies the node and edge classification and the options). Implies
   * layout="orthogonal", whatever `layout` says. The canvas calls `layoutEngine.layout(nodes, edges, drawnGrid)`
   * with its measured node sizes and keeps its busy state, hover, drag and fit. Each node passed to
   * the engine is the `GraphNodeData` with `x`, `y` (NaN when unplaced), `width`, `height` and
   * `pinned` set; each edge is the `GraphEdge` with `source` and `target` (its ids) and, when
   * `isStructuralEdge` is given, `structural`. The engine is pure: keep one instance for as long as
   * its options are the same (`useMemo`), because a new instance lays the graph out again.
   * `isStructuralEdge` still decides which edges are hidden until focus and what collapse hides, so
   * it should agree with the engine's `isStructural`. `drawnGrid` is the `grid` of the engine's last
   * run on this canvas when every node is pinned where that run put it, at the same sizes (a re-run of
   * its own output, which then keeps every node: #606); otherwise undefined.
   */
  layoutEngine?: OrthogonalLayout<GraphEngineNode, GraphEngineEdge>;
  /**
   * Edges to draw for the current focus, besides the structural ones and those touching the hovered
   * or selected node (see `isStructuralEdge`, `showAllRelations`): the ids it returns are shown
   * until the focus moves. The one reveal rule, whatever the layout. `pageRouteReveal` is the page
   * route rule (a page's routes, and a collapsed page's views' routes too). Keep the function
   * stable between renders (`useMemo`); it is called when the focus, the edges or the collapsed
   * set change.
   */
  revealEdges?: RevealEdges;
  /**
   * Edges whose label is drawn only while the edge, or a node it touches, is hovered or selected
   * (an edge shown only by `revealEdges` keeps no label until then either). At rest the label is
   * not drawn, so a graph of many labelled routes stays readable.
   */
  labelOnlyInFocus?: (edge: GraphEdge) => boolean;
  /** When isStructuralEdge is set, renders every non-structural edge instead of hiding it (see
   *  isStructuralEdge). Default false. No effect without isStructuralEdge. */
  showAllRelations?: boolean;
  /**
   * IDs of nodes whose structural descendants (per isStructuralEdge; every edge counts as
   * structural if it's omitted) should be hidden — progressive disclosure for dense hierarchies.
   * The collapsed node itself still renders; only its subtree (nodes and any edge touching one)
   * disappears. Controlled: GraphCanvas doesn't track this itself, so pair it with
   * onToggleCollapse or nothing will change when a node's toggle is clicked.
   */
  collapsedNodeIds?: ReadonlySet<string>;
  /** Called with a node's ID when its collapse/expand affordance is activated (default GraphNode's
   *  toggle, or read from renderNode's GraphNodeHierarchyMeta for a custom one). Toggling is the
   *  caller's responsibility — update collapsedNodeIds in response. */
  onToggleCollapse?: (nodeId: string) => void;
  /** Zoom out/in on first layout so the full node bounding box fits within the container, including
   *  any cluster boundary circles (showClusterBoundaries) and hierarchy rings (showHierarchyRings)
   *  being shown. The toolbar's zoom-to-fit frames the same box. Default false. */
  fitView?: boolean;
  /** Padding in px around the fitted bounding box when fitView is enabled. Default 40. */
  fitPadding?: number;
  /** Lower zoom bound. Default 0.05 — deliberately permissive so a large graph can always be
   *  zoomed out far enough to fit in frame. Narrow it for a small fixed-size diagram instead. */
  minZoom?: number;
  /** Upper zoom bound. Default 8. */
  maxZoom?: number;
  /** IDs of selected edges — draws each in the accent color. Pair with onEdgeSelect. */
  selectedEdgeId?: string;
  /** Called with an edge's ID when its line or label is clicked. Wires up hit targets on both;
   *  without it, edges render but aren't interactive. */
  onEdgeSelect?: (edgeId: string) => void;
  /** Called with an edge's id on pointer-enter of its hit area (the same invisible hit-stroke
   *  the CSS-only hover styling already uses — see .graph-edge__hit) and undefined on
   *  pointer-leave. Purely an additional callback: doesn't change the existing CSS-driven edge
   *  hover styling (stroke thickening, label border shift), which keeps working off :hover
   *  regardless of whether this prop is set. */
  onEdgeHover?: (edgeId: string | undefined) => void;
  /** Called when the canvas background — not a node, not an edge — is clicked: the typical
   *  "click empty space to deselect" gesture. Pair with clearing selectedNodeId/selectedEdgeId
   *  (and closing a detail panel driven by them) yourself; GraphCanvas doesn't do either on its
   *  own since both are controlled props. A genuine pan drag never fires this — only a press and
   *  release within a few px of each other counts as a click. */
  onBackgroundClick?: () => void;
  /** Lets a node be repositioned by dragging it. Default true. The dropped position persists
   *  locally (overriding explicit x/y or the computed layout position) until the node list
   *  changes; it isn't written back to the nodes prop. Pair with onNodeDragEnd to persist it
   *  yourself. Set false to disable — e.g. a read-only view, or a layout='force'/'galaxy' canvas
   *  where manual repositioning would just be undone the next time the layout recomputes. */
  draggable?: boolean;
  /** Called once a drag ends, with the node's new position — only fires for an actual drag (past
   *  a small movement threshold), not a plain click. No effect without draggable. */
  onNodeDragEnd?: (nodeId: string, position: { x: number; y: number }) => void;
  /** Shows the built-in zoom in/out/fit and pan-and-zoom-lock toolbar. Default true. Set false
   *  to omit it entirely — e.g. to build a custom control set with the separately-exported
   *  GraphToolbar (or your own), or a read-only view with no viewport controls at all. */
  showToolbar?: boolean;
  /** Where the built-in toolbar sits — any of the 4 corners or 4 edge-centers. Default
   *  'bottom-right'. No effect when showToolbar is false. */
  toolbarPosition?: GraphToolbarPosition;
  /**
   * Called when the layout's busy state changes, only on changes: "computing" while an engine
   * layout runs (the first layout, a layout switch, or any input change that relays out),
   * "simulating" while layout="galaxy" live simulation is moving nodes (including a drag's
   * re-settle), "idle" otherwise. The same value is on the root as `data-layout-state`. Read
   * through a ref, so an inline callback is fine. A layout="manual" canvas never leaves "idle".
   * Keep `nodes` and `edges` memoized if this callback re-renders the parent: new arrays relay
   * out, which reports "computing" again.
   */
  onLayoutStateChange?: (state: GraphLayoutState) => void;
  /**
   * Shows a small "Laying out…" status chip while the layout is computing or simulating, once
   * that has lasted LAYOUT_INDICATOR_DELAY_MS (150 ms), so fast layouts never flash it. It sits
   * in the top-right corner, or the bottom-right when the toolbar is along the top edge.
   * `role="status"`, so assistive tech announces it. Default true. Set false to show your own
   * from onLayoutStateChange.
   */
  showLayoutIndicator?: boolean;
  /**
   * Ancestor element to request/exit the Fullscreen API on instead of GraphCanvas's own root —
   * pass this when GraphCanvas is composed alongside sibling overlay content (a control strip
   * above it, a `DetailDrawer` beside it, ...) that should stay visible while fullscreen too.
   * The native Fullscreen API only renders the fullscreened element's own DOM subtree, and
   * GraphCanvas doesn't accept `children` — it fully owns its internal tree — so any sibling
   * content is otherwise invisible for as long as GraphCanvas's own root is what's fullscreened.
   * Must contain GraphCanvas's rendered root somewhere in its subtree — NOT because the browser
   * requires that (it doesn't; any connected, policy-permitted element is a valid fullscreen
   * target regardless of what it contains) but because otherwise the graph itself silently
   * disappears the moment fullscreen is entered, with no error and nothing to debug against:
   * containment is this prop's own invariant to hold, not a platform-enforced one. GraphCanvas
   * itself still measures and lays out against its own container's size regardless of which
   * ancestor is actually fullscreened, so nothing else about its behavior changes. `isFullscreen`
   * (from `useGraphCanvas()`/the built-in toolbar's icon) tracks `document.fullscreenElement`
   * against this ref when provided, GraphCanvas's own root otherwise — unchanged default behavior
   * when omitted.
   */
  fullscreenContainerRef?: React.RefObject<HTMLElement | null>;
  /**
   * Called once the viewport has been still for `dwellMs` after the last user pan/zoom: drag
   * (after any inertia glide has stopped), wheel or trackpad pinch, keyboard, or the toolbar's
   * zoom in/out buttons. Never per frame mid-gesture, and never for a move GraphCanvas or the app
   * made (those report through onViewportNavigate; one landing while a dwell is pending cancels
   * it). Read through a ref, so an inline arrow is fine.
   */
  onViewportDwell?: (viewport: GraphViewportSnapshot) => void;
  /** How long the viewport must stay still before onViewportDwell fires, in ms. Default 1500. */
  dwellMs?: number;
  /**
   * Called after GraphCanvas moves the viewport itself, once the move has rendered, with why
   * (see GraphViewportCause): the mount fit/centre, centerOnSelect, the toolbar's zoom-to-fit,
   * the fit on entering fullscreen, the galaxy re-frame after a resize, or an app call through
   * the context or viewportRef. Not called for user pan/zoom (see onViewportDwell), for
   * initialViewport, for a `silent` setViewport, or for the resize re-anchor that keeps the same
   * world point centred when the container changes size. Read through a ref.
   */
  onViewportNavigate?: (
    viewport: GraphViewportSnapshot,
    cause: GraphViewportCause,
  ) => void;
  /**
   * Viewport to show once the first layout is ready, instead of the fitView fit (or plain
   * centring) and instead of centerOnSelect centring the node already selected at mount. Fires
   * no onViewportNavigate. Read once, at mount — later changes are ignored; use setViewport.
   */
  initialViewport?: GraphViewport;
  /**
   * Receives `{ setViewport, getViewport }` (see GraphViewportHandle) — the way to restore a
   * viewport from outside the canvas, e.g. on popstate. A separate prop because the forwarded
   * `ref` is already the root div. The same two functions are on useGraphCanvas() for code
   * rendered inside the canvas.
   */
  viewportRef?: React.Ref<GraphViewportHandle>;
  /**
   * layout="compound" only: receives `{ focusGroup }` (see GraphGroupsHandle), the way to move
   * keyboard focus to a group's label strip from outside the canvas, e.g. from `onGroupKeyDown`
   * or an app's own roving focus. `focusGroup` is also on useGraphCanvas() for code rendered
   * inside the canvas.
   */
  groupsRef?: React.Ref<GraphGroupsHandle>;
}

const DEFAULT_DWELL_MS = 1500;
// The setViewport({ animate: true }) ease. Inside the design system's 80–180ms motion range.
const VIEWPORT_EASE_MS = 150;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

type NodeDims = Map<string, { width: number; height: number }>;
type NodePositions = Map<string, { x: number; y: number }>;

export const GraphCanvas = React.forwardRef<HTMLDivElement, GraphCanvasProps>(
  (
    {
      nodes: nodesPropRaw,
      edges: edgesProp = NO_EDGES,
      selectedNodeId: selectedNodeIdProp,
      onNodeSelect: onNodeSelectProp,
      onNodeHover,
      nodeTooltip,
      nodeTooltipTrigger = 'hover',
      edgeTooltip,
      edgeTooltipTrigger = 'hover',
      tooltipDelay = DEFAULT_TOOLTIP_DELAY_MS,
      nodePopover,
      edgePopover,
      centerOnSelect = false,
      renderNode,
      renderEdge,
      layout: layoutProp = "manual",
      layoutEngine,
      revealEdges,
      labelOnlyInFocus,
      nodeMargin,
      showClusterBoundaries: showClusterBoundariesProp,
      showGroups = true,
      compoundDirection = "down",
      edgeLabelMaxWidth,
      onGroupRects,
      groupTabStopId,
      onGroupFocus,
      onGroupKeyDown,
      showHierarchyRings = false,
      isStructuralEdge,
      structuralEdgeCurvature = DEFAULT_QUADRATIC_CURVATURE,
      isPageNode,
      showAllRelations = false,
      collapsedNodeIds,
      onToggleCollapse,
      fitView = false,
      fitPadding = 40,
      minZoom = DEFAULT_MIN_ZOOM,
      maxZoom = DEFAULT_MAX_ZOOM,
      selectedEdgeId,
      onEdgeSelect,
      onEdgeHover,
      onBackgroundClick: onBackgroundClickProp,
      onLayoutStateChange,
      showLayoutIndicator = true,
      draggable: draggableProp = true,
      onNodeDragEnd,
      showToolbar = true,
      toolbarPosition = "bottom-right",
      fullscreenContainerRef,
      onViewportDwell,
      dwellMs = DEFAULT_DWELL_MS,
      onViewportNavigate,
      initialViewport,
      viewportRef,
      groupsRef,
      layeredGraph,
      layering,
      layeredGraphOptions,
      laneOptions,
      className = "",
      ...props
    },
    ref,
  ) => {
    // A layout engine draws through the orthogonal path, whatever `layout` says.
    const layout: NonNullable<GraphCanvasProps["layout"]> = layoutEngine ? "orthogonal" : layoutProp;
    // layout="layer-lanes": the layered state (shared via prop or context, else built here from
    // nodes/edges/layering). Its index's node instances and visible bundled links become the
    // nodes and edges everything below measures, positions, hovers and tooltips; its selection
    // replaces selectedNodeId. Every other layout keeps nodesProp/edgesProp untouched.
    const nodesProp = nodesPropRaw ?? NO_NODES;
    // A node dragged out of its group would break the containment compound layout draws.
    const draggable = draggableProp && layout !== "compound";
    const lanesMode = layout === "layer-lanes";
    const layeredContext = useContext(LayeredGraphContext);
    const externalLayered = lanesMode ? (layeredGraph ?? layeredContext) : null;
    const ownLayered = useLayeredGraph(
      lanesMode && !externalLayered
        ? { ...layeredGraphOptions, nodes: nodesProp, edges: edgesProp, layering: layering ?? DEFAULT_LANE_LAYERING }
        : NO_LAYERED_GRAPH,
    );
    const lanesGraph: LayeredGraphState | null = lanesMode ? (externalLayered ?? ownLayered) : null;
    const nodesMissing = nodesPropRaw === undefined && !externalLayered;
    const missingWarnedRef = useRef(false);
    useEffect(() => {
      if (process.env.NODE_ENV !== "development" || !nodesMissing || missingWarnedRef.current) return;
      missingWarnedRef.current = true;
      console.warn(
        lanesMode
          ? 'GraphCanvas: layout="layer-lanes" has no `nodes` and no `layeredGraph` or LayeredGraphContext to draw from.'
          : "GraphCanvas: `nodes` is required unless layout=\"layer-lanes\" gets its graph from `layeredGraph` or LayeredGraphContext.",
      );
    }, [nodesMissing, lanesMode]);
    const lanesIndex = lanesGraph?.index;
    const lanesFilters = lanesGraph?.filters;
    const lanesIntra = laneOptions?.intraLinks !== "none";
    const laneBundled = laneOptions?.intraLinks === "bundled";
    const laneData = useMemo(() => {
      if (!lanesIndex || !lanesFilters) return null;
      const hiddenLayers = new Set(lanesFilters.hiddenLayers);
      const laneNodes: GraphNodeData[] = lanesIndex.nodes
        .filter((n) => !hiddenLayers.has(n.layerId))
        .map((n) => ({ ...n.source, id: n.id, x: undefined, y: undefined }));
      const sourceEdges = new Map(edgesProp.map((e) => [e.id, e]));
      const links = lanesIndex.links.filter((l) => isLinkVisible(l, lanesIndex, lanesFilters) && (l.cross || lanesIntra));
      const laneEdges: GraphEdge[] = links.map((l) => ({
        ...sourceEdges.get(l.edgeIds[0]),
        id: l.id,
        sourceId: l.sourceId,
        targetId: l.targetId,
        label: linkPredicateLabel(l, lanesIndex.catalog) || undefined,
      }));
      return { nodes: laneNodes, edges: laneEdges, links };
    }, [lanesIndex, lanesFilters, edgesProp, lanesIntra]);
    // Lane node labels: the laneOptions mode, else the layered state's label toggle.
    const laneNodeLabels: LaneNodeLabels = laneOptions?.nodeLabels ?? (lanesGraph?.nodeLabels !== false ? "all" : "reached");
    // A custom renderNode draws its own node, so 'reached' (chips and tags) never applies to it.
    const laneCompact = lanesMode && !renderNode && laneNodeLabels === "reached";
    const [laneFocusId, setLaneFocusId] = useState<string | null>(null);
    const nodes = laneData?.nodes ?? nodesProp;
    const edges = laneData?.edges ?? edgesProp;
    const lanesSelect = lanesGraph?.select;
    const lanesSelectedId = lanesGraph?.selectedId ?? null;
    const selectedNodeId = lanesGraph ? (lanesSelectedId ?? undefined) : selectedNodeIdProp;
    const onNodeSelect = useMemo(
      () =>
        lanesSelect
          ? (id: string) => {
              lanesSelect(lanesSelectedId === id ? null : id);
              onNodeSelectProp?.(id);
            }
          : onNodeSelectProp,
      [lanesSelect, lanesSelectedId, onNodeSelectProp],
    );
    const onBackgroundClick = useMemo(
      () =>
        lanesSelect
          ? () => {
              lanesSelect(null);
              onBackgroundClickProp?.();
            }
          : onBackgroundClickProp,
      [lanesSelect, onBackgroundClickProp],
    );

    // Galaxy draws no boundary discs unless asked: grouping reads from orbits and per-galaxy colour,
    // as in the original galaxy charts, and discs around lopsided systems covered half the view.
    // Every other layout keeps the existing default (on).
    const showClusterBoundaries = showClusterBoundariesProp ?? layout !== "galaxy";
    const [dims, setDims] = useState<NodeDims>(new Map());
    const [computedPositions, setComputedPositions] = useState<NodePositions>(
      new Map(),
    );
    const [hoveredNodeId, setHoveredNodeId] = useState<string | undefined>();
    // The node whose collapse control the pointer moved onto from the node: the control sits outside the
    // node, so while the pointer is on it hoveredNodeId is already clear, and this keeps the control mounted.
    // Deliberately separate from hoveredNodeId so onNodeHover, edge reveal and tooltips read the pointer on the
    // node only, as before. The controls layer sets it on pointerenter and clears it on pointerleave; React
    // dispatches the node's leave and the layer's enter (and the reverse) from one native event in one batch, so
    // the control never unmounts in between. A node's pointerenter clears it (#773).
    const [controlHoldId, setControlHoldId] = useState<string | undefined>();
    // The node whose pointer left it for its collapse control's corridor (the node's full height, from its right
    // edge to the control's far edge). Set on that pointerleave when the pointer is inside the corridor, and cleared
    // by a pointer-move check once the pointer is outside it, so the control stays open over the strip between the
    // node and the control without a hit area there: edges and the canvas under it get the pointer (#798).
    const [corridorNodeId, setCorridorNodeId] = useState<string | undefined>();
    const controlNodeId = controlHoldId ?? corridorNodeId ?? hoveredNodeId;
    const [hoveredEdgeId, setHoveredEdgeId] = useState<string | undefined>();
    const [delayedHoveredNodeId, setDelayedHoveredNodeId] =
      useState<string | undefined>();
    const [delayedHoveredEdgeId, setDelayedHoveredEdgeId] =
      useState<string | undefined>();
    const [activePopoverNodeId, setActivePopoverNodeId] =
      useState<string | undefined>();
    const [activePopoverEdgeId, setActivePopoverEdgeId] =
      useState<string | undefined>();
    const popoverErrorRef = useRef<boolean>(false);
    const tooltipDelayRef = useRef<{
      nodeTimer?: ReturnType<typeof setTimeout>;
      edgeTimer?: ReturnType<typeof setTimeout>;
    }>({});
    const popoverTriggeringElementRef = useRef<
      HTMLElement | SVGElement | null
    >(null);

    // Lifts hover state out to the caller-supplied callbacks, decoupled from the pointer
    // handlers that set the state itself (see the node <g> and GraphEdgeInternal's onHoverStart/
    // onHoverEnd below) — mirrors usePanZoom's onViewportChange effect.
    useEffect(() => {
      try {
        onNodeHover?.(hoveredNodeId);
      } catch (error) {
        console.error("Error in onNodeHover callback:", error);
      }
    }, [hoveredNodeId, onNodeHover]);
    // layout="layer-lanes": share node hover with the layered state (other views' hover previews).
    const lanesHover = lanesGraph?.hover;
    useEffect(() => {
      lanesHover?.(hoveredNodeId ?? null);
    }, [hoveredNodeId, lanesHover]);
    useEffect(() => {
      try {
        onEdgeHover?.(hoveredEdgeId);
      } catch (error) {
        console.error("Error in onEdgeHover callback:", error);
      }
    }, [hoveredEdgeId, onEdgeHover]);

    // Clears stale hoveredEdgeId if the hovered edge was removed from the edges array.
    // Without this, a hovered edge that gets removed never fires the onEdgeHover(undefined) callback,
    // leaving the caller's state permanently showing the removed item as hovered.
    useEffect(() => {
      if (!hoveredEdgeId) return;
      const edgeStillExists = (edges ?? []).some((e) => e.id === hoveredEdgeId);
      if (!edgeStillExists) {
        setHoveredEdgeId(undefined);
        if (tooltipDelayRef.current.edgeTimer)
          clearTimeout(tooltipDelayRef.current.edgeTimer);
        setDelayedHoveredEdgeId(undefined);
      }
    }, [hoveredEdgeId, edges]);

    // Cleanup tooltip delays on unmount.
    useEffect(() => {
      return () => {
        if (tooltipDelayRef.current.nodeTimer)
          clearTimeout(tooltipDelayRef.current.nodeTimer);
        if (tooltipDelayRef.current.edgeTimer)
          clearTimeout(tooltipDelayRef.current.edgeTimer);
      };
    }, []);
    // Manual drag overrides, keyed by node id — takes precedence over explicit x/y or the
    // computed layout position (see getNodePosition). Local/uncontrolled: not written back to
    // the nodes prop, so a caller that wants to persist a dropped position needs onNodeDragEnd.
    const [dragPositions, setDragPositions] = useState<NodePositions>(
      new Map(),
    );
    const dragStateRef = useRef<{
      id: string;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startX: number;
      startY: number;
      dragging: boolean;
      // The <g> pointer capture was (or would be) taken on — kept so a drag can be finalized
      // from outside its own pointer handlers (see the draggable-toggled-off effect below),
      // not just from the pointerup/pointercancel that started it.
      target: SVGGElement;
    } | null>(null);
    // True while a node drag is past the threshold. layout="layer-lanes" holds its pill placement
    // meanwhile (pills ride their curves) and places again on release.
    const [nodeDragging, setNodeDragging] = useState(false);

    // Shared by a real pointerup/pointercancel, by the draggable-toggled-off effect, and by the
    // node-id-set-changed effect below — any of the three needs the same finalization for a drag
    // that was actually in progress: fire onNodeDragEnd once with wherever it ended up, then clear
    // drag state so nothing's left stranded. suppressUpcomingClick is only true for a genuine
    // pointerup: that's the only case the browser follows with a synthetic click (pointercancel —
    // e.g. a touch/gesture takeover — never gets one), so registering the one-time suppressor for
    // pointercancel would just leak an event listener that never fires, silently swallowing that
    // node's next real click forever.
    const finalizeDrag = useCallback(
      (suppressUpcomingClick: boolean) => {
        const state = dragStateRef.current;
        if (!state) return;
        try {
          if (state.dragging) {
            if (suppressUpcomingClick) {
              const target = state.target;
              const suppressClick = (ev: MouseEvent) => {
                ev.stopPropagation();
                ev.preventDefault();
              };
              target.addEventListener("click", suppressClick, {
                capture: true,
                once: true,
              });
            }
            const finalPos = dragPositions.get(state.id) ?? {
              x: state.startX,
              y: state.startY,
            };
            onNodeDragEnd?.(state.id, finalPos);
          }
        } finally {
          dragStateRef.current = null;
          setNodeDragging(false);
        }
      },
      [dragPositions, onNodeDragEnd],
    );
    // Read by the node-id-set-changed effect below via a ref, not as a direct dependency —
    // finalizeDrag's own identity changes on every dragPositions update (i.e. continuously while a
    // drag is in progress), and that effect must react only to nodeIdsKey actually changing, not to
    // finalizeDrag churning; putting finalizeDrag directly in that effect's deps made it re-run —
    // and finalize/clear the in-progress drag — on every single pointermove during a normal drag.
    const finalizeDragRef = useRef(finalizeDrag);
    useEffect(() => {
      finalizeDragRef.current = finalizeDrag;
    }, [finalizeDrag]);

    // draggable's own JSDoc promises a drag override persists "until the node list changes" —
    // without this, a stale override for a since-removed (or filtered-out-and-back) node id would
    // silently keep applying forever, since dragPositions is otherwise never cleared on its own.
    const nodeIdsKey = useMemo(
      () =>
        nodes
          .map((n) => n.id)
          .sort()
          .join(" "),
      [nodes],
    );
    const didMountDragClearRef = useRef(false);
    useEffect(() => {
      if (!didMountDragClearRef.current) {
        didMountDragClearRef.current = true;
        return;
      }
      // A node the user is actively dragging can be torn down by the SAME prop change that
      // triggered this effect (e.g. an unrelated polling refresh that happens to touch `nodes`) —
      // finalize through the same path a real pointerup/pointercancel would, instead of just
      // dropping dragStateRef, so onNodeDragEnd still fires and pointer capture still gets
      // released. Previously this just reset dragStateRef directly: onNodeDragEnd never fired for
      // an in-progress drag, and the node's pointer capture stayed held on an element about to
      // lose its drag state, leaving later pointermove/up events for that pointer silently ignored.
      const state = dragStateRef.current;
      if (state?.dragging) {
        try {
          state.target.releasePointerCapture(state.pointerId);
        } catch (err) {
          if (!(err instanceof DOMException))
            console.warn("GraphCanvas: releasePointerCapture failed", err);
        }
      }
      finalizeDragRef.current(false);
      setDragPositions(new Map());
    }, [nodeIdsKey]);

    // Freezes wheel-zoom, drag-to-pan, and keyboard zoom/pan (see usePanZoom's locked option) —
    // toggled by GraphToolbar's lock button. Internal/uncontrolled, like hoveredNodeId/dragPositions.
    const [locked, setLocked] = useState(false);
    // Mirrors document.fullscreenElement === (fullscreenContainerRef?.current ?? containerRef.current)
    // — kept in sync by the fullscreenchange listener below rather than just set inside
    // toggleFullscreen, so Esc and any other exit path (not just GraphToolbar's own button) update
    // it too.
    const [nativeFullscreen, setIsFullscreen] = useState(false);
    // Where the element Fullscreen API is missing (iPhone Safari) the button maximizes the target
    // over the page instead: fixed, full viewport. Escape or the same button leaves it.
    const [maximized, setMaximized] = useState(false);
    const isFullscreen = nativeFullscreen || maximized;
    // Set by the fullscreenchange listener the instant fullscreen is entered, consumed by the
    // containerSize-driven effect further down once the container's real post-transition
    // dimensions actually land (see that effect's own comment for why it can't just fit
    // immediately here — the browser hasn't resized the element yet at this point). Cleared on a
    // bounded timeout (see the listener below) rather than staying armed indefinitely: fullscreen
    // entry doesn't always change the target's measured size (e.g. it was already viewport-sized),
    // and without a bound this flag would sit waiting for the NEXT containerSize change no matter
    // when that happens — potentially firing a surprise zoomToFit against a much later, entirely
    // unrelated resize, against whatever pan/zoom the user had set in the meantime.
    const pendingFullscreenFitRef = useRef(false);
    const pendingFullscreenFitTimeoutRef = useRef<ReturnType<
      typeof setTimeout
    > | null>(null);
    // Only meaningful for layout="galaxy" (see liveActive below) — toggled by GraphToolbar's
    // live-simulation button. Internal/uncontrolled, like locked/isFullscreen.
    const [liveSimulation, setLiveSimulation] = useState(false);
    const liveActive = liveSimulation && layout === "galaxy";
    // This canvas's galaxy layout cache and settling flag (#571). One per canvas, shared by its
    // static galaxyLayout calls and its live simulation, never with another canvas.
    const galaxySessionRef = useRef<GalaxyLayoutSession | null>(null);
    if (galaxySessionRef.current === null) galaxySessionRef.current = new GalaxyLayoutSession();
    // Read-only guard for the engine-layout effect below (not a dependency of it — see there for
    // why) so the static one-shot galaxy computation knows to skip while the live hook owns
    // computedPositions instead, without toggling liveSimulation itself re-triggering that effect.
    const liveActiveRef = useRef(liveActive);
    useEffect(() => {
      liveActiveRef.current = liveActive;
    }, [liveActive]);

    // Structural hierarchy over the FULL node/edge list — independent of what's currently
    // hidden, so a collapsed node's affordance (hasChildren, hiddenDescendantCount) stays
    // correct even while its subtree isn't rendered.
    const forest = useMemo(() => {
      // layout="compound": containment is the hierarchy, not edges.
      if (layout === "compound") {
        const parents = resolveCompoundParents(nodes);
        return buildStructuralForest(
          nodes.map((n) => n.id),
          [...parents].flatMap(([id, parent]) => (parent === undefined ? [] : [{ source: parent, target: id, structural: true }])),
        );
      }
      const hierarchyEdges = edges.map((e) => ({
        source: e.sourceId,
        target: e.targetId,
        structural: safeIsStructuralEdge(isStructuralEdge, e),
      }));
      return buildStructuralForest(
        nodes.map((n) => n.id),
        hierarchyEdges,
      );
    }, [nodes, edges, isStructuralEdge, layout]);

    // layout="galaxy": each node's effective weight, over the FULL forest (so collapsing a subtree
    // never changes its parent's weight or makes bodies resize), and — when galaxy draws its own
    // default bodies (no renderNode) — each node's round-body radius, area ∝ weight.
    const galaxyWeights = useMemo(() => {
      if (layout !== "galaxy") return null;
      const weightById = new Map(nodes.map((n) => [n.id, n.weight]));
      return galaxyEffectiveWeights(
        nodes.map((n) => n.id),
        forest.childrenOf,
        (id) => weightById.get(id),
      );
    }, [layout, nodes, forest]);
    // Sizes from leaf counts (no node has a weight) get a higher floor, so leaves are big enough
    // to carry a label; real weights keep the full range, where small really means small.
    const galaxyHasGivenWeights = useMemo(
      () => nodes.some((n) => n.weight !== undefined && Number.isFinite(n.weight) && n.weight >= 0),
      [nodes],
    );
    const galaxyRadii = useMemo(
      () =>
        galaxyWeights && !renderNode
          ? galaxyBodyRadii(galaxyWeights, galaxyHasGivenWeights ? {} : { minRadius: GALAXY_UNWEIGHTED_MIN_RADIUS })
          : null,
      [galaxyWeights, renderNode, galaxyHasGivenWeights],
    );
    // The galaxy-only fields every galaxy layout-node builder adds (see GalaxyLayoutNode).
    const galaxyNodeExtras = useCallback(
      (id: string): Pick<GalaxyLayoutNode, "weight" | "radius"> => ({
        weight: galaxyWeights?.get(id),
        radius: galaxyRadii?.get(id),
      }),
      [galaxyWeights, galaxyRadii],
    );
    // Boundary-circle radius for galaxy: the true body radius when galaxy draws round bodies,
    // otherwise the measured box's half-diagonal.
    const galaxyBoundaryRadiusOf = useCallback(
      (id: string): number => {
        const r = galaxyRadii?.get(id);
        if (r !== undefined) return r;
        const d = dims.get(id);
        return d ? Math.hypot(d.width, d.height) / 2 : 20;
      },
      [galaxyRadii, dims],
    );

    // Every structural descendant of a collapsed node is hidden — not just its direct children.
    const hiddenIds = useMemo(() => {
      if (!collapsedNodeIds || collapsedNodeIds.size === 0)
        return new Set<string>();
      const hidden = new Set<string>();
      for (const id of collapsedNodeIds) {
        for (const descendant of structuralDescendants(id, forest.childrenOf))
          hidden.add(descendant);
      }
      return hidden;
    }, [collapsedNodeIds, forest]);

    // The edges the caller's reveal rule draws for the focus (hover and selection). One rule for
    // every layout: nothing here knows about pages or routes.
    const revealedEdgeIds = useMemo(() => {
      if (!revealEdges || (!hoveredNodeId && !selectedNodeId && !hoveredEdgeId && !selectedEdgeId)) return new Set<string>();
      try {
        return new Set(
          revealEdges({ edges: edges ?? [], nodes, hoveredNodeId, selectedNodeId, hoveredEdgeId, selectedEdgeId, forest, collapsedNodeIds }),
        );
      } catch (error) {
        console.error("Error in revealEdges callback:", error);
        return new Set<string>();
      }
    }, [revealEdges, edges, nodes, hoveredNodeId, selectedNodeId, hoveredEdgeId, selectedEdgeId, forest, collapsedNodeIds]);

    // The layout effect only needs to know whether groups get a toggle (it widens the label strip),
    // not the callback itself: an inline onToggleCollapse is new every render and must not relayout.
    const hasCollapseToggle = !!onToggleCollapse;

    // layout="compound": the groups that are open (have children, not collapsed, not inside a
    // collapsed group). They are drawn as rectangles, not as nodes, so they are never measured.
    const openGroupIds = useMemo(() => {
      const open = new Set<string>();
      if (layout !== "compound") return open;
      for (const [id, kids] of forest.childrenOf) {
        if (kids.length > 0 && !collapsedNodeIds?.has(id) && !hiddenIds.has(id)) open.add(id);
      }
      return open;
    }, [layout, forest, collapsedNodeIds, hiddenIds]);

    // The node list actually measured, laid out, and rendered. Edges touching a hidden node
    // simply don't resolve a rect (see getNodeRect below) and render nothing — no separate
    // edge filtering needed.
    const visibleNodes = useMemo(
      () => {
        // Filter out nodes with duplicate IDs, keeping only the first occurrence
        const seenIds = new Set<string>();
        const result: GraphNodeData[] = [];
        for (const node of nodes) {
          if (!seenIds.has(node.id)) {
            seenIds.add(node.id);
            if (!hiddenIds.has(node.id) && !openGroupIds.has(node.id)) {
              result.push(node);
            }
          }
        }
        return result;
      },
      [nodes, hiddenIds, openGroupIds],
    );

    // Clears stale hoveredNodeId if the hovered node was collapsed away and is no longer visible.
    // Without this, a hovered node that gets hidden never fires the onNodeHover(undefined) callback,
    // leaving the caller's state permanently showing the removed item as hovered.
    useEffect(() => {
      if (controlHoldId && !visibleNodes.some((n) => n.id === controlHoldId)) {
        setControlHoldId(undefined);
      }
      if (corridorNodeId && !visibleNodes.some((n) => n.id === corridorNodeId)) {
        setCorridorNodeId(undefined);
      }
      if (!hoveredNodeId) return;
      const nodeStillVisible = visibleNodes.some((n) => n.id === hoveredNodeId);
      if (!nodeStillVisible) {
        setHoveredNodeId(undefined);
        if (tooltipDelayRef.current.nodeTimer)
          clearTimeout(tooltipDelayRef.current.nodeTimer);
        setDelayedHoveredNodeId(undefined);
      }
    }, [hoveredNodeId, controlHoldId, corridorNodeId, visibleNodes]);

    // Only populated when layout='force-clustered' — top-level cluster
    // bounding circles, for the optional bubble-boundary render layer.
    const [clusterBoundaries, setClusterBoundaries] = useState<
      Map<string, { x: number; y: number; r: number }>
    >(new Map());

    // Only populated when layout='radial-tree' — per-trunk hierarchy rings,
    // one per occupied depth level, for the optional ring-visualization layer.
    const [ringGeometry, setRingGeometry] = useState<RingGeometry[]>([]);
    // The layout that computedPositions, clusterBoundaries and ringGeometry were last computed
    // for, set in the same batch as them. The mount fit waits until it matches `layout`, so it
    // never frames a previous layout's positions or boundary circles.
    const [computedLayout, setComputedLayout] = useState<GraphCanvasProps["layout"] | null>(null);
    // layout="orthogonal" only: the engine's per-edge polylines, keyed by edge id, rendered in
    // place of bezier paths via GraphEdgeInternal's preRoutedEdge (the same path navigation
    // routes take). Empty for every other layout.
    const [computedRoutes, setComputedRoutes] = useState<Map<string, RoutedEdge>>(new Map());
    // layout="compound" only: every open group's rect, from the same engine run as the positions.
    const [computedGroups, setComputedGroups] = useState<ReadonlyMap<string, GraphGroupRect>>(NO_GROUPS);
    const onGroupRectsRef = useRef(onGroupRects);
    onGroupRectsRef.current = onGroupRects;
    const onGroupFocusRef = useRef(onGroupFocus);
    onGroupFocusRef.current = onGroupFocus;
    const onGroupKeyDownRef = useRef(onGroupKeyDown);
    onGroupKeyDownRef.current = onGroupKeyDown;
    // A group strip's keys. Enter/Space select it. Any other key goes to onGroupKeyDown, and one it
    // handled (preventDefault) stops here, so the canvas's own arrow-key pan doesn't also run.
    const handleGroupKeyDown = (groupId: string, e: React.KeyboardEvent<SVGElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        onNodeSelect?.(groupId);
        return;
      }
      try { onGroupKeyDownRef.current?.(groupId, e); } catch (err) { console.error("onGroupKeyDown failed:", err); }
      if (e.defaultPrevented) e.stopPropagation();
    };
    const focusGroup = useCallback((id: string) => {
      const esc = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&");
      containerRef.current?.querySelector<SVGElement>(`[data-group-header="${esc}"]`)?.focus({ preventScroll: true });
      // Focus can scroll the overflow-hidden canvas to show the strip; undo that.
      const c = containerRef.current;
      if (c && (c.scrollLeft || c.scrollTop)) c.scrollTo(0, 0);
    }, []);
    useEffect(() => {
      if (layout !== "compound") return;
      try {
        onGroupRectsRef.current?.(computedGroups);
      } catch (error) {
        console.error("Error in onGroupRects callback:", error);
      }
    }, [computedGroups, layout]);
    // True from the moment an engine layout run is scheduled until its result is applied (or it
    // is superseded by a run that has nothing to do). Starts true when there is a first layout to
    // run, so the root reports "computing" from the very first render.
    const [layoutComputing, setLayoutComputing] = useState(
      () => isEngineLayout(layout) && nodes.length > 0,
    );
    // The pending engine run, handed from the engine-layout effect to the runner effect after it
    // (see there). Cleared by the engine effect's cleanup, so a run whose inputs changed during
    // the yield never applies.
    const pendingLayoutRunRef = useRef<(() => void) | null>(null);
    // The grid the last orthogonal run drew, with the engine that drew it (null: the built-in one) and each
    // node's output position and size. A re-run of that output (same nodes, sizes and positions) passes it
    // back, so a pin beside a line a drag emptied keeps its cell (#606); any other run gets none.
    const lastOrthogonalGridRef = useRef<DrawnGridRecord | null>(null);
    const [layoutRunId, setLayoutRunId] = useState(0);
    // An engine run throws outside React (it runs from a timer, not the effect), so it is
    // re-thrown during render to reach the nearest error boundary, as a throw in the effect did.
    const [layoutError, setLayoutError] = useState<unknown>(null);
    if (layoutError) throw layoutError;

    const containerRef = useRef<HTMLDivElement>(null);
    const viewportGroupRef = useRef<SVGGElement>(null);
    const measureRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const measureProbeRef = useRef<HTMLDivElement>(null);
    // Node ids already warned about measuring 0x0 (dev only), so each warns once, not per pass.
    const zeroSizeWarnedRef = useRef<Set<string>>(new Set());
    // Tracks whether we've applied the initial canvas-center offset
    const didCenterRef = useRef(false);
    // State mirror of didCenterRef, set in the same effect right alongside it — exists only so
    // the centerOnSelect effect below can gate on a value that doesn't update until the NEXT
    // render (see that effect's own comment for why a live ref read is the wrong signal there).
    const [mountCenterDone, setMountCenterDone] = useState(false);
    const [containerSize, setContainerSize] = useState<{
      width: number;
      height: number;
    } | null>(null);
    // Previous containerSize, so the resize re-anchor effect below can tell a genuine size change
    // (e.g. entering/exiting fullscreen) apart from a same-size re-render.
    const prevContainerSizeRef = useRef<{
      width: number;
      height: number;
    } | null>(null);

    // Only galaxy reads this (see galaxyLayout's own aspectRatio option) — force/force-clustered
    // ignore it, so this is a stable `undefined` for those layouts and a resize never retriggers
    // their engine-layout recompute. Rounded to the nearest 0.05 (~5%) so sub-pixel ResizeObserver
    // noise (a scrollbar toggling, a font-metrics reflow) never crosses a bucket boundary and
    // triggers a redraw, while an actual ~5%+ resize/reflow reliably does.
    const galaxyAspectRatio = useMemo(() => {
      if (layout !== "galaxy" || !containerSize || containerSize.height === 0)
        return undefined;
      return Math.round((containerSize.width / containerSize.height) * 20) / 20;
    }, [layout, containerSize]);

    // Read via a ref (not a dependency) inside the engine-layout effect below, same idiom
    // liveActiveRef above already uses — the effect should pick up whatever the aspect ratio
    // currently is whenever it runs for any other reason, but a resize alone shouldn't retrigger
    // the whole settle-cycle computation (that's the dedicated resize-triggered relayout effect's
    // job, further down).
    const galaxyAspectRatioRef = useRef(galaxyAspectRatio);
    useEffect(() => {
      galaxyAspectRatioRef.current = galaxyAspectRatio;
    });

    // ─── Viewport history: onViewportDwell / onViewportNavigate / setViewport (#309) ───
    // Callbacks and dwellMs are read through refs, so inline arrows never re-run anything.
    const onViewportDwellRef = useRef(onViewportDwell);
    onViewportDwellRef.current = onViewportDwell;
    const onViewportNavigateRef = useRef(onViewportNavigate);
    onViewportNavigateRef.current = onViewportNavigate;
    const dwellMsRef = useRef(dwellMs);
    dwellMsRef.current = dwellMs;
    const containerSizeRef = useRef(containerSize);
    containerSizeRef.current = containerSize;
    // usePanZoom's getViewport, which reads the refs its writes land in synchronously. Assigned
    // right after the hook call below; handleUserGesture is passed into that call, so it reads
    // this at call time instead of closing over it.
    const getPanZoomViewportRef = useRef<
      () => { x: number; y: number; zoom: number }
    >(() => ({ x: 0, y: 0, zoom: 1 }));
    const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // A user move has happened since the last dwell fired or the last programmatic move.
    const dwellArmedRef = useRef(false);
    const viewportEaseRafRef = useRef<number | null>(null);
    // A programmatic move waiting for its render, so onViewportNavigate reports where it landed.
    // `target` is the pan/zoom the move wrote; see the emit effect below.
    const pendingNavigateRef = useRef<{
      cause: GraphViewportCause;
      target: { x: number; y: number; zoom: number };
    } | null>(null);
    // A viewport to apply instead of the mount fit: initialViewport, or a setViewport() call
    // made before the first layout was framed. useRef reads initialViewport once, at mount.
    const pendingMountViewportRef = useRef<{
      viewport: GraphViewport;
      silent: boolean;
    } | null>(initialViewport ? { viewport: initialViewport, silent: true } : null);
    // Whether the mount framing applied one of those instead of a fit — the galaxy aspect-ratio
    // relayout below must not re-frame over it.
    const mountRestoredRef = useRef(false);

    const snapshotOf = useCallback(
      (vp: { x: number; y: number; zoom: number }): GraphViewportSnapshot | null => {
        const size = containerSizeRef.current;
        if (!size) return null;
        const minX = -vp.x / vp.zoom;
        const minY = -vp.y / vp.zoom;
        const maxX = (size.width - vp.x) / vp.zoom;
        const maxY = (size.height - vp.y) / vp.zoom;
        return {
          center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
          zoom: vp.zoom,
          bounds: { minX, minY, maxX, maxY },
        };
      },
      [],
    );

    const clearDwellTimer = useCallback(() => {
      if (dwellTimerRef.current !== null) {
        clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
    }, []);

    const cancelViewportEase = useCallback(() => {
      if (viewportEaseRafRef.current !== null) {
        cancelAnimationFrame(viewportEaseRafRef.current);
        viewportEaseRafRef.current = null;
      }
    }, []);

    // usePanZoom's onUserGesture, also called by the toolbar's zoom in/out. The dwell timer only
    // runs once input is at rest ('end': a release without inertia, inertia running out, or
    // after each discrete wheel/key step), and any further input restarts the wait.
    const handleUserGesture = useCallback(
      (phase: "start" | "change" | "end") => {
        // User input takes over from a setViewport ease.
        if (phase !== "end") cancelViewportEase();
        if (!onViewportDwellRef.current) return;
        clearDwellTimer();
        if (phase === "change") {
          dwellArmedRef.current = true;
        } else if (phase === "end" && dwellArmedRef.current) {
          dwellTimerRef.current = setTimeout(() => {
            dwellTimerRef.current = null;
            dwellArmedRef.current = false;
            const snapshot = snapshotOf(getPanZoomViewportRef.current());
            if (!snapshot) return;
            try {
              onViewportDwellRef.current?.(snapshot);
            } catch (error) {
              console.error("Error in onViewportDwell callback:", error);
            }
          }, dwellMsRef.current);
        }
      },
      [cancelViewportEase, clearDwellTimer, snapshotOf],
    );

    const { transform, viewport, bind, panTo, zoomTo, getViewport } = usePanZoom({
      minZoom,
      maxZoom,
      containerRef,
      locked,
      onUserGesture: handleUserGesture,
    });
    getPanZoomViewportRef.current = getViewport;

    // Called right after every move GraphCanvas or the app makes (never a user one): stops a
    // running setViewport ease, drops a pending dwell (the user's position has been superseded),
    // and queues onViewportNavigate for `cause` — null for a silent move.
    const afterProgrammaticMove = useCallback(
      (cause: GraphViewportCause | null) => {
        cancelViewportEase();
        clearDwellTimer();
        dwellArmedRef.current = false;
        pendingNavigateRef.current =
          cause && onViewportNavigateRef.current
            ? { cause, target: getViewport() }
            : null;
      },
      [cancelViewportEase, clearDwellTimer, getViewport],
    );

    // Fires a queued onViewportNavigate once the render showing its move has committed. Runs
    // after every render (cheap when nothing is queued) and is declared ahead of every effect
    // that moves the viewport: a move queued by one of those effects is still unrendered when
    // this runs in the same commit, so it waits for the next one, and a move from the render
    // after is reported before a later effect can queue another and replace it.
    useEffect(() => {
      const pending = pendingNavigateRef.current;
      if (!pending) return;
      const { target } = pending;
      const live = getViewport();
      if (live.x !== target.x || live.y !== target.y || live.zoom !== target.zoom) {
        // Something else moved the viewport before this move rendered: it was never shown.
        pendingNavigateRef.current = null;
        return;
      }
      if (viewport.x !== target.x || viewport.y !== target.y || viewport.zoom !== target.zoom)
        return;
      pendingNavigateRef.current = null;
      const snapshot = snapshotOf(target);
      if (!snapshot) return;
      try {
        onViewportNavigateRef.current?.(snapshot, pending.cause);
      } catch (error) {
        console.error("Error in onViewportNavigate callback:", error);
      }
    });

    useEffect(
      () => () => {
        clearDwellTimer();
        cancelViewportEase();
      },
      [clearDwellTimer, cancelViewportEase],
    );

    // Centres viewport.center at viewport.zoom (clamped). Returns false before the container
    // has been measured, when there's no centre to put it at.
    const applyViewport = useCallback(
      (vp: GraphViewport): boolean => {
        const size = containerSizeRef.current;
        if (!size) return false;
        const zoom = Math.min(maxZoom, Math.max(minZoom, vp.zoom));
        zoomTo(zoom);
        panTo(size.width / 2 - vp.center.x * zoom, size.height / 2 - vp.center.y * zoom);
        return true;
      },
      [minZoom, maxZoom, zoomTo, panTo],
    );

    const setViewport = useCallback(
      (vp: GraphViewport, options: GraphSetViewportOptions = {}) => {
        if (
          !Number.isFinite(vp?.center?.x) ||
          !Number.isFinite(vp?.center?.y) ||
          !Number.isFinite(vp?.zoom) ||
          vp.zoom <= 0
        ) {
          console.warn("GraphCanvas: setViewport() ignored an invalid viewport", vp);
          return;
        }
        const silent = options.silent ?? false;
        const size = containerSizeRef.current;
        // Before the first layout is framed, this replaces that framing (as initialViewport
        // does) rather than being overwritten by it.
        if (!didCenterRef.current || !size) {
          pendingMountViewportRef.current = { viewport: vp, silent };
          return;
        }
        const cause: GraphViewportCause | null = silent ? null : { kind: "imperative" };
        if (!options.animate || prefersReducedMotion()) {
          applyViewport(vp);
          afterProgrammaticMove(cause);
          return;
        }
        afterProgrammaticMove(null);
        const from = getViewport();
        const fromCenter = {
          x: (size.width / 2 - from.x) / from.zoom,
          y: (size.height / 2 - from.y) / from.zoom,
        };
        const toZoom = Math.min(maxZoom, Math.max(minZoom, vp.zoom));
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / VIEWPORT_EASE_MS);
          if (t >= 1) {
            viewportEaseRafRef.current = null;
            applyViewport(vp);
            afterProgrammaticMove(cause);
            return;
          }
          const e = 1 - Math.pow(1 - t, 3); // ease-out cubic
          applyViewport({
            center: {
              x: fromCenter.x + (vp.center.x - fromCenter.x) * e,
              y: fromCenter.y + (vp.center.y - fromCenter.y) * e,
            },
            // Geometric, so each frame is the same relative zoom step.
            zoom: from.zoom * Math.pow(toZoom / from.zoom, e),
          });
          viewportEaseRafRef.current = requestAnimationFrame(step);
        };
        viewportEaseRafRef.current = requestAnimationFrame(step);
      },
      [applyViewport, afterProgrammaticMove, getViewport, minZoom, maxZoom],
    );

    const getViewportSnapshot = useCallback(
      () => snapshotOf(getViewport()),
      [snapshotOf, getViewport],
    );

    useImperativeHandle(groupsRef, () => ({ focusGroup }), [focusGroup]);

    useImperativeHandle(
      viewportRef,
      () => ({ setViewport, getViewport: getViewportSnapshot }),
      [setViewport, getViewportSnapshot],
    );

    // Start of a potential background click — recorded whenever the gesture begins on genuine
    // background (not a node, not an edge, not something opting out via data-no-drag, e.g. the
    // toolbar), regardless of whether pan/zoom is locked: clicking to deselect is unrelated to
    // the viewport lock, so it shouldn't be gated by it the way the pan drag itself is.
    const backgroundClickStartRef = useRef<{ x: number; y: number } | null>(
      null,
    );

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (
          e.target instanceof Element &&
          e.target.closest(".graph-node, .graph-edge, [data-no-drag]")
        ) {
          backgroundClickStartRef.current = null;
          return;
        }
        backgroundClickStartRef.current = { x: e.clientX, y: e.clientY };
        bind.onPointerDown(e);
      },
      [bind],
    );

    // A genuine pan drag never fires onBackgroundClick — only a press and release within
    // DRAG_THRESHOLD px of each other does, the same "was this actually a drag" bar node
    // dragging uses. Independent of usePanZoom's own drag machinery (which document-level
    // pointermove/up listeners only run while a pan is in progress, and not at all while
    // locked) so this keeps working even when pan/zoom is locked.
    const handleCanvasPointerUp = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        const start = backgroundClickStartRef.current;
        backgroundClickStartRef.current = null;
        if (!start) return;
        const distance = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (distance < DRAG_THRESHOLD) {
          setActivePopoverNodeId(undefined);
          setActivePopoverEdgeId(undefined);
          onBackgroundClick?.();
        }
      },
      [onBackgroundClick],
    );

    const rawId = useId();
    const gridPatternId = `grid${rawId.replace(/:/g, "")}`;

    // Measure each node's natural HTML dimensions from the hidden off-screen div. Re-runs
    // whenever the node list changes, or renderNode itself changes (e.g. a caller swaps in a
    // bigger custom card) — a *memoized* renderNode (see the prop's JSDoc) keeps a stable
    // identity across re-renders that don't change its output, so this doesn't cause the
    // thrashing an unmemoized inline function would.
    //
    // The box is the node's own border box, unrounded, from getBoundingClientRect (#331):
    // - A single element child is measured (its margin box) rather than its inline-block wrapper,
    //   whose line box adds the host's line-height strut (a 20px .graph-node in a 16px/1.5 host measured 24px,
    //   so edges arriving from below stopped ~4px short of the outline).
    // - offsetWidth/offsetHeight round to whole pixels, so an 82.2px node got an 82px box and its
    //   label ellipsized. The width is rounded *up* instead; the height is kept exact, since
    //   nothing truncates on a fractional height and edges then land on the outline.
    // - getBoundingClientRect is in screen pixels, so a scale transform on a host ancestor is
    //   divided out using the fixed-width probe.
    // The last measured dims and the lane label mode they were measured in (see the lane refit).
    const dimsCompactRef = useRef<{ dims: NodeDims | null; compact: boolean }>({ dims: null, compact: laneCompact });
    useLayoutEffect(() => {
      const probe = measureProbeRef.current;
      const scale = probe && probe.offsetWidth > 0 ? probe.getBoundingClientRect().width / probe.offsetWidth : 1;
      const next: NodeDims = new Map();
      for (const node of visibleNodes) {
        const wrapper = measureRefs.current[node.id];
        const only = wrapper?.childNodes.length === 1 ? wrapper.firstElementChild : null;
        const rect = (only ?? wrapper)?.getBoundingClientRect();
        let width = rect ? rect.width / scale : 0;
        let height = rect ? rect.height / scale : 0;
        if (only && (width > 0 || height > 0)) {
          // The child still renders offset by its margins inside the foreignObject (the wrapper's
          // box used to include them), so add them back or a custom card with a margin is clipped.
          // Computed margins are layout px, already unscaled.
          const cs = getComputedStyle(only);
          width = Math.max(0, width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0));
          height = Math.max(0, height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0));
        }
        // A renderNode that renders nothing for the measurement pass (see the measure layer below)
        // leaves the wrapper empty and takes the defaults on purpose; content that measures 0x0 is
        // a host-CSS problem (e.g. `.graph-node { position: absolute }` takes it out of flow), and
        // the silent fallback would put every edge tens of px off the real node.
        if (
          process.env.NODE_ENV === "development" &&
          wrapper?.hasChildNodes() &&
          (width === 0 || height === 0) &&
          !zeroSizeWarnedRef.current.has(node.id)
        ) {
          zeroSizeWarnedRef.current.add(node.id);
          console.warn(
            `GraphCanvas: node "${node.id}" measured ${width}x${height}; using the default ${DEFAULT_NODE_W}x${DEFAULT_NODE_H} box. ` +
              "Host CSS that takes the node out of flow (e.g. position: absolute on .graph-node) collapses its measurement.",
          );
        }
        next.set(node.id, {
          // Layout units are 1/64px; the epsilon keeps float noise from adding a whole pixel.
          width: width > 0 ? Math.ceil(width - 1e-3) : DEFAULT_NODE_W,
          height: height > 0 ? height : DEFAULT_NODE_H,
        });
      }
      setDims(next);
      dimsCompactRef.current = { dims: next, compact: laneCompact };
    }, [visibleNodes, renderNode, galaxyRadii, laneCompact]);

    // Run the engine layout when dims are ready (every layout but 'manual'). The run is deferred,
    // not done here: this effect builds it as a closure and marks the layout "computing"; the
    // runner effect below starts it once that state has committed, after yielding a frame so the
    // busy state (data-layout-state, the indicator chip, any consumer UI) paints before a slow,
    // synchronous engine blocks the main thread. Until the run applies, the previous positions
    // stay on screen. When an input changes during the yield, this effect's cleanup drops the
    // pending run and the next one replaces it, so a stale result never applies.
    useEffect(() => {
      if (!isEngineLayout(layout) || visibleNodes.length === 0) {
        setLayoutComputing(false);
        return;
      }
      // Not measured yet: the measuring layout effect is about to set dims and re-run this.
      if (dims.size === 0) return;
      // While live-simulation mode owns computedPositions, this effect intentionally no-ops for
      // galaxy — recomputing a fresh static layout here would immediately overwrite whatever the
      // live hook just produced. liveActiveRef, not liveActive itself, so toggling the mode
      // doesn't retrigger this effect (see liveActiveRef's own comment above) — only genuine
      // layout-input changes should, and those are already this effect's real dependencies.
      if (layout === "galaxy" && liveActiveRef.current) {
        setLayoutComputing(false);
        return;
      }

      const run = () => {
        // Live simulation may have been switched on during the yield; it owns positions now.
        if (layout === "galaxy" && liveActiveRef.current) {
          setLayoutComputing(false);
          return;
        }
        // Every branch below fills these; they are applied together at the end, so nothing changes
        // on screen until the whole result is ready.
        let positions: NodePositions;
        let routes = new Map<string, RoutedEdge>();
        let boundaries = new Map<string, { x: number; y: number; r: number }>();
        let rings: RingGeometry[] = [];
        let groups: ReadonlyMap<string, GraphGroupRect> = NO_GROUPS;
        try {
          // One convention for every engine (layoutInput.ts): a node without explicit coordinates is
          // unplaced (NaN) and each engine places it its own way ('force' seeds it on a circle,
          // 'organic' and 'orthogonal' solve it cold, 'galaxy' computes its home from the hierarchy);
          // a node with them is pinned there.
          const layoutNodes = visibleNodes.map((n) => ({
            id: n.id,
            x: n.x ?? NaN,
            y: n.y ?? NaN,
            width: dims.get(n.id)?.width ?? DEFAULT_NODE_W,
            height: dims.get(n.id)?.height ?? DEFAULT_NODE_H,
            pinned: n.x !== undefined && n.y !== undefined,
          }));
          if (layout === "compound") {
            // A duplicate id is the engine's to drop (layoutInput.ts: the first copy is kept).
            const compoundNodes = nodes.map((n) => ({
              id: n.id,
              parentId: n.parentId,
              // An open group is not measured: its width is the room its label (and collapse
              // button) needs, and it grows to fit its children.
              width: openGroupIds.has(n.id) ? groupLabelWidth(n.label, hasCollapseToggle) : dims.get(n.id)?.width ?? DEFAULT_NODE_W,
              height: openGroupIds.has(n.id) ? 0 : dims.get(n.id)?.height ?? DEFAULT_NODE_H,
            }));
            const edgeList = edges ?? [];
            const result = compoundLayout(
              compoundNodes,
              edgeList.map((e) => ({ source: e.sourceId, target: e.targetId })),
              { collapsed: collapsedNodeIds, direction: compoundDirection },
            );
            positions = result.positions;
            groups = result.groups;
            const nodeBoxes = [...result.positions].map(([id, p]) => ({
              ...p,
              w: dims.get(id)?.width ?? DEFAULT_NODE_W,
              h: dims.get(id)?.height ?? DEFAULT_NODE_H,
            }));
            const withRoutes: Array<{ edge: GraphEdge; route: RoutedEdge }> = [];
            edgeList.forEach((e, i) => {
              const r = polylineToRoutedEdge(result.routes[i] ?? []);
              if (!r) return;
              withRoutes.push({ edge: e, route: r });
              routes.set(e.id, r);
            });
            chooseLabelAnchors(withRoutes, nodeBoxes, edgeLabelMaxWidth);
          } else if (layout === "force") {
            const layoutEdges = (edges ?? []).map((e) => ({
              source: e.sourceId,
              target: e.targetId,
            }));
            positions = forceLayout(layoutNodes, layoutEdges, { nodeMargin });
          } else if (layout === "organic") {
            // Labelled edges carry their label's padded footprint so the engine keeps the label clear
            // of both cards and of the other labels at either endpoint (a hard post-condition of the
            // overlap stage), plus a preferred length so the stress solve already aims for room
            // between the cards; see organicLabelHints().
            const layoutEdges = (edges ?? []).map((e) => ({
              source: e.sourceId,
              target: e.targetId,
              ...(e.label ? organicLabelHints(e.label, dims.get(e.sourceId), dims.get(e.targetId), edgeLabelMaxWidth) : {}),
            }));
            // organicLayout reads node x/y as a sketch only when at least 70% of nodes have
            // coordinates and the placed nodes already honor its post-conditions, so a first render
            // is always a cold, MDS-seeded solve, and a node the caller positioned is pinned and held exactly.
            positions = organicLayout(layoutNodes, layoutEdges, {
              minimumNodeDistance: nodeMargin,
            }).positions;
          } else if (layout === "orthogonal") {
            // Only edges whose endpoints are visible are laid out (a collapsed endpoint has no cell);
            // routes come back index-aligned with this exact array and are zipped to edge ids here,
            // never looked up by index at render time.
            const visibleIds = new Set(visibleNodes.map((n) => n.id));
            const engineEdges = (edges ?? []).filter(
              (e) => visibleIds.has(e.sourceId) && visibleIds.has(e.targetId),
            );
            // Nodes without explicit coordinates get NaN so a first render is a cold grid placement;
            // explicit coordinates pin the node to the cell under them. With a layoutEngine the
            // engine classifies (pages, structural edges, navigation routes) from the caller's own
            // node and edge data, which it receives whole; without one, isPageNode and
            // isStructuralEdge classify, so a page/view graph lays out as a page tree with view fans.
            const orthogonalNodes = visibleNodes.map((n) => ({
              ...n,
              id: n.id,
              x: n.x ?? NaN,
              y: n.y ?? NaN,
              width: dims.get(n.id)?.width ?? DEFAULT_NODE_W,
              height: dims.get(n.id)?.height ?? DEFAULT_NODE_H,
              pinned: n.x !== undefined && n.y !== undefined,
            }));
            const nodeById = new Map(nodes.map((n) => [n.id, n]));
            const orthogonalEdges = engineEdges.map((e) => ({
              ...e,
              source: e.sourceId,
              target: e.targetId,
              ...(isStructuralEdge && { structural: safeIsStructuralEdge(isStructuralEdge, e) }),
            }));
            const engine = layoutEngine ?? null;
            const drawnGrid = drawnGridFor(lastOrthogonalGridRef.current, engine, orthogonalNodes);
            const result = layoutEngine
              ? layoutEngine.layout(orthogonalNodes, orthogonalEdges, drawnGrid)
              : orthogonalLayout(orthogonalNodes, orthogonalEdges, {
                  ...(isPageNode && {
                    isPageNode: (id: string) => { const full = nodeById.get(id); return full ? safeIsPageNode(isPageNode, full) : true; },
                  }),
                  ...(drawnGrid && { drawnGrid }),
                });
            lastOrthogonalGridRef.current = recordDrawnGrid(engine, orthogonalNodes, result);
            // Labels: each route offers anchors on its straight segments (longest first); take the
            // first that keeps this label clear of the labels already placed.
            const routed = new Map<string, RoutedEdge>();
            positions = result.positions;
            const nodeBoxes = orthogonalNodes.map((n) => ({ ...result.positions.get(n.id)!, w: n.width, h: n.height }));
            const withRoutes: Array<{ edge: GraphEdge; route: RoutedEdge }> = [];
            engineEdges.forEach((e, i) => {
              const r = polylineToRoutedEdge(result.routes[i] ?? []);
              if (!r) return;
              withRoutes.push({ edge: e, route: r });
              routed.set(e.id, r);
            });
            // A declared bus group's members share a trunk; each label sits on its own branch (#398).
            if (result.groups) {
              const branches = busBranches(result.routes, result.groups, undefined, engineEdges.map((e) => [e.sourceId, e.targetId] as const));
              engineEdges.forEach((e, i) => {
                const r = routed.get(e.id), b = branches[i];
                if (r && b) onBusBranch(r, b);
              });
              // A packed band crowding a short node side ends in one shared arrowhead (#546).
              const heads = busBandHeads(result.routes, result.groups, nodeBoxes);
              engineEdges.forEach((e, i) => {
                const r = routed.get(e.id), h = heads[i];
                if (r && h) r.bandHead = h;
              });
            }
            chooseLabelAnchors(withRoutes, nodeBoxes, edgeLabelMaxWidth);
            routes = routed;
          } else if (layout === "force-clustered") {
            const layoutEdges = (edges ?? []).map((e) => ({
              source: e.sourceId,
              target: e.targetId,
            }));
            const result = clusteredForceLayout(layoutNodes, layoutEdges, { nodeMargin });
            positions = result.positions;
            boundaries = result.clusterBoundaries;
          } else if (layout === "radial-tree") {
            const result = radialTreeLayout(
              layoutNodes,
              dims,
              forest,
            );
            positions = result.positions;
            boundaries = result.trunkBoundaries;
            rings = result.ringGeometry;
          } else {
            const layoutEdges = (edges ?? []).map((e) => ({
              source: e.sourceId,
              target: e.targetId,
              structural: safeIsStructuralEdge(isStructuralEdge, e),
            }));
            positions = galaxyLayout(
              layoutNodes.map((n) => ({ ...n, ...galaxyNodeExtras(n.id) })),
              layoutEdges,
              {
                nodeMargin,
                aspectRatio: galaxyAspectRatioRef.current,
              },
              galaxySessionRef.current!,
            );
            // galaxyLayout has no "cluster" concept of its own to return boundaries from (unlike
            // clusteredForceLayout), so build one here from `forest`. One boundary per root would be
            // correct but not very useful on a single-root tree (e.g. one org chart under one CEO) —
            // it'd just be one circle around everything. Instead, a root with children delegates its
            // group-headship down to each of ITS OWN children (a multi-root forest's roots still get
            // one boundary each, same as before, since a childless root has nothing to delegate to);
            // each group head's full recursive subtree is then one boundary, same as a Louvain
            // cluster's members are for force-clustered.
            const leafToGroup = galaxyDiscGroups(forest.roots, forest.childrenOf);
            const radiusOf = galaxyBoundaryRadiusOf;
            boundaries = galaxySystemCircles(positions, leafToGroup, radiusOf);
          }
          // An engine can fail to settle a node (a hub of very high degree once left every node NaN),
          // and a position that isn't finite reaches the viewport fit and every transform: a node
          // without one is drawn where it started. (Boundaries and routes above come from the engines'
          // own output; the force engines no longer emit a non-finite position.)
          positions = finitePositions(positions, layoutNodes);
        } catch (error) {
          setLayoutComputing(false);
          setLayoutError(error);
          return;
        }
        // computedLayout goes last: the mount fit waits on it matching `layout`, so even without
        // batching (a legacy React root) it never sees it before the positions and boundaries.
        setComputedPositions(positions);
        setComputedRoutes(routes);
        setComputedGroups(groups);
        setClusterBoundaries(boundaries);
        setRingGeometry(rings);
        setComputedLayout(layout);
        setLayoutComputing(false);
      };

      pendingLayoutRunRef.current = run;
      setLayoutComputing(true);
      setLayoutRunId((id) => id + 1);
      return () => {
        if (pendingLayoutRunRef.current === run) pendingLayoutRunRef.current = null;
      };
    }, [
      visibleNodes,
      edges,
      dims,
      layout,
      nodeMargin,
      isStructuralEdge,
      isPageNode,
      layoutEngine,
      forest,
      nodes,
      collapsedNodeIds,
      galaxyNodeExtras,
      galaxyBoundaryRadiusOf,
      compoundDirection,
      openGroupIds,
      hasCollapseToggle,
      edgeLabelMaxWidth,
    ]);

    // Starts the run the engine-layout effect above handed over. Keyed on layoutRunId, so it runs
    // after the commit that rendered "computing", and yieldToPaint then waits for that frame to
    // paint. A newer run cancels this one's yield (this effect's cleanup); a run dropped by the
    // engine effect's cleanup is no longer pendingLayoutRunRef.current, so it never starts.
    useEffect(() => {
      const run = pendingLayoutRunRef.current;
      if (!run) return;
      return yieldToPaint(() => {
        if (pendingLayoutRunRef.current !== run) return;
        pendingLayoutRunRef.current = null;
        run();
      });
    }, [layoutRunId]);

    // A node's dragPositions override doubles as its pin here, same priority getNodePosition
    // already gives dragPositions over any prop-level x/y, so a dropped node stays exactly where
    // it was dropped and its descendants keep orbiting live from that position. Shared by live
    // simulation (below) and the resize-triggered relayout effect (further down) — deliberately
    // NOT used by the static engine-layout effect above, whose own dependency array intentionally
    // excludes dragPositions so a plain (non-live) drag moves only the dragged node instead of
    // retriggering a full relayout of everything else on every pointermove.
    const buildGalaxyLayoutNodes = useCallback(
      (): GalaxyLayoutNode[] =>
        visibleNodes.map((n) => {
          const drag = dragPositions.get(n.id);
          const x = drag?.x ?? n.x;
          const y = drag?.y ?? n.y;
          return {
            id: n.id,
            width: dims.get(n.id)?.width ?? DEFAULT_NODE_W,
            height: dims.get(n.id)?.height ?? DEFAULT_NODE_H,
            x,
            y,
            pinned: x !== undefined && y !== undefined,
            ...galaxyNodeExtras(n.id),
          };
        }),
      [visibleNodes, dims, dragPositions, galaxyNodeExtras],
    );

    // Live-simulation mode's own continuous layout (see useGalaxySimulation). Builds
    // unconditionally (empty when not live-active) so the hook's own call below has stable inputs
    // across renders regardless of whether live mode is currently on.
    const liveLayoutNodes = useMemo<GalaxyLayoutNode[]>(() => {
      if (!liveActive) return [];
      return buildGalaxyLayoutNodes();
    }, [liveActive, buildGalaxyLayoutNodes]);

    const liveLayoutEdges = useMemo(() => {
      if (!liveActive) return [];
      return (edges ?? []).map((e) => ({
        source: e.sourceId,
        target: e.targetId,
        structural: safeIsStructuralEdge(isStructuralEdge, e),
      }));
    }, [liveActive, edges, isStructuralEdge, layout]);

    // Topology-only half of the boundary-circle grouping (see the static engine-layout effect's
    // own galaxy branch above, which this mirrors) — depends on `forest`, not on positions, so it
    // stays cheap to recompute every live-simulation tick below rather than needing its own
    // separate effect/state.
    const galaxyLeafToGroup = useMemo(() => {
      if (!liveActive) return null;
      return galaxyDiscGroups(forest.roots, forest.childrenOf);
    }, [liveActive, forest]);

    // While live simulation owns computedPositions, it must also own clusterBoundaries — the
    // static effect above no-ops for galaxy whenever live is active (see liveActiveRef), so
    // nothing else keeps the rendered boundary circles in sync with nodes moving in real time.
    // Skipped entirely when boundaries aren't shown at all, since recomputing them is otherwise
    // pure waste on every single animation frame.
    const handleLiveTick = useCallback(
      (positions: Map<string, { x: number; y: number }>) => {
        setComputedPositions(positions);
        if (!showClusterBoundaries || !galaxyLeafToGroup) return;
        const radiusOf = galaxyBoundaryRadiusOf;
        setClusterBoundaries(
          galaxySystemCircles(positions, galaxyLeafToGroup, radiusOf),
        );
      },
      [showClusterBoundaries, galaxyLeafToGroup, galaxyBoundaryRadiusOf],
    );

    // Whether live simulation's frame loop is running (it stops once nodes settle and restarts on
    // a wake, e.g. a drag). Drives the "simulating" layout state.
    const [simulationRunning, setSimulationRunning] = useState(false);
    const { wake: wakeGalaxySimulation } = useGalaxySimulation({
      active: liveActive,
      nodes: liveLayoutNodes,
      edges: liveLayoutEdges,
      // galaxySimulationStep caches its own construction per structure and aspect ratio, so the
      // per-frame cost is just the ease toward home (the old pre-resolved aspect scale is gone).
      options: {
        nodeMargin,
        aspectRatio: galaxyAspectRatio,
      },
      onTick: handleLiveTick,
      initialPositions: computedPositions,
      onRunningChange: setSimulationRunning,
      session: galaxySessionRef.current!,
    });

    const layoutState: GraphLayoutState = layoutComputing
      ? "computing"
      : liveActive && simulationRunning
        ? "simulating"
        : "idle";

    // Reports layoutState changes. The callback is read through a ref (as usePanZoom does for
    // onViewportChange), so an inline callback never re-fires it; only a real change does.
    const onLayoutStateChangeRef = useRef(onLayoutStateChange);
    onLayoutStateChangeRef.current = onLayoutStateChange;
    const reportedLayoutStateRef = useRef<GraphLayoutState>("idle");
    useEffect(() => {
      if (reportedLayoutStateRef.current === layoutState) return;
      reportedLayoutStateRef.current = layoutState;
      try {
        onLayoutStateChangeRef.current?.(layoutState);
      } catch (error) {
        console.error("Error in onLayoutStateChange callback:", error);
      }
    }, [layoutState]);

    // While an engine run is pending, a node it has not placed yet (the first layout, or a node
    // just added) is hidden, with its edges, instead of being drawn at the origin; every node
    // that already has a position keeps it until the new result lands. Once the run applies,
    // anything still unplaced falls back to the origin as before.
    const unplacedNodeIds = useMemo(() => {
      const unplaced = new Set<string>();
      if (!layoutComputing) return unplaced;
      for (const n of visibleNodes) {
        if (n.x !== undefined && n.y !== undefined) continue;
        if (dragPositions.has(n.id) || computedPositions.has(n.id)) continue;
        unplaced.add(n.id);
      }
      return unplaced;
    }, [layoutComputing, visibleNodes, dragPositions, computedPositions]);

    // Track the rendered container size so the auto-center effect can react to it.
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const ro = new ResizeObserver((entries) => {
        const { width, height } = entries[0].contentRect;
        if (width > 0 && height > 0) setContainerSize({ width, height });
      });
      ro.observe(container);
      return () => ro.disconnect();
    }, []);

    // Keeps isFullscreen in sync with the platform's own fullscreen state regardless of how it
    // changed — Esc, browser chrome's own exit control, or another element entirely taking over
    // fullscreen would otherwise leave GraphToolbar's button showing the wrong icon.
    useEffect(() => {
      const syncFullscreen = () => {
        const target = fullscreenContainerRef?.current ?? containerRef.current;
        const nowFullscreen = document.fullscreenElement === target;
        setIsFullscreen(nowFullscreen);
        if (pendingFullscreenFitTimeoutRef.current !== null) {
          clearTimeout(pendingFullscreenFitTimeoutRef.current);
          pendingFullscreenFitTimeoutRef.current = null;
        }
        if (nowFullscreen) {
          // Only on entry — on exit, the resize re-anchor effect below already keeps whatever was
          // centered on screen in view, which reads better than snapping to a from-scratch fit.
          pendingFullscreenFitRef.current = true;
          // Bounds how long the pending fit stays armed waiting for containerSize to report the
          // transition's own resize (see pendingFullscreenFitRef's own comment for why an
          // unbounded wait is a bug). 500ms comfortably covers a real fullscreen-transition
          // reflow — typically one or two frames, with margin for a slower device or an animated
          // OS-level fullscreen transition — while still being short enough that anything arriving
          // after it is clearly a later, unrelated resize rather than this transition's own. If no
          // resize lands in time, there's nothing to fit differently than what's already on screen.
          pendingFullscreenFitTimeoutRef.current = setTimeout(() => {
            pendingFullscreenFitRef.current = false;
            pendingFullscreenFitTimeoutRef.current = null;
          }, 500);
        } else {
          // Nothing still armed from a fullscreen session that's now over should survive to fire
          // against some later, unrelated resize either.
          pendingFullscreenFitRef.current = false;
        }
      };
      document.addEventListener("fullscreenchange", syncFullscreen);
      return () => {
        document.removeEventListener("fullscreenchange", syncFullscreen);
        if (pendingFullscreenFitTimeoutRef.current !== null)
          clearTimeout(pendingFullscreenFitTimeoutRef.current);
      };
    }, [fullscreenContainerRef]);

    // The maximized fallback: pins the target over the page while `maximized`, restoring its own
    // inline styles after. Entry arms the same fit-on-enter as native fullscreen; the resize it
    // causes lands through containerSize. Leaving on Escape is the overlay stack's job (below).
    useEffect(() => {
      if (!maximized) return;
      const target = fullscreenContainerRef?.current ?? containerRef.current;
      if (!target) return;
      const saved = target.getAttribute("style");
      Object.assign(target.style, {
        position: "fixed",
        inset: "0",
        width: "100vw",
        height: "100dvh",
        zIndex: "2147483000",
      });
      target.setAttribute("data-graph-maximized", "");
      // A Modal, Drawer or CommandPalette opened inside renders here, not on document.body under the pinned view.
      target.setAttribute(OVERLAY_ROOT_ATTR, "");
      pendingFullscreenFitRef.current = true;
      const timeout = setTimeout(() => {
        pendingFullscreenFitRef.current = false;
      }, 500);
      return () => {
        clearTimeout(timeout);
        target.removeAttribute("data-graph-maximized");
        target.removeAttribute(OVERLAY_ROOT_ATTR);
        if (saved === null) target.removeAttribute("style");
        else target.setAttribute("style", saved);
        pendingFullscreenFitRef.current = false;
      };
    }, [maximized, fullscreenContainerRef]);

    // Escape leaves the maximized view only when nothing sits above it: a Modal, ConfirmDialog or
    // Drawer opened over the graph is higher on the shared stack and closes first. The canvas's own
    // popover/selection Escape (handleCanvasKeyDown) stops the event before it reaches the stack.
    useOverlayEscape(maximized, () => setMaximized(false));

    const toggleFullscreen = useCallback(() => {
      const target = fullscreenContainerRef?.current ?? containerRef.current;
      if (maximized) {
        setMaximized(false);
        return;
      }
      if (!target) return;
      if (typeof target.requestFullscreen !== "function" || document.fullscreenEnabled === false) {
        setMaximized(true);
        return;
      }
      // Both calls return a Promise that rejects if the platform refuses (no permissions-policy
      // grant, target detached/mid-unmount, an ancestor is inside a restrictive iframe, ...) —
      // reachable in practice specifically because fullscreenContainerRef makes the target
      // consumer-supplied rather than always GraphCanvas's own attached root. Swallowed rather
      // than surfaced as a component-level error state: the toolbar button doing nothing IS the
      // correct visible behavior when the platform says no, same as it already silently does
      // nothing when requestFullscreen/exitFullscreen aren't defined at all (the `?.` above). The
      // warn is so a consumer who passed a bad ref has something to go on instead of a bare
      // unhandled-rejection console entry with no attribution to this prop.
      if (document.fullscreenElement === target) {
        document.exitFullscreen?.()?.catch((err: unknown) => {
          console.warn("GraphCanvas: exitFullscreen() was rejected", err);
        });
      } else {
        target.requestFullscreen()?.catch((err: unknown) => {
          console.warn(
            "GraphCanvas: requestFullscreen() was rejected for the fullscreenContainerRef (or default root) target",
            err,
          );
        });
      }
    }, [fullscreenContainerRef, maximized]);

    // layout="layer-lanes": lane positions and bands from the measured node sizes. Synchronous
    // (no engine run): it is cheap, and recomputes only when the index, layout, hidden layers,
    // lane options or measurements change.
    const lanesLayoutResult = lanesGraph?.layout ?? null;
    const lanesLayoutPending = lanesGraph?.layoutPending === true;
    const lanesHiddenLayers = lanesFilters?.hiddenLayers;
    const laneOrientation = laneOptions?.orientation;
    const laneOrder = laneOptions?.order;
    const laneMaxRowWidth = laneOptions?.maxRowWidth;
    const laneGutter = laneOptions?.skipLayerRouting === "gutter";
    const laneCrossLinks = useMemo(() => (laneGutter && laneData ? laneData.links.filter((l) => l.cross) : null), [laneGutter, laneData]);
    // Gap sizes come from the cross links on drawn layers, before the category, pair and intra
    // filters, so a filter change never re-lays out the lanes (filtering only removes tracks).
    const laneGapLinks = useMemo(() => {
      if (!laneGutter || !lanesIndex) return null;
      const hidden = new Set(lanesHiddenLayers);
      const shown = (id: string) => {
        const layerId = lanesIndex.nodeById.get(id)?.layerId;
        return layerId !== undefined && !hidden.has(layerId);
      };
      return lanesIndex.links.filter((l) => l.cross && shown(l.sourceId) && shown(l.targetId));
    }, [laneGutter, lanesIndex, lanesHiddenLayers]);
    const laneLayout = useMemo(() => {
      if (!lanesIndex || dims.size === 0) return null;
      return layoutLanes(lanesIndex, lanesLayoutResult, {
        orientation: laneOrientation,
        order: laneOrder,
        maxRowWidth: laneMaxRowWidth,
        hiddenLayers: lanesHiddenLayers,
        // Vertical chips: keep room beside each column for the name tags.
        sideRoomOf: laneCompact && laneOrientation === "vertical" ? (id) => laneTagRoom(lanesIndex.nodeById.get(id)?.displayLabel ?? "") : undefined,
        sizeOf: (id) => dims.get(id) ?? { width: DEFAULT_NODE_W, height: DEFAULT_NODE_H },
        // Gutter routing: gaps wide enough for their tracks.
        skipLayerRouting: laneGutter ? "gutter" : "direct",
        gutterLinks: laneGapLinks ?? undefined,
      });
    }, [lanesIndex, lanesLayoutResult, lanesHiddenLayers, laneOrientation, laneOrder, laneMaxRowWidth, dims, laneCompact, laneGutter, laneGapLinks]);

    // skipLayerRouting 'gutter': the routes, from live node boxes. Their own memo, so a selection
    // only restyles them. Mid-drag they keep their sides and tracks and only the moved node's
    // stubs follow it; routed afresh on release. Their bounds go into the fit.
    const laneGutterTracksRef = useRef<Map<string, LaneGutterTrack> | null>(null);
    const laneGutterRoutes = useMemo(() => {
      if (!laneCrossLinks || !laneLayout || !lanesIndex) return null;
      const boxOf = (id: string) => {
        const p = dragPositions.get(id) ?? laneLayout.positions.get(id);
        const d = dims.get(id) ?? { width: DEFAULT_NODE_W, height: DEFAULT_NODE_H };
        return p ? { ...p, ...d } : null;
      };
      const held = laneGutterTracksRef.current;
      const routes = nodeDragging && held
        ? retraceLaneGutters(held, boxOf, laneLayout.orientation)
        : routeLaneGutters(laneCrossLinks, boxOf, (id) => lanesIndex.nodeById.get(id)?.layerId, laneLayout);
      laneGutterTracksRef.current = routes.tracks;
      return routes;
    }, [laneCrossLinks, laneLayout, lanesIndex, dragPositions, dims, nodeDragging]);
    const laneGutterBounds = laneGutterRoutes?.bounds ?? null;

    const getNodePosition = useCallback(
      (node: GraphNodeData): { x: number; y: number } => {
        const dragged = dragPositions.get(node.id);
        if (dragged) return dragged;
        const lanePos = laneLayout?.positions.get(node.id);
        if (lanePos) return lanePos;
        // layout="compound" places every node itself; x/y are not pins there.
        if (layout !== "compound" && node.x !== undefined && node.y !== undefined)
          return { x: node.x, y: node.y };
        return computedPositions.get(node.id) ?? { x: 0, y: 0 };
      },
      [dragPositions, computedPositions, laneLayout, layout],
    );

    // Computes the current node bounding box in graph space (world coordinates).
    // Shared by the initial fit/center effect and the imperative zoomToFit().
    const computeBoundingBox = useCallback((): BoundingBox | null => {
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const node of visibleNodes) {
        // Includes any drag override (see getNodePosition) so zoomToFit() after manually
        // repositioning a node reframes to where it actually is, not where the layout put it.
        const pos = getNodePosition(node);
        const d = dims.get(node.id) ?? {
          width: DEFAULT_NODE_W,
          height: DEFAULT_NODE_H,
        };
        minX = Math.min(minX, pos.x - d.width / 2);
        maxX = Math.max(maxX, pos.x + d.width / 2);
        minY = Math.min(minY, pos.y - d.height / 2);
        maxY = Math.max(maxY, pos.y + d.height / 2);
      }
      if (!Number.isFinite(minX)) return null;
      // layout="compound": frame the group rectangles too, not just the nodes inside them.
      if (layout === "compound") {
        for (const g of computedGroups.values()) {
          minX = Math.min(minX, g.x - g.width / 2);
          maxX = Math.max(maxX, g.x + g.width / 2);
          minY = Math.min(minY, g.y - g.height / 2);
          maxY = Math.max(maxY, g.y + g.height / 2);
        }
      }
      // layout="layer-lanes": frame the lane bands too, not just the nodes inside them.
      if (laneLayout && laneLayout.bands.length > 0) {
        minX = Math.min(minX, laneLayout.bounds.minX);
        maxX = Math.max(maxX, laneLayout.bounds.maxX);
        minY = Math.min(minY, laneLayout.bounds.minY);
        maxY = Math.max(maxY, laneLayout.bounds.maxY);
      }
      if (laneGutterBounds) {
        minX = Math.min(minX, laneGutterBounds.minX);
        maxX = Math.max(maxX, laneGutterBounds.maxX);
        minY = Math.min(minY, laneGutterBounds.minY);
        maxY = Math.max(maxY, laneGutterBounds.maxY);
      }
      return { minX, maxX, minY, maxY };
    }, [visibleNodes, dims, getNodePosition, laneLayout, laneGutterBounds, layout, computedGroups]);

    // The decoration circles currently rendered (same conditions as the render layers below):
    // cluster/trunk boundaries and radial-tree hierarchy rings. They can reach well past the
    // nodes they enclose — a radial-tree trunk boundary especially — so fitView and zoomToFit()
    // frame them too. Plain (non-fit) centering still uses the node box alone.
    const renderedDecorationCircles = useMemo(() => {
      const circles: Array<{ x: number; y: number; r: number }> = [];
      if (showClusterBoundaries) circles.push(...clusterBoundaries.values());
      if (showHierarchyRings)
        for (const ring of ringGeometry) circles.push({ x: ring.cx, y: ring.cy, r: ring.r });
      return circles;
    }, [showClusterBoundaries, clusterBoundaries, showHierarchyRings, ringGeometry]);

    // The boxes of the edge labels drawn at rest (a "no-room" label is hidden, so it is left out),
    // written where the labels are placed (further down) and read by the fit paths, so
    // fitView and zoomToFit() frame the labels as well as the nodes (#520).
    const fitLabelBoxesRef = useRef<Array<{ x: number; y: number; width: number; height: number }>>([]);
    // The vertices of the routes actually drawn: an edge with an endpoint being dragged has none (it
    // falls back to a live bezier, as in effectiveRoutes below), so its stale route is not framed.
    const routeFitPoints = useMemo(() => {
      const pts: Array<{ x: number; y: number }> = [];
      for (const e of edges ?? []) {
        const r = computedRoutes.get(e.id);
        if (r && !dragPositions.has(e.sourceId) && !dragPositions.has(e.targetId)) pts.push(...r.points);
      }
      return pts;
    }, [computedRoutes, dragPositions, edges]);
    const withFitDecorations = useCallback(
      (bbox: BoundingBox): BoundingBox =>
        extendBoundingBoxByRects(
          extendBoundingBoxByPoints(
            extendBoundingBoxByCircles(bbox, renderedDecorationCircles),
            // A trunk or a bend can run outside the outermost node; the fit frames the routes too.
            routeFitPoints,
          ),
          fitLabelBoxesRef.current,
        ),
      [renderedDecorationCircles, routeFitPoints],
    );

    // Auto-center (or fit) the node bounding box once positions and dims are ready.
    // Runs once — re-centering on later prop changes would fight user pan/zoom.
    useEffect(() => {
      if (didCenterRef.current) return;
      if (!containerSize || dims.size === 0 || visibleNodes.length === 0)
        return;
      // 'manual' has no engine layout to wait on. 'force'/'organic'/'galaxy'/'force-clustered'/'radial-tree'
      // all compute positions asynchronously (see the engine-layout effect above) — without waiting
      // for them here too, this could run with computedPositions still empty, every node falling
      // back to {x:0,y:0}, and fit/center on that degenerate single-point box instead of the real layout.
      if (
        (layout === "force" ||
          layout === "organic" ||
          layout === "orthogonal" ||
          layout === "galaxy" ||
          layout === "force-clustered" ||
          layout === "radial-tree" ||
          layout === "compound") &&
        (computedPositions.size === 0 || computedLayout !== layout)
      )
        return;
      // layer-lanes: wait for an asynchronous in-layer layout (large graphs), whose order
      // replaces the fallback one, so the fit frames the lanes as they settle.
      if (layout === "layer-lanes" && lanesLayoutPending) return;

      const bbox = computeBoundingBox();
      if (!bbox) return;

      didCenterRef.current = true;
      setMountCenterDone(true);

      // initialViewport, or a setViewport() made before now, replaces the fit/centre. The node
      // already selected counts as handled, so centerOnSelect doesn't pan straight off it.
      const restore = pendingMountViewportRef.current;
      pendingMountViewportRef.current = null;
      if (restore && applyViewport(restore.viewport)) {
        mountRestoredRef.current = true;
        prevCenterSelectedIdRef.current = selectedNodeId;
        afterProgrammaticMove(restore.silent ? null : { kind: "imperative" });
      } else if (fitView) {
        const fit = computeFitViewport(
          withFitDecorations(bbox),
          containerSize.width,
          containerSize.height,
          fitPadding,
          minZoom,
          maxZoom,
        );
        zoomTo(fit.zoom);
        panTo(fit.panX, fit.panY);
        afterProgrammaticMove({ kind: "fit", reason: "mount" });
      } else {
        const centroidX = (bbox.minX + bbox.maxX) / 2;
        const centroidY = (bbox.minY + bbox.maxY) / 2;
        panTo(
          containerSize.width / 2 - centroidX * viewport.zoom,
          containerSize.height / 2 - centroidY * viewport.zoom,
        );
        afterProgrammaticMove({ kind: "fit", reason: "mount" });
      }
    }, [
      containerSize,
      dims,
      computedPositions,
      visibleNodes,
      layout,
      viewport.zoom,
      panTo,
      zoomTo,
      applyViewport,
      afterProgrammaticMove,
      selectedNodeId,
      fitView,
      fitPadding,
      computeBoundingBox,
      computedLayout,
      withFitDecorations,
      lanesLayoutPending,
    ]);

    // Tracks the selectedNodeId centerOnSelect last reacted to, so it only pans on a
    // genuine CHANGE — never repeatedly on every render, which would fight a user's own
    // pan away from the selected node. Written only once a pan actually happens (or the
    // selection is explicitly cleared) — NOT the instant selectedNodeId changes — so an id
    // that isn't in visibleNodes yet (e.g. a nav-tree selection inside a currently-collapsed
    // subtree the consumer is about to expand) keeps retrying on later renders instead of
    // being silently marked "handled" with no pan ever having happened.
    const prevCenterSelectedIdRef = useRef<string | undefined>(undefined);

    // centerOnSelect (opt-in, see its own prop doc) — pans to keep selectedNodeId
    // centered whenever it changes, once the initial mount center/fit above has run.
    //
    // Gated on `mountCenterDone` STATE, not `didCenterRef` directly, despite the mount effect
    // above setting the ref synchronously the instant it runs: this effect can fire in that
    // exact same commit (both effects share containerSize as a dependency, so the render that
    // first satisfies the mount effect's guards also re-runs this one), and a live ref read
    // sees the sibling effect's synchronous write immediately — but `viewport.zoom` in THIS
    // effect's own closure is still the PRE-fit value, since zoomTo()/panTo() only schedule a
    // state update for next render. Reading a ref would let this effect pan using that stale
    // zoom, and it would never get another chance to correct it (the id guard right below
    // marks the selection "handled" on this same, wrong, run). Gating on state instead means
    // this effect's own closure still sees `mountCenterDone === false` on that first shared
    // commit (state updates from a sibling effect in the same flush aren't visible until the
    // NEXT render) — so it correctly bails out and waits for the following render, where both
    // `mountCenterDone` and `viewport.zoom` are the fit-adjusted values.
    useEffect(() => {
      if (!centerOnSelect) return;
      if (!mountCenterDone) return;
      if (locked) return;
      if (selectedNodeId === prevCenterSelectedIdRef.current) return;
      if (!selectedNodeId) {
        prevCenterSelectedIdRef.current = undefined;
        return;
      }
      if (!containerSize) return;
      const node = visibleNodes.find((n) => n.id === selectedNodeId);
      if (!node) return;
      prevCenterSelectedIdRef.current = selectedNodeId;
      const pos = getNodePosition(node);
      panTo(
        containerSize.width / 2 - pos.x * viewport.zoom,
        containerSize.height / 2 - pos.y * viewport.zoom,
      );
      afterProgrammaticMove({ kind: "center-on-select", nodeId: selectedNodeId });
    }, [
      centerOnSelect,
      mountCenterDone,
      selectedNodeId,
      locked,
      containerSize,
      visibleNodes,
      getNodePosition,
      viewport.zoom,
      panTo,
      afterProgrammaticMove,
    ]);

    // Re-anchors pan whenever the container's own rendered size changes after that initial
    // auto-center/fit — entering/exiting the Fullscreen API is the main trigger (the container
    // jumps from its normal in-page size to the full screen, or back), but a window resize or a
    // host layout change (a collapsing sidebar, say) hits this too. Without this, pan is a raw
    // top-left-anchored offset that goes stale the instant the container's size changes: the same
    // pan/zoom values suddenly describe a completely different visible region once the container
    // itself is a different size, snapping whatever was centered on screen off to one side (or
    // out of view entirely) instead of keeping it in view.
    useEffect(() => {
      const prev = prevContainerSizeRef.current;
      prevContainerSizeRef.current = containerSize;
      if (!didCenterRef.current || !prev || !containerSize) return;
      if (
        prev.width === containerSize.width &&
        prev.height === containerSize.height
      )
        return;
      const centerWorldX = (prev.width / 2 - viewport.x) / viewport.zoom;
      const centerWorldY = (prev.height / 2 - viewport.y) / viewport.zoom;
      panTo(
        containerSize.width / 2 - centerWorldX * viewport.zoom,
        containerSize.height / 2 - centerWorldY * viewport.zoom,
      );
    }, [containerSize, viewport.x, viewport.y, viewport.zoom, panTo]);

    // Redraws the galaxy layout when the container's aspect ratio actually changes (see
    // galaxyAspectRatio's own docs for the rounding/threshold) and pan/zoom isn't locked — the
    // "redraw to fit the new boundaries" half of aspect-ratio awareness; the static engine-layout
    // effect above only ever *reads* the current ratio when it happens to run for some other
    // reason, it never reruns just because the ratio changed. Declared after the resize re-anchor
    // effect above on purpose: both can fire in the same commit (a resize that both changes size
    // and crosses an aspect-ratio bucket), and this effect's fresh relayout-driven pan/zoom must
    // win over that one's "just preserve the old center" pan — React runs same-commit effects in
    // declaration order, last state write wins, and both firing is harmless either way (React
    // batches the state updates, so there's no visible intermediate frame).
    const prevGalaxyAspectRatioRef = useRef<number | undefined>(undefined);
    useEffect(() => {
      if (layout !== "galaxy" || galaxyAspectRatio === undefined) return;
      if (prevGalaxyAspectRatioRef.current === galaxyAspectRatio) return;
      if (locked) return;
      if (dims.size === 0) return;
      // Written only once every guard above has passed — i.e. once this run is actually about to
      // act on the new ratio, not preemptively at the top. Writing it early would mark a resize
      // that lands while locked (or before dims are measured) as "already handled" even though no
      // relayout happened; unlocking later re-runs this effect (locked is a dependency below), but
      // prevGalaxyAspectRatioRef.current already equals the current galaxyAspectRatio by then, so
      // the guard above would skip the relayout it was supposed to catch up on — permanently
      // leaving the galaxy shaped for whatever container it had before the resize.
      // The first ratio this sees is part of the initial framing, not a resize (see below).
      const firstRatio = prevGalaxyAspectRatioRef.current === undefined;
      prevGalaxyAspectRatioRef.current = galaxyAspectRatio;

      // Live mode already reads aspectRatio from its own options every tick and eases toward the
      // new shape smoothly via the existing homeStrength mechanism — waking it (in case the loop
      // had gone idle) is enough; a competing one-shot relayout+hard-reframe here would either
      // freeze that transition mid-flight or fight it every subsequent frame.
      if (liveActiveRef.current) {
        wakeGalaxySimulation();
        return;
      }

      const layoutNodes = buildGalaxyLayoutNodes();
      const layoutEdges = (edges ?? []).map((e) => ({
        source: e.sourceId,
        target: e.targetId,
        structural: safeIsStructuralEdge(isStructuralEdge, e),
      }));
      const positions = galaxyLayout(
        layoutNodes,
        layoutEdges,
        { nodeMargin, aspectRatio: galaxyAspectRatio },
        galaxySessionRef.current!,
      );
      setComputedPositions(positions);

      // Boundary circles must track the reshaped positions too — same computation the static
      // engine-layout effect's own galaxy branch already does.
      const leafToGroup = galaxyDiscGroups(forest.roots, forest.childrenOf);
      const radiusOf = galaxyBoundaryRadiusOf;
      const boundaries = galaxySystemCircles(positions, leafToGroup, radiusOf);
      setClusterBoundaries(boundaries);

      // Re-frame using the just-computed `positions` directly, not stale `computedPositions` state
      // (the setComputedPositions call above won't be reflected until next render) — mirrors the
      // mount-time auto-center effect's own fitView/else branching exactly.
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const n of visibleNodes) {
        const p = dragPositions.get(n.id) ??
          positions.get(n.id) ?? { x: 0, y: 0 };
        const d = dims.get(n.id) ?? {
          width: DEFAULT_NODE_W,
          height: DEFAULT_NODE_H,
        };
        minX = Math.min(minX, p.x - d.width / 2);
        maxX = Math.max(maxX, p.x + d.width / 2);
        minY = Math.min(minY, p.y - d.height / 2);
        maxY = Math.max(maxY, p.y + d.height / 2);
      }
      // Leaves a viewport restored at mount (initialViewport / an early setViewport) alone when
      // this is that same initial framing, rather than fitting over it.
      if (Number.isFinite(minX) && containerSize && !(firstRatio && mountRestoredRef.current)) {
        const bbox = { minX, maxX, minY, maxY };
        if (fitView) {
          // Fresh `boundaries`, not renderedDecorationCircles (still last render's); galaxy has
          // no hierarchy rings.
          const fit = computeFitViewport(
            extendBoundingBoxByRects(
              showClusterBoundaries ? extendBoundingBoxByCircles(bbox, boundaries.values()) : bbox,
              fitLabelBoxesRef.current,
            ),
            containerSize.width,
            containerSize.height,
            fitPadding,
            minZoom,
            maxZoom,
          );
          zoomTo(fit.zoom);
          panTo(fit.panX, fit.panY);
        } else {
          const cx = (bbox.minX + bbox.maxX) / 2;
          const cy = (bbox.minY + bbox.maxY) / 2;
          panTo(
            containerSize.width / 2 - cx * viewport.zoom,
            containerSize.height / 2 - cy * viewport.zoom,
          );
        }
        // Before the mount framing has run, that framing follows and reports itself.
        afterProgrammaticMove(
          didCenterRef.current
            ? { kind: "fit", reason: firstRatio ? "mount" : "resize" }
            : null,
        );
      }
    }, [galaxyAspectRatio, layout, locked]);

    // Imperative viewport controls, exposed via useGraphCanvas(). fitToContent is shared by the
    // context's zoomToFit (an app call), the toolbar's fit button, and the fullscreen-entry fit,
    // which differ only in the cause they report to onViewportNavigate.
    const fitToContent = useCallback(
      (padding: number | undefined, cause: GraphViewportCause) => {
        const bbox = computeBoundingBox();
        if (!bbox || !containerSize) return;
        const fit = computeFitViewport(
          withFitDecorations(bbox),
          containerSize.width,
          containerSize.height,
          padding ?? fitPadding,
          minZoom,
          maxZoom,
        );
        zoomTo(fit.zoom);
        panTo(fit.panX, fit.panY);
        afterProgrammaticMove(cause);
      },
      [
        computeBoundingBox,
        withFitDecorations,
        containerSize,
        fitPadding,
        minZoom,
        maxZoom,
        zoomTo,
        panTo,
        afterProgrammaticMove,
      ],
    );
    const zoomToFit = useCallback(
      (padding?: number) => fitToContent(padding, { kind: "imperative" }),
      [fitToContent],
    );

    // layout="layer-lanes": switching between labeled boxes and chips resizes the lanes, so a
    // fitView canvas fits again once the new sizes are measured and laid out.
    const laneRefitRef = useRef<boolean | null>(null);
    const prevLaneCompactRef = useRef(laneCompact);
    useEffect(() => {
      if (prevLaneCompactRef.current === laneCompact) return;
      prevLaneCompactRef.current = laneCompact;
      if (fitView && didCenterRef.current) laneRefitRef.current = laneCompact;
    }, [laneCompact, fitView]);
    useEffect(() => {
      // Wait until this render's dims (and so laneLayout) are the ones measured in the new mode.
      const measured = dimsCompactRef.current;
      if (laneRefitRef.current !== laneCompact || measured.dims !== dims || measured.compact !== laneCompact) return;
      laneRefitRef.current = null;
      if (!locked) fitToContent(undefined, { kind: "fit", reason: "layout" });
    }, [laneLayout, laneCompact, dims, fitToContent, locked]);

    // layout="layer-lanes" keyboard: arrow keys move between lane nodes (laneNavTarget), with one
    // Tab stop for them all (roving focus). Only the default lane node takes part.
    const laneKeys = lanesMode && !renderNode;
    // Reading order from live positions, so a dragged node is read where it now sits.
    const laneNav = useMemo(() => {
      if (!laneKeys || !laneLayout || !lanesIndex) return null;
      const positions = dragPositions.size
        ? new Map([...laneLayout.positions].map(([id, p]) => [id, dragPositions.get(id) ?? p]))
        : laneLayout.positions;
      return laneNavIndex({ ...laneLayout, positions }, (id) => lanesIndex.nodeById.get(id)?.layerId);
    }, [laneKeys, laneLayout, lanesIndex, dragPositions]);
    const laneLinked = useMemo(() => {
      if (!laneKeys || !laneData) return null;
      const m = new Map<string, string[]>();
      for (const l of laneData.links) {
        if (!l.cross) continue;
        m.set(l.sourceId, [...(m.get(l.sourceId) ?? []), l.targetId]);
        m.set(l.targetId, [...(m.get(l.targetId) ?? []), l.sourceId]);
      }
      return m;
    }, [laneKeys, laneData]);
    const [laneLastFocusId, setLaneLastFocusId] = useState<string | null>(null);
    const laneFocusPosRef = useRef<{ x: number; y: number } | null>(null);
    const focusLaneNode = useCallback((id: string) => {
      const esc = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&");
      containerRef.current?.querySelector<HTMLElement>(`.graph-nodes [data-node-id="${esc}"] .graph-lane-node`)?.focus({ preventScroll: true });
    }, []);
    // Brings a focused lane node into view: the smallest pan that puts its box inside the canvas,
    // with a margin. Covers arrow moves, Tab entry and the hidden-layer hand-off. Not when locked.
    const revealLaneNode = useCallback(
      (id: string) => {
        const container = containerRef.current;
        if (!container) return;
        // Tab focus scrolls the overflow-hidden canvas to show the node; undo that, pan instead.
        if (container.scrollLeft || container.scrollTop) container.scrollTo(0, 0);
        const p = dragPositions.get(id) ?? laneLayout?.positions.get(id);
        if (locked || !p) return;
        const d = dims.get(id) ?? { width: DEFAULT_NODE_W, height: DEFAULT_NODE_H };
        const vp = getViewport();
        const M = 24;
        const left = vp.x + (p.x - d.width / 2) * vp.zoom;
        const right = vp.x + (p.x + d.width / 2) * vp.zoom;
        const top = vp.y + (p.y - d.height / 2) * vp.zoom;
        const bottom = vp.y + (p.y + d.height / 2) * vp.zoom;
        const shift = (lo: number, hi: number, size: number) => (lo < M ? M - lo : hi > size - M ? Math.max(M - lo, size - M - hi) : 0);
        const dx = shift(left, right, container.clientWidth);
        const dy = shift(top, bottom, container.clientHeight);
        if (!dx && !dy) return;
        panTo(vp.x + dx, vp.y + dy);
        afterProgrammaticMove(null);
      },
      [dragPositions, laneLayout, locked, dims, getViewport, panTo, afterProgrammaticMove],
    );
    const onLaneFocusChange = useCallback(
      (id: string | null) => {
        setLaneFocusId(id);
        if (!id) return;
        setLaneLastFocusId(id);
        laneFocusPosRef.current = dragPositions.get(id) ?? laneLayout?.positions.get(id) ?? null;
        revealLaneNode(id);
      },
      [laneLayout, dragPositions, revealLaneNode],
    );
    const handleLaneNavigate = useCallback(
      (id: string, key: string) => {
        if (!laneNav) return false;
        const move = laneNavMove(key, laneNav.orientation);
        if (!move) return false;
        const node = visibleNodes.find((n) => n.id === id);
        const target = laneNavTarget(
          laneNav,
          id,
          move,
          (nid) => {
            const n = nid === id ? node : visibleNodes.find((v) => v.id === nid);
            return n ? getNodePosition(n) : undefined;
          },
          (nid) => laneLinked?.get(nid) ?? [],
        );
        if (target) focusLaneNode(target);
        return true; // consumed at a lane's end too, so the canvas doesn't pan instead
      },
      [laneNav, laneLinked, visibleNodes, getNodePosition, focusLaneNode],
    );
    // The one Tab stop: the focused node, else the selection, else the last focused, else the first.
    const laneTabStop = useMemo(() => {
      if (!laneNav) return null;
      const shown = (id: string | null | undefined): id is string => !!id && laneNav.laneOf.has(id);
      if (shown(laneFocusId)) return laneFocusId;
      if (shown(lanesSelectedId)) return lanesSelectedId;
      if (shown(laneLastFocusId)) return laneLastFocusId;
      return laneNav.lanes.find((ids) => ids.length > 0)?.[0] ?? null;
    }, [laneNav, laneFocusId, lanesSelectedId, laneLastFocusId]);
    // The focused node left the drawing (its layer was hidden, a filter dropped it): its blur never
    // comes, so move focus to the node now nearest where it was, if focus hasn't gone elsewhere.
    useEffect(() => {
      if (!laneFocusId || laneNav?.laneOf.has(laneFocusId)) return;
      const was = laneFocusPosRef.current;
      const active = typeof document !== "undefined" ? document.activeElement : null;
      const lost = !active || active === document.body || !!containerRef.current?.contains(active);
      let next: string | null = null;
      if (laneNav && laneLayout && was && lost) {
        let best = Infinity;
        for (const [id, p] of laneLayout.positions) {
          if (!laneNav.laneOf.has(id)) continue;
          const d = Math.hypot(p.x - was.x, p.y - was.y);
          if (d < best) [best, next] = [d, id];
        }
      }
      setLaneFocusId(null);
      if (next) focusLaneNode(next);
    }, [laneFocusId, laneNav, laneLayout, focusLaneNode]);
    const laneHintId = `${rawId.replace(/:/g, "")}-lane-keys`;

    // Fulfills pendingFullscreenFitRef once the container's real, post-transition size has
    // actually landed — containerSize only updates via the ResizeObserver effect above once the
    // browser finishes resizing the fullscreened element, so this is the first point a fit against
    // accurate dimensions is possible. Skipped while locked, matching every other automatic
    // pan/zoom effect in this file (the aspect-ratio redraw effect above included) — locked means
    // the user opted out of automatic viewport changes, entering fullscreen doesn't override that.
    useEffect(() => {
      if (!pendingFullscreenFitRef.current || !containerSize) return;
      pendingFullscreenFitRef.current = false;
      if (locked) return;
      fitToContent(undefined, { kind: "fit", reason: "fullscreen" });
    }, [containerSize, fitToContent, locked]);

    // See GraphCanvasContextValue.zoomBy's own docs — anchors at the container's visual center
    // instead of setZoom's raw "wherever world (0,0) projects to" behavior.
    const zoomByCentred = useCallback(
      (factor: number) => {
        if (!containerSize) {
          zoomTo(viewport.zoom * factor);
          return;
        }
        zoomTo(
          viewport.zoom * factor,
          containerSize.width / 2,
          containerSize.height / 2,
        );
      },
      [containerSize, viewport.zoom, zoomTo],
    );

    // The context's viewport setters are app calls, so each reports { kind: 'imperative' }.
    const zoomBy = useCallback(
      (factor: number) => {
        zoomByCentred(factor);
        afterProgrammaticMove({ kind: "imperative" });
      },
      [zoomByCentred, afterProgrammaticMove],
    );
    const setZoomImperative = useCallback(
      (zoom: number) => {
        zoomTo(zoom);
        afterProgrammaticMove({ kind: "imperative" });
      },
      [zoomTo, afterProgrammaticMove],
    );
    const setPanImperative = useCallback(
      (x: number, y: number) => {
        panTo(x, y);
        afterProgrammaticMove({ kind: "imperative" });
      },
      [panTo, afterProgrammaticMove],
    );

    // The built-in GraphToolbar's versions (see GraphToolbarActionsContext): zoom in/out is a
    // user step, like the keyboard's + and -, so it feeds onViewportDwell instead of reporting a
    // navigation; zoom-to-fit reports { kind: 'fit', reason: 'toolbar' }.
    const toolbarActions = useMemo(
      () => ({
        zoomBy: (factor: number) => {
          zoomByCentred(factor);
          handleUserGesture("change");
          handleUserGesture("end");
        },
        zoomToFit: () => fitToContent(undefined, { kind: "fit", reason: "toolbar" }),
      }),
      [zoomByCentred, handleUserGesture, fitToContent],
    );

    const handleEdgeHoverEnd = useCallback((id: string) => {
      setHoveredEdgeId((current) => (current === id ? undefined : current));
    }, []);

    const handleEdgeHoverStart = useCallback((id: string) => {
      setHoveredEdgeId(id);
      if (edgeTooltip) {
        if (tooltipDelayRef.current.edgeTimer)
          clearTimeout(tooltipDelayRef.current.edgeTimer);
        tooltipDelayRef.current.edgeTimer = setTimeout(() => {
          setDelayedHoveredEdgeId(id);
        }, tooltipDelay);
      }
    }, [edgeTooltip, tooltipDelay]);

    const handleEdgeHoverEndWithDelay = useCallback((id: string) => {
      handleEdgeHoverEnd(id);
      if (tooltipDelayRef.current.edgeTimer)
        clearTimeout(tooltipDelayRef.current.edgeTimer);
      setDelayedHoveredEdgeId(undefined);
    }, [handleEdgeHoverEnd]);

    const handleNodeHoverStart = useCallback((id: string) => {
      setHoveredNodeId(id);
      setControlHoldId(undefined);
      setCorridorNodeId(undefined);
      if (nodeTooltip) {
        if (tooltipDelayRef.current.nodeTimer)
          clearTimeout(tooltipDelayRef.current.nodeTimer);
        tooltipDelayRef.current.nodeTimer = setTimeout(() => {
          setDelayedHoveredNodeId(id);
        }, tooltipDelay);
      }
    }, [nodeTooltip, tooltipDelay]);

    const handleNodeHoverEndWithDelay = useCallback((id: string) => {
      setHoveredNodeId((current) =>
        current === id ? undefined : current,
      );
      if (tooltipDelayRef.current.nodeTimer)
        clearTimeout(tooltipDelayRef.current.nodeTimer);
      setDelayedHoveredNodeId(undefined);
    }, []);

    const getNodeRect = useCallback(
      (id: string) => {
        // Only visible nodes resolve — an edge touching a hidden (collapsed-away) node just
        // won't find one here and renders nothing (see GraphEdgeInternal's null guard).
        // layout="compound": an open group resolves to its rectangle, and a node inside a
        // collapsed group to that group's node, so an edge keeps its endpoints through a collapse.
        if (layout === "compound") {
          const g = computedGroups.get(id);
          if (g) return { x: g.x, y: g.y, width: g.width, height: g.height };
          while (hiddenIds.has(id)) {
            const parent = forest.parentOf.get(id);
            if (parent === undefined) break;
            id = parent;
          }
        }
        const node = visibleNodes.find((n) => n.id === id);
        if (!node) {
          // Distinguish a legitimately hidden node (expected, silent) from an id that isn't in
          // `nodes` at all — a real caller bug (a typo, or an edge left dangling after its node
          // was removed) that would otherwise render as "edge just doesn't appear" with no signal,
          // indistinguishable from the collapsed case. GraphEdge (the standalone component) already
          // warns on exactly this; this keeps GraphCanvas's own internal edge renderer consistent
          // with it instead of staying silent. Only scans the full node list on the already-rare
          // not-found path, not on every lookup.
          if (!nodes.some((n) => n.id === id))
            console.warn(`GraphCanvas: node "${id}" not found`);
          return null;
        }
        const pos = getNodePosition(node);
        const d = dims.get(id) ?? {
          width: DEFAULT_NODE_W,
          height: DEFAULT_NODE_H,
        };
        const radius = galaxyRadii?.get(id);
        return { x: pos.x, y: pos.y, width: d.width, height: d.height, ...(radius !== undefined ? { radius } : {}) };
      },
      [nodes, visibleNodes, dims, getNodePosition, galaxyRadii, layout, computedGroups, hiddenIds, forest],
    );

    // Whether a client-space point lies in the node's collapse-control corridor. The point is mapped into the
    // viewport group's own space through its screen transform, so the current zoom, pan and any scale a host
    // ancestor applies are all accounted for.
    const pointerInCorridor = useCallback(
      (id: string, clientX: number, clientY: number) => {
        const rect = getNodeRect(id);
        const ctm = viewportGroupRef.current?.getScreenCTM?.();
        if (!rect || !ctm) return false;
        const m = ctm.inverse();
        return pointInCollapseControlCorridor(
          collapseControlCorridor(rect),
          m.a * clientX + m.c * clientY + m.e,
          m.b * clientX + m.d * clientY + m.f,
        );
      },
      [getNodeRect],
    );

    // A pointer leaving a node that has a collapse control keeps that control open when it leaves into the
    // corridor between the node and the control (the pointer-move check below closes it again).
    const handleNodePointerLeave = useCallback(
      (id: string, e: React.PointerEvent) => {
        handleNodeHoverEndWithDelay(id);
        if (!onToggleCollapse || !(forest.childrenOf.get(id)?.length ?? 0)) return;
        if (pointerInCorridor(id, e.clientX, e.clientY)) setCorridorNodeId(id);
      },
      [handleNodeHoverEndWithDelay, onToggleCollapse, forest, pointerInCorridor],
    );

    // While the control is held open by the corridor, any pointer movement outside the corridor closes it. The
    // listener lives only while corridorNodeId is set, so it is gone once the control unmounts. Nothing here
    // draws or hit-tests anything: the control itself is reached through its own layer (controlHoldId).
    useEffect(() => {
      if (!corridorNodeId) return;
      const close = () => setCorridorNodeId(undefined);
      const onMove = (e: PointerEvent) => {
        if (!pointerInCorridor(corridorNodeId, e.clientX, e.clientY)) close();
      };
      document.addEventListener("pointermove", onMove);
      document.documentElement.addEventListener("pointerleave", close);
      return () => {
        document.removeEventListener("pointermove", onMove);
        document.documentElement.removeEventListener("pointerleave", close);
      };
    }, [corridorNodeId, pointerInCorridor]);

    // Node dragging. Pointer capture is deliberately NOT taken on pointerdown — capturing
    // retargets every subsequent event for that pointer to the capturing element, including the
    // click the browser synthesizes right after pointerup, which would then never reach (and so
    // never bubble past) the node content's own onClick a few levels down, breaking plain
    // click-to-select for every node. Capture is instead taken only once a move has actually
    // crossed DRAG_THRESHOLD — a plain click never captures at all, so it's unaffected — which
    // also keeps later move/up events targeted at this <g> even once the cursor leaves it.
    const handleNodePointerDown = useCallback(
      (e: React.PointerEvent<SVGGElement>, node: GraphNodeData) => {
        if (!draggable) return;
        // Stop this from also being treated as the start of a canvas pan — same guard GraphCanvas's
        // own pointerdown handler already applies for HTML .graph-node content, needed again here
        // because dragging starts from the SVG <g> wrapping it, which that closest() check doesn't
        // otherwise see (the event both starts and is handled here, so it never bubbles that far).
        e.stopPropagation();
        const pos = getNodePosition(node);
        dragStateRef.current = {
          id: node.id,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startX: pos.x,
          startY: pos.y,
          dragging: false,
          target: e.currentTarget,
        };
      },
      [draggable, getNodePosition],
    );

    const handleNodePointerMove = useCallback(
      (e: React.PointerEvent<SVGGElement>) => {
        const state = dragStateRef.current;
        if (!state || state.pointerId !== e.pointerId) return;
        // DRAG_THRESHOLD is screen-space px (same bar handleCanvasPointerUp's background-click
        // check uses) — compare the raw client delta, not the world-space one, or the effective
        // screen threshold silently scales with zoom (a single px of tremor reads as a drag at a
        // heavily zoomed-out fitView; tens of px of dead travel before a node budges at max zoom).
        const screenDx = e.clientX - state.startClientX;
        const screenDy = e.clientY - state.startClientY;
        if (!state.dragging && Math.hypot(screenDx, screenDy) < DRAG_THRESHOLD)
          return;
        const dx = screenDx / viewport.zoom;
        const dy = screenDy / viewport.zoom;
        if (!state.dragging) {
          e.currentTarget.setPointerCapture(e.pointerId);
          setNodeDragging(true);
        }
        state.dragging = true;
        const next = { x: state.startX + dx, y: state.startY + dy };
        setDragPositions((prev) => {
          const updated = new Map(prev);
          updated.set(state.id, next);
          return updated;
        });
        // No-op while live-simulation mode is off. While it's on, this is what lets a "sun" being
        // dragged elastically carry its descendants along in real time rather than only jumping
        // them once the drag ends — see useGalaxySimulation's own wake() docs.
        wakeGalaxySimulation();
      },
      [viewport.zoom, wakeGalaxySimulation],
    );

    const handleNodePointerUp = useCallback(
      (e: React.PointerEvent<SVGGElement>) => {
        const state = dragStateRef.current;
        if (!state || state.pointerId !== e.pointerId) return;
        finalizeDrag(e.type === "pointerup");
      },
      [finalizeDrag],
    );

    // draggable can flip to false mid-gesture (this library's own docs demo exposes exactly this
    // toggle) — onPointerMove/Up/Cancel below are only bound while draggable is true, so React
    // unbinds them immediately and the trailing pointerup/cancel that would otherwise finalize the
    // drag never reaches this component. Without this, that leaves pointer capture unreleased and
    // dragStateRef permanently set — the node reads as stuck mid-drag and onNodeDragEnd never
    // fires despite a real drag having happened. Finalizes exactly like a normal pointerup would,
    // just triggered by the prop change instead of the pointer event.
    useEffect(() => {
      if (draggable) return;
      const state = dragStateRef.current;
      if (!state) return;
      if (state.dragging) {
        try {
          state.target.releasePointerCapture(state.pointerId);
        } catch (err) {
          // The expected case — pointer capture was already released (e.g. by a real pointerup
          // racing this same-tick draggable-toggle-off) — throws a DOMException and is safe to
          // ignore. Anything else (a detached element, a browser-specific quirk) is unexpected
          // enough to be worth a signal rather than disappearing silently.
          if (!(err instanceof DOMException))
            console.warn("GraphCanvas: releasePointerCapture failed", err);
        }
      }
      finalizeDrag(false);
    }, [draggable, finalizeDrag]);

    // Every visible node's rect, for edges to steer their label clear of (see
    // findClearLabelPosition). Recomputes on the same cadence as getNodeRect itself — layout and
    // measurement changes, not pan/zoom/hover — so this doesn't add extra churn beyond that.
    const nodeRects = useMemo(
      () =>
        visibleNodes
          .map((n) => getNodeRect(n.id))
          .filter((r): r is NonNullable<typeof r> => r !== null),
      [visibleNodes, getNodeRect],
    );

    // layout="layer-lanes": every drawn link's emphasis and curve (from live positions, so a
    // dragged node keeps its links), in draw order. Reads only the state's stable parts, so a
    // hover, pan or zoom doesn't redo any of this.
    const lanesLinkEmphasis = lanesGraph?.linkEmphasis;
    const lanesNodeEmphasis = lanesGraph?.nodeEmphasis;
    const laneLinkItems = useMemo(() => {
      if (!laneData || !laneLayout || !lanesLinkEmphasis) return null;
      const boxes = new Map(visibleNodes.map((n) => [n.id, getNodeRect(n.id)]));
      // skipLayerRouting 'gutter': links that skip a lane take their gutter route.
      const gutter = laneGutterRoutes?.curves;
      // intraLinks 'bundled': links within a layer share their row's trunk, except the selection's
      // reach, which draws unbundled (as arcs) on top.
      // Links two or more rows apart have no clear trunk and stay arcs.
      const bundler = laneBundled ? laneBundler([...boxes.values()].filter((b): b is NonNullable<typeof b> => !!b), laneLayout.orientation) : null;
      const items: LaneLinkItem[] = [];
      for (const link of laneData.links) {
        const a = boxes.get(link.sourceId);
        const b = boxes.get(link.targetId);
        if (!a || !b) continue;
        const em = lanesLinkEmphasis(link);
        const gutterCurve = gutter?.get(link.id);
        const trunk = !gutterCurve && bundler && !link.cross && !em.highlighted ? bundler.trunkFor(a, b) : null;
        const curve = gutterCurve ?? (trunk !== null ? laneBundleCurve(a, b, trunk, laneLayout.orientation) : laneLinkCurve(a, b, link.cross, laneLayout.orientation));
        items.push({ link, em, curve, bundled: trunk !== null });
      }
      items.sort((p, q) => p.em.z - q.em.z);
      return { items, byId: new Map(items.map((i) => [i.link.id, i])), trunkBoxes: bundler?.trunkBoxes ?? [] };
    }, [laneData, laneLayout, lanesLinkEmphasis, visibleNodes, getNodeRect, laneGutterRoutes, laneBundled]);

    // layout="layer-lanes", nodeLabels 'reached': name tags for the selection and its reach,
    // beside their chips and off their link ends, placed before the pills so the pills keep
    // clear of them. Mid-drag, the last placement keeps each tag's offset from its node.
    const laneTagsRef = useRef<{ tags: LaneTag[]; dx: number[]; dy: number[] } | null>(null);
    const laneReachTags = useMemo(() => {
      if (!laneCompact || !lanesIndex || !lanesNodeEmphasis || !laneLayout || !laneLinkItems) return null;
      const last = laneTagsRef.current;
      if (nodeDragging && last) {
        return last.tags.flatMap((t, i) => {
          const r = getNodeRect(t.id);
          return r ? [{ ...t, x: r.x + last.dx[i], y: r.y + last.dy[i] }] : [];
        });
      }
      const ids = visibleNodes.filter((n) => {
        const ln = lanesIndex.nodeById.get(n.id);
        return ln && lanesNodeEmphasis(ln).hop !== null;
      }).map((n) => n.id);
      const candidates = laneTagCandidates(lanesIndex, lanesNodeEmphasis, laneLayout, getNodeRect, ids, false);
      // Bundled trunks run just above (beside) the chips, so tags keep off them too.
      const obstacles = [...nodeRects, ...laneLayout.bands.map(laneTitleBox), ...laneLinkEnds(laneLinkItems.items, ids), ...laneLinkItems.trunkBoxes];
      const tags = decorateLaneTags(lanesIndex, lanesNodeEmphasis, placeLaneTags(candidates, obstacles, laneLayout.orientation));
      const at = tags.map((t) => getNodeRect(t.id)!);
      laneTagsRef.current = { tags, dx: tags.map((t, i) => t.x - at[i].x), dy: tags.map((t, i) => t.y - at[i].y) };
      return tags;
    }, [laneCompact, lanesIndex, lanesNodeEmphasis, laneLayout, laneLinkItems, visibleNodes, getNodeRect, nodeRects, nodeDragging]);

    // layout="layer-lanes": predicate pills placed along the curves clear of each other, every
    // node box and the reach tags. `placement` counts placement runs (data-placement, for tests).
    const lanePillsRef = useRef<PlacedEdgeLabel[] | null>(null);
    const lanePlacementRef = useRef(0);
    const laneLinks = useMemo(() => {
      if (!laneLinkItems || !lanesIndex) return null;
      const { items, byId } = laneLinkItems;
      // Mid-drag: keep the last placement, moved onto the live curves; place again on release.
      if (nodeDragging && lanePillsRef.current) {
        const pills = retraceLabels(lanePillsRef.current, (id) => {
          const item = byId.get(id);
          return item?.em.label ? item.curve : undefined;
        });
        return { items, byId, pills, pillById: new Map(pills.map((p) => [p.id, p])), placement: lanePlacementRef.current };
      }
      const pills = placeEdgeLabels(
        items
          .filter((i) => i.em.label && i.link.predicates.length > 0)
          .map((i) => ({
            id: i.link.id,
            text: linkPredicateLabel(i.link, lanesIndex.catalog),
            pointAt: i.curve.pointAt,
            priority: edgeLabelPriority(i.link, i.em),
          })),
        { obstacles: laneReachTags ? [...nodeRects, ...laneReachTags] : nodeRects, size: defaultPillSize },
      );
      lanePillsRef.current = pills;
      lanePlacementRef.current += 1;
      return { items, byId, pills, pillById: new Map(pills.map((p) => [p.id, p])), placement: lanePlacementRef.current };
    }, [laneLinkItems, lanesIndex, nodeRects, nodeDragging, laneReachTags]);

    // intraLinks 'bundled': the hovered or keyboard-focused node's bundled links fan out as arcs,
    // so each is traceable. Drawn only (links, their pills and tags follow; placement doesn't
    // re-run), and never mid-drag, when the dragged node stays hovered.
    const laneFanned = useMemo(() => {
      if (!laneBundled || nodeDragging || !laneLinkItems || !laneLayout) return null;
      const ids = [hoveredNodeId, laneFocusId].filter((id): id is string => !!id);
      if (!ids.length) return null;
      const out = new Map<string, LaneLinkCurve>();
      for (const i of laneLinkItems.items) {
        if (!i.bundled || !(ids.includes(i.link.sourceId) || ids.includes(i.link.targetId))) continue;
        const a = getNodeRect(i.link.sourceId);
        const b = getNodeRect(i.link.targetId);
        if (a && b) out.set(i.link.id, laneLinkCurve(a, b, false, laneLayout.orientation));
      }
      return out.size ? out : null;
    }, [laneBundled, nodeDragging, laneLinkItems, laneLayout, hoveredNodeId, laneFocusId, getNodeRect]);

    // layout="layer-lanes", nodeLabels 'reached': hovered and focused chips get a tag too, placed
    // last (forced) so hovering never moves the pills.
    const laneTags = useMemo(() => {
      if (!laneReachTags || !lanesIndex || !lanesNodeEmphasis || !laneLayout || !laneLinkItems) return null;
      const pinned = [hoveredNodeId, laneFocusId].filter((id): id is string => !!id && !laneReachTags.some((t) => t.id === id));
      if (pinned.length === 0) return laneReachTags;
      const candidates = laneTagCandidates(lanesIndex, lanesNodeEmphasis, laneLayout, getNodeRect, pinned, true);
      const obstacles = [
        ...nodeRects,
        ...laneLayout.bands.map(laneTitleBox),
        ...(laneLinks?.pills ?? []),
        ...laneReachTags,
        // Their link ends as drawn (fanned out when bundled).
        ...laneLinkEnds(laneFanned ? laneLinkItems.items.map((i) => (laneFanned.has(i.link.id) ? { ...i, curve: laneFanned.get(i.link.id)! } : i)) : laneLinkItems.items, pinned),
        ...laneLinkItems.trunkBoxes,
      ];
      return [...laneReachTags, ...decorateLaneTags(lanesIndex, lanesNodeEmphasis, placeLaneTags(candidates, obstacles, laneLayout.orientation))];
    }, [laneReachTags, lanesIndex, lanesNodeEmphasis, laneLayout, laneLinkItems, hoveredNodeId, laneFocusId, getNodeRect, nodeRects, laneLinks, laneFanned]);

    // Edge data by id for the lane link loop (one lookup per link instead of a scan).
    const laneEdgeById = useMemo(
      () => (laneLinks ? new Map(edges.map((e) => [e.id, e])) : null),
      [laneLinks, edges],
    );

    // Batch-route all navigation edges together with overlapping-segment nudging
    // Orthogonal routes to render: none unless layout="orthogonal", and never for an edge whose
    // endpoint is being dragged (that edge falls back to a live bezier until the next layout).
    const effectiveRoutes = useMemo(() => {
      if ((layout !== "orthogonal" && layout !== "compound") || computedRoutes.size === 0) return new Map<string, RoutedEdge>();
      if (dragPositions.size === 0) return computedRoutes;
      const out = new Map<string, RoutedEdge>();
      for (const e of edges ?? []) {
        const r = computedRoutes.get(e.id);
        if (r && !dragPositions.has(e.sourceId) && !dragPositions.has(e.targetId)) out.set(e.id, r);
      }
      return out;
    }, [layout, computedRoutes, dragPositions, edges]);

    // How an edge routes, independent of focus: whether it is structural, its
    // curvature and its pre-computed route. Read by the edge loop and the label placement.
    const edgeRoutingInputs = useCallback(
      (edge: GraphEdge) => {
        // Only isStructuralEdge callers opt into hiding — without it every edge
        // is treated as structural, so this never changes existing behavior.
        const structural = safeIsStructuralEdge(isStructuralEdge, edge);
        return {
          structural,
          curvature: edge.curvature ?? (structural ? structuralEdgeCurvature : undefined),
          preRoutedEdge: effectiveRoutes.get(edge.id),
        };
      },
      [isStructuralEdge, structuralEdgeCurvature, effectiveRoutes],
    );

    // How each edge is drawn right now: absent when it is hidden (non-structural and out of focus,
    // or an endpoint not placed yet), else its routing inputs, its label as shown (focus-only
    // labels dropped) and whether it is in focus. The edge loop draws from it.
    const drawnEdges = useMemo(() => {
      const drawn = new Map<string, ReturnType<typeof edgeRoutingInputs> & { label?: string; focus: boolean }>();
      if (lanesMode) return drawn;
      for (const edge of edges ?? []) {
        const routing = edgeRoutingInputs(edge);
        const touchesFocus =
          edge.sourceId === hoveredNodeId ||
          edge.targetId === hoveredNodeId ||
          edge.id === hoveredEdgeId ||
          edge.sourceId === selectedNodeId ||
          edge.targetId === selectedNodeId ||
          edge.id === selectedEdgeId;
        // Drawn out of focus because the caller's reveal rule says so
        const isRevealed = revealedEdgeIds.has(edge.id);
        const hidden =
          !routing.structural && !showAllRelations && !touchesFocus && !isRevealed;
        // Not rendered at all rather than dimmed to a low opacity — line, marker, and
        // label alike disappear, and it isn't clickable while hidden either.
        if (hidden) continue;
        if (unplacedNodeIds.has(edge.sourceId) || unplacedNodeIds.has(edge.targetId)) continue;
        // Under compound layout every drawn edge has a route from the engine; one without (both
        // ends in one collapsed group, or one end inside the other) is not drawn.
        if (layout === "compound" && !computedRoutes.has(edge.id)) continue;
        drawn.set(edge.id, {
          ...routing,
          label: labelHiddenOutOfFocus(layout, routing.structural, edge, labelOnlyInFocus) && !touchesFocus ? undefined : edge.label,
          focus: touchesFocus,
        });
      }
      return drawn;
    }, [
      lanesMode, edges, edgeRoutingInputs, hoveredNodeId, hoveredEdgeId, selectedNodeId, selectedEdgeId,
      revealedEdgeIds, showAllRelations, unplacedNodeIds, layout, computedRoutes, labelOnlyInFocus,
    ]);

    // The edges whose label is drawn at rest (nothing hovered or selected), as a key. It does not
    // read the focus, so the resting placement below never reruns on hover: hovering moves no
    // resting label (Austin, 2026-11-18: overlap is better than movement).
    const restingLabelKey = useMemo(() => {
      if (lanesMode) return "";
      const ids: string[] = [];
      for (const edge of edges ?? []) {
        if (!edge.label) continue;
        const routing = edgeRoutingInputs(edge);
        if (!routing.structural && !showAllRelations && !revealedEdgeIds.has(edge.id)) continue;
        if (unplacedNodeIds.has(edge.sourceId) || unplacedNodeIds.has(edge.targetId)) continue;
        if (labelHiddenOutOfFocus(layout, routing.structural, edge, labelOnlyInFocus)) continue;
        ids.push(edge.id);
      }
      return ids.join("\u0000");
    }, [lanesMode, edges, edgeRoutingInputs, showAllRelations, revealedEdgeIds, unplacedNodeIds, layout, labelOnlyInFocus]);

    // The labels drawn only because something is in focus (focus-only labels, edges shown only in
    // focus), as a key: placed against the resting labels, never moving them.
    const focusLabelKey = useMemo(() => {
      const resting = new Set(restingLabelKey ? restingLabelKey.split("\u0000") : []);
      const ids: string[] = [];
      for (const [id, d] of drawnEdges) if (d.label && !resting.has(id)) ids.push(id);
      return ids.join("\u0000");
    }, [drawnEdges, restingLabelKey]);

    // Places one set of labels at once (placeEdgeLabelsJointly): no two labels print over each
    // other, and each starts where it would sit alone; only colliding labels move, along their own
    // edge or, off a parallel labelled track, beside their own line. The result carries each edge's
    // route too, so GraphEdgeInternal doesn't route it again.
    // Mid-drag nothing is placed: a label whose route did not change keeps its last spot and state,
    // one whose route moved is hidden ("drag"; a frozen label looks broken). Every label is placed
    // again when the drag ends.
    const placeLabelSet = useCallback(
      (
        key: string,
        held: Map<string, PlacedEdgeLabelGeometry> | null,
        dragging: boolean,
        options: { markNoRoom?: boolean; fixedLabels?: EdgeEndpointRect[] },
      ) => {
        const placed = new Map<string, PlacedEdgeLabelGeometry>();
        if (!key) return placed;
        const ids = new Set(key.split("\u0000"));
        const requests: EdgeLabelRequest[] = [];
        const routes = new Map<string, NonNullable<ReturnType<typeof edgeRouteGeometry>>>();
        const texts = new Map<string, string>();
        for (const edge of edges ?? []) {
          if (!ids.has(edge.id) || !edge.label) continue;
          const routing = edgeRoutingInputs(edge);
          const route = edgeRouteGeometry(
            {
              sourceId: edge.sourceId,
              targetId: edge.targetId,
              sourceAnchor: edge.sourceAnchor,
              targetAnchor: edge.targetAnchor,
              curvature: routing.curvature,
              preRoutedEdge: routing.preRoutedEdge,
            },
            getNodeRect,
          );
          if (!route) continue;
          if (dragging) {
            const last = held?.get(edge.id);
            placed.set(
              edge.id,
              last && last.label === edge.label && samePoints(last.route.points, route.points)
                ? { ...last, route }
                : { route, labelPos: route.mid, label: edge.label, state: "drag" },
            );
            continue;
          }
          routes.set(edge.id, route);
          texts.set(edge.id, edge.label);
          requests.push(edgeLabelRequest(edge.id, edge.label, route, edgeLabelMaxWidth));
        }
        if (!requests.length) return placed;
        const positions = placeEdgeLabelsJointly(requests, nodeRects, { margin: EDGE_LABEL_MARGIN, ...options });
        for (const [id, p] of positions) {
          placed.set(id, {
            route: routes.get(id)!,
            labelPos: { x: p.x, y: p.y },
            label: texts.get(id),
            ...(p.noRoom && { state: "no-room" as const }),
          });
        }
        return placed;
      },
      [edges, edgeRoutingInputs, getNodeRect, nodeRects, edgeLabelMaxWidth],
    );

    // The resting labels, placed together. A label with no spot clear of the nodes and the other
    // labels is hidden at rest ("no-room") and shown when its edge or an endpoint is in focus
    // (Austin, 2026-11-18, every mode).
    const restingPlacementRef = useRef<Map<string, PlacedEdgeLabelGeometry> | null>(null);
    const restingLabelPlacement = useMemo(() => {
      const placed = placeLabelSet(restingLabelKey, restingPlacementRef.current, nodeDragging, { markNoRoom: true });
      restingPlacementRef.current = placed;
      const boxes: Array<{ x: number; y: number; width: number; height: number }> = [];
      for (const p of placed.values()) {
        if (p.state || !p.label) continue;
        const size = edgeLabelSize(p.label, edgeLabelMaxWidth);
        boxes.push({ x: p.labelPos.x, y: p.labelPos.y, width: size.width, height: size.height });
      }
      fitLabelBoxesRef.current = boxes;
      return placed;
    }, [restingLabelKey, nodeDragging, placeLabelSet, edgeLabelMaxWidth]);

    // The labels focus reveals, placed together against the drawn resting labels, which stay put:
    // a revealed label may overlap a resting one, but never moves it.
    const focusPlacementRef = useRef<Map<string, PlacedEdgeLabelGeometry> | null>(null);
    const focusLabelPlacement = useMemo(() => {
      const fixedLabels: EdgeEndpointRect[] = [];
      for (const p of restingLabelPlacement.values()) {
        if (p.state || !p.label) continue;
        const size = edgeLabelSize(p.label, edgeLabelMaxWidth);
        fixedLabels.push({ x: p.labelPos.x, y: p.labelPos.y, width: size.width, height: size.height });
      }
      const placed = placeLabelSet(focusLabelKey, focusPlacementRef.current, nodeDragging, { fixedLabels });
      focusPlacementRef.current = placed;
      return placed;
    }, [focusLabelKey, restingLabelPlacement, nodeDragging, placeLabelSet, edgeLabelMaxWidth]);


    const hierarchyMetaFor = useCallback(
      (id: string): GraphNodeHierarchyMeta => {
        const hasChildren = (forest.childrenOf.get(id)?.length ?? 0) > 0;
        const collapsed = collapsedNodeIds?.has(id) ?? false;
        const hiddenDescendantCount = collapsed
          ? structuralDescendants(id, forest.childrenOf).size
          : 0;
        return {
          hasChildren,
          collapsed,
          hiddenDescendantCount,
          onToggleCollapse: onToggleCollapse
            ? () => onToggleCollapse(id)
            : undefined,
        };
      },
      [forest, collapsedNodeIds, onToggleCollapse],
    );

    const handleNodePopoverOpen = useCallback(
      (node: GraphNodeData, triggeringElement: HTMLElement | SVGElement) => {
        popoverTriggeringElementRef.current = triggeringElement;
        try {
          // Pre-check content before setting state — skip if callback returns null/undefined
          const content = nodePopover
            ? nodePopover(node)
            : (nodeTooltipTrigger === 'click' && nodeTooltip ? nodeTooltip(node) : null);
          if (content !== null && content !== undefined) {
            setActivePopoverNodeId(node.id);
            setActivePopoverEdgeId(undefined);
          }
        } catch (error) {
          console.error("Error in nodePopover/nodeTooltip callback:", error);
          popoverErrorRef.current = true;
          setActivePopoverNodeId(node.id);
          setActivePopoverEdgeId(undefined);
        }
      },
      [nodePopover, nodeTooltip, nodeTooltipTrigger],
    );

    const handleEdgePopoverOpen = useCallback(
      (edge: GraphEdge, triggeringElement: SVGElement) => {
        popoverTriggeringElementRef.current = triggeringElement;
        try {
          // Pre-check content before setting state — skip if callback returns null/undefined
          const content = edgePopover
            ? edgePopover(edge)
            : (edgeTooltipTrigger === 'click' && edgeTooltip ? edgeTooltip(edge) : null);
          if (content !== null && content !== undefined) {
            setActivePopoverEdgeId(edge.id);
            setActivePopoverNodeId(undefined);
          }
        } catch (error) {
          console.error("Error in edgePopover/edgeTooltip callback:", error);
          popoverErrorRef.current = true;
          setActivePopoverEdgeId(edge.id);
          setActivePopoverNodeId(undefined);
        }
      },
      [edgePopover, edgeTooltip, edgeTooltipTrigger],
    );

    const resolveNodeContent = useCallback(
      (node: GraphNodeData, selected: boolean, tooltipId?: string): React.ReactNode => {
        const hierarchy = hierarchyMetaFor(node.id);
        const isPopoverOpen = activePopoverNodeId === node.id;
        // Node has a popover/click-triggered tooltip if nodePopover exists OR nodeTooltipTrigger is 'click'
        const hasNodePopoverOrClickTooltip = nodePopover || (nodeTooltipTrigger === 'click' && nodeTooltip);
        const nodeProps = {
          nodeId: node.id,
          tooltipId,
          onSelect: onNodeSelect,
          onPopoverOpen: hasNodePopoverOrClickTooltip ? (triggeringElement: HTMLElement) => handleNodePopoverOpen(node, triggeringElement) : undefined,
        };
        if (renderNode)
          return safeRenderNodeCallback(renderNode, node, selected, hierarchy, nodeProps);
        const laneNode = lanesGraph?.index.nodeById.get(node.id);
        if (laneNode) {
          const em = lanesGraph!.nodeEmphasis(laneNode);
          const layer = lanesGraph!.index.layerById.get(laneNode.layerId);
          return (
            <LaneNode
              id={node.id}
              label={laneNode.displayLabel}
              fullLabel={laneNode.label}
              ariaLabel={`${laneNode.label}, ${layer?.label ?? laneNode.layerId} layer${em.selected ? ", selected" : ""}`}
              color={layer?.color ?? "rgb(var(--canvas-fg-3))"}
              tint={em.selected ? "selected" : em.followed ? "followed" : em.hop !== null ? "reached" : "none"}
              selected={em.selected}
              compact={laneCompact}
              onFocusChange={laneKeys ? onLaneFocusChange : laneCompact || laneBundled ? setLaneFocusId : undefined}
              tabStop={!laneTabStop || laneTabStop === node.id}
              onNavigate={laneKeys ? handleLaneNavigate : undefined}
              hintId={laneKeys ? laneHintId : undefined}
              onSelect={onNodeSelect}
              onPopoverOpen={nodeProps.onPopoverOpen}
              popoverOpen={isPopoverOpen}
              popoverPanelId={isPopoverOpen ? `popover-node-${node.id}` : undefined}
              tooltipId={tooltipId}
            />
          );
        }
        return (
          <GraphNode
            bodyRadius={galaxyRadii?.get(node.id)}
            id={node.id}
            label={node.label}
            kind={node.kind}
            domainColor={node.domainColor}
            selected={selected}
            onSelect={onNodeSelect}
            onPopoverOpen={hasNodePopoverOrClickTooltip ? (triggeringElement: HTMLElement) => handleNodePopoverOpen(node, triggeringElement) : undefined}
            hasChildren={hierarchy.hasChildren}
            collapsed={hierarchy.collapsed}
            hiddenDescendantCount={hierarchy.hiddenDescendantCount}
            onToggleCollapse={hierarchy.onToggleCollapse}
            popoverOpen={isPopoverOpen}
            popoverPanelId={isPopoverOpen ? `popover-node-${node.id}` : undefined}
            tooltipId={tooltipId}
          />
        );
      },
      [renderNode, onNodeSelect, hierarchyMetaFor, nodePopover, nodeTooltip, nodeTooltipTrigger, handleNodePopoverOpen, activePopoverNodeId, galaxyRadii, lanesGraph, laneCompact, laneBundled, laneKeys, onLaneFocusChange, laneTabStop, handleLaneNavigate, laneHintId],
    );

    // World-space anchor box (the node's box, or an edge path's midpoint as a point) for the
    // nodeTooltip/edgeTooltip overlay below, resolved from current hover state. Screen position is
    // derived from this at render time via the live viewport (see GraphTooltipOverlay), so it
    // tracks pan/zoom exactly like the hovered node/edge itself does. For an edge with a drawn
    // label, the overlay anchors to the label's box instead and the midpoint is only the fallback.
    // Uses delayed hover states (tooltipDelay anti-flicker delay). Suppressed when a popover is
    // open for the same node/edge.
    // Only used for 'hover' trigger mode; 'click' trigger mode uses popoverTarget instead.
    const tooltipTarget = useMemo(() => {
      if (nodeTooltip && nodeTooltipTrigger === 'hover' && delayedHoveredNodeId && delayedHoveredNodeId !== activePopoverNodeId) {
        const node = visibleNodes.find((n) => n.id === delayedHoveredNodeId);
        if (node) {
          const pos = getNodePosition(node);
          const d = dims.get(node.id) ?? {
            width: DEFAULT_NODE_W,
            height: DEFAULT_NODE_H,
          };
          try {
            const content = nodeTooltip(node);
            return {
              type: "node" as const,
              nodeId: delayedHoveredNodeId,
              tooltipId: nodeTooltipId(delayedHoveredNodeId),
              content,
              world: { left: pos.x - d.width / 2, right: pos.x + d.width / 2, top: pos.y - d.height / 2, bottom: pos.y + d.height / 2 },
            };
          } catch (error) {
            console.error("Error in nodeTooltip callback:", error);
            return null;
          }
        }
      }
      if (edgeTooltip && edgeTooltipTrigger === 'hover' && delayedHoveredEdgeId && delayedHoveredEdgeId !== activePopoverEdgeId) {
        const edge = edges.find((e) => e.id === delayedHoveredEdgeId);
        const src = edge && getNodeRect(edge.sourceId);
        const tgt = edge && getNodeRect(edge.targetId);
        if (edge && src && tgt) {
          const edgeCurvature = edge.curvature ?? (safeIsStructuralEdge(isStructuralEdge, edge) ? structuralEdgeCurvature : undefined);
          const laneCurve = laneLinks?.byId.get(edge.id)?.curve;
          const path = laneCurve
            ? { mid: laneCurve.pointAt(0.5) }
            : computeEdgePath(src, tgt, {
                sourceAnchor: edge.sourceAnchor,
                targetAnchor: edge.targetAnchor,
                curvature: edgeCurvature,
              });
          try {
            const content = edgeTooltip(edge);
            return {
              type: "edge" as const,
              edgeId: delayedHoveredEdgeId,
              tooltipId: edgeTooltipId(delayedHoveredEdgeId),
              content,
              world: { left: path.mid.x, right: path.mid.x, top: path.mid.y, bottom: path.mid.y },
            };
          } catch (error) {
            console.error("Error in edgeTooltip callback:", error);
            return null;
          }
        }
      }
      return null;
    }, [
      nodeTooltip,
      nodeTooltipTrigger,
      edgeTooltip,
      edgeTooltipTrigger,
      delayedHoveredNodeId,
      delayedHoveredEdgeId,
      activePopoverNodeId,
      activePopoverEdgeId,
      visibleNodes,
      dims,
      getNodePosition,
      edges,
      getNodeRect,
      isStructuralEdge,
      structuralEdgeCurvature,
      laneLinks,
    ]);

    // Readable name for a node id in accessible names (edge buttons, popover dialogs). Ids are
    // often opaque (UUIDs), so a screen reader should hear the label; the id is the fallback.
    // First occurrence wins, matching visibleNodes' duplicate-id handling.
    const nodeLabelById = useMemo(() => {
      const labels = new Map<string, string>();
      for (const node of nodes) {
        if (!labels.has(node.id)) labels.set(node.id, node.label);
      }
      return labels;
    }, [nodes]);
    const nodeName = useCallback(
      (nodeId: string) => nodeLabelById.get(nodeId) || nodeId,
      [nodeLabelById],
    );

    // World-space anchor for popover rendering — resolved from active popover state
    // (unlike tooltipTarget which uses delayed hover). Screen position is derived from this at
    // render time via the live viewport, so it tracks pan/zoom exactly like the node/edge itself.
    // Also renders click-triggered tooltips (nodeTooltipTrigger='click' or edgeTooltipTrigger='click')
    // using the popover rendering path.
    const popoverTarget = useMemo(() => {
      popoverErrorRef.current = false;
      if (activePopoverNodeId) {
        const node = visibleNodes.find((n) => n.id === activePopoverNodeId);
        if (node) {
          const pos = getNodePosition(node);
          const d = dims.get(node.id) ?? {
            width: DEFAULT_NODE_W,
            height: DEFAULT_NODE_H,
          };
          try {
            // Prefer nodePopover, fall back to click-triggered nodeTooltip
            const content = nodePopover
              ? nodePopover(node)
              : (nodeTooltipTrigger === 'click' && nodeTooltip ? nodeTooltip(node) : null);

            if (content !== null && content !== undefined) {
              return {
                type: "node" as const,
                nodeId: activePopoverNodeId,
                ariaLabel: `Details for ${node.label || node.id}`,
                content,
                worldX: pos.x,
                worldY: pos.y - d.height / 2,
              };
            }
            // Content is legitimately null/undefined — don't set error
            return null;
          } catch (error) {
            console.error("Error in nodePopover/nodeTooltip callback:", error);
            popoverErrorRef.current = true;
            return null;
          }
        }
      }
      if (activePopoverEdgeId) {
        const edge = edges.find((e) => e.id === activePopoverEdgeId);
        const src = edge && getNodeRect(edge.sourceId);
        const tgt = edge && getNodeRect(edge.targetId);
        if (edge && src && tgt) {
          const edgeCurvature = edge.curvature ?? (safeIsStructuralEdge(isStructuralEdge, edge) ? structuralEdgeCurvature : undefined);
          const laneCurve = laneLinks?.byId.get(edge.id)?.curve;
          const path = laneCurve
            ? { mid: laneCurve.pointAt(0.5) }
            : computeEdgePath(src, tgt, {
                sourceAnchor: edge.sourceAnchor,
                targetAnchor: edge.targetAnchor,
                curvature: edgeCurvature,
              });
          try {
            // Prefer edgePopover, fall back to click-triggered edgeTooltip
            const content = edgePopover
              ? edgePopover(edge)
              : (edgeTooltipTrigger === 'click' && edgeTooltip ? edgeTooltip(edge) : null);

            if (content !== null && content !== undefined) {
              return {
                type: "edge" as const,
                edgeId: activePopoverEdgeId,
                ariaLabel: `Details for ${edgeAccessibleName(edge.label, nodeName(edge.sourceId), nodeName(edge.targetId))}`,
                content,
                worldX: path.mid.x,
                worldY: path.mid.y,
              };
            }
            // Content is legitimately null/undefined — don't set error
            return null;
          } catch (error) {
            console.error("Error in edgePopover/edgeTooltip callback:", error);
            popoverErrorRef.current = true;
            return null;
          }
        }
      }
      return null;
    }, [
      nodePopover,
      nodeTooltip,
      nodeTooltipTrigger,
      edgePopover,
      edgeTooltip,
      edgeTooltipTrigger,
      activePopoverNodeId,
      activePopoverEdgeId,
      visibleNodes,
      dims,
      getNodePosition,
      edges,
      getNodeRect,
      isStructuralEdge,
      structuralEdgeCurvature,
      nodeName,
      laneLinks,
    ]);

    // Prevents dead state when popoverTarget callback throws — resets so the node is clickable again.
    // Only clear if there was an error, not if content is legitimately null/undefined.
    useEffect(() => {
      if (popoverErrorRef.current && (activePopoverNodeId || activePopoverEdgeId)) {
        setActivePopoverNodeId(undefined);
        setActivePopoverEdgeId(undefined);
        popoverErrorRef.current = false;
      }
    }, [popoverTarget, activePopoverNodeId, activePopoverEdgeId]);

    // The key event that last bubbled through the popover layer. React bubbles through the component tree, so
    // this sees a key pressed in content the popover portals to the body too, which a DOM check on the target would miss.
    const popoverKeyRef = useRef<Event | null>(null);

    const closePopover = useCallback(() => {
      // Restore focus to the element that triggered the popover
      const triggeringElement = popoverTriggeringElementRef.current;
      if (triggeringElement && document.body.contains(triggeringElement)) {
        triggeringElement.focus();
      }
      setActivePopoverNodeId(undefined);
      setActivePopoverEdgeId(undefined);
      popoverTriggeringElementRef.current = null;
    }, []);

    // This closes the popover (or clears the lane selection) on any Escape inside the canvas and stops it
    // here, so the event never reaches the overlay stack's document listener, where the Popover's own
    // stack entry would also close it. That entry covers Escape pressed outside the canvas.
    // An Escape pressed during an IME composition cancels the composition and closes nothing, so a field
    // inside a popover keeps it open. Any other key whose target is an editable element or sits inside the
    // popover layer, which includes content a popover portals out of it (a Select's panel, a Modal), is left
    // to that element (#768); the rest reach the pan/zoom key handler.
    const handleCanvasKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLDivElement>) => {
        const composing = e.nativeEvent.isComposing;
        if (e.key === "Escape" && popoverTarget && !composing) {
          e.preventDefault();
          e.stopPropagation();
          closePopover();
          return;
        }
        if (e.key === "Escape" && lanesSelect && lanesSelectedId && !composing) {
          e.preventDefault();
          e.stopPropagation();
          lanesSelect(null);
          return;
        }
        if (popoverKeyRef.current === e.nativeEvent || isEditableTarget(e.target)) return;
        bind.onKeyDown(e);
      },
      [popoverTarget, closePopover, bind, lanesSelect, lanesSelectedId],
    );

    // Document-level mousedown listener to dismiss popover when clicking outside the GraphCanvas container.
    // This preserves smooth in-canvas transitions while fixing the original issue of popovers not closing
    // when clicking on page chrome (sidebar, toolbar, etc).
    useEffect(() => {
      if (!popoverTarget) return;
      const handleMouseDown = (e: MouseEvent) => {
        const container = containerRef.current;
        if (container && !containsAcrossPortals(container, e.target as Node)) {
          setActivePopoverNodeId(undefined);
          setActivePopoverEdgeId(undefined);
        }
      };
      document.addEventListener('mousedown', handleMouseDown);
      return () => document.removeEventListener('mousedown', handleMouseDown);
    }, [popoverTarget]);

    const contextValue = useMemo(
      () => ({
        getNodeRect,
        groupRects: layout === "compound" ? computedGroups : NO_GROUPS,
        focusGroup,
        nodeRects,
        zoom: viewport.zoom,
        pan: { x: viewport.x, y: viewport.y },
        selectedNodeId,
        zoomToFit,
        setZoom: setZoomImperative,
        zoomBy,
        setPan: setPanImperative,
        setViewport,
        getViewport: getViewportSnapshot,
        locked,
        setLocked,
        isFullscreen,
        toggleFullscreen,
        layout,
        liveSimulation,
        setLiveSimulation,
        hoveredNodeId,
        hoveredEdgeId,
      }),
      [
        getNodeRect,
        computedGroups,
        focusGroup,
        nodeRects,
        viewport,
        selectedNodeId,
        zoomToFit,
        setZoomImperative,
        zoomBy,
        setPanImperative,
        setViewport,
        getViewportSnapshot,
        locked,
        isFullscreen,
        toggleFullscreen,
        layout,
        liveSimulation,
        hoveredNodeId,
        hoveredEdgeId,
      ],
    );

    const handleRef = (el: HTMLDivElement | null) => {
      if (typeof ref === "function") ref(el);
      else if (ref)
        (ref as React.MutableRefObject<HTMLDivElement | null>).current = el;
      (containerRef as React.MutableRefObject<HTMLDivElement | null>).current =
        el;
    };

    // Grid dots track pan/zoom via the SVG pattern transform
    const tileSize = 18 * viewport.zoom;
    const patternX = ((viewport.x % tileSize) + tileSize) % tileSize;
    const patternY = ((viewport.y % tileSize) + tileSize) % tileSize;

    return (
      <div
        ref={handleRef}
        aria-label="Graph canvas"
        className={["graph-canvas", className].filter(Boolean).join(" ")}
        data-layout-state={layoutState}
        onPointerDown={handlePointerDown}
        onPointerUp={handleCanvasPointerUp}
        onKeyDown={handleCanvasKeyDown}
        tabIndex={bind.tabIndex}
        role={bind.role}
        {...props}
      >
        {/* layout="layer-lanes": the keyboard hint each lane node's aria-describedby points at. */}
        {lanesMode && !renderNode && (
          <div id={laneHintId} className="heimdall-visually-hidden">
            {laneLayout?.orientation === "vertical"
              ? "Left and Right arrows move to the linked node in the next lane, Up and Down move within the lane, Home and End go to its ends. Enter or Space selects, Escape clears the selection."
              : "Up and Down arrows move to the linked node in the next lane, Left and Right move within the lane, Home and End go to its ends. Enter or Space selects, Escape clears the selection."}
          </div>
        )}
        {/* Hidden off-screen div — renders node HTML at natural size for measurement. Deliberately
            OUTSIDE the context provider below: useGraphCanvas() being unavailable here is how a
            custom renderNode (e.g. one embedding viewport controls) can tell this measurement
            pass apart from the real one and opt out of rendering anything for it. */}
        <div className="graph-measure" aria-hidden="true">
          {/* Fixed 100px wide: its on-screen width gives any scale a host ancestor applies. */}
          <div ref={measureProbeRef} className="graph-measure__probe" />
          {visibleNodes.map((node) => (
            <div
              key={node.id}
              ref={(el) => {
                measureRefs.current[node.id] = el;
              }}
              style={{ display: "inline-block" }}
            >
              {resolveNodeContent(node, false)}
            </div>
          ))}
        </div>

        <GraphCanvasContext.Provider value={contextValue}>
        {/* Tags any GraphToolbar in the tree as the toolbar — see GraphToolbarActionsContext. */}
        <GraphToolbarActionsContext.Provider value={toolbarActions}>
          <svg
            className="graph-svg"
            width="100%"
            height="100%"
            style={{ position: "absolute", inset: 0, overflow: "visible" }}
          >
            <defs>
              <pattern
                id={gridPatternId}
                x={patternX}
                y={patternY}
                width={tileSize}
                height={tileSize}
                patternUnits="userSpaceOnUse"
              >
                <circle
                  cx="0"
                  cy="0"
                  r={Math.min(1, 0.5 * viewport.zoom)}
                  className="graph-grid-dot"
                />
              </pattern>
            </defs>

            {/* Grid fills the full SVG surface */}
            <rect
              width="100%"
              height="100%"
              fill={`url(#${gridPatternId})`}
              className="graph-grid"
            />

            {/* Single viewport transform — edges and nodes share this coordinate space */}
            <g
              ref={viewportGroupRef}
              className="graph-viewport"
              data-testid="graph-viewport"
              transform={transform}
            >
              {showClusterBoundaries && clusterBoundaries.size > 0 && (
                <g className="graph-clusters" aria-hidden="true">
                  {[...clusterBoundaries.entries()].map(([id, c]) => (
                    <circle
                      key={id}
                      className="graph-cluster-boundary"
                      cx={c.x}
                      cy={c.y}
                      r={c.r}
                    />
                  ))}
                </g>
              )}

              {showHierarchyRings && ringGeometry.length > 0 && (
                <g className="graph-hierarchy-rings" aria-hidden="true">
                  {ringGeometry.map((ring, idx) => (
                    <circle
                      key={`${ring.trunkId}-depth-${ring.depth}-${idx}`}
                      className="graph-hierarchy-ring"
                      cx={ring.cx}
                      cy={ring.cy}
                      r={ring.r}
                    />
                  ))}
                </g>
              )}

              {layout === "compound" && showGroups && computedGroups.size > 0 && (
                <g className="graph-groups">
                  {[...computedGroups.values()]
                    .sort((a, b) => a.depth - b.depth)
                    .map((g) => {
                      const left = g.x - g.width / 2;
                      const top = g.y - g.height / 2;
                      const label = nodeLabelById.get(g.id) || g.id;
                      const selectedGroup = g.id === selectedNodeId;
                      return (
                        <g
                          key={g.id}
                          className={["graph-group", selectedGroup && "selected"].filter(Boolean).join(" ")}
                          data-group-id={g.id}
                          data-depth={g.depth}
                          role="group"
                          aria-label={label}
                        >
                          <rect className="graph-group__box" x={left} y={top} width={g.width} height={g.height} rx={8} />
                          <rect
                            className={["graph-group__header", onNodeSelect && "interactive"].filter(Boolean).join(" ")}
                            x={left}
                            y={top}
                            width={g.width}
                            height={GROUP_HEADER_H}
                            rx={8}
                            data-no-drag
                            data-group-header={g.id}
                            role={onNodeSelect ? "button" : undefined}
                            aria-label={onNodeSelect ? label : undefined}
                            aria-pressed={onNodeSelect ? selectedGroup : undefined}
                            tabIndex={onNodeSelect ? (groupTabStopId === undefined || groupTabStopId === g.id ? 0 : -1) : undefined}
                            onClick={onNodeSelect ? () => onNodeSelect(g.id) : undefined}
                            onKeyDown={onNodeSelect ? (e) => handleGroupKeyDown(g.id, e) : undefined}
                            onFocus={onNodeSelect ? () => onGroupFocusRef.current?.(g.id) : undefined}
                            onBlur={onNodeSelect ? () => onGroupFocusRef.current?.(null) : undefined}
                          />
                          <text className="graph-group__label" x={left + 12} y={top + GROUP_HEADER_H / 2} dominantBaseline="central">
                            {label}
                          </text>
                          {onToggleCollapse && (
                            <GraphCollapseControl
                              nodeId={g.id}
                              label={label}
                              collapsed={false}
                              hiddenDescendantCount={0}
                              onToggleCollapse={() => onToggleCollapse(g.id)}
                              x={left + g.width - 4 - 24 - 4}
                              y={top + GROUP_HEADER_H / 2}
                              nodeWidth={0}
                            />
                          )}
                        </g>
                      );
                    })}
                </g>
              )}

              {laneLayout && (
                <g className="graph-lanes" aria-hidden="true">
                  {laneLayout.bands.map((b) => (
                    <g key={b.layerId} className="graph-lane" data-layer-id={b.layerId}>
                      <rect className="graph-lane__band" x={b.x} y={b.y} width={b.width} height={b.height} rx={8} style={{ fill: b.color, stroke: b.color }} />
                      <rect className="graph-lane__bar" x={b.x} y={b.y} width={3} height={b.height} style={{ fill: b.color }} />
                      <text className="graph-lane__title" x={b.titleX} y={b.titleY} style={{ fill: b.color }}>
                        {b.label.toUpperCase()}
                        <tspan dx={9}>{b.count}</tspan>
                      </text>
                    </g>
                  ))}
                </g>
              )}

              {laneLinks && (
                <g className="graph-edges graph-lane-links">
                  {laneLinks.items.map(({ link, em, curve: itemCurve, bundled }) => {
                    const edgeData = laneEdgeById?.get(link.id);
                    if (!edgeData) return null;
                    const fanned = laneFanned?.get(link.id);
                    const curve = fanned ?? itemCurve;
                    // A link drawn on a shared trunk gets no hit path: on the trunk only the topmost
                    // would answer. Reach them through selection (reach links are arcs) or a hover.
                    const onTrunk = !!bundled && !fanned;
                    const selected = link.id === selectedEdgeId;
                    const hovered = link.id === hoveredEdgeId;
                    const hasPopover = !!edgePopover || (edgeTooltipTrigger === "click" && !!edgeTooltip);
                    const interactive = !!onEdgeSelect || hasPopover;
                    const tooltipId = tooltipTarget?.type === "edge" && tooltipTarget.edgeId === link.id ? tooltipTarget.tooltipId : undefined;
                    const isPopoverOpen = activePopoverEdgeId === link.id;
                    const color = selected ? "rgb(var(--accent-primary))" : em.color;
                    const activate = (el: SVGElement) => {
                      if (hasPopover) handleEdgePopoverOpen(edgeData, el);
                      onEdgeSelect?.(link.id);
                    };
                    return (
                      <g
                        key={link.id}
                        className={["graph-edge", "graph-lane-link", selected && "selected"].filter(Boolean).join(" ")}
                        data-testid={`graph-edge-${link.id}`}
                        data-link-id={link.id}
                        data-intra={link.cross ? undefined : ""}
                        data-hop={em.hop || undefined}
                        role={interactive ? "button" : "presentation"}
                        aria-hidden={interactive ? undefined : true}
                        aria-pressed={interactive ? selected : undefined}
                        aria-haspopup={hasPopover ? "dialog" : undefined}
                        {...(hasPopover && { "aria-expanded": isPopoverOpen })}
                        {...(hasPopover && isPopoverOpen && { "aria-controls": `popover-edge-${link.id}` })}
                        {...(interactive && tooltipId && { "aria-describedby": tooltipId })}
                        aria-label={interactive ? edgeAccessibleName(edgeData.label, nodeName(link.sourceId), nodeName(link.targetId)) : undefined}
                        tabIndex={interactive ? 0 : undefined}
                        onClick={interactive ? (e) => { e.stopPropagation(); activate(e.currentTarget); } : undefined}
                        onKeyDown={interactive ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            activate(e.currentTarget);
                          }
                        } : undefined}
                        onPointerEnter={() => handleEdgeHoverStart(link.id)}
                        onPointerLeave={() => handleEdgeHoverEndWithDelay(link.id)}
                      >
                        {renderEdge ? (
                          safeRenderEdgeCallback(renderEdge, edgeData, {
                            path: curve.d,
                            mid: curve.pointAt(0.5),
                            labelPos: laneLinks.pillById.get(link.id) ?? curve.pointAt(0.5),
                            angle: (Math.atan2(curve.tangentAt(0.5).y, curve.tangentAt(0.5).x) * 180) / Math.PI,
                            selected,
                            hovered,
                          })
                        ) : (
                          <>
                            <path
                              className="graph-lane-link__line"
                              d={curve.d}
                              style={{
                                stroke: color,
                                strokeWidth: em.width + (selected || hovered ? 0.6 : 0),
                                strokeOpacity: selected || hovered ? 1 : em.opacity,
                                strokeDasharray: em.dash || undefined,
                              }}
                            />
                            {(em.arrow || selected) && (
                              <polygon
                                className="graph-lane-link__arrow"
                                points={arrowHeadPoints(curve.tip, curve.dir.x, curve.dir.y)}
                                style={{ fill: color, fillOpacity: em.highlighted || selected ? 1 : 0.8 }}
                              />
                            )}
                          </>
                        )}
                        {(interactive || !!edgeTooltip || !!onEdgeHover) && !onTrunk && <path className="graph-edge__hit" d={curve.d} />}
                      </g>
                    );
                  })}
                </g>
              )}

              {!lanesMode && (
              <g className="graph-edges">
                {edges?.map((edge) => {
                  const st = drawnEdges.get(edge.id);
                  if (!st) return null;
                  const { label: edgeLabel, curvature: edgeCurvature } = st;
                  const isPopoverOpen = activePopoverEdgeId === edge.id;
                  const tooltipId = tooltipTarget?.type === 'edge' && tooltipTarget.edgeId === edge.id ? tooltipTarget.tooltipId : undefined;
                  const placedLabel = edgeLabel
                    ? restingLabelPlacement.get(edge.id) ?? focusLabelPlacement.get(edge.id)
                    : undefined;
                  // A label with no clear spot shows only in focus; one whose route moves in a drag not at all.
                  const labelHidden =
                    placedLabel?.state === "drag" || (placedLabel?.state === "no-room" && !st.focus)
                      ? placedLabel.state
                      : undefined;
                  return (
                    <GraphEdgeInternal
                      key={edge.id}
                      id={edge.id}
                      sourceId={edge.sourceId}
                      targetId={edge.targetId}
                      sourceLabel={nodeName(edge.sourceId)}
                      targetLabel={nodeName(edge.targetId)}
                      label={edgeLabel}
                      labelMaxWidth={edgeLabelMaxWidth}
                      variant={edge.variant}
                      weight={edge.weight}
                      opacity={edge.opacity}
                      strokeDash={edge.strokeDash}
                      sourceAnchor={edge.sourceAnchor}
                      targetAnchor={edge.targetAnchor}
                      curvature={edgeCurvature}
                      selected={edge.id === selectedEdgeId}
                      hovered={edge.id === hoveredEdgeId}
                      onSelect={onEdgeSelect}
                      onHoverStart={handleEdgeHoverStart}
                      onHoverEnd={handleEdgeHoverEndWithDelay}
                      renderEdge={renderEdge}
                      hasPopover={!!edgePopover || (edgeTooltipTrigger === 'click' && !!edgeTooltip)}
                      onPopoverOpen={(_edgeId: string, e: SVGElement) => handleEdgePopoverOpen(edge, e)}
                      popoverOpen={isPopoverOpen}
                      popoverPanelId={isPopoverOpen ? `popover-edge-${edge.id}` : undefined}
                      tooltipId={tooltipId}
                                            preRoutedEdge={st.preRoutedEdge}
                      placedLabel={placedLabel}
                      labelHidden={labelHidden}
                    />
                  );
                })}
              </g>
              )}

              <g className="graph-nodes">
                {visibleNodes.map((node) => {
                  const pos = getNodePosition(node);
                  const d = dims.get(node.id) ?? {
                    width: DEFAULT_NODE_W,
                    height: DEFAULT_NODE_H,
                  };
                  const selected = node.id === selectedNodeId;
                  const tooltipId = tooltipTarget?.type === 'node' && tooltipTarget.nodeId === node.id ? tooltipTarget.tooltipId : undefined;
                  const hierarchy = hierarchyMetaFor(node.id);
                  const laneNode = lanesGraph?.index.nodeById.get(node.id);
                  const laneOpacity = laneNode ? lanesGraph!.nodeEmphasis(laneNode).opacity : 1;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x} ${pos.y})`}
                      opacity={laneOpacity < 1 ? laneOpacity : undefined}
                      visibility={unplacedNodeIds.has(node.id) ? "hidden" : undefined}
                      data-node-id={node.id}
                      data-testid={`graph-node-${node.id}`}
                      data-domain={node.domainColor}
                      className={[
                        "graph-canvas-node",
                        draggable && "draggable",
                        selected && "selected",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      tabIndex={renderNode && hierarchy.hasChildren && hierarchy.onToggleCollapse ? 0 : -1}
                      role={renderNode && hierarchy.hasChildren && hierarchy.onToggleCollapse ? "group" : undefined}
                      aria-expanded={renderNode && hierarchy.hasChildren && hierarchy.onToggleCollapse ? !hierarchy.collapsed : undefined}
                      aria-label={renderNode && hierarchy.hasChildren && hierarchy.onToggleCollapse ? node.label : undefined}
                      onPointerEnter={() => handleNodeHoverStart(node.id)}
                      onPointerLeave={(e) => handleNodePointerLeave(node.id, e)}
                      onFocus={renderNode ? () => {
                        if (hierarchy.hasChildren && hierarchy.onToggleCollapse) {
                          handleNodeHoverStart(node.id);
                        }
                      } : undefined}
                      onBlur={renderNode ? (e) => {
                        if (hierarchy.hasChildren && hierarchy.onToggleCollapse) {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            handleNodeHoverEndWithDelay(node.id);
                          }
                        }
                      } : undefined}
                      onKeyDown={renderNode ? (e) => {
                        if (e.key === 'Enter' && e.shiftKey && hierarchy.hasChildren && hierarchy.onToggleCollapse) {
                          e.preventDefault();
                          e.stopPropagation();
                          try {
                            hierarchy.onToggleCollapse();
                          } catch (err) {
                            console.error('onToggleCollapse failed:', err);
                          }
                        }
                      } : undefined}
                      onPointerDown={
                        draggable
                          ? (e) => handleNodePointerDown(e, node)
                          : undefined
                      }
                      onPointerMove={
                        draggable ? handleNodePointerMove : undefined
                      }
                      onPointerUp={draggable ? handleNodePointerUp : undefined}
                      onPointerCancel={
                        draggable ? handleNodePointerUp : undefined
                      }
                    >
                      <foreignObject
                        x={-d.width / 2}
                        y={-d.height / 2}
                        width={d.width}
                        height={d.height}
                        overflow="visible"
                      >
                        {resolveNodeContent(node, selected, tooltipId)}
                      </foreignObject>
                    </g>
                  );
                })}
              </g>

              {laneLinks && laneLinks.pills.length > 0 && (
                <g className="graph-lane-pills" aria-hidden="true" data-placement={laneLinks.placement}>
                  {laneLinks.pills.map((placed) => {
                    const item = laneLinks.byId.get(placed.id)!;
                    const fanned = laneFanned?.get(placed.id);
                    const p = fanned ? { ...placed, ...fanned.pointAt(placed.t) } : placed;
                    return (
                      <g
                        key={p.id}
                        className="graph-lane-pill"
                        data-link-id={p.id}
                        data-t={p.t}
                        transform={`translate(${Math.round((p.x - p.width / 2) * 10) / 10} ${Math.round((p.y - p.height / 2) * 10) / 10})`}
                        opacity={item.em.highlighted ? 1 : 0.9}
                      >
                        <rect className="graph-lane-pill__bg" width={p.width} height={p.height} rx={3} style={{ stroke: item.em.color }} />
                        <text className="graph-lane-pill__text" x={p.width / 2} y={p.height / 2} style={{ fill: item.em.color }}>
                          {p.text}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {laneTags && laneTags.length > 0 && (
                <g className="graph-lane-tags" aria-hidden="true">
                  {laneTags.map((t) => (
                    <g
                      key={t.id}
                      className={["graph-lane-tag", t.tint !== "none" && `graph-lane-tag--${t.tint}`].filter(Boolean).join(" ")}
                      data-tag-for={t.id}
                      transform={`translate(${Math.round((t.x - t.width / 2) * 10) / 10} ${Math.round((t.y - t.height / 2) * 10) / 10})`}
                    >
                      <rect className="graph-lane-tag__bg" width={t.width} height={t.height} rx={3} />
                      <rect className="graph-lane-tag__bar" width={2} height={t.height - 6} x={3} y={3} style={{ fill: t.color }} />
                      <text className="graph-lane-tag__text" x={t.width / 2 + 2} y={t.height / 2}>
                        {t.text}
                      </text>
                    </g>
                  ))}
                </g>
              )}

              {controlNodeId && (
                <g
                  className="graph-collapse-controls"
                  onPointerEnter={() => setControlHoldId(controlNodeId)}
                  onPointerLeave={() =>
                    setControlHoldId((current) => (current === controlNodeId ? undefined : current))
                  }
                >
                  {(() => {
                    const nodeRect = getNodeRect(controlNodeId);
                    if (!nodeRect) return null;
                    const hierarchy = hierarchyMetaFor(controlNodeId);
                    if (!hierarchy.hasChildren || !hierarchy.onToggleCollapse) return null;
                    return (
                      <GraphCollapseControl
                        key={controlNodeId}
                        nodeId={controlNodeId}
                        label={visibleNodes.find(n => n.id === controlNodeId)?.label || controlNodeId}
                        collapsed={hierarchy.collapsed}
                        hiddenDescendantCount={hierarchy.hiddenDescendantCount}
                        onToggleCollapse={hierarchy.onToggleCollapse}
                        x={nodeRect.x}
                        y={nodeRect.y}
                        nodeWidth={nodeRect.width}
                      />
                    );
                  })()}
                </g>
              )}
            </g>
          </svg>

          {showToolbar && <GraphToolbar position={toolbarPosition} />}

          {/* Always mounted while enabled, so the live region exists before its text changes
              (assistive tech skips a region inserted together with its content). The chip fades
              in after LAYOUT_INDICATOR_DELAY_MS via CSS; see that constant. Bottom-right when the
              toolbar is along the top edge, top-right otherwise, so the two never meet. */}
          {showLayoutIndicator && (
            <div
              className={[
                "graph-layout-indicator",
                showToolbar && toolbarPosition.startsWith("top-") && "graph-layout-indicator--bottom",
              ]
                .filter(Boolean)
                .join(" ")}
              role="status"
              aria-live="polite"
            >
              {layoutState !== "idle" && (
                <span
                  className="graph-layout-indicator__chip"
                  data-testid="graph-layout-indicator"
                  style={{ animationDelay: `${LAYOUT_INDICATOR_DELAY_MS}ms` }}
                >
                  <StatusBadge color="cyan" pulse aria-hidden="true" />
                  Laying out…
                </span>
              )}
            </div>
          )}

          {tooltipTarget && (
            <GraphTooltipOverlay
              key={tooltipTarget.tooltipId}
              tooltipId={tooltipTarget.tooltipId}
              content={tooltipTarget.content}
              edgeId={tooltipTarget.type === "edge" ? tooltipTarget.edgeId : undefined}
              anchor={{
                left: tooltipTarget.world.left * viewport.zoom + viewport.x,
                right: tooltipTarget.world.right * viewport.zoom + viewport.x,
                top: tooltipTarget.world.top * viewport.zoom + viewport.y,
                bottom: tooltipTarget.world.bottom * viewport.zoom + viewport.y,
              }}
            />
          )}

          {popoverTarget && (
            <div className="graph-popover-layer" onKeyDown={(e) => { popoverKeyRef.current = e.nativeEvent; }}>
              <div
                className="graph-popover-anchor"
                style={{
                  left: popoverTarget.worldX * viewport.zoom + viewport.x,
                  top: popoverTarget.worldY * viewport.zoom + viewport.y,
                }}
              >
                <Popover
                  key={popoverTarget.type === "node" ? popoverTarget.nodeId : popoverTarget.edgeId}
                  open={true}
                  onOpenChange={(open) => {
                    if (!open) closePopover();
                  }}
                  // Focus moves into the panel on open (WCAG 2.1.1)
                  autoFocus
                  placement="top"
                  disableOutsideClick={true}
                  panelId={popoverTarget.type === "node" ? `popover-node-${popoverTarget.nodeId}` : `popover-edge-${popoverTarget.edgeId}`}
                >
                  <Popover.Trigger>
                    <div style={{ width: 0, height: 0 }} />
                  </Popover.Trigger>
                  <Popover.Panel aria-label={popoverTarget.ariaLabel}>
                    {popoverTarget.content}
                  </Popover.Panel>
                </Popover>
              </div>
            </div>
          )}

        </GraphToolbarActionsContext.Provider>
        </GraphCanvasContext.Provider>
      </div>
    );
  },
);

GraphCanvas.displayName = "GraphCanvas";

export default GraphCanvas;
