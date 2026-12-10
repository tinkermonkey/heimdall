import { useEffect, useMemo, useState } from 'react'
import { BranchMap, type BranchMapCenteredItem } from '../../components/BranchMap'
import { branchMapCenteredSample } from '../fixtures/branchMapCenteredSample'
import './BranchMapCenteredTestPage.css'

// The centered branch map on Heimdall's own project (fixtures/branchMapCenteredSample.ts), in a page
// that scrolls: the map fits the page width and takes its content height.
//   ?example=branch-map-centered&fold=0|1&select=<id>&dark=1&autoheight=0|1
const params = new URLSearchParams(window.location.search)

const nameOf = (item: BranchMapCenteredItem) => (item.kind === 'lane' ? item.lane.line.label : (item.node.station?.label ?? item.node.text))

export default function BranchMapCenteredTestPage() {
  const [folded, setFolded] = useState(params.get('fold') !== '0')
  const [selected, setSelected] = useState<string | null>(params.get('select'))
  const dark = params.get('dark') === '1'
  const autoHeight = params.get('autoheight') !== '0'

  useEffect(() => {
    document.body.classList.toggle('dark-canvas', dark)
    return () => document.body.classList.remove('dark-canvas')
  }, [dark])

  const data = useMemo(() => ({ ...branchMapCenteredSample, fold: undefined }), [])

  return (
    <div className={`bmcen${autoHeight ? '' : ' bmcen--fill'}`}>
      <header className="bmcen__head">
        <h1 className="bmcen__title">Heimdall</h1>
        <div className="bmcen__status">
          <span data-testid="branch-map-centered-selection">{selected ? `selected ${selected}` : 'selected none'}</span>
          <span data-testid="branch-map-centered-fold">{folded ? 'history folded' : 'history shown'}</span>
        </div>
      </header>
      <BranchMap
        layout="centered"
        className="bmcen__map"
        data-testid="branch-map-centered"
        data={data}
        autoHeight={autoHeight}
        foldHistory={folded}
        onFoldHistoryChange={setFolded}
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
