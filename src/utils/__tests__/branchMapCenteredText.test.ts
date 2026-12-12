import { describe, expect, it } from 'vitest'
import { CENTERED_BRANCH_MAP_TEXT, centeredHeadRuns, wrapCenteredNodeText, centeredTaskRuns, centeredTaskText, layoutCenteredBranchMap, wrapCenteredRuns, type BranchMapData, type CenteredTextRun } from '../branchMap'
import { branchMapCenteredSample } from '../../test-pages/fixtures/branchMapCenteredSample'

const plain = (lines: CenteredTextRun[][]) => lines.map((l) => l.map((r) => r.text).join(''))
const label = (text: string): CenteredTextRun[] => [{ text, tone: 'label' }]
/** Every character 10px wide. */
const mono: (t: string) => number = (t) => t.length * 10

describe('wrapCenteredRuns', () => {
  it('breaks greedily at spaces', () => {
    expect(plain(wrapCenteredRuns(label('aaa bbb ccc ddd'), 80, 'task', mono))).toEqual(['aaa bbb', 'ccc ddd'])
  })

  it('keeps a word wider than the width on a line of its own', () => {
    expect(plain(wrapCenteredRuns(label('a bbbbbbbbbbbbbbbb c'), 80, 'task', mono))).toEqual(['a', 'bbbbbbbbbbbbbbbb', 'c'])
  })

  it('stops at the role\'s lines and ends the last in an ellipsis', () => {
    const lines = wrapCenteredRuns(label('one two three four five six seven'), 50, 'plate', mono)
    expect(lines).toHaveLength(CENTERED_BRANCH_MAP_TEXT.plate.maxLines)
    expect(plain(lines)[lines.length - 1].endsWith('…')).toBe(true)
    expect(plain(lines)[lines.length - 1].length * 10).toBeLessThanOrEqual(50)
  })

  it('keeps each run\'s tone and the spaces between words', () => {
    const runs = centeredTaskRuns({ kind: 'task', id: 't', label: 'Fix it', status: 'open', meta: '#9', next: true, waits: 'the rebase' })
    const lines = wrapCenteredRuns(runs, 10000, 'task', mono)
    expect(lines).toHaveLength(1)
    expect(lines[0].map((r) => r.tone)).toEqual(['label', 'meta', 'next', 'wait'])
    expect(plain(lines)[0]).toBe('Fix it #9 NEXT waits for the rebase')
  })

  it('estimates with a character half the type size wide when nothing measures', () => {
    const size = CENTERED_BRANCH_MAP_TEXT.task.size
    expect(plain(wrapCenteredRuns(label('aaaa bbbb'), size * 0.5 * 6, 'task'))).toEqual(['aaaa', 'bbbb'])
  })

  it('returns one empty line for no text', () => {
    expect(plain(wrapCenteredRuns(label(''), 100, 'task', mono))).toEqual([''])
  })
})

describe('centeredTaskRuns', () => {
  it('joins to the text the layout carries', () => {
    const item = { kind: 'task', id: 't', label: 'Fix it', status: 'open', meta: '#9', steps: [1, 3], waits: 'x' } as const
    expect(centeredTaskText(item)).toBe(centeredTaskRuns(item).map((r) => r.text).join('  '))
  })
})

describe('centeredHeadRuns', () => {
  it('draws the label alone without waits', () => {
    expect(centeredHeadRuns({ kind: 'head', id: 'h', label: 'Build the base', status: 'active' })).toEqual([{ text: 'Build the base', tone: 'label' }])
  })

  it('draws what the run waits on after the label, in the wait tone', () => {
    const runs = centeredHeadRuns({ kind: 'head', id: 'h', label: 'Build the base', status: 'planned', waits: 'House 0.6.0' })
    expect(runs).toEqual([
      { text: 'Build the base', tone: 'label' },
      { text: 'waits for House 0.6.0', tone: 'wait' },
    ])
  })
})

