// Heimdall Design System
// Public API barrel export

import './tokens/tokens.css'
import './styles/utilities.css'
import './tokens/theme.css'

export { ICONS, Icon, type IconName, type IconProps } from './components/Icon'
export { Skeleton, type SkeletonProps } from './components/Skeleton'
export { Avatar, type AvatarProps, type AvatarSize, type AvatarShape } from './components/Avatar'
export {
  Button,
  type ButtonProps,
  type ButtonLinkProps,
  type ButtonAnyProps,
  type Variant as ButtonVariant,
  type Size as ButtonSize,
} from './components/Button'
// The click check behind every `href` form: plain click (the callback runs) vs modifier or middle click (the browser opens a tab)
export { isPlainLinkClick, isModifiedClick } from './utils/linkClick'
export { Chip, type ChipProps, type ChipVariant, type ChipForm } from './components/Chip'
export { Badge, StatusBadge, type BadgeProps, type BadgeColor, type StatusBadgeProps } from './components/Badge'
export { TextInput, type TextInputProps } from './components/TextInput'
export { TextArea, type TextAreaProps } from './components/TextArea'
export { NumberInput, type NumberInputProps } from './components/NumberInput'
export {
  Select,
  type SelectProps,
  type SelectItemProps,
  type SelectCheckboxItemProps,
  type SelectSectionTitleProps,
} from './components/Select'
export { TriState, type TriStateProps } from './components/TriState'
export { Checkbox, type CheckboxProps } from './components/Checkbox'
export {
  RadioGroup,
  Radio,
  type RadioGroupProps,
  type RadioGroupOrientation,
  type RadioGroupVariant,
  type RadioProps,
} from './components/RadioGroup'
export { Field, type FieldProps } from './components/Field'
export { StatTile, type StatTileProps } from './components/StatTile'
export { StatGrid, type StatGridProps } from './components/StatGrid'
export { VersionPill, type VersionPillProps, type VersionPillTone } from './components/VersionPill'
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedControlOption,
  type ChromeSurface,
} from './components/SegmentedControl'
export { Pagination, type PaginationProps } from './components/Pagination'
export { Table, type Column, type TableProps, type TableSort, type TableRowAttributes } from './components/Table'
export { NavItem, type NavItemProps, type NavItemButtonProps, type NavItemLinkProps } from './components/NavItem'
export { Sidebar, type SidebarProps, type SidebarItem, type SidebarItemAttributes, type SidebarSection } from './components/Sidebar'
export { Topbar, type TopbarProps, type BreadcrumbItem } from './components/Topbar'
export { TabBar, type TabBarProps, type Tab } from './components/TabBar'
export { AppTitle, type AppTitleProps } from './components/AppTitle'
export { Titlebar, type TitlebarProps } from './components/Titlebar'
export {
  Statusbar,
  type StatusbarProps,
  type StatusbarTone,
  type StatusbarPulseItem,
  type StatusbarIconItem,
  type StatusbarDividerItem,
  type StatusbarItem,
} from './components/Statusbar'
export { ShellLayout, type ShellLayoutProps } from './components/ShellLayout'
export { ShellPage, type ShellPageProps } from './components/ShellPage'
export { Modal, type ModalProps, type ModalSize } from './components/Modal'
export { Lightbox, type LightboxProps, type LightboxThumb, type LightboxPending } from './components/Lightbox'
export { ConfirmDialog, type ConfirmDialogProps, type ConfirmDialogVariant } from './components/ConfirmDialog'
export { WorkspaceSwitcherDialog, type WorkspaceSwitcherDialogProps, type Workspace } from './components/WorkspaceSwitcherDialog'
export {
  FilterDropdown,
  type FilterDropdownProps,
  type FilterDropdownTriggerProps,
  type FilterDropdownPanelProps,
  type FilterDropdownSectionProps,
  type FilterDropdownCheckboxProps,
  type FilterDropdownRadioProps,
} from './components/FilterDropdown'
export { Toast, type ToastProps, type ToastVariant, type ToastAction } from './components/Toast'
export { ToastProvider, useToast, type ToastProviderProps, type ToastOptions, type ToastApi } from './components/ToastProvider'
export { Tooltip, type TooltipProps, type TooltipPlacement } from './components/Tooltip'
export {
  Popover,
  type PopoverProps,
  type PopoverTriggerProps,
  type PopoverPanelProps,
  type PopoverPlacement,
  type PopoverAlign,
} from './components/Popover'
export { CommandPalette, defaultCommandFilter, type Command, type CommandFilter, type CommandPaletteProps } from './components/CommandPalette'
export { Panel, type PanelProps } from './components/Panel'
export { Disclosure, type DisclosureProps } from './components/Disclosure'
export { ShowMore, type ShowMoreProps } from './components/ShowMore'
export { Drawer, type DrawerProps } from './components/Drawer'
export { BottomSheet, type BottomSheetProps, type BottomSheetSnapPoint } from './components/BottomSheet'
export { SplitPane, type SplitPaneProps } from './components/SplitPane'
export { PaneRail, type PaneRailProps, type PaneRailMark } from './components/PaneRail'
export {
  InspectorPanel,
  type InspectorPanelProps,
  type InspectorPanelSectionProps,
  type InspectorPanelPropertySectionProps,
  type PropertyRow,
} from './components/InspectorPanel'
export { KVGrid, type KVGridProps, type KVGridRow } from './components/KVGrid'
export { ChartWrapper, type ChartWrapperProps } from './components/ChartWrapper'
export { Sparkline, type SparklineColor, type SparklineProps } from './components/Sparkline'
export { LineChart, type LineChartProps, type ThresholdLine, type EventMarker } from './components/LineChart'
export { BarChart, type BarChartSeries, type BarChartProps } from './components/BarChart'
export { BarV, type BarVProps } from './components/BarV'
export { BarH, type BarHProps, type BarHItem } from './components/BarH'
export { StackedBar, type StackedBarProps, type StackedBarStack } from './components/StackedBar'
export { Donut, type DonutProps, type DonutSlice } from './components/Donut'
export { Heatmap, type HeatmapProps } from './components/Heatmap'
export {
  StatusTimeline,
  type StatusTimelineProps,
  type StatusTrack,
  type StatusSegment,
  type SegmentKind,
} from './components/StatusTimeline'
export type { StatusColor } from './components/statusColors'
export type { DropdownPlacement } from './components/dropdownPlacement'
export { containsAcrossPortals } from './hooks/useDropdownPortal'
export { ProgressBar, type ProgressBarColor, type ProgressBarProps } from './components/ProgressBar'
export { EmptyState, type EmptyStateProps } from './components/EmptyState'
export { MetricRow, type MetricRowProps } from './components/MetricRow'
export { PageHeader, type PageHeaderProps } from './components/PageHeader'
export { FilterBar, type FilterBarProps, type FilterChip } from './components/FilterBar'
export {
  ActivityTimeline,
  type ActivityTimelineProps,
  type ActivityEvent,
  type ActivityEventType,
} from './components/ActivityTimeline'
export {
  VersionTimeline,
  type VersionTimelineProps,
  type VersionEntry,
  type DiffStats,
  type StateTransition,
} from './components/VersionTimeline'
export { HashSetDiff, type HashSetDiffProps } from './components/HashSetDiff'
export { SideBySideDiff, type SideBySideDiffProps, type DiffLine, type DiffLineType } from './components/SideBySideDiff'
export { DiffViewer, type DiffViewerProps, type DiffViewerHashSetProps, type DiffViewerSideBySideProps, type DiffViewerMode } from './components/DiffViewer'
export { AlertStrip, type AlertStripProps, type Alert, type AlertSeverity } from './components/AlertStrip'
export { QuickAccessGrid, type QuickAccessGridProps, type QuickAccessGridItem } from './components/QuickAccessGrid'
export {
  QuickAccessTile,
  type QuickAccessTileProps,
  type QuickAccessTileButtonProps,
  type QuickAccessTileLinkProps,
} from './components/QuickAccessTile'
export { ConfigTile, type ConfigTileProps, type ConfigTileSummaryItem } from './components/ConfigTile'
export { ChatMessage, ToolBlock, ThinkingBlock, type ChatMessageProps, type ToolBlockProps, type ToolBlockData, type ThinkingBlockProps, type ThinkingBlockData } from './components/ChatMessage'
export { ChatDivider, type ChatDividerProps } from './components/ChatDivider'
export { ChatSuggestions, type ChatSuggestionsProps } from './components/ChatSuggestions'
export { ChatComposer, type ChatComposerProps, type ContextItem, type Attachment } from './components/ChatComposer'
export { ChatContainer, type ChatContainerProps, type BotTab } from './components/ChatContainer'
export { ChatMarkdownContent, type ChatMarkdownContentProps, type ChatMarkdownLinkTarget } from './components/ChatMarkdownContent'
export { EntityPicker, type EntityPickerProps, type EntityPickerResult } from './components/EntityPicker'
export { KeyValueEditor, type KeyValueEditorProps, type KeyValueRow } from './components/KeyValueEditor'
export { OrderedList, type OrderedListProps, type OrderedItem } from './components/OrderedList'
export { RelationshipBuilder, type RelationshipBuilderProps, type RelationshipBuilderValue } from './components/RelationshipBuilder'
export { DropZone, type DropZoneProps } from './components/DropZone'
export { RowMenu, type RowMenuProps, type RowMenuAction } from './components/RowMenu'
export { PipelineCard, type PipelineCardProps, type Pipeline, type FlowNode } from './components/PipelineCard'
export { FormCallout, type FormCalloutProps, type FormCalloutVariant } from './components/FormCallout'
export {
  GraphCanvas,
  useGraphCanvas,
  type GraphNodeData,
  type GraphEdge as GraphEdgeData,
  type GraphEngineNode,
  type GraphEngineEdge,
  type GraphCanvasProps,
  type BaseGraphNodeComponentProps,
  type GraphNodeHierarchyMeta,
  type EdgeGeometry,
  type GraphLayoutState,
  type GraphAttributeValue,
} from './components/GraphCanvas'
export {
  type GraphCanvasContextValue,
  type GraphNodeRect,
  type GraphGroupRect,
  type GraphViewport,
  type GraphViewportSnapshot,
  type GraphViewportCause,
  type GraphViewportHandle,
  type GraphGroupsHandle,
  type GraphSetViewportOptions,
} from './components/GraphCanvasContext'
export { GraphNode, type GraphNodeProps } from './components/GraphNode'
export { GraphEdge, type GraphEdgeProps } from './components/GraphEdge'
export { GraphEdgeShape, type GraphEdgeShapeProps } from './components/GraphEdgeShape'
export { GraphToolbar, type GraphToolbarProps, type GraphToolbarPosition, type GraphToolbarControls } from './components/GraphToolbar'
export { GraphCollapseControl, type GraphCollapseControlProps } from './components/GraphCollapseControl'
export { AdjacencyMatrix, type AdjacencyMatrixProps, type LayerMatrixCell } from './components/AdjacencyMatrix'
export { linkEdgeMetadata } from './utils/layered/matrix'
export { HivePlot, type HivePlotProps, type HivePlotInteractions } from './components/HivePlot'
// Branch map: a vertical metro map of how groups of work are organized (headless layout + view)
export { BranchMap, type BranchMapProps, type BranchMapItem, type BranchMapCenteredItem } from './components/BranchMap'
export type { BranchMapCenteredProps } from './components/BranchMapCentered'
export {
  layoutBranchMap,
  routeBranchMap,
  branchMapScene,
  resolveBranchMapOptions,
  BRANCH_MAP_DEFAULTS,
  layoutCenteredBranchMap,
  resolveCenteredBranchMapOptions,
  centeredTaskText,
  CENTERED_BRANCH_MAP_DEFAULTS,
  CENTERED_BRANCH_MAP_TEXT,
  CENTERED_BRANCH_MAP_PLATE,
  chooseCenteredFold,
  foldCenteredHistory,
  countDroppedWork,
  droppedWorkIds,
  withoutDroppedWork,
  wrapCenteredRuns,
  centeredTaskRuns,
  centeredHeadRuns,
  wrapCenteredNodeText,
  routeCenteredBranchMap,
  CENTERED_BRANCH_MAP_ROUTE,
  centeredLineWidth,
  CENTERED_BRANCH_MAP_WIDTH,
} from './utils/branchMap'
export type {
  BranchMapData,
  BranchMapGroup,
  BranchMapStation,
  BranchMapStationKind,
  BranchMapStationStatus,
  BranchMapLine,
  BranchMapLineStatus,
  BranchMapLineStyle,
  BranchMapLineMarks,
  BranchMapLink,
  BranchMapLinkKind,
  BranchMapOptions,
  BranchMapResolvedOptions,
  BranchMapWidthMode,
  BranchMapLooseStations,
  BranchMapLabelRole,
  BranchMapMeasureText,
  BranchMapLayout,
  BranchMapGroupLayout,
  BranchMapGroupCounts,
  BranchMapStationLayout,
  BranchMapLineKind,
  BranchMapLineLayout,
  BranchMapLabelBox,
  BranchMapUnplacedLabel,
  BranchMapLinkLayout,
  BranchMapIssue,
  BranchMapIssueKind,
  BranchMapBounds,
  BranchMapScene,
  BranchMapLineEnd,
  BranchMapRun,
  BranchMapRoutedLine,
  BranchMapTrunk,
  BranchMapTrunkSegment,
  BranchMapRoutedLink,
  BranchMapSide,
  BranchMapLineItem,
  BranchMapTaskItem,
  BranchMapHeadItem,
  BranchMapStationItem,
  BranchMapNow,
  BranchMapFold,
  BranchMapFoldSummary,
  CenteredBranchMapOptions,
  CenteredBranchMapResolvedOptions,
  CenteredBranchMapMeasureText,
  CenteredBranchMapTextRole,
  CenteredBranchMapLayout,
  CenteredBranchMapNode,
  CenteredBranchMapNodeKind,
  CenteredBranchMapLane,
  CenteredBranchMapEdge,
  CenteredBranchMapEdgeKind,
  CenteredBranchMapRow,
  CenteredBranchMapScene,
  CenteredTextRun,
  CenteredRunTone,
  CenteredFoldOptions,
  CenteredDroppedOptions,
  CenteredBranchMapRoutedLane,
  CenteredBranchMapRoutedSegment,
  CenteredBranchMapRouteOptions,
  CenteredBranchMapWeights,
  CenteredBranchMapRoutedTrunk,
  CenteredBranchMapRoutedWait,
  CenteredBranchMapLaneEnd,
} from './utils/branchMap'
export {
  LayerStack,
  type LayerStackProps,
  type LayerStackHandle,
  type LayerStackInteractions,
  type LayerStackNodeLabels,
  type LayerStackCameraCause,
  type LayerStackMoveOptions,
} from './components/LayerStack'
export {
  useTween,
  usePrefersReducedMotion,
  easeInOutCubic,
  interpolateValues,
  REDUCED_MOTION_QUERY,
  type TweenOptions,
  type TweenControls,
} from './hooks/useTween'
export { layoutLanes, laneLinkCurve, laneBundleCurve, laneBundler, laneTagRoom, laneTagSize, routeLaneGutters, retraceLaneGutters, laneGutterGapTracks } from './utils/laneLayout'
export type { LaneLayoutOptions, LaneLayout, LaneBand, LaneNodeBox, LaneLinkCurve, LaneOrientation, LaneNodeLabels, LayoutLanesInput, LaneGutterLink, LaneGutterRoutes, LaneGutterTrack, LaneBundler } from './utils/laneLayout'
export {
  FollowControl,
  PredicateLabelControl,
  PlaneLayoutControl,
  LinkCategoryFilter,
  LayerList,
  LayerPairList,
  BridgeNodeList,
  useLayeredGraphProp,
  followOptionLabel,
  categoryDisplayLabel,
} from './components/LayeredGraphControls'
export type {
  FollowControlProps,
  PredicateLabelControlProps,
  PlaneLayoutControlProps,
  LinkCategoryFilterProps,
  LayerListProps,
  LayerPairListProps,
  BridgeNodeListProps,
} from './components/LayeredGraphControls'
export { ReachInspector, reachRelationships, reachSummaryText } from './components/ReachInspector'
export type { ReachInspectorProps, ReachRelationships } from './components/ReachInspector'
export {
  LayeredGraphExplorer,
  ViewSwitcher,
  CameraControls,
  LAYERED_GRAPH_VIEWS,
  LAYERED_GRAPH_VIEW_LABELS,
  type LayeredGraphView,
  type LayeredGraphExplorerProps,
  type LayeredGraphExplorerControls,
  type LayeredGraphExplorerSnapshot,
  sanitizeLayeredGraphExplorerSnapshot,
  type LayeredGraphExplorerSnapshotInput,
  type LayeredGraphExplorerCamera,
  type LayeredGraphExplorerHandle,
  type ViewSwitcherProps,
  type CameraControlsProps,
} from './components/LayeredGraphExplorer'
export { DetailDrawer, type DetailDrawerProps } from './components/DetailDrawer'
export {
  forceLayout,
  clusteredForceLayout,
  boundingCirclesByGroup,
  type LayoutNode,
  type LayoutEdge,
  type ForceLayoutOptions,
  type ClusteredLayoutOptions,
  type ClusteredLayoutResult,
} from './utils/graphLayout'
export { galaxyLayout, GalaxyLayoutSession, type GalaxyLayoutNode, type GalaxyLayoutEdge, type GalaxyLayoutOptions } from './utils/galaxyLayout'
export { organicLayout, type OrganicLayoutOptions, type OrganicLayoutResult, type OrganicLayoutStats } from './utils/organicLayout'
export { compoundLayout, type CompoundNode, type CompoundEdge, type CompoundLayoutOptions, type CompoundLayoutResult, type CompoundGroupRect } from './utils/compoundLayout'
export { orthogonalLayout, OrthogonalLayout, type OrthogonalLayoutEdge, type OrthogonalLayoutOptions, type OrthogonalLayoutResult, type OrthogonalLayoutStats } from './utils/orthogonalLayout'
export { radialTreeLayout, type RadialTreeLayoutOptions, type RadialTreeLayoutResult, type RingGeometry } from './utils/radialTreeLayout'
export { pageRouteReveal, type EdgeRevealContext, type RevealEdges, type PageRouteRevealOptions } from './utils/edgeReveal'
export { buildStructuralForest, structuralDescendants, type HierarchyEdge, type StructuralForest } from './utils/graphHierarchy'
export { louvainCluster, type ClusterEdge, type ClusterTreeNode, type LouvainOptions } from './utils/graphClustering'
export { packClusters, type PackedCircle, type PackOptions } from './utils/graphPacking'
export {
  GraphInspector,
  type GraphNodeMetadata,
  type RelationshipLink,
  type GraphInspectorProps,
} from './components/GraphInspector'
export {
  GraphEdgeInspector,
  type GraphEdgeMetadata,
  type GraphEdgeInspectorProps,
} from './components/GraphEdgeInspector'
export { GraphNodeCard, GRAPH_NODE_CARD_WIDTH, type GraphNodeCardProps } from './components/GraphNodeCard'
export { TopologyNode, type TopologyNodeStatus, type TopologyNodeMetric, type TopologyNodeProps } from './components/TopologyNode'
export {
  bezierPath,
  rectEdgePoint,
  rectEdgeDirection,
  edgeLabelSize,
  wrapEdgeLabel,
  edgeLabelLineOffset,
  findClearLabelPosition,
  type Point,
  type BezierPathResult,
  type EdgeAnchor,
} from './utils/graph'
export { HierarchyRow, type HierarchyRowProps, type HierarchyKind, type HierarchyDomain } from './components/HierarchyRow'
export { HierarchyTree, type HierarchyTreeProps } from './components/HierarchyTree'
export { LineageRail, type LineageRailProps, type LineageNode, type LineageNodeAttributes } from './components/LineageRail'
export { usePanZoom, type UsePanZoomOptions, type UsePanZoomReturn } from './hooks/usePanZoom'
// Layered graphs: the shared framework behind the layered views (layer stack, lanes, matrix, hive)
export {
  useLayeredGraph,
  useLayeredGraphContext,
  layeredGraphSnapshotDefaults,
  ASYNC_LAYOUT_MIN_NODES,
  LayeredGraphContext,
  type UseLayeredGraphOptions,
  type LayeredGraphState,
} from './hooks/useLayeredGraph'
export {
  buildLayeredIndex,
  readLayerValues,
  layerPairKey,
  layerPaletteColor,
  LAYER_PALETTE_SIZE,
  assignPredicateCodes,
  DEFAULT_LINK_FILTERS,
  isNodeVisible,
  isLinkVisible,
  isLinkTraversable,
  visiblePredicates,
  layerPairNodeIds,
  computeReach,
  reachPath,
  sanitizeLayeredGraphSnapshot,
  type LayeredGraphSnapshotFields,
  linkEmphasis,
  nodeEmphasis,
  linkCategoryStyle,
  linkCategoryStyleAt,
  LINK_CATEGORY_PALETTE_SIZE,
  HOP_COLORS,
  layoutLayers,
  layoutLayersAsync,
  mixLayerPositions,
  orderWithinLayers,
  orderAcrossLayers,
  rankWithinLayers,
  linkPredicateLabel,
  arrowHeadPoints,
  placeEdgeLabels,
  edgeLabelPriority,
  lineCurve,
  quadCurve,
  cubicCurve,
  defaultPillSize,
  DEFAULT_LABEL_TS,
  type EdgeCurve,
  type LabelBox,
  type EdgeLabelCandidate,
  type PlacedEdgeLabel,
  type PlaceEdgeLabelsOptions,
  hiveLayout,
  hiveLinkGeometry,
  hivePoint,
  hiveAxisAngles,
  clampSplitAngle,
  hiveLabelSide,
  HIVE_MIN_LOOP_BULGE,
  type HiveLayout,
  type HiveLayoutOptions,
  type HiveAxis,
  type HiveLinkGeometry,
  hiveAxisGroups,
  type HiveAxisBy,
  type HiveAxisOrder,
  type HiveAxisGroups,
  CAMERA_PRESETS,
  CAMERA_PRESET_NAMES,
  PITCH_RANGE,
  ZOOM_RANGE,
  DEFAULT_CAMERA_DISTANCE,
  TOP_VIEW_PITCH,
  cameraFromPreset,
  presetLayerGap,
  PRESET_GAP_FULL_LAYERS,
  clampCamera,
  wrapAngle,
  nearestYaw,
  lerpCamera,
  createProjector,
  projectPoint,
  depthSort,
  stackPlaneY,
  planeCorners,
  planeGridLines,
  ringPoints,
  svgPoints,
  leftmostPoint,
  screenBounds,
  fitZoom,
  titleRail,
  type Vec3,
  type StackCamera,
  type CameraPresetName,
  type CameraPreset,
  type ProjectionOptions,
  type ProjectedPoint,
  type ScreenBounds,
  type StackFocus,
  type LayerDef,
  type LayerAccessor,
  type MultiValuePolicy,
  type MissingValuePolicy,
  type LinkCategoryInfo,
  type PredicateCatalog,
  type BuildLayeredIndexOptions,
  type IndexedLayer,
  type IndexedNode,
  type IndexedLink,
  type IndexedAdjacency,
  type LayerPairSummary,
  type LayeredIndex,
  type LayeredIndexIssue,
  type LayeredIndexIssueKind,
  type LinkFilterState,
  type ReachOptions,
  type ReachResult,
  type ReachVia,
  type PredicateLabelMode,
  type PlaneLayoutMode,
  type LayeredGraphSnapshot,
  type EmphasisContext,
  type LinkEmphasis,
  type NodeEmphasis,
  type LinkCategoryStyle,
  type LayerLayoutOptions,
  type LayerLayoutResult,
  type LayoutLayersAsyncOptions,
  type NodeOrder,
} from './utils/layered'
export { useMediaQuery } from './hooks/useMediaQuery'
export { useControllable } from './hooks/useControllable'
export { useFileDrop, type UseFileDropOptions, type UseFileDropReturn } from './hooks/useFileDrop'
export type { FileRejectReason, RejectedFile } from './utils/fileDrop'
export { AssetCard, type AssetCardProps, type AssetThumb } from './components/AssetCard'
export { ImageTile, type ImageTileProps, type ImageTileAction, type ImageTileTag } from './components/ImageTile'
export { AssetGrid, type AssetGridProps } from './components/AssetGrid'
export { MasonryGrid, type MasonryGridProps } from './components/MasonryGrid'
export {
  placeMasonry,
  resolveMasonryColumns,
  DEFAULT_MASONRY_COLUMNS,
  DEFAULT_MASONRY_ASPECT_RATIO,
  type MasonryColumns,
  type MasonryLayout,
  type MasonryLayoutInput,
  type MasonryPlacement,
} from './utils/masonryLayout'
export {
  Calendar,
  type CalendarView,
  type CalendarEvent,
  type CalendarProps,
} from './components/Calendar'
export {
  KanbanBoard,
  type KanbanBoardProps,
  type KanbanCard,
  type KanbanColumn,
} from './components/KanbanBoard'
export { LogStream, type LogStreamProps, type LogEntry } from './components/LogStream'
export {
  MapCanvas,
  type MapCanvasProps,
  type LatLng,
  type MapPin,
  type MapTrackPoint,
  type HeatmapDataPoint,
} from './components/MapCanvas'
export { MiniCalendar, type MiniCalendarProps } from './components/MiniCalendar'
export {
  ResultCard,
  type ResultCardProps,
  type ResultCardProvenance,
  type ResultCardAction,
  type ResultCardButtonAction,
  type ResultCardLinkAction,
} from './components/ResultCard'

// Observability — OTel trace viewer + adapters
export { TraceViewer, type TraceViewerProps } from './components/TraceViewer'
export {
  buildTraceModel,
  selfTime,
  visibleRows,
  createTimeScale,
  niceTicks,
  fmtMs as fmtTraceMs,
  resolveServiceColor,
  resolveServiceLabel,
  paletteColor,
  DEFAULT_SERVICE_PALETTE,
  type Trace,
  type TraceSpan,
  type TraceMeta,
  type ServiceInfo,
  type SpanStatus,
  type SpanKind,
  type SpanEvent,
  type TraceModel,
  type TraceModelNode,
  type TimeScale,
} from './components/traceViewerModel'
export {
  fromOTLP,
  type OtlpTracesData,
  type OtlpResourceSpans,
  type OtlpSpan,
  type OtlpEvent,
  type OtlpKeyValue,
  type OtlpAnyValue,
  type FromOtlpOptions,
} from './utils/otlpTrace'
export {
  fromXRay,
  type XRaySegment,
  type XRaySubsegment,
  type XRayException,
  type XRayCause,
  type FromXRayOptions,
} from './utils/xrayTrace'
