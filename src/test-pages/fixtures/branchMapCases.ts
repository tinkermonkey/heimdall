/**
 * Small branch maps that reproduce one defect each, for the unit tests and the visual tests
 * (BranchMapCasesPage). Each is the least data that shows the fault.
 */
import type { BranchMapData } from '../../utils/branchMap'

/**
 * #447: two narrow groups side by side. Each group's stations and lines are narrower than its
 * meta line (`2 LINES · 1 STOP · 1 DECISION · 1 BLOCKED`), so the left group's meta ran under
 * the right group's.
 */
export const branchMapNarrowGroups: BranchMapData = {
  groups: [
    { id: 'ops', label: 'Ops' },
    { id: 'web', label: 'Web' },
  ],
  stations: [
    { id: 'ops-1', group: 'ops', label: 'Cutover', kind: 'stop', status: 'planned' },
    { id: 'ops-2', group: 'ops', label: 'Go?', kind: 'decision', status: 'planned', blocked: true, after: ['ops-1'] },
    { id: 'web-1', group: 'web', label: 'Launch', kind: 'stop', status: 'planned', blocked: true },
  ],
  lines: [
    { id: 'ops-l1', group: 'ops', label: 'Prep', from: null, to: 'ops-1', status: 'active' },
    { id: 'ops-l2', group: 'ops', label: 'Rehearse', from: null, to: 'ops-2', status: 'active' },
    { id: 'web-l1', group: 'web', label: 'Build', from: null, to: 'web-1', status: 'active' },
    { id: 'web-l2', group: 'web', label: 'Copy', from: null, to: 'web-1', status: 'active' },
  ],
}

/**
 * #446: a gate in one group waited on by a milestone in the next, with the first group's other
 * stations (and their labels) between them. The link has to leave the gate and cross the
 * column without running through a station label.
 */
export const branchMapGateLink: BranchMapData = {
  groups: [
    { id: 'plat', label: 'Platform' },
    { id: 'app', label: 'Application' },
  ],
  stations: [
    { id: 'plat-gate', group: 'plat', label: 'Schema frozen gate', kind: 'decision', status: 'planned' },
    { id: 'plat-1', group: 'plat', label: 'Migrations tested on a copy of production', kind: 'stop', status: 'planned', after: ['plat-gate'] },
    { id: 'plat-2', group: 'plat', label: 'Rollback rehearsed', kind: 'stop', status: 'planned', after: ['plat-1'] },
    { id: 'plat-3', group: 'plat', label: 'Platform release', kind: 'stop', status: 'planned', after: ['plat-2'] },
    { id: 'app-1', group: 'app', label: 'Client uses the new schema', kind: 'stop', status: 'planned', after: ['plat-gate'] },
    { id: 'app-2', group: 'app', label: 'Client release', kind: 'stop', status: 'planned', after: ['app-1'] },
  ],
  lines: [
    { id: 'plat-l1', group: 'plat', label: 'Freeze the schema', from: null, to: 'plat-gate', status: 'active' },
    { id: 'plat-l2', group: 'plat', label: 'Ship it', from: 'plat-gate', to: 'plat-3', status: 'active' },
    { id: 'app-l1', group: 'app', label: 'Port the client', from: null, to: 'app-1', status: 'active' },
  ],
  links: [{ id: 'gate-for-client', kind: 'dependency', from: 'plat-gate', to: 'app-1' }],
}

export const BRANCH_MAP_CASES = { 'narrow-groups': branchMapNarrowGroups, 'gate-link': branchMapGateLink } as const
export type BranchMapCaseName = keyof typeof BRANCH_MAP_CASES
