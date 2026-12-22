import { useState } from 'react'
import { HierarchyRow } from '../components/HierarchyRow'
import { HierarchyTree } from '../components/HierarchyTree'

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: '10px',
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: '10px',
}

function Section({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <section data-testid={id} style={{ width: 360, padding: '12px 14px', marginBottom: 20, backgroundColor: 'rgb(var(--canvas-bg))' }}>
      <div style={eyebrow}>{label}</div>
      {children}
    </section>
  )
}

/** A navigator the way an app holds it: it owns the open ids and the selection, and draws only the open rows. */
function Navigator() {
  const [open, setOpen] = useState<Record<string, boolean>>({ life: true, 'life.linnaean': true })
  const [selected, setSelected] = useState<string | null>(null)
  const toggle = (id: string) => (v: boolean) => setOpen((o) => ({ ...o, [id]: v }))
  const row = (id: string) => ({ selected: selected === id, onSelect: () => setSelected(id) })
  return (
    <HierarchyTree aria-label="Navigator">
      <HierarchyRow depth={0} kind="taxonomy" tone="amber" label="life" expanded={!!open.life} onExpandedChange={toggle('life')} {...row('life')} />
      {open.life && (
        <>
          <HierarchyRow depth={1} kind="scheme" tone="cyan" label="life.linnaean" expanded={!!open['life.linnaean']} onExpandedChange={toggle('life.linnaean')} {...row('life.linnaean')} />
          {open['life.linnaean'] && (
            <>
              <HierarchyRow depth={2} kind="class" tone="violet" label="cls_organism" expanded={!!open.cls_organism} onExpandedChange={toggle('cls_organism')} {...row('cls_organism')} />
              {open.cls_organism && (
                <>
                  <HierarchyRow depth={3} kind="individual" tone="emerald" label="ind_e_coli_k12" {...row('ind_e_coli_k12')} />
                  <HierarchyRow depth={3} variant="more" label="+ 44 more in cls_organism" {...row('more')} />
                </>
              )}
              <HierarchyRow depth={2} kind="class" tone="violet" label="cls_cell" {...row('cls_cell')} />
            </>
          )}
        </>
      )}
      <HierarchyRow depth={0} kind="taxonomy" tone="amber" label="climate" expanded={!!open.climate} onExpandedChange={toggle('climate')} {...row('climate')} />
    </HierarchyTree>
  )
}

/** A list long enough to scroll, with a "+ 6 more" row at its end: Enter loads the rows in its place. */
function LazyList() {
  const [loaded, setLoaded] = useState(false)
  const rows = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => <HierarchyRow key={from + i} depth={0} kind="individual" tone="emerald" label={`ind_${from + i}`} onSelect={() => {}} />)
  return (
    <HierarchyTree aria-label="Lazy list">
      {rows(1, 24)}
      {loaded ? rows(25, 30) : <HierarchyRow depth={0} variant="more" label="+ 6 more" onSelect={() => setLoaded(true)} />}
    </HierarchyTree>
  )
}

export default function HierarchyTreeStatesTestPage() {
  return (
    <div style={{ padding: '22px 24px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <p style={{ fontSize: 13, color: 'rgb(var(--canvas-fg-2))', margin: '0 0 16px' }}>Kinds, tones, the chevron and the more row, and a navigator to drive from the keyboard.</p>
      <Section id="ht-individual" label="individual">
        <HierarchyTree>
          <HierarchyRow depth={0} kind="class" tone="violet" label="cls_organism" meta="47" />
          <HierarchyRow depth={1} kind="individual" tone="emerald" label="ind_e_coli_k12" />
          <HierarchyRow depth={1} kind="individual" tone="emerald" label="ind_arabidopsis" selected />
          <HierarchyRow depth={1} kind="shape" domain="software" label="an_unknown_kind" />
        </HierarchyTree>
      </Section>

      <Section id="ht-more" label="more">
        <HierarchyTree>
          <HierarchyRow depth={0} kind="individual" tone="emerald" label="ind_e_coli_k12" />
          <HierarchyRow depth={0} kind="individual" tone="emerald" label="ind_drosophila" />
          <HierarchyRow depth={0} variant="more" label="+ 44 more in cls_organism" onSelect={() => {}} />
        </HierarchyTree>
      </Section>

      <Section id="ht-tone" label="tone">
        <HierarchyTree>
          {(['amber', 'cyan', 'emerald', 'rose', 'violet', 'neutral'] as const).map((tone) => (
            <HierarchyRow key={tone} depth={0} kind={tone} tone={tone} label={`tone_${tone}`} />
          ))}
        </HierarchyTree>
      </Section>

      <Section id="ht-expanded" label="expanded and collapsed">
        <HierarchyTree>
          <HierarchyRow depth={0} kind="taxonomy" tone="amber" label="life" meta="3" defaultExpanded />
          <HierarchyRow depth={1} kind="scheme" tone="cyan" label="life.linnaean" meta="12" defaultExpanded />
          <HierarchyRow depth={2} kind="class" tone="violet" label="cls_cell" meta="0" defaultExpanded={false} />
          <HierarchyRow depth={2} kind="class" tone="violet" label="cls_tissue" meta="8" defaultExpanded={false} />
          <HierarchyRow depth={0} kind="taxonomy" tone="amber" label="climate" meta="2" defaultExpanded={false} />
        </HierarchyTree>
      </Section>

      <Section id="ht-navigator" label="navigator">
        <Navigator />
      </Section>

      <Section id="ht-lazy" label="lazy list">
        <LazyList />
      </Section>
    </div>
  )
}
