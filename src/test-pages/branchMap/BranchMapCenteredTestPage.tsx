import { useEffect, useMemo, useState } from 'react'
import { BranchMap, type BranchMapCenteredItem } from '../../components/BranchMap'
import { foldCenteredHistory, withoutDroppedWork, layoutCenteredBranchMap, routeCenteredBranchMap } from '../../utils/branchMap'
import { houseOrganizingSnapshot } from '../fixtures/houseOrganizingSnapshot'
import { branchMapCenteredDenseSample, branchMapCenteredSample, branchMapCenteredSubSample } from '../fixtures/branchMapCenteredSample'
import { houseToCenteredBranchMap } from './houseCenteredAdapter'
import './BranchMapCenteredTestPage.css'

// The centered branch map on Heimdall's own project (fixtures/branchMapCenteredSample.ts), in a page
// that scrolls: the map fits the page width and takes its content height.
//   ?example=branch-map-centered&fold=0|1&dropped=0|1&select=<id>&dark=1&autoheight=0|1&data=subs|dense|house&width=tasks&layoutwidth=<px>
const params = new URLSearchParams(window.location.search)

const nameOf = (item: BranchMapCenteredItem) => (item.kind === 'lane' ? item.lane.line.label : (item.node.station?.label ?? item.node.text))

export default function BranchMapCenteredTestPage() {
  const [folded, setFolded] = useState(params.get('fold') !== '0')
  const [showDropped, setShowDropped] = useState(params.get('dropped') !== '0')
  const [selected, setSelected] = useState<string | null>(params.get('select'))
  const dark = params.get('dark') === '1'
  const autoHeight = params.get('autoheight') !== '0'

  useEffect(() => {
    document.body.classList.toggle('dark-canvas', dark)
    return () => document.body.classList.remove('dark-canvas')
  }, [dark])

  // data: the sample (default); subs: with a sub-workstream; dense: one busy period; house: the House
  // snapshot's Heimdall project, through the adapter.
  const source = params.get('data')
  const data = useMemo(() => {
    const picked =
      source === 'subs' ? branchMapCenteredSubSample
      : source === 'dense' ? branchMapCenteredDenseSample
      : source === 'house' ? houseToCenteredBranchMap(houseOrganizingSnapshot, { project: 'heimdall' })
      : branchMapCenteredSample
    return { ...picked, fold: undefined }
  }, [source])

  // layoutwidth: the layout's own width in px (default 1440). A narrow one crowds the columns, each a fraction of a side.
  const layoutWidth = Number(params.get('layoutwidth')) || undefined
  const layoutOptions = useMemo(() => (layoutWidth ? { width: layoutWidth } : undefined), [layoutWidth])

  // Line widths by tasks carried, and the legend the page draws from the scene's scale.
  const weighted = params.get('width') === 'tasks'
  const legend = useMemo(() => {
    if (!weighted) return undefined
    const visible = showDropped ? data : withoutDroppedWork(data)
    const shown = folded ? foldCenteredHistory(visible) : visible
    return routeCenteredBranchMap(layoutCenteredBranchMap(shown), { width: 'tasks' }).weights
  }, [weighted, folded, showDropped, data])

  return (
    <div className={`bmcen${autoHeight ? '' : ' bmcen--fill'}`}>
      <header className="bmcen__head">
        <h1 className="bmcen__title">{source === 'dense' ? 'Dense period' : 'Heimdall'}</h1>
        <div className="bmcen__status">
          <span data-testid="branch-map-centered-selection">{selected ? `selected ${selected}` : 'selected none'}</span>
          <span data-testid="branch-map-centered-dropped">{showDropped ? 'dropped shown' : 'dropped hidden'}</span>
          <span data-testid="branch-map-centered-fold">{folded ? 'history folded' : 'history shown'}</span>
          {legend && (
            <span className="bmcen__legend" data-testid="branch-map-centered-legend">
              <svg width="56" height={legend.maxWidth + 2} aria-hidden="true">
                <path d={`M2,${legend.maxWidth / 2 + 1} H54`} stroke="currentColor" strokeWidth={legend.minWidth} />
                <path d={`M30,${legend.maxWidth / 2 + 1} H54`} stroke="currentColor" strokeWidth={legend.maxWidth} />
              </svg>
              Width = tasks carried, {legend.minWeight} to {legend.maxWeight}
            </span>
          )}
        </div>
      </header>
      <BranchMap
        layout="centered"
        className="bmcen__map"
        data-testid="branch-map-centered"
        data={data}
        layoutOptions={layoutOptions}
        width={weighted ? 'tasks' : 'off'}
        autoHeight={autoHeight}
        foldHistory={folded}
        onFoldHistoryChange={setFolded}
        showDropped={showDropped}
        onShowDroppedChange={setShowDropped}
        selectedId={selected}
        onSelect={(id: string | null) => setSelected(id)}
        renderTooltip={(item) => (
          <div className="bmcen__tip">
            <strong>{nameOf(item)}</strong>
          </div>
        )}
      />
    </div>
  )
}
