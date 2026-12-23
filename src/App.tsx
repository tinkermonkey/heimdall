import { useState, useMemo } from 'react'
import {
  Button,
  Chip,
  Badge,
  StatusBadge,
  StatTile,
  Table,
  ShellLayout,
  TabBar,
} from './index'
import type { Column } from './components/Table'
import PrimitivesTestPage from './test-pages/PrimitivesTestPage'
import ImageTileTestPage from './test-pages/ImageTileTestPage'
import DataDisplayTestPage from './test-pages/DataDisplayTestPage'
import HierarchyComponentTestPage from './test-pages/HierarchyComponentTestPage'
import HierarchyTreeStatesTestPage from './test-pages/HierarchyTreeStatesTestPage'
import ShellFrameworkTestPage from './test-pages/ShellFrameworkTestPage'
import AppTitleMarkTestPage from './test-pages/AppTitleMarkTestPage'
import OverlayComponentsTestPage from './test-pages/OverlayComponentsTestPage'
import TooltipPortalTestPage from './test-pages/TooltipPortalTestPage'
import LightboxTestPage from './test-pages/LightboxTestPage'
import DropZoneTestPage from './test-pages/DropZoneTestPage'
import BottomSheetTestPage from './test-pages/BottomSheetTestPage'
import OverlayEscapeStackTestPage from './test-pages/OverlayEscapeStackTestPage'
import FeedbackStatesTestPage from './test-pages/FeedbackStatesTestPage'
import ToastProviderTestPage from './test-pages/ToastProviderTestPage'
import RadioGroupTestPage from './test-pages/RadioGroupTestPage'
import AdvancedOverlayComponentsTestPage from './test-pages/AdvancedOverlayComponentsTestPage'
import FoundationTestPage from './test-pages/FoundationTestPage'
import NavigationComponentTestPage from './test-pages/NavigationComponentTestPage'
import SidebarUncontrolledTestPage from './test-pages/SidebarUncontrolledTestPage'
import ControlledSearchTestPage from './test-pages/ControlledSearchTestPage'
import ShellLayoutChromeTestPage from './test-pages/ShellLayoutChromeTestPage'
import ShellScrollTestPage from './test-pages/ShellScrollTestPage'
import SlotsAlignmentIconsTestPage from './test-pages/SlotsAlignmentIconsTestPage'
import SidebarNestedTestPage from './test-pages/SidebarNestedTestPage'
import SidebarPassthroughTestPage from './test-pages/SidebarPassthroughTestPage'
import InspectorEmptyStateTestPage from './test-pages/InspectorEmptyStateTestPage'
import ChartsTestPage from './test-pages/ChartsTestPage'
import PagePatternsShowcase from './test-pages/PagePatternsShowcase'
import ChatShowcase from './test-pages/ChatShowcase'
import FormsShowcase from './test-pages/FormsShowcase'
import GraphShowcase from './test-pages/GraphShowcase'
import OrganicLayoutTestPage from './test-pages/OrganicLayoutTestPage'
import OrthogonalLayoutTestPage from './test-pages/OrthogonalLayoutTestPage'
import CompoundLayoutTestPage from './test-pages/CompoundLayoutTestPage'
import CompoundGroupKeyboardTestPage from './test-pages/CompoundGroupKeyboardTestPage'
import GraphNodeCardTestPage from './test-pages/GraphNodeCardTestPage'
import CompoundCardsTestPage from './test-pages/CompoundCardsTestPage'
import PanZoomMountTestPage from './test-pages/PanZoomMountTestPage'
import AdjacencyMatrixTestPage from './test-pages/AdjacencyMatrixTestPage'
import LayerLanesTestPage from './test-pages/LayerLanesTestPage'
import BranchMapCasesPage from './test-pages/branchMap/BranchMapCasesPage'
import BranchMapConceptsPage from './test-pages/branchMap/BranchMapConceptsPage'
import BranchMapTestPage from './test-pages/branchMap/BranchMapTestPage'
import BranchMapCenteredTestPage from './test-pages/branchMap/BranchMapCenteredTestPage'
import LayerStackTestPage from './test-pages/LayerStackTestPage'
import LayeredGraphChromeTestPage from './test-pages/LayeredGraphChromeTestPage'
import LayeredGraphExplorerTestPage from './test-pages/LayeredGraphExplorerTestPage'
import HivePlotTestPage from './test-pages/HivePlotTestPage'
import GalaxyLayoutLab from './test-pages/GalaxyLayoutLab'
import CenterOnSelectTestPage from './test-pages/CenterOnSelectTestPage'
import DetailDrawerTestPage from './test-pages/DetailDrawerTestPage'
import FitLabelsTestPage from './test-pages/FitLabelsTestPage'
import FullscreenContainerRefTestPage from './test-pages/FullscreenContainerRefTestPage'
import InspectorPanelTestPage from './test-pages/InspectorPanelTestPage'
import FilterDropdownTestPage from './test-pages/FilterDropdownTestPage'
import FilterDropdownSearchTestPage from './test-pages/FilterDropdownSearchTestPage'
import DropdownPortalTestPage from './test-pages/DropdownPortalTestPage'
import TabBarTestPage from './test-pages/TabBarTestPage'
import AvatarTestPage from './test-pages/AvatarTestPage'
import CardsAndListsTestPage from './test-pages/CardsAndListsTestPage'
import CalendarTestPage from './test-pages/CalendarTestPage'
import KanbanBoardTestPage from './test-pages/KanbanBoardTestPage'
import MasonryGridTestPage from './test-pages/MasonryGridTestPage'
import MapCanvasTestPage from './test-pages/MapCanvasTestPage'
import LineageRailTestPage from './test-pages/LineageRailTestPage'
import LinksAndSelectTestPage from './test-pages/LinksAndSelectTestPage'
import LoadingAndFieldLinkingTestPage from './test-pages/LoadingAndFieldLinkingTestPage'
import DisclosureShowMoreTestPage from './test-pages/DisclosureShowMoreTestPage'
import TableStatesTestPage from './test-pages/TableStatesTestPage'
import PaginationTestPage from './test-pages/PaginationTestPage'
import ControlledOpenTestPage from './test-pages/ControlledOpenTestPage'
import ConfirmDialogStatesTestPage from './test-pages/ConfirmDialogStatesTestPage'
import PaneRailTestPage from './test-pages/PaneRailTestPage'
import DiffViewerTestPage from './test-pages/DiffViewerTestPage'
import VersionTimelineTestPage from './test-pages/VersionTimelineTestPage'
import TraceViewerTestPage from './test-pages/TraceViewerTestPage'
import SemanticTokensTestPage from './test-pages/SemanticTokensTestPage'
import LayoutEngineTestPage from './test-pages/LayoutEngineTestPage'
import RadialTreeTestPage from './test-pages/RadialTreeTestPage'
import LineChartDataToggleTestPage from './test-pages/LineChartDataToggleTestPage'
import GraphCallbacksTestPage from './test-pages/GraphCallbacksTestPage'
import GraphViewportHistoryTestPage from './test-pages/GraphViewportHistoryTestPage'
import GraphA11yNamesTestPage from './test-pages/GraphA11yNamesTestPage'
import GraphPopoverKeysTestPage from './test-pages/GraphPopoverKeysTestPage'
import GraphNodeMeasureTestPage from './test-pages/GraphNodeMeasureTestPage'
import GraphTooltipPlacementTestPage from './test-pages/GraphTooltipPlacementTestPage'
import GraphLayoutBusyTestPage from './test-pages/GraphLayoutBusyTestPage'
import StaticLinksTestPage from './test-pages/StaticLinksTestPage'
// Injected by vite.config.mjs from package.json (a JSON import here would pull package.json into
// the declaration build and move every .d.ts under dist/src/).
declare const __HEIMDALL_VERSION__: string

