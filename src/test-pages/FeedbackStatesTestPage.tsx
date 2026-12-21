import { useState } from 'react'
import { Checkbox } from '../components/Checkbox'
import { EmptyState } from '../components/EmptyState'
import { ProgressBar, type ProgressBarColor } from '../components/ProgressBar'
import { Toast } from '../components/Toast'
import { Button } from '../components/Button'
import { Panel } from '../components/Panel'
import { Table } from '../components/Table'

// Checkbox, Toast with an action and a pause on hover/focus, indeterminate ProgressBar and EmptyState
// (#637, #659, #674), in the sections the Playwright spec screenshots in both canvases.

const COLORS: ProgressBarColor[] = ['emerald', 'cyan', 'amber', 'rose', 'violet', 'neutral']
const mono = 'var(--font-mono)'
const eyebrow = { fontFamily: mono, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgb(var(--canvas-fg-3))' } as const

const section = { display: 'flex', flexDirection: 'column', gap: 12, padding: 16, width: 460, boxSizing: 'border-box', background: 'rgb(var(--canvas-bg))' } as const

export default function FeedbackStatesTestPage() {
  const [notify, setNotify] = useState(true)
  const [selected, setSelected] = useState<string[]>(['a'])
  const [live, setLive] = useState(false)
  const [undone, setUndone] = useState(0)
  const rows = ['a', 'b', 'c']

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh', display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
      <div id="checkbox-states" style={section}>
        <div style={eyebrow}>Checkbox</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 24px' }}>
          <Checkbox label="Unchecked" data-testid="cb-unchecked" />
          <Checkbox label="Checked" defaultChecked data-testid="cb-checked" />
          <Checkbox label="Indeterminate" indeterminate data-testid="cb-indeterminate" />
          <Checkbox label="Disabled" disabled data-testid="cb-disabled" />
          <Checkbox label="Disabled checked" disabled defaultChecked />
          <Checkbox label="Disabled indeterminate" disabled indeterminate />
        </div>
        <Checkbox label="Notify on failure" checked={notify} onChange={(e) => setNotify(e.target.checked)} data-testid="cb-controlled" />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Checkbox
            label="Select all"
            checked={selected.length === rows.length}
            indeterminate={selected.length > 0 && selected.length < rows.length}
            onChange={(e) => setSelected(e.target.checked ? rows : [])}
            data-testid="cb-all"
          />
          {rows.map((r) => (
            <div key={r} style={{ paddingLeft: 22 }}>
              <Checkbox
                label={`row_${r}`}
                checked={selected.includes(r)}
                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r] : s.filter((x) => x !== r)))}
                data-testid={`cb-row-${r}`}
              />
            </div>
          ))}
        </div>
      </div>

      <div id="toast-states" style={section}>
        <div style={eyebrow}>Toast</div>
        {/* animation: none, so a frozen page shows the toast and not its first slide-in frame. */}
        <Toast isOpen onClose={() => undefined} title="Deleted cls_organism" subtitle="47 individuals were unlinked." variant="success" duration={0} style={{ animation: 'none' }} action={{ label: 'Undo', onClick: () => setUndone((n) => n + 1) }} data-testid="toast-action" />
        <Toast isOpen onClose={() => undefined} title="Sync failed" subtitle="svc_ingest timed out after 30s." variant="error" duration={0} style={{ animation: 'none' }} action={{ label: 'Retry', onClick: () => undefined }} />
        <Toast isOpen onClose={() => undefined} title="Schema updated" variant="info" duration={0} style={{ animation: 'none' }} />
        <div data-testid="undone" style={{ fontFamily: mono, fontSize: 11, color: 'rgb(var(--canvas-fg-2))' }}>undone: {undone}</div>
        <div>
          <Button variant="secondary" size="sm" onClick={() => setLive(true)} data-testid="show-live">Show live toast</Button>
        </div>
        <Toast
          isOpen={live}
          onClose={() => setLive(false)}
          title="Pipeline complete"
          variant="info"
          duration={1200}
          action={{ label: 'Open run', onClick: () => undefined }}
          data-testid="toast-live"
        />
      </div>

      <div id="progress-states" style={section}>
        <div style={eyebrow}>ProgressBar · indeterminate</div>
        {COLORS.map((c) => (
          <ProgressBar key={c} indeterminate color={c} label={`${c} working`} showLabel data-testid={`indeterminate-${c}`} />
        ))}
        <div style={eyebrow}>ProgressBar · determinate</div>
        <ProgressBar percent={60} color="cyan" label="3 of 5 criteria met" showLabel data-testid="determinate" />
      </div>

      <div id="empty-states" style={{ ...section, width: 520 }}>
        <div style={eyebrow}>EmptyState</div>
        <div style={{ height: 240, border: '1px solid rgb(var(--canvas-border))', borderRadius: 8 }} data-testid="empty-page">
          <EmptyState
            icon="pipeline"
            title="No pipelines yet."
            description="A pipeline runs its steps in order on every push."
            action={<Button size="sm">New pipeline</Button>}
          />
        </div>
        <Panel title="Recent runs">
          <EmptyState compact icon="clock" title="No runs in the last 7 days." description="Runs appear here once a pipeline has run." data-testid="empty-panel" />
        </Panel>
        <Table
          columns={[{ key: 'name', label: 'Name' }, { key: 'kind', label: 'Kind' }]}
          data={[] as { name: string; kind: string }[]}
          rowKey="name"
          emptyState={<EmptyState compact title="No individuals match these filters." action={<a href="#clear">Clear filters</a>} data-testid="empty-table" />}
        />
        <div style={{ border: '1px solid rgb(var(--canvas-border))', borderRadius: 8 }}>
          <EmptyState title="No results." data-testid="empty-title-only" />
        </div>
      </div>
    </div>
  )
}
