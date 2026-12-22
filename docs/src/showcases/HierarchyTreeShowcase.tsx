import { useState } from 'react'
import {
  HierarchyTree,
  HierarchyRow,
  type HierarchyRowProps,
} from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, PropsTable, PropRow } from '../components/ShowcaseSection'

const TREE_ROWS: HierarchyRowProps[] = [
  { depth: 0, kind: 'taxonomy', label: 'root_taxonomy', domain: 'life', description: 'Root taxonomy for life sciences' },
  { depth: 1, kind: 'scheme', label: 'public_scheme', domain: 'life', description: 'Public classification scheme', meta: '8 classes' },
  { depth: 2, kind: 'class', label: 'class_a', domain: 'life', description: 'First class in public scheme' },
  { depth: 2, kind: 'class', label: 'class_b', domain: 'life', description: 'Second class in public scheme', meta: '5500 items' },
  { depth: 1, kind: 'scheme', label: 'private_scheme', domain: 'life', description: 'Private classification scheme' },
  { depth: 2, kind: 'class', label: 'class_c', domain: 'life', description: 'First class in private scheme', meta: '150 items' },
  { depth: 0, kind: 'taxonomy', label: 'secondary_taxonomy', domain: 'climate', description: 'Secondary taxonomy for climate data' },
  { depth: 1, kind: 'scheme', label: 'metrics_scheme', domain: 'climate', description: 'Climate metrics classification', meta: '3 classes' },
  { depth: 2, kind: 'class', label: 'class_d', domain: 'climate', description: 'Temperature class' },
]

