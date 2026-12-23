import { useState } from 'react'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { Badge } from '../components/Badge'
import { TextInput } from '../components/TextInput'
import { TextArea } from '../components/TextArea'
import { NumberInput } from '../components/NumberInput'
import { Select } from '../components/Select'
import { TriState } from '../components/TriState'
import { Field } from '../components/Field'
import { Icon } from '../components/Icon'
import { VersionPill } from '../components/VersionPill'
import { SegmentedControl } from '../components/SegmentedControl'

export default function PrimitivesTestPage() {
  const [selectedCheckbox, setSelectedCheckbox] = useState(false)
  const [segmentedValue, setSegmentedValue] = useState<string | number>('all')
  const [pressedChip, setPressedChip] = useState<string | null>(null)

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Icon Component
        </div>
        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
          <Icon name="check" size={24} />
          <Icon name="plus" size={24} />
          <Icon name="chevronUp" size={24} />
          <Icon name="chevronDown" size={24} />
          <Icon name="folder" size={24} />
          <Icon name="tag" size={24} />
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Button Component · All Variants
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="primary" disabled>
            Disabled
          </Button>
          <Button variant="primary" size="sm">
            Small
          </Button>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Chip Component · Semantic Variants
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Chip variant="cyan">
            <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'currentColor' }} />
            cyan
          </Chip>
          <Chip variant="amber">
            <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'currentColor' }} />
            amber
          </Chip>
          <Chip variant="violet">
            <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'currentColor' }} />
            violet
          </Chip>
          <Chip variant="emerald">
            <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'currentColor' }} />
            emerald
          </Chip>
          <Chip variant="rose">
            <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'currentColor' }} />
            rose
          </Chip>
          <Chip variant="neutral">
            <span style={{ width: '6px', height: '6px', borderRadius: '9999px', backgroundColor: 'currentColor' }} />
            gray
          </Chip>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Chip Component · Forms
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Chip form="default">default form</Chip>
          <Chip form="id-tag">id-tag form</Chip>
          <Chip form="version">v1.2.3</Chip>
          <Chip form="env">production</Chip>
          <Chip form="inferred">inferred</Chip>
          <Chip form="inferred" variant="amber">
            inferred (with variant)
          </Chip>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Badge Component · Status Indicators
        </div>
        <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
          <Badge color="cyan" />
          <Badge color="emerald" />
          <Badge color="amber" />
          <Badge color="rose" />
          <Badge color="violet" />
          <Badge color="cyan" pulse />
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Input Components
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '300px' }}>
          <TextInput placeholder="Default input" defaultValue="default value" />
          <TextInput placeholder="Error input" defaultValue="error value" className="error" />
          <TextInput placeholder="Disabled input" defaultValue="disabled" disabled />
          <TextInput placeholder="Monospace input" defaultValue="mono_value" className="mono" />
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          TextArea Component
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '300px' }}>
          <TextArea placeholder="Default textarea">Sample text</TextArea>
          <TextArea placeholder="Error textarea" className="error">
            Error message here
          </TextArea>
          <TextArea placeholder="Disabled textarea" disabled>
            Disabled text
          </TextArea>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          NumberInput Component
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '300px' }}>
          <NumberInput placeholder="Default number" defaultValue="42" />
          <NumberInput placeholder="Error number" defaultValue="999" className="error" />
          <NumberInput placeholder="Disabled number" defaultValue="10" disabled />
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Select Component
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '300px' }}>
          <Select defaultValue="2">
            <Select.Item value="1">Option 1</Select.Item>
            <Select.Item value="2">Option 2</Select.Item>
            <Select.Item value="3">Option 3</Select.Item>
          </Select>
          <Select error defaultValue="b">
            <Select.Item value="a">Option A</Select.Item>
            <Select.Item value="b">Option B</Select.Item>
          </Select>
          <Select disabled defaultValue="y">
            <Select.Item value="x">Option X</Select.Item>
            <Select.Item value="y">Option Y</Select.Item>
          </Select>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          TriState Checkbox Component
        </div>
        <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
          <TriState checked={false} onChange={() => {}} />
          <TriState checked={true} onChange={() => {}} />
          <TriState checked={selectedCheckbox} onChange={(e) => setSelectedCheckbox(e.target.checked)} indeterminate />
          <TriState checked={false} onChange={() => {}} disabled />
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          VersionPill Component · Tone Variants
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ marginRight: '8px', fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'rgb(var(--canvas-fg-3))' }}>Amber (default):</span>
            <VersionPill tone="amber">v1</VersionPill>
            <VersionPill tone="amber">v3</VersionPill>
            <VersionPill tone="amber">v12</VersionPill>
            <VersionPill>v5</VersionPill>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ marginRight: '8px', fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'rgb(var(--canvas-fg-3))' }}>Emerald:</span>
            <VersionPill tone="emerald">v2</VersionPill>
            <VersionPill tone="emerald">v4</VersionPill>
            <VersionPill tone="emerald">v8</VersionPill>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ marginRight: '8px', fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'rgb(var(--canvas-fg-3))' }}>Rose:</span>
            <VersionPill tone="rose">v1</VersionPill>
            <VersionPill tone="rose">v2</VersionPill>
            <VersionPill tone="rose">v3</VersionPill>
          </div>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          SegmentedControl Component
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SegmentedControl
            value={segmentedValue}
            onChange={setSegmentedValue}
            options={[
              { value: 'all', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
          <SegmentedControl
            value={segmentedValue}
            onChange={setSegmentedValue}
            options={[
              { value: 'today', label: 'Today' },
              { value: 'week', label: 'This Week' },
            ]}
          />
          <div
            data-testid="segmented-control-shell"
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '12px', padding: '14px', background: 'rgb(var(--shell-bg))', borderRadius: 'var(--radius-md)' }}
          >
            <SegmentedControl
              surface="shell"
              aria-label="Shell scope"
              value={segmentedValue}
              onChange={setSegmentedValue}
              options={[
                { value: 'all', label: 'All' },
                { value: 'active', label: 'Active' },
                { value: 'archived', label: 'Archived', disabled: true },
              ]}
            />
            <SegmentedControl
              surface="shell"
              disabled
              aria-label="Shell disabled"
              value="all"
              onChange={() => {}}
              options={[
                { value: 'all', label: 'All' },
                { value: 'active', label: 'Active' },
              ]}
            />
          </div>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Field Wrapper Component
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '300px' }}>
          <Field label="Class name" required hint="snake_case">
            <TextInput defaultValue="organism" />
          </Field>
          <Field label="Description" hint="Markdown supported">
            <TextInput defaultValue="Organism model" />
          </Field>
          <Field label="Email" required error="Please enter a valid email address">
            <TextInput defaultValue="invalid" />
          </Field>
        </div>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10px',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgb(var(--canvas-fg-3))',
            marginBottom: '14px',
          }}
        >
          Chip Component · Pressable
        </div>
        <div data-testid="chip-pressable" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip dot={false} onClick={() => setPressedChip('ocean')} data-testid="chip-press-ocean">
            ocean
          </Chip>
          <Chip dot={false} accent onClick={() => setPressedChip('sunset')} data-testid="chip-press-accent">
            sunset (best guess)
          </Chip>
          <Chip variant="emerald" onClick={() => setPressedChip('running')} data-testid="chip-press-emerald">
            running
          </Chip>
          <Chip form="id-tag" onClick={() => setPressedChip('id')} data-testid="chip-press-id-tag">
            cls_4f3a
          </Chip>
          <Chip dot={false} disabled onClick={() => setPressedChip('disabled')} data-testid="chip-press-disabled">
            disabled
          </Chip>
          <Chip dot={false} accent data-testid="chip-static-accent">
            accent span
          </Chip>
          <span data-testid="chip-pressed" style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'rgb(var(--canvas-fg-3))' }}>
            {pressedChip ?? 'none pressed'}
          </span>
        </div>
      </section>
    </div>
  )
}
