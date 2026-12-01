import { useEffect, useMemo, useState } from 'react'
import { BranchMap } from '../../components/BranchMap'
import { BRANCH_MAP_CASES, branchMapWideGroups, type BranchMapCaseName } from '../fixtures/branchMapCases'
import './BranchMapCasesPage.css'

// BranchMap on one small fixture that reproduces a defect (fixtures/branchMapCases.ts):
//   ?example=branch-map-cases&case=narrow-groups|gate-link|wide-groups&dark=1&view=fit&locked=1&toolbar=0&autoheight=1
// autoheight=1 sits the map in a scrolling page, between a block of text above and below.
// wide-groups with view=fit has a button that drops the last group, for the refit on a changed set.
const params = new URLSearchParams(window.location.search)
const asked = params.get('case') as BranchMapCaseName | null
const caseName: BranchMapCaseName = asked && asked in BRANCH_MAP_CASES ? asked : 'narrow-groups'

const autoHeight = params.get('autoheight') === '1'

export default function BranchMapCasesPage() {
  const dark = params.get('dark') === '1'
  useEffect(() => {
    document.body.classList.toggle('dark-canvas', dark)
    return () => document.body.classList.remove('dark-canvas')
  }, [dark])
  const [groupCount, setGroupCount] = useState(6)
  const data = useMemo(() => (caseName === 'wide-groups' ? branchMapWideGroups(groupCount) : BRANCH_MAP_CASES[caseName]), [groupCount])
  return (
    <div className={`bmcase${autoHeight ? ' bmcase--page' : ''}`}>
      {autoHeight && <div className="bmcase__filler" data-testid="before">Page content above the map.</div>}
      {caseName === 'wide-groups' && (
        <button type="button" className="bmcase__btn" onClick={() => setGroupCount((n) => n - 1)}>
          Drop last group
        </button>
      )}
      <BranchMap
        className="bmcase__map"
        data-testid="branch-map"
        data={data}
        startLabel="NOW"
        initialView={params.get('view') === 'fit' ? 'fit' : 'top'}
        autoHeight={autoHeight}
        defaultLocked={params.has('locked') ? params.get('locked') === '1' : undefined}
        showToolbar={params.get('toolbar') !== '0'}
      />
      {autoHeight && <div className="bmcase__filler" data-testid="after">Page content below the map.</div>}
    </div>
  )
}
