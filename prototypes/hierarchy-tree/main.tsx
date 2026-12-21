// Prototype for heimdall #670, not part of the library. Do not merge.
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Icon } from '../../src/index'
import '../../src/index.css'
import '../../src/components/HierarchyRow.css'
import '../../src/components/HierarchyTree.css'
import './proto.css'

type Tone = 'emerald' | 'cyan' | 'violet' | 'amber' | 'rose' | 'neutral'
const toneVar: Record<Tone, string> = { emerald: '--status-ok', cyan: '--status-cyan', violet: '--status-violet', amber: '--accent-primary', rose: '--status-error', neutral: '--dom-default' }

interface Row {
  depth: number; kind?: string; label: string; meta?: string; description?: string
  tone?: Tone; expanded?: boolean; selected?: boolean; variant?: 'more'; focus?: boolean
}

function ProtoRow({ depth, kind, label, meta, description, tone = 'neutral', expanded, selected, variant, focus, setsize, posinset }: Row & { setsize: number; posinset: number }) {
  const cls = ['hierarchy-row', 'interactive', selected && 'selected', variant === 'more' && 'hierarchy-row--more', kind === 'individual' && 'hierarchy-row--leaf', focus && 'pt-focus'].filter(Boolean).join(' ')
  return (
    <div className={cls} role="treeitem" aria-level={depth + 1} aria-setsize={setsize} aria-posinset={posinset}
      aria-expanded={expanded} aria-selected={selected} tabIndex={focus ? 0 : -1}
      style={{ '--hierarchy-depth': depth, '--domain-color': `var(${toneVar[tone]})`, paddingLeft: 0 } as React.CSSProperties}>
      <div className="hierarchy-row__left" style={{ paddingLeft: `calc(34px + ${depth} * 20px)` }}>
        {depth > 0 && <div className="hierarchy-row__connector" style={{ left: `calc(34px + ${depth} * 20px - 32px)` }} />}
        {expanded !== undefined && (
          <span className={'hierarchy-row__chevron' + (expanded ? ' hierarchy-row__chevron--open' : '')} aria-hidden>
            <Icon name="chevronRight" size={12} />
          </span>
        )}
        <div className="hierarchy-row__pill">
          <div className="hierarchy-row__swatch" />
          {kind && variant !== 'more' && <span className="hierarchy-row__kind" style={{ color: `rgb(var(${toneVar[tone]}))` }}>{kind}</span>}
          <span className="hierarchy-row__label">{label}</span>
          {meta && <span className="hierarchy-row__meta">{meta}</span>}
        </div>
      </div>
      {description && <div className="hierarchy-row__right"><span className="hierarchy-row__description">{description}</span></div>}
    </div>
  )
}

const rows: Row[] = [
  { depth: 0, kind: 'taxonomy', tone: 'amber', label: 'life', meta: '3', expanded: true, description: 'Living things by descent.' },
  { depth: 1, kind: 'scheme', tone: 'cyan', label: 'life.linnaean', meta: '12', expanded: true, description: 'Kingdom down to species.' },
  { depth: 2, kind: 'class', tone: 'violet', label: 'cls_organism', meta: '47', expanded: true, description: 'Any individual living thing.' },
  { depth: 3, kind: 'individual', tone: 'emerald', label: 'ind_e_coli_k12' },
  { depth: 3, kind: 'individual', tone: 'emerald', label: 'ind_arabidopsis', selected: true },
  { depth: 3, kind: 'individual', tone: 'emerald', label: 'ind_drosophila' },
  { depth: 3, variant: 'more', label: '+ 44 more in cls_organism', focus: true },
  { depth: 2, kind: 'class', tone: 'violet', label: 'cls_cell', meta: '0', expanded: false, description: 'The smallest unit of life.' },
  { depth: 2, kind: 'class', tone: 'violet', label: 'cls_tissue', meta: '8', expanded: false, description: 'Cells that act together.' },
  { depth: 1, kind: 'scheme', tone: 'cyan', label: 'life.habitat', meta: '6', expanded: false, description: 'Where things live.' },
  { depth: 0, kind: 'taxonomy', tone: 'amber', label: 'climate', meta: '2', expanded: false, description: 'Weather over decades.' },
]
const s = new URLSearchParams(location.search).get('s') ?? 'light'
if (s === 'dark') document.body.classList.add('dark-canvas')
const wide = s === 'wide'
function App() {
  const list = rows.map((r) => (wide ? r : { ...r, description: undefined }))
  return (
    <div className={'pt' + (wide ? '' : ' pt--narrow')}>
      <div className="pt-eyebrow">Navigator</div>
      <div className="hierarchy-tree" role="tree" aria-label="Navigator">
        {list.map((r, i) => <ProtoRow key={i} {...r} setsize={1} posinset={1} />)}
      </div>
    </div>
  )
}
ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