describe('wrapCenteredNodeText', () => {
  it('wraps a task\'s pieces together and anything else as its text', () => {
    const task = { kind: 'task', id: 't', label: 'Fix it', status: 'open', waits: 'x' } as const
    expect(wrapCenteredNodeText(task, 'ignored', 10000, 'task', mono)).toEqual(wrapCenteredRuns(centeredTaskRuns(task), 10000, 'task', mono))
    expect(plain(wrapCenteredNodeText({ kind: 'station', id: 's' }, 'Station', 10000, 'station', mono))).toEqual(['Station'])
    expect(plain(wrapCenteredNodeText(undefined, 'Now', 10000, 'plate', mono))).toEqual(['Now'])
  })

  it('starts what a head waits on on a line of its own, so the name keeps its lines', () => {
    const head = { kind: 'head', id: 'h', label: 'Build the base', status: 'active', waits: 'House 0.6.0' } as const
    const lines = wrapCenteredNodeText(head, 'ignored', 10000, 'head', mono)
    expect(plain(lines)).toEqual(['Build the base', 'waits for House 0.6.0'])
    expect(lines.map((l) => l.map((r) => r.tone))).toEqual([['label'], ['wait']])
    expect(plain(wrapCenteredNodeText({ ...head, waits: undefined }, 'ignored', 10000, 'head', mono))).toEqual(['Build the base'])
  })
})

describe('row heights follow the lines the view draws', () => {
  it('a task row is as tall as its wrapped lines, whatever the measure', () => {
    const data: BranchMapData = {
      groups: [{ id: 'g', label: 'G' }],
      stations: [],
      lines: [
        {
          id: 'l',
          group: 'g',
          label: 'L',
          from: null,
          to: null,
          status: 'active',
          items: [{ kind: 'task', id: 't', label: 'one two three four five six seven eight nine ten', status: 'open' }],
        },
      ],
    }
    for (const w of [4, 7, 12]) {
      const layout = layoutCenteredBranchMap(data, { measureText: (t) => t.length * w })
      const node = layout.nodes.find((n) => n.id === 't')!
      const lane = layout.lanes[0]
      const lines = wrapCenteredRuns(centeredTaskRuns(node.item as Extract<typeof node.item, { kind: 'task' }>), lane.textWidth, 'task', (t) => t.length * w).length
      expect(node.box.height).toBe(Math.max(20, lines * CENTERED_BRANCH_MAP_TEXT.task.lineHeight + 6))
    }
  })

  it('a head row grows to hold what it waits on', () => {
    const lineWith = (waits?: string): BranchMapData => ({
      groups: [{ id: 'g', label: 'G' }],
      stations: [],
      lines: [{ id: 'l', group: 'g', label: 'L', from: null, to: null, status: 'active', items: [{ kind: 'head', id: 'h', label: 'Build the base', status: 'active', ...(waits ? { waits } : {}) }] }],
    })
    const measure = (t: string) => t.length * 7
    const plainHead = layoutCenteredBranchMap(lineWith(), { measureText: measure }).nodes.find((n) => n.id === 'h')!
    const waiting = layoutCenteredBranchMap(lineWith('the milestone another project is still shipping'), { measureText: measure })
    const node = waiting.nodes.find((n) => n.id === 'h')!
    const lines = wrapCenteredNodeText(node.item, node.text, waiting.lanes[0].textWidth, 'head', measure).length
    expect(lines).toBeGreaterThan(1)
    expect(node.box.height).toBe(Math.max(22, lines * CENTERED_BRANCH_MAP_TEXT.head.lineHeight + 16 + 4))
    expect(node.box.height).toBeGreaterThan(plainHead.box.height)
    expect(node.text).toBe('Build the base')
  })

  it('stays deterministic on the sample', () => {
    expect(layoutCenteredBranchMap(branchMapCenteredSample)).toEqual(layoutCenteredBranchMap(branchMapCenteredSample))
  })
})
