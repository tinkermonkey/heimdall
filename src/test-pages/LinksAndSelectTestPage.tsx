import { useState } from 'react'
import { Button, type ButtonProps } from '../components/Button'
import { LineageRail } from '../components/LineageRail'
import { TabBar } from '../components/TabBar'
import { Table } from '../components/Table'
import { ResultCard } from '../components/ResultCard'
import { Select } from '../components/Select'
import { isPlainLinkClick } from '../utils/linkClick'

// `href` forms next to the forms they match (Button, LineageRail, TabBar, Table rows, ResultCard
// actions), and Select's empty choice, aria and test ids (#599, #655, #656, #660).
// tests/links-and-select.spec.ts. The page loads a typical site stylesheet the link forms must ignore.
const SITE_LINK_CSS = `
a { color: #2563eb; text-decoration: underline; }
a:hover { color: #1d4ed8; text-decoration: underline; }
`

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: '10px',
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: '10px',
}

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: '28px' }}>
      <div style={eyebrow}>{title}</div>
      <div data-testid={testId} style={{ padding: '14px', backgroundColor: 'rgb(var(--canvas-bg))', width: '720px', boxSizing: 'border-box' }}>
        {children}
      </div>
    </section>
  )
}

const variants: NonNullable<ButtonProps['variant']>[] = ['primary', 'accent', 'secondary', 'ghost', 'danger', 'link']

type Row = { id: string; name: string; kind: string }
const rows: Row[] = [
  { id: 'cls_organism', name: 'Organism', kind: 'class' },
  { id: 'cls_station', name: 'Station', kind: 'class' },
  { id: 'cls_unlinked', name: 'Unlinked row', kind: 'class' },
]

export default function LinksAndSelectTestPage() {
  const [log, setLog] = useState('')
  const [tab, setTab] = useState('overview')
  const [verdict, setVerdict] = useState('')
  const [blurs, setBlurs] = useState(0)
  const note = (text: string) => setLog(text)

  return (
    <div style={{ padding: '22px 26px 32px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <style>{SITE_LINK_CSS}</style>
      <div data-testid="log">{log}</div>

      <Section title="Button · button and link forms" testId="buttons">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, auto)', gap: '10px', justifyContent: 'start' }}>
          {variants.map((v) => (
            <Button key={`b-${v}`} variant={v} data-testid={`button-${v}`}>{v}</Button>
          ))}
          {variants.map((v) => (
            <Button key={`a-${v}`} variant={v} href={`#${v}`} data-testid={`link-${v}`}>{v}</Button>
          ))}
          {variants.map((v) => (
            <Button key={`bs-${v}`} variant={v} size="sm" data-testid={`button-sm-${v}`}>{v}</Button>
          ))}
          {variants.map((v) => (
            <Button key={`as-${v}`} variant={v} size="sm" href={`#${v}`} data-testid={`link-sm-${v}`}>{v}</Button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '10px', marginTop: '14px', alignItems: 'center' }}>
          <Button variant="ghost" icon data-testid="button-icon" aria-label="Settings">{'⚙'}</Button>
          <Button variant="ghost" icon href="#icon" data-testid="link-icon" aria-label="Settings">{'⚙'}</Button>
          <Button variant="secondary" disabled data-testid="button-disabled">Disabled</Button>
          <Button variant="secondary" href="#disabled" disabled data-testid="link-disabled" onClick={() => note('disabled link clicked')}>Disabled</Button>
          <Button
            variant="secondary"
            href="#routed"
            data-testid="link-routed"
            onClick={(event) => {
              // A client-side router: plain clicks route, modifier clicks are left to the browser.
              if (!isPlainLinkClick(event)) return
              event.preventDefault()
              note('routed')
            }}
          >
            Routed
          </Button>
          <Button variant="secondary" href="#new-tab" target="_blank" data-testid="link-external">External</Button>
        </div>
      </Section>

      <Section title="LineageRail · links, tones and attributes" testId="lineage">
        <LineageRail
          aria-label="Proposal lineage"
          nodes={[
            { label: 'prop_3', href: '#prop_3', onClick: () => note('prop_3 clicked'), attributes: { 'data-testid': 'node-prop_3' } },
            { label: 'prop_2', href: '#prop_2', variant: 'amber', attributes: { 'data-testid': 'node-prop_2' } },
            { label: 'prop_1', href: '#prop_1', variant: 'neutral', attributes: { 'data-testid': 'node-prop_1' } },
            { label: 'draft', variant: 'violet', attributes: { 'data-testid': 'node-draft' } },
          ]}
        />
        <div style={{ height: '14px' }} />
        <LineageRail
          aria-label="Tones"
          nodes={[
            { label: 'cyan', variant: 'cyan' },
            { label: 'amber', variant: 'amber' },
            { label: 'emerald', variant: 'emerald' },
            { label: 'rose', variant: 'rose' },
            { label: 'violet', variant: 'violet' },
            { label: 'neutral', variant: 'neutral' },
          ]}
        />
      </Section>

      <Section title="TabBar · link tabs" testId="tabs">
        <TabBar
          tabs={[
            { id: 'overview', label: 'Overview', href: '#overview' },
            { id: 'classes', label: 'Classes', count: 12, href: '#classes' },
            { id: 'archived', label: 'Archived', href: '#archived', disabled: true },
            { id: 'history', label: 'History', href: '#history' },
          ]}
          activeTabId={tab}
          onSelectTab={(id, event) => {
            setTab(id)
            note(`tab ${id}${event ? ' (click)' : ' (key)'}`)
          }}
        />
      </Section>

      <Section title="Table · row links" testId="table">
        <Table<Row>
          columns={[
            { key: 'name', label: 'Name' },
            { key: 'id', label: 'Id', render: (v) => <span className="mono">{String(v)}</span> },
            { key: 'kind', label: 'Kind' },
          ]}
          data={rows}
          rowKey="id"
          rowHref={(row) => (row.id === 'cls_unlinked' ? undefined : `#row-${row.id}`)}
          onRowClick={(_row, key, event) => note(`row ${key}${event ? ' (link)' : ''}`)}
        />
      </Section>

      <Section title="ResultCard · link actions" testId="result-card">
        <ResultCard
          domain="software"
          source="heimdall_ui"
          version="0.26.0"
          snippet="A result with a link action and a button action."
          onOpen={() => note('card opened')}
          actions={[
            { label: 'Open source', href: '#source', onClick: () => note('source clicked') },
            { label: 'Open file', icon: 'link', href: '#file', target: '_blank' },
            { label: 'Copy', onClick: () => note('copy clicked') },
          ]}
        />
      </Section>

      <Section title="Select · empty choice, aria and test ids" testId="select">
        <div id="verdict-hint" style={{ fontSize: '12px', marginBottom: '8px', color: 'rgb(var(--canvas-fg-3))' }}>
          Pick a verdict or none.
        </div>
        <div style={{ width: '260px' }}>
          <Select
            data-testid="verdict"
            portal={false}
            value={verdict}
            onChange={setVerdict}
            placeholder="Select…"
            aria-describedby="verdict-hint"
            required
            onBlur={() => setBlurs((n) => n + 1)}
          >
            <Select.Item value="" data-kind="none">None</Select.Item>
            <Select.Item value="accept" data-kind="accept">Accept</Select.Item>
            <Select.Item value="reject" className="verdict-reject">Reject</Select.Item>
          </Select>
        </div>
        <div data-testid="verdict-value">{verdict === '' ? '(empty)' : verdict}</div>
        <div data-testid="verdict-blurs">{blurs}</div>
        <div style={{ height: '150px' }} />
      </Section>
    </div>
  )
}
