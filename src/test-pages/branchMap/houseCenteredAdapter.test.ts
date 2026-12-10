import { describe, expect, it } from 'vitest'
import { chooseCenteredFold, layoutCenteredBranchMap } from '../../utils/branchMap'
import { houseOrganizingSnapshot as SNAPSHOT } from '../fixtures/houseOrganizingSnapshot'
import type { HouseGate, HouseMilestone, HouseOrganizingSnapshot, HouseWorkstream } from '../fixtures/houseOrganizingTypes'
import { houseToCenteredBranchMap } from './houseCenteredAdapter'

const ms = (ref: string, status: HouseMilestone['status'], extra: Partial<HouseMilestone> = {}): HouseMilestone => ({
  ref, name: `M ${ref}`, project: 'p', status, criteria: [0, 0], dependsOn: [], ...extra,
})
const gate = (ref: string, status: HouseGate['status'], extra: Partial<HouseGate> = {}): HouseGate => ({
  ref, name: `G ${ref}`, project: 'p', status, question: '?', criteria: [0, 0], opens: [], dependsOn: [], ...extra,
})
const ws = (ref: string, extra: Partial<HouseWorkstream> = {}): HouseWorkstream => ({
  ref, name: `W ${ref}`, project: 'p', status: 'active', mode: 'delivery', leadsTo: null, openedBy: [], dependsOn: [],
  tasks: { open: 0, done: 0, inProgress: 0 }, openTasks: [], ...extra,
})

const SMALL: HouseOrganizingSnapshot = {
  snapshot: '2026-12-10',
  projects: [{ id: 'p', name: 'Project P' }, { id: 'q', name: 'Project Q' }],
  milestones: [
    ms('m-1', 'reached', { reachedOn: '2026-11-01' }),
    ms('m-2', 'reached', { reachedOn: '2026-11-10', dependsOn: ['m-1'], criteria: [2, 2] }),
    ms('m-3', 'active', { dependsOn: ['m-2'], criteria: [1, 4] }),
    { ...ms('q-1', 'active'), project: 'q' },
  ],
  gates: [gate('g-1', 'decided', { decidedOn: '2026-11-05', opens: ['m-2'] })],
  workstreams: [
    ws('w-done', { status: 'done', openedBy: ['g-1'], leadsTo: 'm-2' }),
    ws('w-open', { leadsTo: 'm-3', openTasks: ['First', 'Second'], next: 'Second', tasks: { open: 2, done: 3, inProgress: 0 } }),
    ws('w-sub', { parent: 'w-open', openTasks: ['Split out'] }),
    { ...ws('w-other'), project: 'q' },
  ],
  interfaces: [],
}

describe('houseToCenteredBranchMap', () => {
  const data = houseToCenteredBranchMap(SMALL, { project: 'p' })
  const line = (id: string) => data.lines.find((l) => l.id === id)!

  it('draws one project: its milestones as stops, its gates as decisions, in one group', () => {
    expect(data.groups.map((g) => g.id)).toEqual(['p'])
    expect(data.stations.map((s) => [s.id, s.kind, s.status])).toEqual([
      ['m-1', 'stop', 'done'], ['m-2', 'stop', 'done'], ['m-3', 'stop', 'active'], ['g-1', 'decision', 'done'],
    ])
    expect(data.lines.map((l) => l.id)).toEqual(['w-done', 'w-open', 'w-sub'])
  })

  it('orders stations by what they follow, a gate before what it opens', () => {
    expect(data.stations.find((s) => s.id === 'm-2')!.after).toEqual(['m-1', 'g-1'])
    expect(data.stations.find((s) => s.id === 'm-3')).toMatchObject({ progress: [1, 4], after: ['m-2'] })
    expect(data.stations.find((s) => s.id === 'm-3')!.date).toBeUndefined()
  })

  it('gives each workstream a head and its open tasks, and marks the next one', () => {
    expect(line('w-open').items!.map((i) => [i.kind, 'label' in i ? i.label : ''])).toEqual([['head', 'W w-open'], ['task', 'First'], ['task', 'Second']])
    expect(line('w-open').items!.find((i) => i.kind === 'task' && i.next)).toMatchObject({ label: 'Second' })
  })

  it('forks open work from Now and a closed workstream from the station that opened it', () => {
    expect(data.now).toEqual({ id: 'now' })
    expect(line('w-open')).toMatchObject({ from: 'now', to: 'm-3' })
    expect(line('w-done')).toMatchObject({ from: 'g-1', to: 'm-2', status: 'done' })
  })

  it('draws a nested workstream as a sub-workstream: from its parent’s head, to its parent’s station', () => {
    expect(line('w-sub')).toMatchObject({ from: 'w-open#h', to: 'm-3' })
  })

  it('lays out with no issues, and the sub-workstream forks from its parent’s head', () => {
    const layout = layoutCenteredBranchMap(data)
    expect(layout.issues).toEqual([])
    expect(layout.lanes.find((l) => l.id === 'w-sub')!.parent).toBe('w-open#h')
  })

  it('sets the fold from the fold pass when asked, and not otherwise', () => {
    expect(data.fold).toBeUndefined()
    const folded = houseToCenteredBranchMap(SMALL, { project: 'p', fold: true })
    expect(folded.fold).toEqual(chooseCenteredFold(data))
    expect(folded.fold).toMatchObject({ from: 'm-2', summary: { stops: 1, decisions: 1, lines: 0, tasks: 0 } })
  })

  it('is deterministic, and an unknown project is an empty map', () => {
    expect(houseToCenteredBranchMap(SMALL, { project: 'p' })).toEqual(data)
    expect(houseToCenteredBranchMap(SMALL, { project: 'nope' })).toEqual({ groups: [], stations: [], lines: [] })
  })

  it('maps the House snapshot’s Heimdall project onto a layout the map accepts', () => {
    const real = houseToCenteredBranchMap(SNAPSHOT, { project: 'heimdall', fold: true })
    expect(real.stations.length).toBeGreaterThan(10)
    expect(real.lines).toHaveLength(5)
    expect(layoutCenteredBranchMap(real).issues).toEqual([])
  })
})
