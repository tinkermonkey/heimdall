import { describe, expect, it } from 'vitest'
import { hierarchyKeyAction, type TreeNavItem } from '../hierarchyTreeNav'

// life (open) > life.linnaean (open) > cls_organism (closed), cls_cell (leaf); climate (closed)
const rows: TreeNavItem[] = [
  { level: 1, expanded: true },
  { level: 2, expanded: true },
  { level: 3, expanded: false },
  { level: 3 },
  { level: 1, expanded: false },
]

describe('hierarchyKeyAction', () => {
  it('ArrowDown and ArrowUp move one row and stop at the ends', () => {
    expect(hierarchyKeyAction('ArrowDown', rows, 1)).toEqual({ type: 'focus', index: 2 })
    expect(hierarchyKeyAction('ArrowUp', rows, 1)).toEqual({ type: 'focus', index: 0 })
    expect(hierarchyKeyAction('ArrowUp', rows, 0)).toBeNull()
    expect(hierarchyKeyAction('ArrowDown', rows, 4)).toBeNull()
  })

  it('Home and End jump to the first and last row', () => {
    expect(hierarchyKeyAction('Home', rows, 3)).toEqual({ type: 'focus', index: 0 })
    expect(hierarchyKeyAction('End', rows, 1)).toEqual({ type: 'focus', index: 4 })
    expect(hierarchyKeyAction('Home', rows, 0)).toBeNull()
  })

  it('ArrowRight opens a closed row, steps into an open row, and does nothing on a leaf', () => {
    expect(hierarchyKeyAction('ArrowRight', rows, 2)).toEqual({ type: 'expand' })
    expect(hierarchyKeyAction('ArrowRight', rows, 0)).toEqual({ type: 'focus', index: 1 })
    expect(hierarchyKeyAction('ArrowRight', rows, 3)).toBeNull()
  })

  it('ArrowRight on an open row whose children are not rendered yet does nothing', () => {
    expect(hierarchyKeyAction('ArrowRight', [{ level: 1, expanded: true }, { level: 1 }], 0)).toBeNull()
  })

  it('ArrowLeft closes an open row, and otherwise goes to the parent', () => {
    expect(hierarchyKeyAction('ArrowLeft', rows, 1)).toEqual({ type: 'collapse' })
    expect(hierarchyKeyAction('ArrowLeft', rows, 2)).toEqual({ type: 'focus', index: 1 })
    expect(hierarchyKeyAction('ArrowLeft', rows, 3)).toEqual({ type: 'focus', index: 1 })
  })

  it('ArrowLeft on a root row has no parent to go to', () => {
    expect(hierarchyKeyAction('ArrowLeft', rows, 4)).toBeNull()
  })

  it('leaves other keys, and a missing current row, alone', () => {
    expect(hierarchyKeyAction('Enter', rows, 1)).toBeNull()
    expect(hierarchyKeyAction('a', rows, 1)).toBeNull()
    expect(hierarchyKeyAction('ArrowDown', rows, -1)).toBeNull()
    expect(hierarchyKeyAction('ArrowDown', [], 0)).toBeNull()
  })
})
