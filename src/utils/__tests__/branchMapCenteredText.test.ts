import { describe, expect, it } from 'vitest'
import { CENTERED_BRANCH_MAP_TEXT, centeredTaskRuns, centeredTaskText, layoutCenteredBranchMap, wrapCenteredRuns, type BranchMapData, type CenteredTextRun } from '../branchMap'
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

  it('stays deterministic on the sample', () => {
    expect(layoutCenteredBranchMap(branchMapCenteredSample)).toEqual(layoutCenteredBranchMap(branchMapCenteredSample))
  })
})
