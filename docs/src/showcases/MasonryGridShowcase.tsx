import { MasonryGrid, placeMasonry } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, PropsTable, PropRow } from '../components/ShowcaseSection'

interface Tile {
  id: number
  /** width / height, as an image record's width and height would give it */
  ratio: number
  hue: 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose'
}

const HUES: Tile['hue'][] = ['cyan', 'emerald', 'amber', 'violet', 'rose']
const RATIOS = [0.75, 1.5, 1, 0.6, 1.78, 1, 0.8, 1.33, 0.67, 1.5, 1, 0.75]
const TILES: Tile[] = RATIOS.map((ratio, i) => ({ id: i + 1, ratio, hue: HUES[i % HUES.length]! }))

function TileBox({ tile, caption }: { tile: Tile; caption?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
      <div
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          padding: '8px 10px',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          background: `rgb(var(--semantic-${tile.hue}-bg))`,
          border: `1px solid rgb(var(--semantic-${tile.hue}-border))`,
          borderRadius: 'var(--radius-md)',
          color: `rgb(var(--semantic-${tile.hue}-fg))`,
        }}
      >
        <span>{String(tile.id).padStart(2, '0')}</span>
        <span>{tile.ratio}</span>
      </div>
      {caption && (
        <div style={{ height: 36, paddingTop: 6, fontSize: 12, lineHeight: '15px', color: 'rgb(var(--canvas-fg-2))' }}>{caption}</div>
      )}
    </div>
  )
}

const code = {
  background: 'rgb(var(--canvas-surface))',
  padding: '16px',
  borderRadius: 'var(--radius-md)',
  fontSize: 12,
  color: 'rgb(var(--canvas-fg-1))',
  fontFamily: 'var(--font-mono)',
  whiteSpace: 'pre' as const,
  overflowX: 'auto' as const,
  margin: 0,
}

export function MasonryGridShowcase() {
  return (
    <div>
      <PageHeader
        name="MasonryGrid"
        description="Columns of tiles at their own aspect ratio. Items keep their order and each goes in the shortest column, so the grid reads across and the first items are the top row. The list is flat, in item order, so Tab follows the reading order."
      />

      <ShowcaseSection
        label="Default columns"
        description="2 columns below 768px of the grid's own width, 3 from 768px, 4 from 1100px, 5 from 1400px, with a 12px gap. Resize the window: the columns follow the grid's width, not the viewport's. Each tile shows its number and its width / height."
      >
        <MasonryGrid
          aria-label="Tiles, in reading order"
          items={TILES}
          getKey={(t) => t.id}
          getAspectRatio={(t) => t.ratio}
          renderItem={(t) => <TileBox tile={t} />}
        />
      </ShowcaseSection>

      <ShowcaseSection
        label="Fixed columns, caption under each tile"
        description="columns={3}, gap={16}, extraHeight={36}: each tile is the image's shape plus a 36px caption."
      >
        <MasonryGrid
          aria-label="Captioned tiles"
          items={TILES.slice(0, 7)}
          columns={3}
          gap={16}
          extraHeight={36}
          getKey={(t) => t.id}
          getAspectRatio={(t) => t.ratio}
          renderItem={(t) => <TileBox tile={t} caption={`Tile ${t.id}, found by words`} />}
        />
      </ShowcaseSection>

      <ShowcaseSection label="Usage">
        <pre style={code}>{`<MasonryGrid
  aria-label="Results"
  items={assets}
  getKey={(a) => a.id}
  getAspectRatio={(a) => (a.width && a.height ? a.width / a.height : undefined)}
  renderItem={(a) => <ImageTile asset={a} />}   // fills its slot: width and height 100%
  columns={{ 0: 2, 768: 3, 1100: 4, 1400: 5 }}
  gap={12}
/>`}</pre>
      </ShowcaseSection>

      <ShowcaseSection
        label="Measured on the client"
        description="The grid reads its own width in the browser, so a server render does not know it. Until the first measure the tiles are placed in CSS at the smallest breakpoint's column count (2 for the default map), each at its own height, so the page does not start at zero; a server-rendered page paints that, and the first client layout replaces it on hydration; a client-only page is measured before it paints. The first paint is close to the measured layout, and identical only with a numeric columns, no gap and no extraHeight. Near a breakpoint the count has a 24px margin: a classic scrollbar showing or hiding changes the grid's width by about 15px, and without the margin a column change that shows the scrollbar would change the count back. scrollbar-gutter: stable on the scrolling element keeps the width steady as well, and is worth setting; the grid does not depend on it."
      >
        <pre style={code}>{`// server render: tiles at 2 columns (the count at width 0), then on the client:
<MasonryGrid columns={{ 0: 2, 768: 3, 1100: 4 }} ... />   // measured 2, 3 or 4`}</pre>
      </ShowcaseSection>

      <ShowcaseSection
        label="placeMasonry"
        description="The placement is a pure function, exported so an app can walk the grid (arrow keys by column, say) without measuring the DOM. It does not apply the 24px margin at breakpoints: for the count the grid shows, read each tile's data-column. Here, five squares in two columns of 100px:"
      >
        <pre style={code}>{JSON.stringify(
          placeMasonry({ ratios: [1, 1, 1, 1, 1], columns: 2, width: 212, gap: 12 }).columnItems
        )}{'  // item indices in each column, top to bottom'}</pre>
      </ShowcaseSection>

      <ShowcaseSection label="MasonryGrid Props">
        <PropsTable>
          <PropRow name="items" type="readonly T[]" description="The tiles' data, in reading order" required />
          <PropRow name="getKey" type="(item: T, index: number) => Key" description="A stable key per item" required />
          <PropRow name="renderItem" type="(item: T, index: number) => ReactNode" description="The tile for an item. It fills its slot (width and height 100%); the grid sizes the slot" required />
          <PropRow name="getAspectRatio" type="(item: T) => number | null | undefined" description="The item's width / height. Placement uses it before any image loads, so tiles do not move" />
          <PropRow name="defaultAspectRatio" type="number" def="4 / 3" description="Ratio for an item getAspectRatio gives nothing (or a non-positive number) for" />
          <PropRow name="columns" type="number | Record<number, number>" def="{ 0: 2, 768: 3, 1100: 4, 1400: 5 }" description="A count, or a map of min-width (px) to count, matched against the grid's own width. The count follows the width once it is more than 24px past a breakpoint" />
          <PropRow name="gap" type="number" def="12" description="Px between tiles, across and down" />
          <PropRow name="extraHeight" type="number" def="0" description="Px added under each tile's image-shaped box, for a caption of fixed height" />
          <PropRow name="...rest" type="HTMLAttributes<HTMLUListElement>" description="aria-label, className, id and so on go to the <ul>" />
        </PropsTable>
      </ShowcaseSection>

      <ShowcaseSection label="Behaviours">
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.7, color: 'rgb(var(--canvas-fg-2))' }}>
          <li>Each item goes in the shortest column; a tie goes to the leftmost. An item is never moved for a later one.</li>
          <li>The markup is a flat &lt;ul role="list"&gt; of &lt;li&gt; in item order, positioned absolutely, so reading order and Tab order are item order. No focus is trapped.</li>
          <li>Before the grid has a width (server render, a hidden grid) the tiles stack in one column.</li>
          <li>The tile's height is the column width divided by its ratio, plus extraHeight. A tile taller than its slot is not clipped; give the tile its own overflow rule.</li>
          <li>The tiles are positioned from the list's own box: the &lt;ul&gt; takes no padding or border. Pad a wrapper.</li>
        </ul>
      </ShowcaseSection>
    </div>
  )
}