export default function App() {
  const [selectedRows, setSelectedRows] = useState<(string | number)[]>([])
  const [activeTab, setActiveTab] = useState('overview')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const exampleParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('example')
  }, [])

  const testParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('test')
  }, [])

  const tableData = [
    { id: 'cls_4f3a', name: 'organism', class: 'life', status: 'active', updated: '2m ago' },
    { id: 'cls_8b21', name: 'station', class: 'climate', status: 'syncing', updated: '12m ago' },
    { id: 'cls_e007', name: 'service', class: 'software', status: 'error', updated: '1h ago' },
  ]

  const tableColumns: Column<typeof tableData[number]>[] = [
    {
      key: 'id',
      label: 'ID',
      width: '120px',
      render: (value: string) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{value}</span>,
    },
    { key: 'name', label: 'Name' },
    { key: 'class', label: 'Class' },
    { key: 'status', label: 'Status' },
    { key: 'updated', label: 'Updated', render: (value: string) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{value}</span> },
  ]

  if (exampleParam === 'primitives') {
    return <PrimitivesTestPage />
  }

  if (exampleParam === 'image-tile') {
    return <ImageTileTestPage />
  }

  if (exampleParam === 'data-display') {
    return <DataDisplayTestPage />
  }

  if (exampleParam === 'hierarchy-tree') {
    return <HierarchyComponentTestPage />
  }

  if (exampleParam === 'hierarchy-tree-states') {
    return <HierarchyTreeStatesTestPage />
  }

  if (exampleParam === 'shell-framework') {
    return <ShellFrameworkTestPage />
  }

  if (exampleParam === 'app-title-mark') {
    return <AppTitleMarkTestPage />
  }

  if (exampleParam === 'feedback-states') {
    return <FeedbackStatesTestPage />
  }

  if (exampleParam === 'toast-provider') {
    return <ToastProviderTestPage />
  }

  if (exampleParam === 'radio-group') {
    return <RadioGroupTestPage />
  }

  if (exampleParam === 'overlays') {
    return <OverlayComponentsTestPage />
  }

  if (exampleParam === 'tooltip-portal') {
    return <TooltipPortalTestPage />
  }

  if (exampleParam === 'lightbox') {
    return <LightboxTestPage />
  }

  if (exampleParam === 'drop-zone') {
    return <DropZoneTestPage />
  }

  if (exampleParam === 'bottom-sheet') {
    return <BottomSheetTestPage />
  }

  if (exampleParam === 'overlay-escape-stack') {
    return <OverlayEscapeStackTestPage />
  }

  if (exampleParam === 'advanced-overlays') {
    return <AdvancedOverlayComponentsTestPage />
  }

  if (exampleParam === 'navigation') {
    return <NavigationComponentTestPage />
  }

  if (exampleParam === 'shell-scroll') {
    return <ShellScrollTestPage />
  }

  if (exampleParam === 'shell-layout-chrome') {
    return <ShellLayoutChromeTestPage />
  }

  if (exampleParam === 'controlled-search') {
    return <ControlledSearchTestPage />
  }

  if (exampleParam === 'slots-alignment-icons') {
    return <SlotsAlignmentIconsTestPage />
  }

  if (exampleParam === 'sidebar-uncontrolled') {
    return <SidebarUncontrolledTestPage />
  }

  if (exampleParam === 'sidebar-nested') {
    return <SidebarNestedTestPage />
  }

  if (exampleParam === 'sidebar-passthrough') {
    return <SidebarPassthroughTestPage />
  }

  if (exampleParam === 'inspector-empty-state') {
    return <InspectorEmptyStateTestPage />
  }

  if (exampleParam === 'controlled-open') {
    return <ControlledOpenTestPage />
  }

  if (exampleParam === 'confirm-dialog-states') {
    return <ConfirmDialogStatesTestPage />
  }

  if (exampleParam === 'links-and-select') {
    return <LinksAndSelectTestPage />
  }

  if (exampleParam === 'loading-and-field-linking') {
    return <LoadingAndFieldLinkingTestPage />
  }

  if (exampleParam === 'disclosure-show-more') {
    return <DisclosureShowMoreTestPage />
  }

  if (exampleParam === 'table-states') {
    return <TableStatesTestPage />
  }

  if (exampleParam === 'pagination') {
    return <PaginationTestPage />
  }

  if (exampleParam === 'static-links') {
    return <StaticLinksTestPage />
  }

  if (exampleParam === 'charts') {
    return <ChartsTestPage />
  }

  if (exampleParam === 'page-patterns') {
    return <PagePatternsShowcase />
  }

  if (exampleParam === 'chat') {
    return <ChatShowcase />
  }

  if (exampleParam === 'forms') {
    return <FormsShowcase />
  }

  if (exampleParam === 'graph') {
    return <GraphShowcase />
  }

  if (exampleParam === 'galaxy-layout-lab') {
    return <GalaxyLayoutLab />
  }

  if (exampleParam === 'organic-layout') {
    return <OrganicLayoutTestPage />
  }

  if (exampleParam === 'compound-layout') {
    return <CompoundLayoutTestPage />
  }
  if (exampleParam === 'compound-group-keyboard') {
    return <CompoundGroupKeyboardTestPage />
  }
  if (exampleParam === 'pan-zoom-mount') {
    return <PanZoomMountTestPage />
  }
  if (exampleParam === 'compound-cards') {
    return <CompoundCardsTestPage />
  }
  if (exampleParam === 'graph-node-card') {
    return <GraphNodeCardTestPage />
  }
  if (exampleParam === 'orthogonal-layout') {
    return <OrthogonalLayoutTestPage />
  }

  if (exampleParam === 'adjacency-matrix') {
    return <AdjacencyMatrixTestPage />
  }

  if (exampleParam === 'branch-map-concepts') {
    return <BranchMapConceptsPage />
  }

  if (exampleParam === 'branch-map-cases') {
    return <BranchMapCasesPage />
  }

  if (exampleParam === 'branch-map-centered') {
    return <BranchMapCenteredTestPage />
  }

  if (exampleParam === 'branch-map') {
    return <BranchMapTestPage />
  }

  if (exampleParam === 'layer-lanes') {
    return <LayerLanesTestPage />
  }

  if (exampleParam === 'layer-stack') {
    return <LayerStackTestPage />
  }

  if (exampleParam === 'layered-graph-chrome') {
    return <LayeredGraphChromeTestPage />
  }

  if (exampleParam === 'layered-graph-explorer') {
    return <LayeredGraphExplorerTestPage />
  }

  if (exampleParam === 'hive-plot') {
    return <HivePlotTestPage />
  }

  if (exampleParam === 'center-on-select') {
    return <CenterOnSelectTestPage />
  }

  if (exampleParam === 'detail-drawer') {
    return <DetailDrawerTestPage />
  }
  if (exampleParam === 'fit-labels') {
    return <FitLabelsTestPage />
  }
  if (exampleParam === 'fullscreen-container-ref') {
    return <FullscreenContainerRefTestPage />
  }

  if (exampleParam === 'inspector-panel') {
    return <InspectorPanelTestPage />
  }

  if (exampleParam === 'filter-dropdown') {
    return <FilterDropdownTestPage />
  }

  if (exampleParam === 'filter-dropdown-search') {
    return <FilterDropdownSearchTestPage />
  }

  if (exampleParam === 'dropdown-portal') {
    return <DropdownPortalTestPage />
  }

  if (exampleParam === 'tab-bar') {
    return <TabBarTestPage />
  }

  if (exampleParam === 'avatar-test') {
    return <AvatarTestPage />
  }

  if (exampleParam === 'cards-and-lists') {
    return <CardsAndListsTestPage />
  }

  if (exampleParam === 'calendar-test') {
    return <CalendarTestPage />
  }

  if (exampleParam === 'line-chart-data-toggle') {
    return <LineChartDataToggleTestPage />
  }

  if (exampleParam === 'graph-callbacks') {
    return <GraphCallbacksTestPage />
  }

  if (exampleParam === 'graph-viewport-history') {
    return <GraphViewportHistoryTestPage />
  }

  if (exampleParam === 'graph-node-measure') {
    return <GraphNodeMeasureTestPage />
  }
  if (exampleParam === 'graph-tooltip-placement') {
    return <GraphTooltipPlacementTestPage />
  }
  if (exampleParam === 'graph-a11y-names') {
    return <GraphA11yNamesTestPage />
  }
  if (exampleParam === 'graph-popover-keys') {
    return <GraphPopoverKeysTestPage />
  }

  if (exampleParam === 'graph-layout-busy') {
    return <GraphLayoutBusyTestPage />
  }

  if (exampleParam === 'kanban-board') {
    return <KanbanBoardTestPage />
  }

  if (exampleParam === 'masonry-grid') {
    return <MasonryGridTestPage />
  }

  if (exampleParam === 'map-canvas') {
    return <MapCanvasTestPage />
  }

  if (exampleParam === 'lineage-rail') {
    return <LineageRailTestPage />
  }

  if (exampleParam === 'pane-rail') {
    return <PaneRailTestPage />
  }

  if (exampleParam === 'diff-viewer') {
    return <DiffViewerTestPage />
  }

  if (exampleParam === 'version-timeline') {
    return <VersionTimelineTestPage />
  }

  if (exampleParam === 'trace-viewer') {
    return <TraceViewerTestPage />
  }

  if (exampleParam === 'semantic-tokens') {
    return <SemanticTokensTestPage />
  }

  if (exampleParam === 'layout-engine') {
    return <LayoutEngineTestPage />
  }

  if (exampleParam === 'radial-tree-test') {
    return <RadialTreeTestPage />
  }

  if (testParam === 'foundation') {
    return <FoundationTestPage />
  }

  return (
    <ShellLayout
      appTitle={{ title: 'Heimdall', version: `v${__HEIMDALL_VERSION__}` }}
      topbar={{
        breadcrumbs: [
          { label: 'Dashboard' },
          { label: 'Overview' },
        ],
        searchPlaceholder: 'Search entities...',
      }}
      sidebar={{
        collapsed: sidebarCollapsed,
        onCollapse: setSidebarCollapsed,
        sections: [
          {
            title: 'Workspace',
            items: [
              { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
              { id: 'schema', label: 'Schema', icon: 'schema', count: 128 },
              { id: 'individuals', label: 'Individuals', icon: 'data', count: 12480 },
              { id: 'pipelines', label: 'Pipelines', icon: 'pipeline', count: 17 },
            ],
          },
        ],
        activeItemId: 'schema',
      }}
      statusbar={{
        right: <span>UI · Phase 6 · Shell Framework</span>,
      }}
    >
      <div style={{ maxWidth: '1200px' }}>
        <h1 style={{ fontSize: '2.25rem', fontWeight: '800', marginBottom: '1rem', color: 'rgb(var(--canvas-fg-1))' }}>
          Heimdall Design System
        </h1>
        <p style={{ color: 'rgb(var(--canvas-fg-2))', marginBottom: '2rem' }}>Phase 6: Shell Framework</p>

        {/* StatTile Section */}
        <section style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '700', marginBottom: '1rem', color: 'rgb(var(--canvas-fg-1))' }}>
            StatTile
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px', marginBottom: '2rem' }}>
            <StatTile label="Classes" value="128" color="cyan" delta={{ value: 4, label: 'this week', direction: 'up' }} />
            <StatTile label="Individuals" value="12,480" color="violet" delta={{ value: 312, label: 'today', direction: 'up' }} />
            <StatTile label="Pipelines" value="17" color="amber" />
            <StatTile label="Uptime" value="99.8%" color="emerald" delta={{ value: 0.1, label: '24h', direction: 'down' }} />
          </div>
        </section>

        {/* TabBar Section */}
        <section style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '700', marginBottom: '1rem', color: 'rgb(var(--canvas-fg-1))' }}>
            TabBar
          </h2>
          <TabBar
            tabs={[
              { id: 'overview', label: 'Overview', count: 3 },
              { id: 'details', label: 'Details', count: 12 },
              { id: 'activity', label: 'Activity' },
            ]}
            activeTabId={activeTab}
            onSelectTab={setActiveTab}
          />
        </section>

        {/* Table Section */}
        <section style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '700', marginBottom: '1rem', color: 'rgb(var(--canvas-fg-1))' }}>
            Table
          </h2>
          <Table
            columns={tableColumns}
            data={tableData}
            rowKey="id"
            selectedRows={selectedRows}
            onSelectRows={setSelectedRows}
          />
        </section>

        {/* Primitives Section */}
        <section style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: '700', marginBottom: '1rem', color: 'rgb(var(--canvas-fg-1))' }}>
            Primitive Components
          </h2>
          <div style={{ marginBottom: '2rem' }}>
            <h3 style={{ fontSize: '1.125rem', fontWeight: '600', marginBottom: '0.75rem', color: 'rgb(var(--canvas-fg-1))' }}>
              Buttons
            </h3>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Delete</Button>
            </div>
          </div>

          <div style={{ marginBottom: '2rem' }}>
            <h3 style={{ fontSize: '1.125rem', fontWeight: '600', marginBottom: '0.75rem', color: 'rgb(var(--canvas-fg-1))' }}>
              Chips
            </h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Chip variant="cyan">cyan</Chip>
              <Chip variant="amber">amber</Chip>
              <Chip variant="violet">violet</Chip>
              <Chip variant="emerald">emerald</Chip>
            </div>
          </div>

          <div>
            <h3 style={{ fontSize: '1.125rem', fontWeight: '600', marginBottom: '0.75rem', color: 'rgb(var(--canvas-fg-1))' }}>
              Badges
            </h3>
            <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
              <Badge color="cyan" />
              <Badge color="emerald" />
              <Badge color="amber" />
              <StatusBadge color="cyan" pulse />
            </div>
          </div>
        </section>
      </div>
    </ShellLayout>
  )
}
