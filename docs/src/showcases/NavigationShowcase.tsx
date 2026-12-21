import { useRef, useState } from 'react'
import { NavItem, Sidebar, Topbar, TabBar, Icon, Chip, Button } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, DemoRow, PropsTable, PropRow } from '../components/ShowcaseSection'

const border = 'rgb(var(--canvas-border, 229 231 235))'
const shellBg = '#0b0f14'

export function NavItemShowcase() {
  const [active, setActive] = useState('cls-organism')

  const items = [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' as const },
    {
      id: 'schema', label: 'Schema', icon: 'schema' as const, count: 128,
      children: [
        { id: 'cls-organism', label: 'life.organism', count: 42 },
        { id: 'cls-cell', label: 'life.cell', count: 18 },
        { id: 'cls-gene', label: 'molecular.gene', count: 67 },
      ],
    },
    { id: 'data', label: 'Individuals', icon: 'data' as const, count: 12480 },
    { id: 'pipeline', label: 'Pipelines', icon: 'pipeline' as const, count: 17 },
  ]

  return (
    <div>
      <PageHeader name="NavItem" description="Single navigation item for the sidebar. Active state: 2px amber left border + shell-surface background. Supports one level of sub-item hierarchy." />
      <ShowcaseSection label="Flat and hierarchical">
        <div style={{ background: shellBg, borderRadius: 8, padding: '10px 8px', maxWidth: 280, width: '100%', border: `1px solid #1e2733` }}>
          {items.map(item => (
            <div key={item.id}>
              <NavItem
                icon={item.icon}
                label={item.label}
                count={item.count}
                active={active === item.id}
                onClick={() => setActive(item.id)}
              />
              {item.children && item.children.map(sub => (
                <NavItem
                  key={sub.id}
                  label={sub.label}
                  count={sub.count}
                  depth={1}
                  active={active === sub.id}
                  onClick={() => setActive(sub.id)}
                />
              ))}
            </div>
          ))}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="label" type="string" description="Nav item text" />
          <PropRow name="icon" type="IconName" description="Icon rendered left of the label (top-level only)" />
          <PropRow name="count" type="number" description="Badge count rendered right-aligned" />
          <PropRow name="active" type="boolean" def="false" description="Active state — amber border + surface bg" />
          <PropRow name="depth" type="0 | 1" def="0" description="Nesting depth — 1 renders as an indented sub-item without an icon" />
          <PropRow name="href" type="string" description="Renders an <a href> with the same classes instead of a <button>; the remaining props are anchor props" />
          <PropRow name="disabled" type="boolean" description="Disables the button; inherited from ButtonHTMLAttributes" />
          <PropRow name="onClick" type="() => void" description="Click handler" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function SidebarShowcase() {
  const [collapsed, setCollapsed] = useState(false)
  const [activeItem, setActiveItem] = useState('schema')

  const sections = [
    {
      title: 'Workspace',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' as const },
        {
          id: 'schema', label: 'Schema', icon: 'schema' as const, count: 128,
          children: [
            { id: 'cls-organism', label: 'life.organism', count: 42 },
            {
              id: 'cls-cell', label: 'life.cell', count: 18,
              children: [
                { id: 'cls-neuron', label: 'life.cell.neuron', count: 7 },
                { id: 'cls-myocyte', label: 'life.cell.myocyte', count: 4 },
              ],
            },
            { id: 'cls-gene', label: 'molecular.gene', count: 67 },
          ],
        },
        { id: 'data', label: 'Individuals', icon: 'data' as const, count: 12480 },
        { id: 'pipeline', label: 'Pipelines', icon: 'pipeline' as const, count: 17 },
      ],
    },
    {
      title: 'Tools',
      items: [
        { id: 'graph', label: 'Graph view', icon: 'graph' as const },
        { id: 'settings', label: 'Settings', icon: 'settings' as const },
      ],
    },
  ]

  return (
    <div>
      <PageHeader name="Sidebar" description="Left navigation panel. 256px expanded, 64px collapsed. Groups items into labeled sections. Toggle button at top-right collapses and expands the sidebar." />
      <ShowcaseSection label="Interactive" description="Click the chevron toggle button to collapse or expand. Click items to select. Click a parent with children to expand its sub-items; children nest to any depth.">
        <div style={{ border: `1px solid #1e2733`, borderRadius: 8, overflow: 'hidden', display: 'inline-block' }}>
          <Sidebar
            sections={sections}
            activeItemId={activeItem}
            collapsed={collapsed}
            onSelectItem={setActiveItem}
            onCollapse={setCollapsed}
            defaultExpandedIds={['schema', 'cls-cell']}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Collapsed (static)">
        <div style={{ border: `1px solid #1e2733`, borderRadius: 8, overflow: 'hidden', display: 'inline-block' }}>
          <Sidebar
            sections={sections}
            activeItemId={activeItem}
            collapsed={true}
            onSelectItem={setActiveItem}
            onCollapse={() => {}}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="sections" type="SidebarSection[]" description="Array of section groups, each with a title and items array" />
          <PropRow name="activeItemId" type="string" description="ID of the currently active nav item" />
          <PropRow name="collapsed" type="boolean" description="Controlled collapsed state — icon-only 64px width. When omitted the sidebar keeps its own state and the toggle works with no handler" />
          <PropRow name="defaultCollapsed" type="boolean" def="false" description="Initial collapsed state when collapsed is not provided (uncontrolled)" />
          <PropRow name="onSelectItem" type="(id: string, event: MouseEvent) => void" description="Called when a non-parent nav item is clicked; for a link item (href), on plain clicks only (not cmd/ctrl/shift/alt or middle clicks), before the browser follows it. Call event.preventDefault() to route client-side instead" />
          <PropRow name="sections[].items[].href" type="string" description="Renders the item as an <a href> (same classes, aria-current on the active one). On a parent with children, the label is the link and the chevron is a separate expand/collapse button." />
          <PropRow name="sections[].items[].children" type="SidebarItem[]" description="Sub-items, nested to any depth; each level is indented one step further. Collapsed, only the top level shows." />
          <PropRow name="sections[].title" type="string" description="Optional eyebrow above the section; leave it out for a section with no heading." />
          <PropRow name="sections[].items[].selectable" type="boolean" description="A parent without href that also selects: the label calls onSelectItem and can be the active item, and its chevron is a separate expand/collapse button. A parent with href already works this way." />
          <PropRow name="sections[].items[].kind" type="'item' | 'status'" def="'item'" description="'status' renders the label as polite status text (role=status), such as Loading…, not an item. Hidden when collapsed." />
          <PropRow name="sections[].items[].title" type="string" description="Tooltip for the row; defaults to the label while collapsed." />
          <PropRow name="sections[].items[].ariaLabel" type="string" description="Accessible name for the row when it should say more than the label (for example Containers, 3 parts)." />
          <PropRow name="sections[].items[].attributes" type="SidebarItemAttributes" description="data-* attributes set on the row's link or button, such as { 'data-testid': 'nav-home' }." />
          <PropRow name="onCollapse" type="(collapsed: boolean) => void" description="Called when the toggle button is clicked, receives next collapsed value; called whether or not collapsed is controlled" />
          <PropRow name="defaultExpandedIds" type="string[]" description="Parent item ids expanded on first render (uncontrolled)" />
          <PropRow name="expandedIds" type="string[]" description="Controlled expansion — reflect this set and report changes via onExpandedChange" />
          <PropRow name="onExpandedChange" type="(ids: string[]) => void" description="Called with the next expanded id set when a parent is toggled" />
          <PropRow name="showCollapseToggle" type="boolean" def="true" description="Show the built-in collapse toggle. Set false to host it elsewhere (e.g. AppTitle action)." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function TopbarShowcase() {
  const [search, setSearch] = useState('')
  const [submitted, setSubmitted] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  return (
    <div>
      <PageHeader name="Topbar" description="Bar above the canvas with breadcrumb navigation and an optional search input." />
      <ShowcaseSection label="Static breadcrumbs">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Topbar
            breadcrumbs={[
              { label: 'Workspace' },
              { label: 'Schema' },
              { label: 'life.organism' },
            ]}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Linked breadcrumbs (href)">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Topbar
            breadcrumbs={[
              { label: 'Workspace', href: '#' },
              { label: 'Schema', href: '#' },
              { label: 'life.organism' },
            ]}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With search">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Topbar
            breadcrumbs={[{ label: 'Individuals' }]}
            searchPlaceholder="Filter individuals…"
            onSearch={() => {}}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Controlled search: clear, submit, focus">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Topbar
            breadcrumbs={[{ label: 'Individuals' }]}
            searchPlaceholder="Filter individuals…"
            searchValue={search}
            onSearch={setSearch}
            onSearchSubmit={setSubmitted}
            searchRef={searchRef}
          >
            <Button variant="ghost" size="sm" onClick={() => setSearch('')}>Clear</Button>
            <Button variant="ghost" size="sm" onClick={() => searchRef.current?.focus()}>Focus</Button>
          </Topbar>
        </div>
        <div style={{ marginTop: 10, fontSize: 12 }}>
          Submitted with Enter: {submitted ?? 'nothing yet'}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With children (custom actions)">
        <div style={{ border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <Topbar breadcrumbs={[{ label: 'Pipelines' }]}>
            <Icon name="plus" size={16} />
          </Topbar>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="breadcrumbs" type="BreadcrumbItem[]" description="Breadcrumb items. href renders an anchor; onClick renders a button; neither renders a static span." />
          <PropRow name="searchPlaceholder" type="string" def="'Search…'" description="Placeholder text for the search input" />
          <PropRow name="onSearch" type="(query: string) => void" description="Called on every change of the search input. The input is drawn when this, onSearchSubmit, searchValue or defaultSearchValue is given" />
          <PropRow name="searchValue" type="string" description="Controls the search text; clear it with searchValue=''" />
          <PropRow name="defaultSearchValue" type="string" description="Starting text when uncontrolled" />
          <PropRow name="onSearchSubmit" type="(query: string) => void" description="Called on Enter in the search input" />
          <PropRow name="searchRef" type="Ref<HTMLInputElement>" description="The search input, to focus it from a shortcut" />
          <PropRow name="searchInputProps" type="InputHTMLAttributes" description="Other attributes for the search input (data-testid, name, aria-*, className, onKeyDown)" />
          <PropRow name="children" type="ReactNode" description="Custom actions rendered in the right slot" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function TabBarShowcase() {
  const [active1, setActive1] = useState('overview')
  const [active2, setActive2] = useState('all')
  const [active3, setActive3] = useState('active')

  return (
    <div>
      <PageHeader name="TabBar" description="Horizontal tab navigation bar. Active tab has an underline indicator. Keyboard navigation: arrow keys move between tabs, Tab key moves focus to/from the tablist." />
      <ShowcaseSection label="Basic">
        <TabBar
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'details', label: 'Details' },
            { id: 'history', label: 'History' },
          ]}
          activeTabId={active1}
          onSelectTab={setActive1}
        />
      </ShowcaseSection>
      <ShowcaseSection label="With counts">
        <TabBar
          tabs={[
            { id: 'all', label: 'All', count: 248 },
            { id: 'running', label: 'Running', count: 12 },
            { id: 'degraded', label: 'Degraded', count: 3 },
            { id: 'stopped', label: 'Stopped', count: 1 },
          ]}
          activeTabId={active2}
          onSelectTab={setActive2}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Disabled tabs" description="Tabs with disabled set to true are skipped during keyboard navigation and cannot be clicked.">
        <TabBar
          tabs={[
            { id: 'active', label: 'Active' },
            { id: 'archived', label: 'Archived', disabled: true },
            { id: 'deleted', label: 'Deleted', disabled: true },
            { id: 'settings', label: 'Settings' },
          ]}
          activeTabId={active3}
          onSelectTab={setActive3}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Links (href)" description="A tab with href is an <a role=tab>: it opens in a new tab on cmd/ctrl-click. A plain click calls onSelectTab with the event, then follows the link unless it calls preventDefault. Arrow keys work as before.">
        <TabBar
          tabs={[
            { id: 'overview', label: 'Overview', href: '#overview' },
            { id: 'classes', label: 'Classes', count: 12, href: '#classes' },
            { id: 'archived', label: 'Archived', href: '#archived', disabled: true },
          ]}
          activeTabId={active1}
          onSelectTab={setActive1}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Count chips" description="Chips render automatically for tabs with count values using the id-tag form.">
        <DemoRow>
          <Chip form="id-tag">248</Chip>
          <Chip form="id-tag">12</Chip>
          <Chip form="id-tag">3</Chip>
          <Chip form="id-tag">1</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="TabBar props">
        <PropsTable>
          <PropRow name="tabs" type="Tab[]" description="Array of tab descriptor objects." />
          <PropRow name="activeTabId" type="string" description="ID of the currently active tab." />
          <PropRow name="onSelectTab" type="(id: string, event?: MouseEvent) => void" description="Called when the user selects a tab. For a tab with href, a click also gives the event and plain clicks only; call event.preventDefault() to route client-side. Arrow keys call it with no event." />
          <PropRow name="className" type="string" description="Additional class names applied to the root element." />
        </PropsTable>
      </ShowcaseSection>
      <ShowcaseSection label="Tab object fields">
        <PropsTable>
          <PropRow name="id" type="string" description="Unique identifier for the tab." />
          <PropRow name="label" type="string" description="Display label shown in the tab." />
          <PropRow name="count" type="number" description="Optional count badge rendered as a Chip." />
          <PropRow name="disabled" type="boolean" description="When true the tab is non-interactive and skipped by keyboard navigation." />
          <PropRow name="href" type="string" description="Renders the tab as an <a role=&quot;tab&quot; href>. A modifier or middle click opens it in a new tab without calling onSelectTab." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
