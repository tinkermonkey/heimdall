import { useState } from 'react'
import { Button, type ButtonProps } from '../components/Button'
import { Field } from '../components/Field'
import { Icon } from '../components/Icon'
import { NumberInput } from '../components/NumberInput'
import { Select } from '../components/Select'
import { Skeleton } from '../components/Skeleton'
import { TextArea } from '../components/TextArea'
import { TextInput } from '../components/TextInput'

// Icon `spin`, Skeleton and Button `loading` (#672); Field linking its label, hint and error to the
// control inside it (#661). tests/loading-and-field-linking.spec.ts screenshots each section in both
// canvases, with reduced motion so the spinner and the sweep sit still.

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
      <div data-testid={testId} style={{ padding: '14px', backgroundColor: 'rgb(var(--canvas-bg))', width: '640px', boxSizing: 'border-box' }}>
        {children}
      </div>
    </section>
  )
}

const row = { display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '12px' } as const
const variants: NonNullable<ButtonProps['variant']>[] = ['primary', 'accent', 'secondary', 'ghost', 'danger', 'link']

export default function LoadingAndFieldLinkingTestPage() {
  const [saving, setSaving] = useState(false)
  const [log, setLog] = useState('')

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <Section title="Icon spin" testId="icon-spin">
        <div style={row}>
          <Icon name="spinner" size={16} spin data-testid="spin-16" />
          <Icon name="spinner" size={24} spin data-testid="spin-24" />
          <Icon name="spinner" size={24} data-testid="spin-off" />
          <span style={{ color: 'rgb(var(--status-cyan))', display: 'inline-flex' }}>
            <Icon name="spinner" size={24} spin data-testid="spin-tone" />
          </span>
        </div>
      </Section>

      <Section title="Skeleton" testId="skeleton">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
          <Skeleton data-testid="skeleton-line" />
          <Skeleton width="60%" height={12} />
          <Skeleton width={120} height={12} />
        </div>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
          <Skeleton width={48} height={48} radius="50%" data-testid="skeleton-circle" />
          <Skeleton width={160} aspectRatio="16 / 9" radius={8} data-testid="skeleton-ratio" />
          <Skeleton width={96} aspectRatio={1} radius={0} data-testid="skeleton-square" />
        </div>
      </Section>

      <Section title="Button loading" testId="button-loading">
        <div style={row}>
          {variants.map((v) => (
            <Button key={v} variant={v} loading data-testid={`loading-${v}`}>
              {v}
            </Button>
          ))}
        </div>
        <div style={row}>
          {variants.map((v) => (
            <Button key={v} variant={v} data-testid={`idle-${v}`}>
              {v}
            </Button>
          ))}
        </div>
        <div style={row}>
          <Button size="sm" loading data-testid="loading-sm">Small</Button>
          <Button size="sm" data-testid="idle-sm">Small</Button>
          <Button icon variant="ghost" loading aria-label="Refresh" data-testid="loading-icon"><Icon name="zap" size={14} /></Button>
          <Button icon variant="ghost" aria-label="Refresh" data-testid="idle-icon"><Icon name="zap" size={14} /></Button>
          <Button loading data-testid="loading-with-icon"><Icon name="plus" size={14} />Add item</Button>
          <Button data-testid="idle-with-icon"><Icon name="plus" size={14} />Add item</Button>
        </div>
        <div style={row}>
          <Button href="#go" loading data-testid="link-loading" onClick={() => setLog((l) => l + 'link ')}>Open</Button>
          <Button href="#go" data-testid="link-idle">Open</Button>
          <Button loading disabled data-testid="loading-disabled">Disabled</Button>
          <Button loading data-testid="loading-click" onClick={() => setLog((l) => l + 'click ')}>Click me</Button>
        </div>
        <div style={row}>
          <Button
            data-testid="save"
            loading={saving}
            onClick={() => {
              setSaving(true)
              setLog((l) => l + 'save ')
            }}
          >
            Save changes
          </Button>
          <Button variant="ghost" data-testid="save-done" onClick={() => setSaving(false)}>Finish</Button>
        </div>
        <div data-testid="log" style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', minHeight: '16px' }}>{log}</div>
      </Section>

      <Section title="Field linking" testId="field-linking">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <Field label="Name" hint="40 characters" required error="Required" data-testid="field-text">
            <TextInput error placeholder="cls_organism" />
          </Field>
          <Field label="Description" hint="optional" data-testid="field-area">
            <TextArea rows={2} />
          </Field>
          <Field label="Retries" error="Must be 0 or more" data-testid="field-number">
            <NumberInput error defaultValue={-1} />
          </Field>
          <Field label="Verdict" hint="pick one" error="Choose a verdict" data-testid="field-select">
            <Select error placeholder="Select a verdict">
              <Select.Item value="pass">Pass</Select.Item>
              <Select.Item value="fail">Fail</Select.Item>
            </Select>
          </Field>
        </div>
      </Section>
    </div>
  )
}
