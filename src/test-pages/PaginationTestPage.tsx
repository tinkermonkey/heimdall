import { useState } from 'react'
import { Pagination } from '../components/Pagination'
import { Table, type Column } from '../components/Table'

// Pagination (#664) and Table's `footer` slot. tests/pagination.spec.ts screenshots the first three
// sections in both canvases and drives the live one with the keyboard.

type File = { id: string; name: string; kind: string; size: number }

const FILES: File[] = [
  { id: 'f_51', name: 'cls_organism', kind: 'class', size: 42 },
  { id: 'f_52', name: 'cls_station', kind: 'class', size: 7 },
  { id: 'f_53', name: 'idx_climate', kind: 'index', size: 19 },
  { id: 'f_54', name: 'idx_software', kind: 'index', size: 3 },
]

const columns: Column<File>[] = [
  { key: 'name', label: 'Name', render: (v) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{String(v)}</span> },
  { key: 'kind', label: 'Kind' },
  { key: 'size', label: 'Size' },
]

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: '10px',
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: '10px',
}

function Section({ title, testId, width = 640, children }: { title: string; testId: string; width?: number; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <div style={eyebrow}>{title}</div>
      <div data-testid={testId} style={{ padding: 14, backgroundColor: 'rgb(var(--canvas-bg))', width, boxSizing: 'border-box' }}>
        {children}
      </div>
    </section>
  )
}

const noop = () => {}

export default function PaginationTestPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [tableSize, setTableSize] = useState(50)

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <Section title="Under a Table · page 2 of 5, with the size picker" testId="pagination-table">
        <Table
          columns={columns}
          data={FILES}
          rowKey="id"
          footer={
            <Pagination
              page={2}
              pageSize={tableSize}
              total={208}
              onPageChange={noop}
              pageSizes={[25, 50, 100]}
              onPageSizeChange={setTableSize}
            />
          }
        />
      </Section>

      <Section title="First page · previous disabled" testId="pagination-first">
        <Pagination page={1} pageSize={50} total={208} onPageChange={noop} />
      </Section>

      <Section title="Compact · in a narrow card" testId="pagination-compact" width={280}>
        <Pagination compact page={2} pageSize={50} total={208} onPageChange={noop} pageSizes={[25, 50]} onPageSizeChange={noop} />
      </Section>

      <Section title="Live" testId="pagination-live">
        <Table
          columns={columns}
          data={FILES}
          rowKey="id"
          data-testid="live-table"
          footer={
            <Pagination
              page={page}
              pageSize={pageSize}
              total={208}
              onPageChange={setPage}
              pageSizes={[25, 50, 100]}
              onPageSizeChange={(size) => {
                setPageSize(size)
                setPage(1)
              }}
            />
          }
        />
        <div style={{ marginTop: 8, fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }} data-testid="live-state">
          {`page=${page} pageSize=${pageSize}`}
        </div>
      </Section>

      <Section title="No rows · nothing renders, no footer bar" testId="pagination-empty">
        <Table
          columns={columns}
          data={[]}
          rowKey="id"
          emptyState="No files match these filters."
          footer={<Pagination page={1} pageSize={50} total={0} onPageChange={noop} />}
        />
      </Section>
    </div>
  )
}
