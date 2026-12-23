import { useState } from 'react'
import { ImageTile, type ImageTileAction } from '../components/ImageTile'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { RowMenu } from '../components/RowMenu'

// ImageTile (#615). The images are inline SVG data URIs, so screenshots are the same on every run.
// tests/image-tile.spec.ts screenshots each section in both canvases and drives the behaviour
// (?example=image-tile).
const HUES = [
  ['#fbbf24', '#b45309'],
  ['#22d3ee', '#0e7490'],
  ['#34d399', '#047857'],
  ['#a78bfa', '#5b21b6'],
  ['#fb7185', '#9f1239'],
  ['#94a3b8', '#334155'],
]

function art(i: number, w: number, h: number): string {
  const [a, b] = HUES[i % HUES.length]
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.3}" cy="${h * 0.38}" r="${Math.min(w, h) * 0.14}" fill="#fff" fill-opacity="0.85"/><path d="M0 ${h} L${w * 0.38} ${h * 0.55} L${w * 0.62} ${h * 0.78} L${w * 0.8} ${h * 0.6} L${w} ${h * 0.82} L${w} ${h} Z" fill="#000" fill-opacity="0.35"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(body)}`
}

// Not an image: the browser fires the error event.
const BROKEN = 'data:image/png;base64,AAAA'

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: 10.5,
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: 10,
}

// An anchor's star: always visible, top right.
const star = (
  <span data-testid="badge" style={{ display: 'flex', color: 'rgb(var(--accent-primary))' }}>
    <Icon name="star" size={18} />
  </span>
)

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <div style={eyebrow}>{title}</div>
      <div
        data-testid={testId}
        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16, padding: 14, backgroundColor: 'rgb(var(--canvas-bg))', width: 'max-content', maxWidth: '100%', boxSizing: 'border-box' }}
      >
        {children}
      </div>
    </section>
  )
}

const Col = ({ width = 220, children }: { width?: number; children: React.ReactNode }) => <div style={{ width }}>{children}</div>

export default function ImageTileTestPage() {
  const [log, setLog] = useState<string[]>([])
  const [opened, setOpened] = useState(0)
  const [selected, setSelected] = useState(false)
  const note = (s: string) => setLog((l) => [...l, s])

  const actions = (prefix: string): ImageTileAction[] => [
    { id: 'generate', label: 'Generate from this', icon: 'sparkles', shortcut: 'g', onSelect: () => note(`${prefix}:generate`) },
    { id: 'view', label: 'View full size', icon: 'eye', shortcut: 'v', onSelect: () => note(`${prefix}:view`) },
    { id: 'similar', label: 'Find similar', icon: 'search', shortcut: 's', onSelect: () => note(`${prefix}:similar`) },
  ]

  return (
    <div style={{ padding: '22px 14px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <Section title="At rest: three ratios, no bar" testId="tiles-rest">
        <Col>
          <ImageTile src={art(0, 640, 480)} width={640} height={480} alt="Landscape 4:3" caption="harbour.example" badge={star} actions={actions('rest-a')} />
        </Col>
        <Col width={180}>
          <ImageTile src={art(1, 480, 640)} width={480} height={640} alt="Portrait 3:4" caption="tall-pines.example/a-path-long-enough-to-wrap-onto-a-second-line" actions={actions('rest-b')} />
        </Col>
        <Col width={260}>
          <ImageTile src={art(2, 1280, 720)} width={1280} height={720} alt="Wide 16:9" actions={actions('rest-c')} />
        </Col>
      </Section>

      <Section title="Bar shown (keepBar): labelled, and compact" testId="tiles-bar">
        <Col width={300}>
          <ImageTile src={art(3, 640, 480)} width={640} height={480} alt="With the bar" caption="example.com" keepBar corner={<Button variant="secondary" size="sm" icon aria-label="What made it" onClick={() => note('bar-a:origin')}><Icon name="info" size={13} /></Button>} actions={actions('bar-a')} extra={<RowMenu triggerIcon="moreHorizontal" triggerLabel="More" actions={[{ id: 'remove', label: 'Remove', icon: 'trash' }]} onAction={(id) => note(`bar-a:${id}`)} />} />
        </Col>
        <Col width={180}>
          <ImageTile src={art(4, 640, 480)} width={640} height={480} alt="Compact bar" compact keepBar actions={actions('bar-b')} />
        </Col>
      </Section>

      <Section title="Tagged and busy" testId="tiles-status">
        <Col>
          <ImageTile src={art(1, 640, 480)} width={640} height={480} alt="On board" caption="example.com" tag={{ label: 'on board', variant: 'emerald', icon: 'check' }} actions={actions('tag-a')} />
        </Col>
        <Col>
          <ImageTile src={art(5, 640, 480)} width={640} height={480} alt="Saving" busy busyLabel="Saving" tag={{ label: 'saving…', variant: 'cyan' }} caption="example.com" actions={actions('tag-b')} />
        </Col>
        <Col>
          <ImageTile src={art(4, 640, 480)} width={640} height={480} alt="Not saved" tag={{ label: 'not saved', variant: 'rose', icon: 'alert' }} caption="example.com" keepBar actions={[{ id: 'retry', label: 'Try again', icon: 'reload', onSelect: () => note('retry') }, { id: 'source', label: 'Open source', icon: 'link', onSelect: () => note('source') }]} />
        </Col>
      </Section>

      <Section title="Broken image" testId="tiles-broken">
        <Col>
          <ImageTile src={BROKEN} width={640} height={480} alt="Broken, sized" caption="gone.example" actions={actions('broken-a')} />
        </Col>
        <Col>
          <ImageTile src={BROKEN} alt="Broken, no size" caption="gone.example" tag={{ label: 'not saved', variant: 'rose' }} actions={actions('broken-b')} />
        </Col>
      </Section>

      <Section title="Interaction: shortcuts g, v, s; click the image opens" testId="tiles-interactive">
        <Col width={300}>
          <ImageTile
            data-testid="tile-interactive"
            src={art(0, 640, 480)}
            width={640}
            height={480}
            alt="Interactive"
            caption="example.com"
            badge={star}
            corner={
              <Button variant="secondary" size="sm" icon aria-label="What made it" onClick={() => note('live:origin')}>
                <Icon name="info" size={13} />
              </Button>
            }
            actions={actions('live')}
            onOpen={() => setOpened((n) => n + 1)}
            extra={<RowMenu triggerIcon="moreHorizontal" triggerLabel="More" actions={[{ id: 'remove', label: 'Remove', icon: 'trash' }]} onAction={(id) => note(`live:${id}`)} />}
          />
        </Col>
        <Col>
          <ImageTile
            data-testid="tile-controlled"
            src={art(2, 640, 480)}
            width={640}
            height={480}
            alt="Controlled selection"
            caption={selected ? 'selected' : 'not selected'}
            actions={actions('ctl')}
            selected={selected}
            onSelectedChange={setSelected}
          />
        </Col>
        <div style={{ width: 240 }}>
          <button type="button" data-testid="outside" style={{ marginBottom: 8 }}>
            outside
          </button>
          <div data-testid="opened" style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }}>
            opened:{opened}
          </div>
          <div data-testid="log" style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }}>
            {log.join(' ')}
          </div>
        </div>
      </Section>
    </div>
  )
}
