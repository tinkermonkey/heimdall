import { useState } from 'react'
import { StatTile, StatGrid, Table, Chip, KVGrid, EmptyState, Button, Panel, Pagination, type Column, type KVGridRow, type TableSort } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, DemoGrid, PropsTable, PropRow } from '../components/ShowcaseSection'

export function StatTileShowcase() {
  return (
    <div>
      <PageHeader name="StatTile" description="KPI tile with a colored left bar, label, value, and optional delta. Used inside StatGrid." />
      <ShowcaseSection label="Colors">
        <DemoGrid cols={4} gap={10}>
          <StatTile label="UPTIME" value="99.9%" color="cyan" />
          <StatTile label="MEMORY" value="12.4 GB" color="violet" />
          <StatTile label="REQUESTS" value="1.2M" color="emerald" />
          <StatTile label="ERRORS" value="0.04%" color="amber" />
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="With delta">
        <DemoGrid cols={4} gap={10}>
          <StatTile label="UPTIME" value="99.9%" color="cyan" delta={{ value: 0.1, label: 'vs last week', direction: 'up' }} />
          <StatTile label="LATENCY" value="42 ms" color="violet" delta={{ value: 3, label: 'vs yesterday', direction: 'down' }} />
          <StatTile label="THROUGHPUT" value="8.4k/s" color="emerald" delta={{ value: 12, label: 'vs last hour', direction: 'up' }} />
          <StatTile label="ERROR RATE" value="0.04%" color="amber" delta={{ value: 0.01, label: 'vs last week', direction: 'up' }} />
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="With icon">
        <DemoGrid cols={4} gap={10}>
          <StatTile label="CPU" value="42%" color="cyan" icon="clock" />
          <StatTile label="MEMORY" value="12.4 GB" color="violet" icon="schema" />
          <StatTile label="THROUGHPUT" value="1.2M" color="emerald" icon="trending-up" />
          <StatTile label="ERRORS" value="23" color="amber" icon="alert" />
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="With sparkline">
        <DemoGrid cols={2} gap={10}>
          <StatTile
            label="REQUESTS"
            value="1.2M"
            color="emerald"
            sparkData={[10, 20, 15, 30, 25, 40, 35]}
          />
          <StatTile
            label="ERRORS"
            value="0.04%"
            color="rose"
            sparkData={[2, 1, 1, 3, 2, 1, 0]}
          />
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="With meta">
        <DemoGrid cols={2} gap={10}>
          <StatTile
            label="UPTIME"
            value="99.9%"
            color="cyan"
            meta="Last 30 days"
          />
          <StatTile
            label="PERFORMANCE"
            value="1.2s"
            color="violet"
            meta="Avg response time"
          />
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="label" type="string" description="Eyebrow label — rendered monospace uppercase" />
          <PropRow name="value" type="string | number" description="Primary metric value" />
          <PropRow name="color" type="'cyan' | 'violet' | 'amber' | 'emerald' | 'rose' | 'neutral'" def="'cyan'" description="Left bar accent color" />
          <PropRow name="delta" type="{ value, label?, direction? }" description="Secondary trend row below the value" />
          <PropRow name="icon" type="IconName" description="Optional icon rendered in the header" />
          <PropRow name="sparkData" type="number[]" description="Optional data points for a sparkline chart" />
          <PropRow name="meta" type="ReactNode" description="Optional content rendered below the value" />
          <PropRow name="metaIcon" type="IconName" description="Optional icon rendered alongside meta content" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function StatGridShowcase() {
  return (
    <div>
      <PageHeader name="StatGrid" description="Responsive grid wrapper for StatTile. Default 4 columns; configurable down to 1." />
      <ShowcaseSection label="4 columns (default)">
        <StatGrid columns={4}>
          <StatTile label="HOSTS ONLINE" value="12 / 12" color="emerald" delta={{ value: 1, direction: 'up', label: 'since last week' }} />
          <StatTile label="CPU LOAD" value="34%" color="cyan" delta={{ value: 2, direction: 'down', label: 'vs 1 hr ago' }} />
          <StatTile label="MEMORY USED" value="62%" color="violet" />
          <StatTile label="ALERTS" value="3" color="amber" delta={{ value: 1, direction: 'up', label: 'new today' }} />
        </StatGrid>
      </ShowcaseSection>
      <ShowcaseSection label="2 columns">
        <StatGrid columns={2}>
          <StatTile label="STORAGE USED" value="4.2 TB" color="emerald" />
          <StatTile label="STORAGE FREE" value="8.1 TB" color="cyan" />
        </StatGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="columns" type="number" def="4" description="Number of columns in the grid" />
          <PropRow name="children" type="ReactNode" description="StatTile components" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

type Host = { id: string; name: string; status: string; cpu: string; memory: string; uptime: string }

const HOSTS: Host[] = [
  { id: '1', name: 'nyx-01', status: 'running', cpu: '34%', memory: '62%', uptime: '47d 14h' },
  { id: '2', name: 'helios-01', status: 'running', cpu: '12%', memory: '41%', uptime: '31d 2h' },
  { id: '3', name: 'aether-01', status: 'degraded', cpu: '88%', memory: '91%', uptime: '3d 7h' },
  { id: '4', name: 'vega-01', status: 'stopped', cpu: '0%', memory: '0%', uptime: '—' },
  { id: '5', name: 'nyx-02', status: 'running', cpu: '22%', memory: '55%', uptime: '14d 6h' },
]

const STATUS_MAP: Record<string, 'emerald' | 'amber' | 'neutral'> = {
  running: 'emerald',
  degraded: 'amber',
  stopped: 'neutral',
}

export function TableShowcase() {
  const [selected, setSelected] = useState<(string | number)[]>([])
  const [lastClicked, setLastClicked] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [sort, setSort] = useState<TableSort | null>({ key: 'cpu', direction: 'desc' })
  const [page, setPage] = useState(0)
  const [pagedSelected, setPagedSelected] = useState<(string | number)[]>([])

  const sortedHosts = sort
    ? [...HOSTS].sort((a, b) => {
        const key = sort.key as keyof Host
        const cmp = String(a[key]).localeCompare(String(b[key]), undefined, { numeric: true })
        return sort.direction === 'asc' ? cmp : -cmp
      })
    : HOSTS
  const pageHosts = HOSTS.slice(page * 3, page * 3 + 3)

  const columns: Column<Host>[] = [
    {
      key: 'name',
      label: 'HOST',
      sortable: true,
      render: (v) => <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}>{String(v)}</span>,
    },
    {
      key: 'status',
      label: 'STATUS',
      render: (v) => {
        const s = String(v)
        return <Chip variant={STATUS_MAP[s] ?? 'neutral'}>{s}</Chip>
      },
    },
    { key: 'cpu', label: 'CPU', sortable: true },
    { key: 'memory', label: 'MEMORY', sortable: true },
    { key: 'uptime', label: 'UPTIME' },
  ]

  return (
    <div>
      <PageHeader name="Table" description="Data table with sortable columns, row selection, a loading state, and custom cell rendering." />
      <ShowcaseSection label="Basic table">
        <Table columns={columns} data={HOSTS} rowKey="id" selectable={false} />
      </ShowcaseSection>
      <ShowcaseSection label="With row selection">
        <Table
          columns={columns}
          data={HOSTS}
          rowKey="id"
          selectable
          selectedRows={selected}
          onSelectRows={setSelected}
        />
        <div style={{ marginTop: 8, fontSize: 12, color: 'rgb(var(--canvas-fg-3, 107 114 128))' }}>
          {selected.length === 0 ? 'No rows selected' : `${selected.length} row${selected.length > 1 ? 's' : ''} selected: ${selected.join(', ')}`}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With row click">
        <Table
          columns={columns}
          data={HOSTS}
          rowKey="id"
          onRowClick={(row) => setLastClicked(row.name)}
        />
        <div style={{ marginTop: 8, fontSize: 12, color: 'rgb(var(--canvas-fg-3, 107 114 128))' }}>
          {lastClicked ? `Last clicked: ${lastClicked}` : 'Click a row'}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="With row links (rowHref)" description="rowHref makes each row a real link: an anchor in the first cell that covers the row, so cmd/ctrl-click opens a new tab. onRowClick is still called for a plain click.">
        <Table
          columns={columns}
          data={HOSTS}
          rowKey="id"
          rowHref={(row) => `#host-${row.id}`}
          onRowClick={(row) => setLastClicked(row.name)}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Empty state">
        <Table
          columns={columns}
          data={[]}
          rowKey="id"
          emptyState="No hosts match these filters."
        />
      </ShowcaseSection>
      <ShowcaseSection label="Loading" description="loading draws skeleton rows (5 by default, loadingRows changes it) in place of the rows and sets aria-busy. The header stays, select-all is disabled, and emptyState is not shown while loading.">
        <div style={{ marginBottom: 10 }}>
          <Button size="sm" variant="secondary" onClick={() => setLoading((v) => !v)}>
            {loading ? 'Finish loading' : 'Load again'}
          </Button>
        </div>
        <Table
          columns={columns}
          data={HOSTS}
          rowKey="id"
          selectable
          loading={loading}
          loadingRows={4}
          emptyState="No hosts match these filters."
        />
      </ShowcaseSection>
      <ShowcaseSection label="Attributes and rowProps" description="TableProps takes the table's own attributes (data-testid, aria-label, id). rowProps(row, index) adds a className, data-* or aria-* to a row.">
        <Table
          columns={columns}
          data={HOSTS}
          rowKey="id"
          aria-label="Hosts"
          data-testid="hosts-table"
          rowProps={(row, index) => ({
            className: row.status === 'stopped' ? 'host-stopped' : undefined,
            'data-host': row.name,
            'data-position': index,
            'aria-label': `Host ${row.name}`,
          })}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Controlled sort" description="sort / onSortChange: the owner holds the sort, so it can start sorted (here from a default) and be reset. The table never reorders data: the owner does.">
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <Button size="sm" variant="secondary" onClick={() => setSort({ key: 'name', direction: 'asc' })}>Sort by host</Button>
          <Button size="sm" variant="secondary" onClick={() => setSort(null)}>Reset</Button>
        </div>
        <Table columns={columns} data={sortedHosts} rowKey="id" sort={sort} onSortChange={setSort} />
        <div style={{ marginTop: 8, fontSize: 12, color: 'rgb(var(--canvas-fg-3, 107 114 128))' }}>
          {sort ? `Sorted by ${sort.key} (${sort.direction})` : 'Unsorted'}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Selection across pages" description="Select-all adds or removes only the rows on screen and leaves the other selected keys alone. The header is checked when every rendered row is selected, and indeterminate when only some are.">
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <Button size="sm" variant="secondary" onClick={() => setPage(0)}>Page 1</Button>
          <Button size="sm" variant="secondary" onClick={() => setPage(1)}>Page 2</Button>
        </div>
        <Table
          columns={columns}
          data={pageHosts}
          rowKey="id"
          selectable
          selectedRows={pagedSelected}
          onSelectRows={setPagedSelected}
        />
        <div style={{ marginTop: 8, fontSize: 12, color: 'rgb(var(--canvas-fg-3, 107 114 128))' }}>
          {pagedSelected.length === 0 ? 'No rows selected' : `Selected: ${pagedSelected.join(', ')}`}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="columns" type="Column<T>[]" description="Column definitions — key, label, sortable?, width?, render?" />
          <PropRow name="data" type="T[]" description="Array of data objects" />
          <PropRow name="rowKey" type="keyof T | function" description="Unique key per row" />
          <PropRow name="selectable" type="boolean" def="false" description="Show checkbox column for row selection" />
          <PropRow name="selectedRows" type="(string | number)[]" description="Controlled selection state. May hold keys of rows that are not in data (another page): select-all adds or removes only the rendered rows' keys." />
          <PropRow name="onSelectRows" type="(keys) => void" description="Selection change handler" />
          <PropRow name="onRowClick" type="(row, key, event?) => void" description="Row click handler — makes rows keyboard-focusable and shows pointer cursor. For a row with rowHref, plain clicks only, with the event; call event.preventDefault() to route client-side." />
          <PropRow name="rowHref" type="(row, index) => string | undefined" description="Makes a row a link: an anchor in its first cell covers the row and is its tab stop, in place of the row's own. Return undefined for a row with no link. The anchor wraps the first cell's content and names the link: keep that cell to text, with no links or buttons in it." />
          <PropRow name="sort" type="TableSort | null" description="The sort (controlled): { key, direction } or null for none. Without it the table holds the sort itself." />
          <PropRow name="defaultSort" type="TableSort | null" def="null" description="The sort the table starts with when sort is not given." />
          <PropRow name="onSortChange" type="(sort: TableSort | null) => void" description="Called with the next sort when a sortable header is activated; null when it clears." />
          <PropRow name="onSort" type="(key, dir) => void" description="Deprecated: use onSortChange. Still called with the key and direction (null when the sort clears)." />
          <PropRow name="rowProps" type="(row, index) => TableRowAttributes | undefined" description="Per-row className (added to the row's classes), data-*, aria-*, style and the like. onClick, onKeyDown and tabIndex stay the table's." />
          <PropRow name="loading" type="boolean" def="false" description="Skeleton rows in place of the rows, with aria-busy. emptyState is not shown while loading." />
          <PropRow name="loadingRows" type="number" def="5" description="Skeleton rows drawn while loading." />
          <PropRow name="emptyState" type="ReactNode" description="Content shown when data is empty (and not loading)" />
          <PropRow name="footer" type="ReactNode" description="Drawn below the rows in a tfoot row that spans every column, e.g. a Pagination. The table draws the border between the rows and the footer." />
          <PropRow name="className" type="string" description="Additional CSS class on the table element" />
          <PropRow name="...attributes" type="TableHTMLAttributes" description="Any other attribute of a table (data-testid, aria-label, id, style) goes on the table element." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

const LIST_TOTAL = 208

export function PaginationShowcase() {
  const [page, setPage] = useState(2)
  const [pageSize, setPageSize] = useState(50)
  const [narrowPage, setNarrowPage] = useState(1)

  const columns: Column<Host>[] = [
    { key: 'name', label: 'Host' },
    { key: 'status', label: 'Status' },
    { key: 'uptime', label: 'Uptime' },
  ]

  return (
    <div>
      <PageHeader name="Pagination" description="Pager for a list shown a page at a time: the range, the page, previous and next, and an optional Rows size picker." />
      <ShowcaseSection label="Under a Table" description="Table's footer slot draws the pager in a tfoot row and owns the border between them. The range is a polite live region; previous and next are disabled at the ends, and focus moves to the other button when the one in use is disabled. Choosing a size sets the page back to 1.">
        <Table
          columns={columns}
          data={HOSTS}
          rowKey="id"
          footer={
            <Pagination
              page={page}
              pageSize={pageSize}
              total={LIST_TOTAL}
              onPageChange={setPage}
              pageSizes={[25, 50, 100]}
              onPageSizeChange={(size) => {
                setPageSize(size)
                setPage(1)
              }}
            />
          }
        />
      </ShowcaseSection>
      <ShowcaseSection label="Compact" description="For a narrow card: drops Page X of Y and the size picker.">
        <div style={{ width: 280 }}>
          <Panel>
            <Pagination compact page={narrowPage} pageSize={20} total={LIST_TOTAL} onPageChange={setNarrowPage} />
          </Panel>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Alone" description="A first page: previous is disabled. With a total of 0 nothing renders.">
        <Pagination page={1} pageSize={50} total={LIST_TOTAL} onPageChange={() => {}} />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="page" type="number" description="Current page, from 1. A page past the last is shown as the last." />
          <PropRow name="pageSize" type="number" description="Rows on a page." />
          <PropRow name="total" type="number" description="Rows in all. With 0 nothing renders." />
          <PropRow name="onPageChange" type="(page: number) => void" description="Called with the page previous or next asks for. The owner holds page." />
          <PropRow name="pageSizes" type="number[]" description="Sizes for the Rows picker. Shows only with onPageSizeChange, and not with compact. The current pageSize is offered even if unlisted." />
          <PropRow name="onPageSizeChange" type="(pageSize: number) => void" description="Called with the size the picker chose. Set page back to 1 here." />
          <PropRow name="compact" type="boolean" def="false" description="Drops Page X of Y and the Rows picker." />
          <PropRow name="aria-label" type="string" def="'Pagination'" description="Name of the nav; give each pager its own when a page holds more than one." />
          <PropRow name="...attributes" type="HTMLAttributes<HTMLElement>" description="Any other attribute of a nav (id, data-testid, className, style) goes on the nav element." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function KVGridShowcase() {
  const basicRows: KVGridRow[] = [
    { key: 'hostname', value: 'nyx-01.internal' },
    { key: 'ip_address', value: '192.168.1.100' },
    { key: 'cpu_cores', value: '16' },
    { key: 'memory_gb', value: '64' },
    { key: 'uptime_days', value: '47' },
  ]

  const longValueRows: KVGridRow[] = [
    { key: 'image', value: 'registry.io/api-server:1.2.3' },
    { key: 'env', value: 'PROD_API_ENDPOINT=https://api.example.com:8443' },
    { key: 'description', value: 'Main API server handling authentication and data synchronization' },
  ]

  const denseManyRows: KVGridRow[] = [
    { key: 'id', value: 'entity_001' },
    { key: 'status', value: 'active' },
    { key: 'created', value: '2025-05-22' },
    { key: 'modified', value: '2025-05-22 14:30' },
    { key: 'owner', value: 'data-team' },
    { key: 'region', value: 'us-east-1' },
    { key: 'version', value: 'v2.1.0' },
    { key: 'replicas', value: '3' },
  ]

  return (
    <div>
      <PageHeader name="KVGrid" description="Key-value pairs display with a fixed key column (130px) and flexible value column. Used for metadata and configuration display." />
      <ShowcaseSection label="Basic key-value pairs">
        <KVGrid rows={basicRows} />
      </ShowcaseSection>
      <ShowcaseSection label="With long values">
        <KVGrid rows={longValueRows} />
      </ShowcaseSection>
      <ShowcaseSection label="Many rows">
        <KVGrid rows={denseManyRows} />
      </ShowcaseSection>
      <ShowcaseSection label="Custom key column width">
        <KVGrid rows={basicRows} keyWidth={180} />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="rows" type="KVGridRow[]" description="Array of {key, value} pairs. Keys are rendered monospace uppercase; values preserve input formatting." />
          <PropRow name="keyWidth" type="number | string" def="130" description="Width of the key column. Accepts a pixel number or any CSS length string (e.g. '25%')." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function EmptyStateShowcase() {
  return (
    <div>
      <PageHeader name="EmptyState" description="The empty slot of a list, table, panel or page: an optional icon, a title, a line of text and one action, centred in the box that holds it. role=status." />
      <ShowcaseSection label="Page" description="Full size, in a box with a height.">
        <div style={{ height: 280, border: '1px solid rgb(var(--canvas-border))', borderRadius: 8 }}>
          <EmptyState
            icon="pipeline"
            title="No pipelines yet."
            description="A pipeline runs its steps in order on every push."
            action={<Button size="sm" onClick={() => undefined}>New pipeline</Button>}
          />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Panel" description="compact fits a panel.">
        <div style={{ maxWidth: 420 }}>
          <Panel title="Recent runs">
            <EmptyState compact icon="clock" title="No runs in the last 7 days." description="Runs appear here once a pipeline has run." />
          </Panel>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Table" description="In Table's emptyState slot.">
        <Table
          columns={[{ key: 'name', label: 'Name' }, { key: 'kind', label: 'Kind' }]}
          data={[] as { name: string; kind: string }[]}
          rowKey="name"
          emptyState={<EmptyState compact title="No individuals match these filters." action={<a href="#clear">Clear filters</a>} />}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="icon" type="IconName | ReactElement" description="An icon name, or an element, above the title." />
          <PropRow name="title" type="ReactNode" description="What is empty, in a few words." />
          <PropRow name="description" type="ReactNode" description="One line on why, or what to do next." />
          <PropRow name="action" type="ReactNode" description="A Button, or an anchor with an href." />
          <PropRow name="compact" type="boolean" def="false" description="Smaller padding and type, for a table cell or a panel." />
          <PropRow name="role" type="string" def="'status'" description="Passed to the root div." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
