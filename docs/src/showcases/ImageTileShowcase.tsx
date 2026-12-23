import { useState } from 'react'
import { ImageTile, RowMenu, type ImageTileAction } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, PropsTable, PropRow } from '../components/ShowcaseSection'

const HUES = [
  ['#fbbf24', '#b45309'],
  ['#22d3ee', '#0e7490'],
  ['#34d399', '#047857'],
  ['#a78bfa', '#5b21b6'],
  ['#fb7185', '#9f1239'],
]

// Inline SVG art, so the page needs no network.
function art(i: number, w: number, h: number): string {
  const [a, b] = HUES[i % HUES.length]
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.3}" cy="${h * 0.38}" r="${Math.min(w, h) * 0.14}" fill="#fff" fill-opacity="0.85"/><path d="M0 ${h} L${w * 0.38} ${h * 0.55} L${w * 0.62} ${h * 0.78} L${w * 0.8} ${h * 0.6} L${w} ${h * 0.82} L${w} ${h} Z" fill="#000" fill-opacity="0.35"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(body)}`
}

const row = { display: 'flex', flexWrap: 'wrap' as const, gap: 16, alignItems: 'flex-start' }
const mono = { fontFamily: 'var(--font-mono)', fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }

export function ImageTileShowcase() {
  const [log, setLog] = useState<string[]>([])
  const [opened, setOpened] = useState(0)
  const [selected, setSelected] = useState(false)
  const note = (s: string) => setLog((l) => [...l.slice(-5), s])

  const actions: ImageTileAction[] = [
    { id: 'generate', label: 'Generate from this', icon: 'sparkles', shortcut: 'g', onSelect: () => note('generate') },
    { id: 'view', label: 'View full size', icon: 'eye', shortcut: 'v', onSelect: () => note('view') },
    { id: 'similar', label: 'Find similar', icon: 'search', shortcut: 's', onSelect: () => note('similar') },
  ]

  return (
    <div>
      <PageHeader
        name="ImageTile"
        description="An image at its own ratio in a bordered figure, with an action bar on hover, focus or selection, a caption, a status tag and a busy bar. Stands alone in any container: it fills the width it is given."
      />

      <ShowcaseSection label="At rest: three ratios">
        <div style={row}>
          <div style={{ width: 220 }}>
            <ImageTile src={art(0, 640, 480)} width={640} height={480} alt="Harbour at dusk" caption="harbour.example" actions={actions} />
          </div>
          <div style={{ width: 170 }}>
            <ImageTile src={art(1, 480, 640)} width={480} height={640} alt="Tall pines" caption="tall-pines.example" actions={actions} />
          </div>
          <div style={{ width: 260 }}>
            <ImageTile src={art(2, 1280, 720)} width={1280} height={720} alt="Wide shore" actions={actions} />
          </div>
        </div>
      </ShowcaseSection>

      <ShowcaseSection label="Hover or focus for the bar; shortcuts g, v and s; a click opens">
        <div style={row}>
          <div style={{ width: 300 }}>
            <ImageTile
              src={art(3, 640, 480)}
              width={640}
              height={480}
              alt="Interactive tile"
              caption="example.com"
              actions={actions}
              onOpen={() => setOpened((n) => n + 1)}
              extra={<RowMenu triggerIcon="moreHorizontal" triggerLabel="More" actions={[{ id: 'remove', label: 'Remove', icon: 'trash' }]} onAction={(id) => note(id)} />}
            />
          </div>
          <div style={{ ...mono, width: 240 }}>
            <div>opened: {opened}</div>
            <div>ran: {log.join(' ') || 'nothing yet'}</div>
            <p style={{ fontFamily: 'var(--font-sans)', color: 'rgb(var(--canvas-fg-3))' }}>
              Tab to the tile, then Tab into the bar and use the arrow keys. A shortcut works only while focus is in the tile. With no hover (a phone) the first tap selects the tile and shows the bar.
            </p>
          </div>
        </div>
      </ShowcaseSection>

      <ShowcaseSection label="Compact bar, and a kept bar">
        <div style={row}>
          <div style={{ width: 180 }}>
            <ImageTile src={art(4, 640, 480)} width={640} height={480} alt="Compact" compact keepBar actions={actions} />
          </div>
          <div style={{ width: 240 }}>
            <ImageTile
              src={art(0, 640, 480)}
              width={640}
              height={480}
              alt="Refused"
              keepBar
              tag={{ label: 'not saved', variant: 'rose', icon: 'alert' }}
              caption="example.com"
              actions={[
                { id: 'retry', label: 'Try again', icon: 'reload', onSelect: () => note('retry') },
                { id: 'source', label: 'Open source', icon: 'link', onSelect: () => note('source') },
              ]}
            />
          </div>
        </div>
      </ShowcaseSection>

      <ShowcaseSection label="Tag, busy and broken">
        <div style={row}>
          <div style={{ width: 220 }}>
            <ImageTile src={art(1, 640, 480)} width={640} height={480} alt="On board" caption="example.com" tag={{ label: 'on board', variant: 'emerald', icon: 'check' }} actions={actions} />
          </div>
          <div style={{ width: 220 }}>
            <ImageTile src={art(2, 640, 480)} width={640} height={480} alt="Saving" busy busyLabel="Saving" tag={{ label: 'saving…', variant: 'cyan' }} caption="example.com" actions={actions} />
          </div>
          <div style={{ width: 220 }}>
            <ImageTile src="data:image/png;base64,AAAA" width={640} height={480} alt="Broken" caption="gone.example" actions={actions} />
          </div>
        </div>
      </ShowcaseSection>

      <ShowcaseSection label="Controlled selection">
        <div style={row}>
          <div style={{ width: 220 }}>
            <ImageTile src={art(3, 640, 480)} width={640} height={480} alt="Selectable" caption={selected ? 'selected' : 'not selected'} actions={actions} selected={selected} onSelectedChange={setSelected} />
          </div>
          <div style={{ ...mono, width: 240 }}>selected: {String(selected)}</div>
        </div>
      </ShowcaseSection>

      <ShowcaseSection label="Features">
        <ul style={{ fontSize: '13px', lineHeight: '1.8', color: 'rgb(var(--canvas-fg-1))' }}>
          <li>
            <strong>Own ratio:</strong> <code>width</code> and <code>height</code> set <code>aspect-ratio</code> before the image loads; without them the tile takes the image's ratio once it loads
          </li>
          <li>
            <strong>Toolbar:</strong> the bar is a WAI-ARIA <code>toolbar</code> of Buttons with one tab stop; Left, Right, Home and End move along it. It is drawn on the shell tokens, so it is dark on both canvases
          </li>
          <li>
            <strong>Shortcuts:</strong> single keys run an action while the tile, or a control inside it, has focus; declared with <code>aria-keyshortcuts</code>
          </li>
          <li>
            <strong>No hover:</strong> under <code>(hover: none)</code> the first tap selects the tile and shows its bar
          </li>
          <li>
            <strong>States:</strong> status tag (a Chip), busy bar (3px ProgressBar), fallback block for a broken image
          </li>
        </ul>
      </ShowcaseSection>

      <ShowcaseSection label="ImageTile Props">
        <PropsTable>
          <PropRow name="src" type="string" description="Image URL" required />
          <PropRow name="alt" type="string" description="Names the tile (aria-label on the figure); the image has an empty alt" required />
          <PropRow name="actions" type="ImageTileAction[]" description="Toolbar buttons: { id, label, icon?, disabled?, onSelect, shortcut? }. The first is a labelled accent button, the rest secondary icon buttons" required />
          <PropRow name="width / height" type="number | null" description="Image size in px; together they set aspect-ratio before load" />
          <PropRow name="srcSet / sizes" type="string" description="Sized copies for the image" />
          <PropRow name="caption" type="ReactNode" description="The figure's figcaption, under the image" />
          <PropRow name="tag" type="{ label, variant?, icon? }" description="Status tag (a dotless Chip) in the top-left corner" />
          <PropRow name="badge" type="ReactNode" description="A mark in the top-right corner that always shows (an anchor's star)" />
          <PropRow name="corner" type="ReactNode" description="A control in the top-right corner shown with the bar, over the badge; after the toolbar in tab order" />
          <PropRow name="busy / busyLabel" type="boolean / string" def="false / 'Working'" description="A 3px cyan indeterminate bar along the top, named by busyLabel; the figure is aria-busy" />
          <PropRow name="extra" type="ReactNode" description="Drawn in the toolbar after the actions (a More menu); its buttons join the arrow-key roving" />
          <PropRow name="compact" type="boolean" def="false" description="Every action as an icon button, the first still accent" />
          <PropRow name="keepBar" type="boolean" def="false" description="Shows the bar without hover, focus or selection" />
          <PropRow name="selected / defaultSelected / onSelectedChange" type="boolean" def="defaultSelected: false" description="Selection; the first touch tap (or press where hover is not available) selects, and focus leaving the tile clears a selection made that way. A host may set it to mark a tile" />
          <PropRow name="onOpen" type="() => void" description="A click on the image where a mouse hovers" />
          <PropRow name="onImageError" type="() => void" description="The image failed to load (the fallback block shows as well)" />
          <PropRow name="...figureProps" type="HTMLAttributes<HTMLElement>" description="Remaining props spread onto the figure; the ref is the figure" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
