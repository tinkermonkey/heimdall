import { useState } from 'react'
import { Button } from '../components/Button'
import { Table, type Column, type TableSort } from '../components/Table'

// Table `loading`, forwarded attributes and `rowProps`, controlled sort, and select-all over the
// rendered rows (#663). tests/table-states.spec.ts screenshots the loading tables in both canvases
// (with reduced motion, so the sweep sits still) and drives the rest in the browser.

type File = { id: string; name: string; kind: string; size: number }

const FILES: File[] = [
  { id: 'f_01', name: 'cls_organism', kind: 'class', size: 42 },
  { id: 'f_02', name: 'cls_station', kind: 'class', size: 7 },
  { id: 'f_03', name: 'idx_climate', kind: 'index', size: 19 },
  { id: 'f_04', name: 'idx_software', kind: 'index', size: 3 },
  { id: 'f_05', name: 'cls_network', kind: 'class', size: 28 },
  { id: 'f_06', name: 'cls_database', kind: 'class', size: 11 },
]

const LONG_LIST: File[] = Array.from({ length: 30 }, (_, i) => ({
  id: `l_${String(i + 1).padStart(2, '0')}`,
  name: `cls_item_${i + 1}`,
  kind: i % 2 ? 'index' : 'class',
  size: i + 1,
}))

const columns: Column<File>[] = [
  { key: 'name', label: 'Name', sortable: true, render: (v) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{String(v)}</span> },
  { key: 'kind', label: 'Kind', sortable: true },
  { key: 'size', label: 'Size', sortable: true },
]

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: '10px',
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: '10px',
}
const note = { marginTop: 8, fontSize: 12, color: 'rgb(var(--canvas-fg-2))' } as const
const bar = { display: 'flex', gap: 8, marginBottom: 10 } as const

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <div style={eyebrow}>{title}</div>
      <div data-testid={testId} style={{ padding: 14, backgroundColor: 'rgb(var(--canvas-bg))', width: 640, boxSizing: 'border-box' }}>
        {children}
      </div>
    </section>
  )
}

function compare(sort: TableSort | null, rows: File[]) {
  if (!sort) return rows
  const key = sort.key as keyof File
  return [...rows].sort((a, b) => {
    const cmp = typeof a[key] === 'number' ? (a[key] as number) - (b[key] as number) : String(a[key]).localeCompare(String(b[key]))
    return sort.direction === 'asc' ? cmp : -cmp
  })
}

export default function TableStatesTestPage() {
  const [loading, setLoading] = useState(true)
  const [empty, setEmpty] = useState(false)
  const [sort, setSort] = useState<TableSort | null>({ key: 'size', direction: 'desc' })
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<(string | number)[]>([])
  const [clicked, setClicked] = useState('')
  const [stickyClicked, setStickyClicked] = useState('')

  const pageRows = FILES.slice(page * 3, page * 3 + 3)

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <Section title="Loading" testId="table-loading">
        <Table columns={columns} data={FILES} rowKey="id" loading data-testid="loading-table" />
      </Section>

      <Section title="Loading · selectable, 3 rows" testId="table-loading-selectable">
        <Table columns={columns} data={FILES} rowKey="id" selectable loading loadingRows={3} />
      </Section>

      <Section title="Loading · toggled, with an emptyState" testId="table-toggle">
        <div style={bar}>
          <Button size="sm" variant="secondary" onClick={() => setLoading((v) => !v)} data-testid="toggle-loading">
            {loading ? 'Finish loading' : 'Load'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setEmpty((v) => !v)} data-testid="toggle-empty">
            {empty ? 'Show rows' : 'Show none'}
          </Button>
        </div>
        <Table
          columns={columns}
          data={empty ? [] : FILES.slice(0, 3)}
          rowKey="id"
          loading={loading}
          emptyState="No files match these filters."
          data-testid="toggle-table"
        />
      </Section>

      <Section title="Attributes and rowProps" testId="table-attributes">
        <Table
          columns={columns}
          data={FILES.slice(0, 4)}
          rowKey="id"
          aria-label="Files"
          data-testid="attr-table"
          className="attr-table"
          onRowClick={(row) => setClicked(row.name)}
          rowProps={(row, index) => ({
            className: row.kind === 'index' ? 'row-index' : undefined,
            'data-testid': `row-${row.id}`,
            'data-position': index,
            'aria-label': `File ${row.name}`,
          })}
        />
        <div style={note} data-testid="clicked">{clicked ? `Clicked: ${clicked}` : 'Click a row'}</div>
      </Section>

      <Section title="Controlled sort" testId="table-sort">
        <div style={bar}>
          <Button size="sm" variant="secondary" onClick={() => setSort({ key: 'name', direction: 'asc' })} data-testid="sort-name">
            Sort by name
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSort(null)} data-testid="sort-reset">
            Reset
          </Button>
        </div>
        <Table
          columns={columns}
          data={compare(sort, FILES)}
          rowKey="id"
          sort={sort}
          onSortChange={setSort}
          data-testid="sort-table"
        />
        <div style={note} data-testid="sort-state">{sort ? `Sorted by ${sort.key} (${sort.direction})` : 'Unsorted'}</div>
      </Section>

      <Section title="Selection across pages" testId="table-pages">
        <div style={bar}>
          <Button size="sm" variant="secondary" onClick={() => setPage(0)} data-testid="page-1">Page 1</Button>
          <Button size="sm" variant="secondary" onClick={() => setPage(1)} data-testid="page-2">Page 2</Button>
        </div>
        <Table
          columns={columns}
          data={pageRows}
          rowKey="id"
          selectable
          selectedRows={selected}
          onSelectRows={setSelected}
          data-testid="pages-table"
        />
        <div style={note} data-testid="selected">{selected.length ? `Selected: ${selected.join(', ')}` : 'Selected: none'}</div>
      </Section>

      <Section title="Sticky header, row scrolled into view" testId="table-sticky">
        {/* The sticky header is the app's own, as in an app on ShellLayout: Table leaves its header in
            flow and only clears its rows of one (#785). */}
        <style>{`.sticky-header-table .table__header { position: sticky; top: 0; z-index: 1; background: rgb(var(--canvas-card)) }`}</style>
        <Table
          columns={columns}
          data={LONG_LIST}
          rowKey="id"
          className="sticky-header-table"
          data-testid="sticky-table"
          onRowClick={(row) => setStickyClicked(row.id)}
        />
        <div style={note} data-testid="sticky-clicked">{stickyClicked ? `Clicked: ${stickyClicked}` : 'Click a row'}</div>
      </Section>
    </div>
  )
}
