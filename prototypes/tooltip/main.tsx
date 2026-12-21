// Prototype for heimdall #665, not part of the library. Do not merge.
import React, { useLayoutEffect, useRef, useState } from 'react'
import ReactDOM, { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Tooltip, Button, Icon } from '../../src/index'
import { computeTooltipPosition } from '../../src/components/tooltipPlacement'
import '../../src/index.css'
import '../../src/components/Tooltip.css'
import './proto.css'
void ReactDOM

const tip = <>Delete <code>cls_organism</code> and unlink its 47 individuals. Esc hides this.</>

function PortalTooltip({ content, children }: { content: React.ReactNode; children: React.ReactElement }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: -999, left: -999, placement: 'top' as const as string })
  useLayoutEffect(() => {
    const a = anchor.current!.getBoundingClientRect(), c = card.current!.getBoundingClientRect()
    const p = computeTooltipPosition({ anchor: a, card: { width: c.width, height: c.height }, bounds: { top: 0, left: 0, right: innerWidth, bottom: innerHeight }, placement: 'top', offset: 6, margin: 8 })
    setPos(p)
  }, [])
  return (
    <span ref={anchor} className="tooltip-wrapper">
      {React.cloneElement(children, { 'aria-describedby': 'own-hint t1' })}
      {createPortal(<div ref={card} id="t1" role="tooltip" className="tooltip" style={{ position: 'fixed', top: pos.top, left: pos.left, transform: 'none' }}>{content}</div>, document.body)}
    </span>
  )
}

const s = new URLSearchParams(location.search).get('s') ?? 'today'
function App() {
  const trigger = <Button variant="ghost" size="sm" aria-label="Delete"><Icon name="trash" size={14} /></Button>
  return (
    <div className="pv">
      <div className="pv-panel">
        <div className="pv-head"><span className="pv-eyebrow">CLASS</span><span className="pv-title">cls_organism</span>
          <span className="pv-actions">{s === 'today' ? <Tooltip content={tip} open>{trigger}</Tooltip> : <PortalTooltip content={tip}>{trigger}</PortalTooltip>}</span>
        </div>
        <div className="pv-body">Panel with <code>overflow: hidden</code>, as in GraphCanvas and DetailDrawer.</div>
      </div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
