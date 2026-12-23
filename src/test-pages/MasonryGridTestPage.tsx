import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MasonryGrid } from '../components/MasonryGrid'

// MasonryGrid fixtures (#614, #811). Tiles are plain boxes shaped by width / height, so the screenshots do not
// depend on a network image, and each shows its own number and ratio so the reading order is visible.

interface Tile {
  id: number
  /** width / height */
  ratio: number
  hue: 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose'
}

const HUES: Tile['hue'][] = ['cyan', 'emerald', 'amber', 'violet', 'rose']
// Tall, wide and square tiles mixed, so the shortest column changes often.
const RATIOS = [0.75, 1.5, 1, 0.6, 1.78, 1, 0.8, 1.33, 0.67, 1.5, 1, 0.75, 1.2, 0.56, 1.78, 1, 0.9, 1.33]

const TILES: Tile[] = RATIOS.map((ratio, i) => ({ id: i + 1, ratio, hue: HUES[i % HUES.length]! }))
const CAPTIONED = TILES.slice(0, 8)

const CAPTION_HEIGHT = 36

const css = `
.mg-tile {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
  color: rgb(var(--canvas-fg-1));
  background: transparent;
  border: 0;
  border-radius: var(--radius-md);
}
.mg-tile:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}
.mg-tile__image {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 11px;
  border: 1px solid;
  border-radius: var(--radius-md);
}
.mg-tile__caption {
  flex: none;
  height: ${CAPTION_HEIGHT}px;
  padding-top: 6px;
  font-size: 12px;
  line-height: 15px;
  color: rgb(var(--canvas-fg-2));
  overflow: hidden;
}
`

function hueStyle(hue: Tile['hue']) {
  return {
    background: `rgb(var(--semantic-${hue}-bg))`,
    borderColor: `rgb(var(--semantic-${hue}-border))`,
    color: `rgb(var(--semantic-${hue}-fg))`,
  }
}

function TileView({ tile, caption = false }: { tile: Tile; caption?: boolean }) {
  return (
    <button type="button" className="mg-tile" data-tile={tile.id}>
      <span className="mg-tile__image" style={hueStyle(tile.hue)}>
        <span>{String(tile.id).padStart(2, '0')}</span>
        <span>{tile.ratio}</span>
      </span>
      {caption && <span className="mg-tile__caption">Tile {tile.id}, found by words</span>}
    </button>
  )
}

// What a server render sends: static markup, never hydrated, so the grid stays in the layout it has before
// its first measure (#811). Rendered when this page is, not when the module loads: every test page is
// imported by the app, and a browser warns that a layout effect does nothing on the server (the grid takes
// the layout effect branch because `window` exists here; a real server has none), which would fail the
// no-console-errors checks of every other spec.
function unmeasuredHtml(): string {
  const error = console.error
  console.error = () => {}
  try {
    return renderToStaticMarkup(
      <MasonryGrid
        aria-label="Tiles before the first measure"
        items={TILES.slice(0, 8)}
        getKey={(t) => t.id}
        getAspectRatio={(t) => t.ratio}
        renderItem={(t) => <TileView tile={t} />}
      />
    )
  } finally {
    console.error = error
  }
}

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: '10px',
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: '14px',
}

export default function MasonryGridTestPage() {
  const [unmeasured] = useState(unmeasuredHtml)
  return (
    <div style={{ padding: '22px 24px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <style>{css}</style>

      <section id="masonry-default" style={{ marginBottom: '32px' }}>
        <div style={eyebrow}>MasonryGrid · default columns</div>
        <MasonryGrid
          aria-label="Tiles, in reading order"
          items={TILES}
          getKey={(t) => t.id}
          getAspectRatio={(t) => t.ratio}
          renderItem={(t) => <TileView tile={t} />}
        />
      </section>

      <section id="masonry-captioned" style={{ marginBottom: '32px' }}>
        <div style={eyebrow}>MasonryGrid · caption under each tile (extraHeight), gap 16</div>
        <MasonryGrid
          aria-label="Captioned tiles"
          items={CAPTIONED}
          gap={16}
          extraHeight={CAPTION_HEIGHT}
          getKey={(t) => t.id}
          getAspectRatio={(t) => t.ratio}
          renderItem={(t) => <TileView tile={t} caption />}
        />
      </section>

      <section id="masonry-unmeasured" style={{ marginBottom: '32px' }}>
        <div style={eyebrow}>MasonryGrid · server markup, before the first measure</div>
        <div dangerouslySetInnerHTML={{ __html: unmeasured }} />
      </section>
    </div>
  )
}
