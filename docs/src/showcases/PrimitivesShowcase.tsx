import { useState } from 'react'
import { ICONS, Icon, Skeleton, Button, Chip, Badge, StatusBadge, VersionPill, SegmentedControl, type IconName } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, DemoRow, PropsTable, PropRow } from '../components/ShowcaseSection'

const ICON_NAMES = Object.keys(ICONS) as IconName[]

const mono = 'var(--font-mono, monospace)'
const fg3 = 'rgb(var(--canvas-fg-3, 107 114 128))'
const fg2 = 'rgb(var(--canvas-fg-2, 55 65 81))'
const border = 'rgb(var(--canvas-border, 229 231 235))'

export function IconShowcase() {
  return (
    <div>
      <PageHeader name="Icon" description="SVG icon system. All icons are rendered via the Icon component from the ICONS map — never inline SVG." />
      <ShowcaseSection label="Sizes">
        <DemoRow>
          {([12, 14, 16, 18, 20, 24, 32] as const).map(s => (
            <div key={s} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <Icon name="schema" size={s} />
              <span style={{ fontFamily: mono, fontSize: 10, color: fg3 }}>{s}</span>
            </div>
          ))}
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Spin" description="spin turns the icon, one turn a second, for the spinner glyph. It stops under prefers-reduced-motion.">
        <DemoRow>
          <Icon name="spinner" size={16} spin />
          <Icon name="spinner" size={24} spin />
          <span style={{ color: 'rgb(var(--status-cyan))', display: 'inline-flex' }}>
            <Icon name="spinner" size={24} spin />
          </span>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="All icons" description="Each icon is named as a key in the ICONS map. Use `name` to reference it.">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))', gap: 6 }}>
          {ICON_NAMES.map(name => (
            <div key={name} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '10px 6px', border: `1px solid ${border}`, borderRadius: 6, cursor: 'default' }}>
              <Icon name={name} size={18} />
              <span style={{ fontFamily: mono, fontSize: 9.5, color: fg3, textAlign: 'center', lineHeight: 1.3 }}>{name}</span>
            </div>
          ))}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="name" type="IconName" description="Key from the ICONS map" />
          <PropRow name="size" type="number" def="24" description="Width and height in px" />
          <PropRow name="spin" type="boolean" def="false" description="Turns the icon, one turn a second; still under prefers-reduced-motion. For the spinner glyph" />
          <PropRow name="aria-label" type="string" description="Accessible label; omit when icon is decorative (aria-hidden applied automatically)" />
          <PropRow name="className" type="string" description="Additional CSS class names" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function SkeletonShowcase() {
  return (
    <div>
      <PageHeader name="Skeleton" description="Loading placeholder: a block on canvas-surface-2 with a slow sweep, hidden from assistive technology. The sweep stops under prefers-reduced-motion." />
      <ShowcaseSection label="Lines" description="The default is the width of its container and 1em tall.">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 420 }}>
          <Skeleton />
          <Skeleton width="60%" height={12} />
          <Skeleton width={120} height={12} />
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Shapes" description="radius makes a circle with 50%; aspectRatio with a width sets the height.">
        <DemoRow>
          <Skeleton width={48} height={48} radius="50%" />
          <Skeleton width={160} aspectRatio="16 / 9" radius={8} />
          <Skeleton width={96} aspectRatio={1} radius={0} />
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="width" type="number | string" description="A number is px; a string is any CSS length. Default: the width of the container" />
          <PropRow name="height" type="number | string" def="'1em'" description="A number is px; a string is any CSS length. auto when aspectRatio is set" />
          <PropRow name="aspectRatio" type="number | string" description="CSS aspect-ratio, such as 1.5 or '16 / 9'. Set width and leave height out" />
          <PropRow name="radius" type="number | string" def="var(--radius-sm)" description="Corner radius; '50%' for a circle" />
          <PropRow name="className" type="string" description="Additional CSS class names" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function ButtonShowcase() {
  return (
    <div>
      <PageHeader name="Button" description="Primary interactive element. Six variants, two sizes, a loading state. Accepts any button HTML attributes, or anchor attributes with href (a link that looks the same)." />
      <ShowcaseSection label="Variants">
        <DemoRow>
          <Button variant="primary">Primary</Button>
          <Button variant="accent">Accent</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="link">Link</Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Sizes">
        <DemoRow>
          <Button size="md">Medium (default)</Button>
          <Button size="sm">Small</Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="With icons">
        <DemoRow>
          <Button variant="primary"><Icon name="plus" size={14} /> Create</Button>
          <Button variant="accent"><Icon name="upload" size={14} /> Run pipeline</Button>
          <Button variant="ghost"><Icon name="filter" size={14} /> Filter</Button>
          <Button variant="danger"><Icon name="trash" size={14} /> Delete</Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Icon-only buttons" description="Pass icon to constrain the button to a square, sized to match the height.">
        <DemoRow>
          <Button variant="ghost" icon size="md"><Icon name="plus" size={14} /></Button>
          <Button variant="ghost" icon size="sm"><Icon name="plus" size={12} /></Button>
          <Button variant="primary" icon size="md"><Icon name="settings" size={14} /></Button>
          <Button variant="danger" icon size="md"><Icon name="trash" size={14} /></Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Disabled states">
        <DemoRow>
          <Button variant="primary" disabled>Primary</Button>
          <Button variant="accent" disabled>Accent</Button>
          <Button variant="ghost" disabled>Ghost</Button>
          <Button variant="danger" disabled>Danger</Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Loading" description="loading puts a spinner over the label, which keeps its place, so the button keeps its width. The button is aria-busy and aria-disabled, takes no click and keeps focus. A loading link also has no href, so it cannot be followed.">
        <DemoRow>
          <Button variant="primary" loading>Save</Button>
          <Button variant="accent" loading>Run pipeline</Button>
          <Button variant="secondary" loading>Cancel</Button>
          <Button variant="ghost" size="sm" loading>Refresh</Button>
          <Button variant="ghost" icon aria-label="Refresh" loading><Icon name="zap" size={14} /></Button>
          <Button href="#loading" variant="secondary" loading>Open</Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection
        label="Link form (href)"
        description="With href a Button is an <a> with the same variants, sizes and icon form: it opens in a new tab on cmd/ctrl-click and shows its address. onClick sees every click; to route client-side, call preventDefault after isPlainLinkClick."
      >
        <DemoRow>
          <Button href="#primary" variant="primary">Primary</Button>
          <Button href="#secondary" variant="secondary">Secondary</Button>
          <Button href="#ghost" variant="ghost" size="sm">Ghost, small</Button>
          <Button href="#link" variant="link">Link</Button>
          <Button href="#icon" variant="ghost" icon aria-label="Add"><Icon name="plus" size={14} /></Button>
          <Button href="#disabled" variant="secondary" disabled>Disabled link</Button>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="href" type="string" description="Renders an <a href> with the same classes; the remaining props are anchor props (target, rel, download, ...). Typed as a union with the button form (ButtonLinkProps). A disabled or loading link is aria-disabled, leaves the tab order and has no href, so nothing can open it. The ref is the anchor." />
          <PropRow name="variant" type="'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'link'" def="'primary'" description="Visual style" />
          <PropRow name="size" type="'sm' | 'md'" def="'md'" description="Height: md=34px sm=28px" />
          <PropRow name="icon" type="boolean" description="Constrains button to a square (equal width/height) for icon-only use" />
          <PropRow name="loading" type="boolean" def="false" description="Spinner over the label, aria-busy and aria-disabled; clicks are ignored and the width does not change. On a link, tabIndex -1 and no href" />
          <PropRow name="disabled" type="boolean" description="Native disabled attribute; on a link, aria-disabled with tabIndex -1 and no href. Wins over loading" />
          <PropRow name="children" type="ReactNode" description="Button label and/or icon" />
          <PropRow name="className" type="string" description="Additional CSS class names" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function ChipShowcase() {
  return (
    <div>
      <PageHeader name="Chip" description="Compact label for tags, statuses, and categories. Mono 11px, 3px radius." />
      <ShowcaseSection label="Variants">
        <DemoRow>
          <Chip variant="cyan">cyan</Chip>
          <Chip variant="emerald">emerald</Chip>
          <Chip variant="amber">amber</Chip>
          <Chip variant="violet">violet</Chip>
          <Chip variant="rose">rose</Chip>
          <Chip variant="neutral">neutral</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Status with dot" description="The default form renders a colored dot automatically — no extra markup needed.">
        <DemoRow>
          <Chip variant="emerald">running</Chip>
          <Chip variant="amber">degraded</Chip>
          <Chip variant="rose">error</Chip>
          <Chip variant="neutral">stopped</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Form: id-tag" description="Muted monospace label for identifiers and foreign keys.">
        <DemoRow>
          <Chip form="id-tag">cls_4f3a</Chip>
          <Chip form="id-tag">life.organism</Chip>
          <Chip form="id-tag">usr_99b2</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Form: version" description="Pill-style tag for version strings.">
        <DemoRow>
          <Chip form="version">v2.4.0</Chip>
          <Chip form="version">v1.0.0-rc.3</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Form: env" description="Environment badge with a colored dot indicator.">
        <DemoRow>
          <Chip form="env">production</Chip>
          <Chip form="env">staging</Chip>
          <Chip form="env">development</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Pressable" description="onClick makes the chip a button: it lifts one neutral step on hover, draws the focus ring on keyboard focus and fades when disabled. Without onClick it is a span, as above. accent draws an amber border, to mark one chip among several, such as a best guess.">
        <DemoRow>
          <Chip dot={false} onClick={() => undefined}>ocean</Chip>
          <Chip dot={false} accent onClick={() => undefined}>sunset (best guess)</Chip>
          <Chip variant="emerald" onClick={() => undefined}>running</Chip>
          <Chip form="id-tag" onClick={() => undefined}>cls_4f3a</Chip>
          <Chip dot={false} disabled onClick={() => undefined}>disabled</Chip>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="onClick" type="MouseEventHandler<HTMLElement>" description="Makes the chip pressable: renders a <button type='button'> with hover, focus-visible and disabled states instead of a <span>" />
          <PropRow name="disabled" type="boolean" description="Blocks onClick and fades the chip. Only has an effect with onClick; a span has no disabled state" />
          <PropRow name="accent" type="boolean" def="false" description="Amber border, on either element" />
          <PropRow name="variant" type="'cyan' | 'emerald' | 'amber' | 'violet' | 'rose' | 'neutral'" def="'neutral'" description="Color scheme; only applies to form='default'" />
          <PropRow name="form" type="'default' | 'id-tag' | 'version' | 'env'" def="'default'" description="Visual style. 'default' shows a status dot + semantic color; 'id-tag' is a muted identifier label; 'version' is a pill; 'env' is an environment badge with a dot" />
          <PropRow name="children" type="ReactNode" description="Label content" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function BadgeShowcase() {
  return (
    <div>
      <PageHeader name="Badge / StatusBadge" description="Color indicator dots. Badge is static; StatusBadge supports a pulse animation for live states." />
      <ShowcaseSection label="Badge — all colors">
        <DemoRow>
          {(['cyan', 'emerald', 'amber', 'violet', 'rose', 'neutral'] as const).map(c => (
            <div key={c} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <Badge color={c} />
              <span style={{ fontFamily: mono, fontSize: 10, color: fg3 }}>{c}</span>
            </div>
          ))}
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="StatusBadge — with pulse">
        <DemoRow gap={20}>
          {(['cyan', 'emerald', 'amber', 'violet', 'rose'] as const).map(c => (
            <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StatusBadge color={c} pulse aria-label={c === 'cyan' ? 'updating' : c === 'emerald' ? 'running' : c === 'amber' ? 'degraded' : c === 'violet' ? 'pending' : 'error'} />
              <span style={{ fontSize: 12, color: fg2 }}>{c === 'cyan' ? 'updating' : c === 'emerald' ? 'running' : c === 'amber' ? 'degraded' : c === 'violet' ? 'pending' : 'error'}</span>
            </div>
          ))}
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="StatusBadge — static">
        <DemoRow gap={20}>
          {(['cyan', 'emerald', 'amber', 'violet', 'rose', 'neutral'] as const).map(c => (
            <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StatusBadge color={c} aria-label={c} />
              <span style={{ fontSize: 12, color: fg2 }}>{c}</span>
            </div>
          ))}
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Badge props">
        <PropsTable>
          <PropRow name="color" type="'cyan' | 'emerald' | 'amber' | 'violet' | 'rose' | 'neutral'" def="'cyan'" description="Dot color" />
          <PropRow name="pulse" type="boolean" def="false" description="Enables the badge pulse animation" />
          <PropRow name="className" type="string" description="Additional CSS class names" />
        </PropsTable>
      </ShowcaseSection>
      <ShowcaseSection label="StatusBadge props">
        <PropsTable>
          <PropRow name="color" type="'cyan' | 'emerald' | 'amber' | 'violet' | 'rose' | 'neutral'" def="'cyan'" description="Dot color" />
          <PropRow name="pulse" type="boolean" def="false" description="Enables the glow pulse animation on the halo layer" />
          <PropRow name="role" type="string" def="'img'" description="ARIA role; override to 'presentation' for purely decorative usage" />
          <PropRow name="aria-label" type="string" description="Accessible label describing the status (e.g. 'running', 'error')" />
          <PropRow name="className" type="string" description="Additional CSS class names" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function VersionPillShowcase() {
  return (
    <div>
      <PageHeader name="VersionPill" description="Compact version tag. Monospace 11px, amber background, 3px radius. Used in InspectorPanel head." />
      <ShowcaseSection label="Version examples">
        <DemoRow>
          <VersionPill>v1.0.0</VersionPill>
          <VersionPill>v2.3.4</VersionPill>
          <VersionPill>v0.1.0-beta</VersionPill>
          <VersionPill>v9</VersionPill>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="children" type="string" description="Version text (e.g. 'v1.0.0')" />
          <PropRow name="className" type="string" description="Additional CSS class names" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function SegmentedControlShowcase() {
  const [value, setValue] = useState<string | number>('all')
  const [shellValue, setShellValue] = useState<string | number>('lanes')

  return (
    <div>
      <PageHeader name="SegmentedControl" description="Toggle between mutually exclusive options. Arrow keys navigate within the group; Tab moves focus between groups." />
      <ShowcaseSection label="Default usage">
        <SegmentedControl
          value={value}
          onChange={setValue}
          options={[
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
        />
        <div style={{ marginTop: 10, fontSize: 12, color: 'rgb(var(--canvas-fg-3))' }}>
          Selected: <span style={{ fontFamily: mono, color: 'rgb(var(--canvas-fg-2))' }}>{String(value)}</span>
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Per-option disabled">
        <SegmentedControl
          value={value}
          onChange={setValue}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'week', label: 'This week' },
            { value: 'month', label: 'This month', disabled: true },
          ]}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Entire control disabled">
        <SegmentedControl
          value="active"
          onChange={() => {}}
          disabled
          options={[
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
        />
      </ShowcaseSection>
      <ShowcaseSection
        label="Shell surface"
        description="surface='shell' styles the control for the dark shell chrome: it reads the --shell-* tokens instead of --canvas-*, so it looks the same on a light or dark canvas. Focus ring and disabled opacity match the canvas variant. The layered chrome controls (ViewSwitcher, FollowControl, PredicateLabelControl, PlaneLayoutControl, LinkCategoryFilter) take the same prop."
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 14px', background: 'rgb(var(--shell-bg))', borderRadius: 6 }}>
          <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgb(var(--shell-fg-3))' }}>View</span>
          <SegmentedControl
            surface="shell"
            value={shellValue}
            onChange={setShellValue}
            options={[
              { value: 'stack', label: '3D stack' },
              { value: 'lanes', label: 'Lanes' },
              { value: 'matrix', label: 'Matrix' },
              { value: 'hive', label: 'Hive', disabled: true },
            ]}
          />
        </div>
        <pre style={{ margin: '10px 0 0', padding: '10px 12px', background: 'rgb(var(--canvas-bg-2))', border: `1px solid ${border}`, borderRadius: 6, fontFamily: mono, fontSize: 11.5, lineHeight: 1.6, color: fg2, overflowX: 'auto' }}>
          {`import { SegmentedControl, type ChromeSurface } from '@tinkermonkey/heimdall-ui'

<SegmentedControl surface="shell" value={view} onChange={setView} options={options} />`}
        </pre>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="value" type="string | number" description="Currently selected option value" />
          <PropRow name="onChange" type="(v: string | number) => void" description="Called when a new option is selected" />
          <PropRow name="options" type="Array<{value, label, disabled?}>" description="Available options; each may be individually disabled" />
          <PropRow name="disabled" type="boolean" def="false" description="Disables the entire control" />
          <PropRow name="surface" type="ChromeSurface" def="'canvas'" description="The surface the control sits on. ChromeSurface is 'canvas' | 'shell', exported from the package. 'canvas' reads the --canvas-* tokens and follows body.dark-canvas; 'shell' reads the --shell-* tokens and is dark in both canvas themes." />
          <PropRow name="className" type="string" description="Additional CSS class names applied to the container" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
