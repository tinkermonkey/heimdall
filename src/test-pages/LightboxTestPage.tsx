import { useState } from 'react'
import { Button } from '../components/Button'
import { Lightbox } from '../components/Lightbox'
import { RowMenu } from '../components/RowMenu'

// Lightbox (#676). The images are inline SVG data URIs, so screenshots are the same on every run.
const HUES = [
  ['#fbbf24', '#b45309'],
  ['#22d3ee', '#0e7490'],
  ['#34d399', '#047857'],
  ['#a78bfa', '#5b21b6'],
  ['#fb7185', '#9f1239'],
  ['#94a3b8', '#334155'],
]

function svg(i: number, w = 1200, h = 800): string {
  const [a, b] = HUES[i % HUES.length]
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.3}" cy="${h * 0.38}" r="${h * 0.14}" fill="#fff" fill-opacity="0.85"/><path d="M0 ${h} L${w * 0.38} ${h * 0.55} L${w * 0.62} ${h * 0.78} L${w * 0.8} ${h * 0.6} L${w} ${h * 0.82} L${w} ${h} Z" fill="#000" fill-opacity="0.35"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(body)}`
}

const IMAGES = HUES.map((_, i) => ({ key: `img-${i}`, src: svg(i), thumb: svg(i, 96, 96), alt: `Sample image ${i + 1}` }))

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: 10.5,
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
}

export default function LightboxTestPage() {
  const [open, setOpen] = useState(() => !new URLSearchParams(window.location.search).has('closed'))
  const [index, setIndex] = useState(1)
  const [log, setLog] = useState<string[]>([])
  const params = new URLSearchParams(window.location.search)
  const pending = params.has('pending') ? { at: IMAGES.length, label: 'Generating image' } : null
  const image = IMAGES[index]

  return (
    <div style={{ padding: 24 }}>
      <Button data-testid="open-viewer" variant="secondary" onClick={() => setOpen(true)}>
        Open viewer
      </Button>
      <p data-testid="viewer-state">{open ? `open at ${index}` : 'closed'}</p>
      <p data-testid="viewer-log">{log.join(', ')}</p>

      <Lightbox
        open={open}
        onClose={() => setOpen(false)}
        label="Image viewer"
        index={index}
        count={IMAGES.length}
        onIndexChange={setIndex}
        counter={`${index + 1} / ${IMAGES.length} · All`}
        stage={<img data-testid="stage-image" src={image.src} alt={image.alt} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block', borderRadius: 4 }} />}
        thumbs={IMAGES.map((m) => ({ key: m.key, src: m.thumb, alt: m.alt }))}
        pending={pending}
        shortcuts={{ g: () => setLog((l) => [...l, 'g']) }}
        details={
          <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={eyebrow}>Image</div>
            <div style={{ fontSize: 15.5, fontWeight: 600, color: 'rgb(var(--canvas-fg-1))' }}>{image.alt}</div>
            <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>A gradient with a sun and a ridge. The viewer takes the image, the filmstrip and this column from the app.</div>
            <div style={eyebrow}>Caption</div>
            <input
              data-testid="caption"
              aria-label="Caption"
              defaultValue="Ridge at dusk"
              style={{ height: 32, padding: '0 10px', border: '1px solid rgb(var(--canvas-border))', borderRadius: 6, background: 'rgb(var(--canvas-card))', color: 'rgb(var(--canvas-fg-1))' }}
            />
            <div>
              <RowMenu
                actions={[{ id: 'download', label: 'Download', icon: 'download' }, { type: 'separator' }, { id: 'delete', label: 'Delete', icon: 'trash', danger: true }]}
                onAction={(id) => setLog((l) => [...l, id])}
                triggerLabel="Image actions"
                data-testid="image-menu"
              />
            </div>
          </div>
        }
      />
    </div>
  )
}