export function HierarchyTreeShowcase() {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({ life: true, 'life.linnaean': true })
  const [picked, setPicked] = useState<string | null>(null)
  const toggle = (id: string) => (v: boolean) => setOpen((o) => ({ ...o, [id]: v }))
  const pick = (id: string) => ({ selected: picked === id, onSelect: () => setPicked(id) })

  return (
    <div>
      <PageHeader name="HierarchyTree / HierarchyRow" description="Hierarchical tree display with depth-based indentation, swatches, row metadata, rows that open and close, and arrow-key navigation." />
      <ShowcaseSection label="Full hierarchy tree">
        <HierarchyTree>
          {TREE_ROWS.map((row, idx) => (
            <HierarchyRow key={idx} {...row} />
          ))}
        </HierarchyTree>
      </ShowcaseSection>
      <ShowcaseSection label="Interactive with selected state">
        <HierarchyTree>
          {TREE_ROWS.map((row, idx) => (
            <HierarchyRow
              key={idx}
              {...row}
              selected={selectedIdx === idx}
              onSelect={() => setSelectedIdx(idx === selectedIdx ? null : idx)}
            />
          ))}
        </HierarchyTree>
      </ShowcaseSection>
      <ShowcaseSection label="showKind={false}">
        <HierarchyTree>
          <HierarchyRow depth={0} kind="taxonomy" label="knowledge_taxonomy" domain="software" description="Knowledge taxonomy for software concepts" meta="6 schemes" showKind={false} />
          <HierarchyRow depth={1} kind="scheme" label="entity_scheme" domain="software" description="Entity classification scheme" meta="250 classes" showKind={false} />
          <HierarchyRow depth={2} kind="class" label="person_class" domain="software" description="Person entity class" showKind={false} />
          <HierarchyRow depth={2} kind="class" label="organization_class" domain="software" description="Organization entity class" meta="150 items" showKind={false} />
        </HierarchyTree>
      </ShowcaseSection>
      <ShowcaseSection label="Custom tree">
        <HierarchyTree>
          <HierarchyRow depth={0} kind="taxonomy" label="knowledge_taxonomy" domain="software" description="Knowledge taxonomy for software concepts" meta="6 schemes" />
          <HierarchyRow depth={1} kind="scheme" label="entity_scheme" domain="software" description="Entity classification scheme" meta="250 classes" />
          <HierarchyRow depth={2} kind="class" label="person_class" domain="software" description="Person entity class" />
          <HierarchyRow depth={2} kind="class" label="organization_class" domain="software" description="Organization entity class" meta="150 items" />
          <HierarchyRow depth={1} kind="scheme" label="relation_scheme" domain="software" description="Relationship classification scheme" meta="100 classes" />
          <HierarchyRow depth={2} kind="class" label="works_at_class" domain="software" description="Works at relationship class" />
        </HierarchyTree>
      </ShowcaseSection>
      <ShowcaseSection label="Expandable rows and keyboard navigation (Up, Down, Right, Left, Home, End, Enter)">
        <HierarchyTree aria-label="Navigator">
          <HierarchyRow depth={0} kind="taxonomy" tone="amber" label="life" meta="3" expanded={!!open.life} onExpandedChange={toggle('life')} {...pick('life')} />
          {open.life && (
            <>
              <HierarchyRow depth={1} kind="scheme" tone="cyan" label="life.linnaean" meta="12" expanded={!!open['life.linnaean']} onExpandedChange={toggle('life.linnaean')} {...pick('life.linnaean')} />
              {open['life.linnaean'] && (
                <>
                  <HierarchyRow depth={2} kind="class" tone="violet" label="cls_organism" meta="47" expanded={!!open.cls_organism} onExpandedChange={toggle('cls_organism')} {...pick('cls_organism')} />
                  {open.cls_organism && (
                    <>
                      <HierarchyRow depth={3} kind="individual" tone="emerald" label="ind_e_coli_k12" {...pick('ind_e_coli_k12')} />
                      <HierarchyRow depth={3} kind="individual" tone="emerald" label="ind_arabidopsis" {...pick('ind_arabidopsis')} />
                      <HierarchyRow depth={3} variant="more" label="+ 44 more in cls_organism" {...pick('more')} />
                    </>
                  )}
                  <HierarchyRow depth={2} kind="class" tone="violet" label="cls_cell" meta="0" {...pick('cls_cell')} />
                </>
              )}
            </>
          )}
          <HierarchyRow depth={0} kind="taxonomy" tone="amber" label="climate" meta="2" expanded={!!open.climate} onExpandedChange={toggle('climate')} {...pick('climate')} />
        </HierarchyTree>
        <div style={{ fontSize: 12, marginTop: 8, color: 'rgb(var(--canvas-fg-3))' }}>Selected: {picked ?? 'none'}</div>
      </ShowcaseSection>
      <ShowcaseSection label="Kinds and tones">
        <HierarchyTree>
          {(['amber', 'cyan', 'emerald', 'rose', 'violet', 'neutral'] as const).map((tone) => (
            <HierarchyRow key={tone} depth={0} kind={tone} tone={tone} label={`tone_${tone}`} />
          ))}
          <HierarchyRow depth={0} kind="shape" domain="software" label="any_other_kind" />
        </HierarchyTree>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="HierarchyTree" type="component" description="role='tree' container for HierarchyRow children: rows are treeitems with aria-level, aria-expanded and aria-selected; one tab stop; Up, Down, Right, Left, Home, End move, Enter and Space select" />
          <PropRow name="HierarchyRow" type="component" description="Individual row with depth, kind, label, domain, and description" />
          <PropRow name="HierarchyRow.depth" type="number" def="0" description="Nesting depth for indentation (0-based); controls connector line and left padding" />
          <PropRow name="HierarchyRow.kind" type="string" description="Kind badge text. 'taxonomy', 'scheme', 'class' and 'individual' have a look of their own; any other string is drawn neutral" />
          <PropRow name="HierarchyRow.tone" type="'amber' | 'cyan' | 'emerald' | 'rose' | 'violet' | 'neutral' | undefined" description="Status colour for the swatch and the kind badge, over domain" />
          <PropRow name="HierarchyRow.expanded" type="boolean | undefined" description="Draws a chevron; the row is open when true. A click on the chevron asks for the change, a click on the row only selects" />
          <PropRow name="HierarchyRow.defaultExpanded" type="boolean | undefined" description="Draws a chevron and keeps the open state itself" />
          <PropRow name="HierarchyRow.onExpandedChange" type="(expanded: boolean) => void | undefined" description="Called when the chevron, or Right and Left in a tree, opens or closes the row" />
          <PropRow name="HierarchyRow.variant" type="'default' | 'more'" def="'default'" description="'more' is the dashed + N more action row: no swatch, kind or chevron" />
          <PropRow name="HierarchyRow.label" type="string" description="Display label for the row" />
          <PropRow name="HierarchyRow.domain" type="HierarchyDomain" description="Domain for color-coding: 'life' (emerald), 'climate' (amber), 'software' (indigo), 'default' (gray), or any custom string (falls back to gray)" />
          <PropRow name="HierarchyRow.description" type="string | undefined" description="Description text shown to the right of the pill" />
          <PropRow name="HierarchyRow.meta" type="string | undefined" description="Optional metadata (count, item count, etc.) shown inside the pill" />
          <PropRow name="HierarchyRow.selected" type="boolean" def="false" description="Whether the row shows the selected state (amber ring)" />
          <PropRow name="HierarchyRow.onSelect" type="() => void | undefined" description="Selection handler; when provided the row is keyboard-operable" />
          <PropRow name="HierarchyRow.showKind" type="boolean" def="true" description="Whether to display the kind label (taxonomy/scheme/class) inside the pill" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
