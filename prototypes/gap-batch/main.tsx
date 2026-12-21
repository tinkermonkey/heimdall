// Prototypes for heimdall #662, #664, #671, #675; not part of the library. Do not merge.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Table, Button, Icon, Chip, Toast } from '../../src/index'
import '../../src/index.css'
import '../../src/components/Toast.css'
import '../../src/components/Table.css'
import '../../src/components/Chip.css'
import './proto.css'

const q = new URLSearchParams(location.search)
if (q.get('dark')) document.body.classList.add('dark-canvas')
const c = q.get('c') ?? 'radio'

function Radio({ label, desc, on, disabled, focus, title }: { label?: string; desc?: React.ReactNode; on?: boolean; disabled?: boolean; focus?: boolean; title?: React.ReactNode }) {
  return (
    <label className={['radio', on && 'radio--on', disabled && 'radio--disabled'].filter(Boolean).join(' ')}>
      <input type="radio" className={'radio__input' + (focus ? ' focus' : '')} checked={!!on} disabled={disabled} readOnly />
      {title ? <span className="radio__title">{title}</span> : <span className="radio__label">{label}</span>}
      {desc && <span className="radio__desc">{desc}</span>}
    </label>
  )
}

function RadioProto() {
  return (
    <div className="gb">
      <div className="gb-sec">
        <div className="gb-eyebrow">RadioGroup</div>
        <fieldset className="radio-group" role="radiogroup">
          <legend>When a change conflicts</legend>
          <Radio label="Keep the model's version" desc="The plan's change is dropped." />
          <Radio label="Take the plan's version" desc="The model is overwritten on landing." on focus />
          <Radio label="Ask each time" disabled desc="Needs a reviewer on the changeset." />
          <div className="radio-group__error">Choose one before landing.</div>
        </fieldset>
      </div>
      <div className="gb-sec">
        <div className="gb-eyebrow">RadioGroup variant="card"</div>
        <fieldset className="radio-group radio-group--card" role="radiogroup">
          <legend>Definition for <code>cls_organism</code></legend>
          <Radio title={<>Candidate 1 <Chip dot={false}>0.91</Chip> <Chip dot={false}>wikidata</Chip></>} desc="Any individual living thing: a plant, animal, fungus or microbe." on />
          <Radio title={<>Candidate 2 <Chip dot={false}>0.74</Chip> <Chip dot={false}>source text</Chip></>} desc="A form of life considered as an entity, an animal, plant, fungus or micro-organism." />
        </fieldset>
      </div>
    </div>
  )
}

const rows = Array.from({ length: 6 }, (_, i) => ({ id: `cls_${(0x4f3a + i).toString(16)}`, name: ['organism', 'cell', 'tissue', 'organ', 'species', 'genus'][i], n: [47, 0, 8, 12, 203, 31][i] }))
function Pager({ compact }: { compact?: boolean }) {
  return (
    <nav className={'pager' + (compact ? ' pager--compact' : '')} aria-label="Pagination">
      <span className="pager__range" aria-live="polite">51–100 of 208</span>
      {!compact && <span>Page 2 of 5</span>}
      <span className="pager__spacer" />
      {!compact && <label className="pager__size">Rows <select defaultValue="50"><option>25</option><option>50</option><option>100</option></select></label>}
      <span className="pager__btns">
        <Button variant="ghost" size="sm" icon aria-label="Previous page"><Icon name="chevronLeft" size={14} /></Button>
        <Button variant="ghost" size="sm" icon aria-label="Next page"><Icon name="chevronRight" size={14} /></Button>
      </span>
    </nav>
  )
}
function PagerProto() {
  return (
    <div className="gb">
      <div className="gb-eyebrow">Table footer={'<Pagination …/>'}</div>
      <div className="gb-card gb-sec">
        <Table columns={[{ key: 'id', label: 'ID', render: (v: any) => <code>{v}</code> }, { key: 'name', label: 'Name' }, { key: 'n', label: 'Individuals' }]} data={rows} rowKey="id" />
        <Pager />
      </div>
      <div className="gb-eyebrow">Pagination compact (narrow cards)</div>
      <div style={{ width: 260 }}><Pager compact /></div>
    </div>
  )
}

function Disc({ summary, count, open, quiet, children }: { summary: React.ReactNode; count?: string; open?: boolean; quiet?: boolean; children: React.ReactNode }) {
  return (
    <details className={'disclosure' + (quiet ? ' disclosure--quiet' : '')} open={open}>
      <summary><span className="chev"><Icon name="chevronRight" size={12} /></span><span>{summary}</span>{count && <span className="disclosure__count">{count}</span>}</summary>
      <div className="disclosure__body">{children}</div>
    </details>
  )
}
function DisclosureProto() {
  return (
    <div className="gb">
      <div className="gb-eyebrow">Disclosure</div>
      <div className="gb-sec">
        <Disc summary={<><strong>Cancel out</strong> · added, then removed in the same changeset</>} count="3 pairs" open>
          <code>api.endpoint.get-user</code> and two others were added and removed again, so landing changes nothing for them.
        </Disc>
        <Disc summary="Unchanged since your review · decisions carried over" count="12">Hidden</Disc>
        <Disc summary="Steps" count="7">Hidden</Disc>
        <Disc summary="Identifier" quiet open><code>application.service.changeset-api</code></Disc>
      </div>
      <div className="gb-eyebrow">ShowMore lines={3}</div>
      <div className="show-more__body">A changeset records a planned change to the model. It is staged through the dr MCP server, pressure-tested against the model with a brief and an impact report, built from its brief, and verified against an as-built changeset extracted from the code once the build is committed. When it lands, the merged model describes the merged code.</div>
      <button className="show-more__toggle" aria-expanded="false">Show more</button>
    </div>
  )
}

function ToastProto() {
  return (
    <div className="gb">
      <div className="gb-app">
        <div className="gb-eyebrow">App page behind</div>
        <p>Toasts stack in the provider's viewport, newest at the bottom. Errors stay until dismissed; a toast with an action lasts 8 s and pauses on hover or focus.</p>
      </div>
      <div className="toast-viewport" role="region" aria-label="Notifications">
        <Toast isOpen onClose={() => {}} variant="success" title="Class saved" subtitle="cls_organism" duration={0} />
        <Toast isOpen onClose={() => {}} variant="info" title="Class deleted" subtitle="cls_tissue · Undo for 8 s" duration={0} />
        <Toast isOpen onClose={() => {}} variant="error" title="Apply failed" subtitle="3 operations are stale. Refresh the run." duration={0} />
      </div>
    </div>
  )
}

const App = { radio: RadioProto, pager: PagerProto, disclosure: DisclosureProto, toast: ToastProto }[c] ?? RadioProto
createRoot(document.getElementById('root')!).render(<App />)
