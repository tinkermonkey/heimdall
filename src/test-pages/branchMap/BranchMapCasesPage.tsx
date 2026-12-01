import { useEffect, useMemo } from 'react'
import { BranchMap } from '../../components/BranchMap'
import { BRANCH_MAP_CASES, type BranchMapCaseName } from '../fixtures/branchMapCases'
import './BranchMapCasesPage.css'

// BranchMap on one small fixture that reproduces a defect (fixtures/branchMapCases.ts):
//   ?example=branch-map-cases&case=narrow-groups|gate-link&dark=1
const params = new URLSearchParams(window.location.search)
const asked = params.get('case') as BranchMapCaseName | null
const caseName: BranchMapCaseName = asked && asked in BRANCH_MAP_CASES ? asked : 'narrow-groups'

export default function BranchMapCasesPage() {
  const dark = params.get('dark') === '1'
  useEffect(() => {
    document.body.classList.toggle('dark-canvas', dark)
    return () => document.body.classList.remove('dark-canvas')
  }, [dark])
  const data = useMemo(() => BRANCH_MAP_CASES[caseName], [])
  return (
    <div className="bmcase">
      <BranchMap className="bmcase__map" data-testid="branch-map" data={data} startLabel="NOW" />
    </div>
  )
}
