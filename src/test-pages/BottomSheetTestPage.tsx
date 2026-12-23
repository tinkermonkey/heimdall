import { useState } from 'react'
import { BottomSheet } from '../components/BottomSheet'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { SegmentedControl } from '../components/SegmentedControl'

// BottomSheet (#612): image-board's phone panel, as its own page uses it. A 56px peek (the title, a chip and the
// counts in the header), a 62% height and the full height, in a frame the sheet is pinned to. The grid behind it
// carries a button, so a spec can show the page is still operable with the sheet open (it is not modal).
// ?controlled=1 holds the snap in the page and shows it, with buttons that set it from outside.

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: 10.5,
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
}

const TABS = [
  { value: 'picks', label: 'Picks' },
  { value: 'generate', label: 'Generate' },
  { value: 'generations', label: 'Generations' },
]

const tile = (i: number) => (
  <div
    key={i}
    style={{
      height: 96 + (i % 3) * 28,
      borderRadius: 8,
      border: '1px solid rgb(var(--canvas-border))',
      background: 'rgb(var(--canvas-bg-2))',
    }}
  />
)

export default function BottomSheetTestPage() {
  const params = new URLSearchParams(window.location.search)
  const controlled = params.get('controlled') === '1'
  const defaultSnap = params.has('defaultSnap') ? Number(params.get('defaultSnap')) : undefined

  const [snap, setSnap] = useState(0)
  const [changes, setChanges] = useState<number[]>([])
  const [tab, setTab] = useState<string | number>('picks')
  const [pressed, setPressed] = useState(0)

  const onSnapChange = (next: number) => {
    setChanges((c) => [...c, next])
    if (controlled) setSnap(next)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-sans)' }}>
      {controlled && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px' }}>
          <span style={eyebrow}>
            snap <span data-testid="snap-index">{snap}</span>
          </span>
          {[0, 1, 2].map((i) => (
            <Button key={i} size="sm" variant="secondary" data-testid={`set-snap-${i}`} onClick={() => setSnap(i)}>
              {i}
            </Button>
          ))}
        </div>
      )}
      <div
        data-testid="sheet-frame"
        style={{ position: 'relative', flexShrink: 0, boxSizing: 'content-box', height: 640, overflow: 'hidden', borderTop: '1px solid rgb(var(--canvas-border))', borderBottom: '1px solid rgb(var(--canvas-border))' }}
      >
        <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Button variant="secondary" size="sm" data-testid="behind-button" onClick={() => setPressed((n) => n + 1)}>
              Behind the sheet
            </Button>
            <span style={eyebrow}>
              pressed <span data-testid="behind-count">{pressed}</span>
            </span>
          </div>
          <div style={{ columnCount: 2, columnGap: 12 }}>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} style={{ breakInside: 'avoid', marginBottom: 12 }}>
                {tile(i)}
              </div>
            ))}
          </div>
        </div>
        <BottomSheet
          aria-label="Board"
          data-testid="bottom-sheet"
          snapPoints={[56, '62%', '100%']}
          {...(controlled ? { snap } : { defaultSnap })}
          onSnapChange={onSnapChange}
          header={
            <>
              <span style={{ fontWeight: 600, fontSize: 14 }}>Nook ideas</span>
              <Chip variant="neutral" dot={false}>
                Interiors
              </Chip>
              <span style={{ ...eyebrow, marginLeft: 'auto', whiteSpace: 'nowrap' }}>9 picks · 7 gens</span>
            </>
          }
        >
          <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 10px' }}>
            <SegmentedControl aria-label="Board sections" value={tab} onChange={setTab} options={TABS} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={eyebrow}>{String(tab)}</span>
            {Array.from({ length: 8 }, (_, i) => (
              <div
                key={i}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 8, border: '1px solid rgb(var(--canvas-border))' }}
              >
                <div style={{ width: 48, height: 48, borderRadius: 6, background: 'rgb(var(--canvas-bg-2))', border: '1px solid rgb(var(--canvas-border))' }} />
                <span style={{ fontSize: 13 }}>Pick {i + 1}</span>
              </div>
            ))}
            <Button variant="primary" size="sm" data-testid="inside-button">
              Inside the sheet
            </Button>
          </div>
        </BottomSheet>
      </div>
      <output data-testid="changes" style={{ ...eyebrow, padding: '8px 12px' }}>
        {changes.join(',')}
      </output>
    </div>
  )
}
