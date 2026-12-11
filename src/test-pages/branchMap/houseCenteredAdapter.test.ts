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

  describe('open workstreams that wait on a station', () => {
    const snap = (workstreams: HouseWorkstream[]): HouseOrganizingSnapshot => ({
      ...SMALL,
      milestones: [...SMALL.milestones, ms('m-4', 'active', { dependsOn: ['m-3'] }), ms('m-5', 'active')],
      gates: [...SMALL.gates, gate('g-2', 'open', { opens: ['w-gated'] })],
      workstreams,
    })
    const from = (workstreams: HouseWorkstream[], id: string) => houseToCenteredBranchMap(snap(workstreams), { project: 'p' }).lines.find((l) => l.id === id)!.from

    it('forks from an open station it waits on, below Now, and from a closed one when that is all there is', () => {
      expect(from([ws('w', { dependsOn: ['m-3'] })], 'w')).toBe('m-3')
      expect(from([ws('w', { dependsOn: ['m-2'] })], 'w')).toBe('m-2')
    })

    it('forks from the gate that opened it, open or decided', () => {
      expect(from([ws('w-gated', { openedBy: ['g-2'] })], 'w-gated')).toBe('g-2')
      expect(from([ws('w', { openedBy: ['g-1'] })], 'w')).toBe('g-1')
    })

    it('takes the latest of several: an open station before a closed one, and the one that follows the other', () => {
      expect(from([ws('w', { dependsOn: ['m-2', 'm-3'] })], 'w')).toBe('m-3')
      expect(from([ws('w', { dependsOn: ['m-3', 'm-4'] })], 'w')).toBe('m-4')
      expect(from([ws('w', { dependsOn: ['m-4', 'm-3'] })], 'w')).toBe('m-4')
    })

    it('forks from Now with nothing to wait on, or with only stations it does not know', () => {
      expect(from([ws('w')], 'w')).toBe('now')
      expect(from([ws('w', { dependsOn: ['elsewhere'] })], 'w')).toBe('now')
    })

    it('lays out a lane that forks from an open station below Now, under that station', () => {
      const layout = layoutCenteredBranchMap(houseToCenteredBranchMap(snap([ws('w', { dependsOn: ['m-3'], openTasks: ['a'], tasks: { open: 1, done: 0, inProgress: 0 } })]), { project: 'p' }))
      expect(layout.issues).toEqual([])
      const row = (id: string) => layout.nodes.find((n) => n.id === id)!.row
      const lane = layout.lanes.find((l) => l.id === 'w')!
      expect(lane.from).toBe('m-3')
      expect(row('w#h')).toBeGreaterThan(row('m-3'))
      expect(row('m-3')).toBeGreaterThan(row('now'))
    })
  })

  describe('planned workstreams', () => {
    const status = (extra: Partial<HouseWorkstream>) =>
      houseToCenteredBranchMap({ ...SMALL, workstreams: [ws('w', { openTasks: ['a', 'b'], tasks: { open: 2, done: 0, inProgress: 0 }, ...extra })] }, { project: 'p' }).lines[0]

    it('marks an active workstream with no task started or done as planned, on the line and its head', () => {
      const l = status({})
      expect(l.status).toBe('planned')
      expect(l.items![0]).toMatchObject({ kind: 'head', status: 'planned' })
    })

    it('leaves a workstream with a task started or done, or no open tasks, active', () => {
      expect(status({ tasks: { open: 2, done: 0, inProgress: 1 } }).status).toBe('active')
      expect(status({ tasks: { open: 2, done: 1, inProgress: 0 } }).status).toBe('active')
      expect(status({ openTasks: [], tasks: { open: 0, done: 0, inProgress: 0 } }).status).toBe('active')
    })

    it('does not touch the status of a done, set-aside or dropped workstream', () => {
      expect(status({ status: 'done' }).status).toBe('done')
      expect(status({ status: 'set_aside' }).status).toBe('set-aside')
      expect(status({ status: 'dropped' }).status).toBe('dropped')
    })
  })

  describe('rank for open stations nothing orders', () => {
    const snap = (parts: Partial<HouseOrganizingSnapshot>): HouseOrganizingSnapshot => ({ ...SMALL, milestones: [], gates: [], workstreams: [], ...parts })
    const rankOf = (d: ReturnType<typeof houseToCenteredBranchMap>, id: string) => d.stations.find((st) => st.id === id)!.rank
    const order = (d: ReturnType<typeof houseToCenteredBranchMap>) => layoutCenteredBranchMap(d).trunk.filter((id) => id !== 'now')

    it('ranks active before proposed, and set aside last, then by ref', () => {
      const d = houseToCenteredBranchMap(snap({ milestones: [ms('a-prop', 'proposed'), ms('b-active', 'active'), ms('c-aside', 'set_aside'), ms('d-active', 'active')] }), { project: 'p' })
      expect(['b-active', 'd-active', 'a-prop', 'c-aside'].map((r) => rankOf(d, r))).toEqual([0, 1, 2, 3])
      expect(order(d)).toEqual(['b-active', 'd-active', 'a-prop', 'c-aside'])
    })

    it('puts the station with the larger share of its tasks done first, within a status', () => {
      const d = houseToCenteredBranchMap(
        snap({
          milestones: [ms('m-a', 'active'), ms('m-b', 'active'), ms('m-c', 'active')],
          workstreams: [
            ws('w-a', { leadsTo: 'm-a', tasks: { open: 3, done: 1, inProgress: 0 } }),
            ws('w-b', { leadsTo: 'm-b', tasks: { open: 1, done: 3, inProgress: 0 } }),
            ws('w-b2', { leadsTo: 'm-b', tasks: { open: 1, done: 1, inProgress: 1 } }),
          ],
        }),
        { project: 'p' },
      )
      // m-b: 4 of 9 done, m-a: 1 of 4 (0.25), m-c: nothing leads to it (0)
      expect(order(d)).toEqual(['m-b', 'm-a', 'm-c'])
    })

    it('counts a sub-workstream towards its parent’s destination, and ranks gates the same way', () => {
      const d = houseToCenteredBranchMap(
        snap({
          milestones: [ms('m-a', 'active')],
          gates: [gate('g-a', 'open')],
          workstreams: [
            ws('w-g', { leadsTo: 'g-a', tasks: { open: 1, done: 0, inProgress: 0 } }),
            ws('w-m', { leadsTo: 'm-a', tasks: { open: 0, done: 1, inProgress: 0 } }),
            ws('w-sub', { parent: 'w-m', tasks: { open: 1, done: 1, inProgress: 0 } }),
          ],
        }),
        { project: 'p' },
      )
      // m-a: 2 of 3 done through its workstream and the sub-workstream; g-a: 0 of 1
      expect(order(d)).toEqual(['m-a', 'g-a'])
    })

    it('leaves a landed or dropped station unranked', () => {
      const d = houseToCenteredBranchMap(snap({ milestones: [ms('m-1', 'reached', { reachedOn: '2026-11-01' }), ms('m-2', 'dropped'), ms('m-3', 'active')] }), { project: 'p' })
      expect(rankOf(d, 'm-1')).toBeUndefined()
      expect(rankOf(d, 'm-2')).toBeUndefined()
      expect(rankOf(d, 'm-3')).toBe(0)
    })

    it('still orders a station after what it waits on, whatever its rank', () => {
      const d = houseToCenteredBranchMap(snap({ milestones: [ms('m-a', 'proposed'), ms('m-b', 'active', { dependsOn: ['m-a'] })] }), { project: 'p' })
      expect(rankOf(d, 'm-b')! < rankOf(d, 'm-a')!).toBe(true)
      expect(order(d)).toEqual(['m-a', 'm-b'])
    })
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
