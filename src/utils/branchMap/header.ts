/**
 * Branch map group headers: the eyebrow line above a group's name (its counts, and the toggle that
 * expands or collapses its bundles). The text and its width are decided here so placement can give
 * a group a column at least as wide as its header, and the view draws exactly what was measured.
 * The eyebrow is monospace, so its width needs no `measureText`.
 */
import { moreIdOf } from './bundle'
import type { BranchMapGroupCounts } from './types'

/** The eyebrow's type: font size (px) and the advance of one character, letter spacing included. */
export const BRANCH_MAP_META = { fontSize: 9.5, charWidth: 9.5 * 0.66 } as const

/** Gap between the meta text and the toggle, in px. */
const TOGGLE_GAP = 10

export type BranchMapGroupToggle = 'expand' | 'collapse'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** `2 LINES · 1 STOP · 1 DECISION · 1 BLOCKED`: what a group holds; zero decisions, blocked and bundled are left out. */
export function branchMapGroupMeta(counts: BranchMapGroupCounts): string {
  return [
    plural(counts.lines, 'LINE', 'LINES'),
    plural(counts.stops, 'STOP', 'STOPS'),
    ...(counts.decisions ? [plural(counts.decisions, 'DECISION', 'DECISIONS')] : []),
    ...(counts.blocked ? [`${counts.blocked} BLOCKED`] : []),
    ...(counts.bundled ? [`${counts.bundled} BUNDLED`] : []),
  ].join(' · ')
}

/** The toggle a group offers: collapse when any of its bundles is expanded, else expand when it has bundled lines. */
export const branchMapGroupToggle = (counts: Pick<BranchMapGroupCounts, 'bundled'>, expandedCount: number): BranchMapGroupToggle | null =>
  expandedCount > 0 ? 'collapse' : counts.bundled > 0 ? 'expand' : null

/** The toggle's text. */
export const branchMapToggleLabel = (toggle: BranchMapGroupToggle): string => (toggle === 'expand' ? 'EXPAND' : 'COLLAPSE')

/** Where the toggle starts, from the left edge of the header. */
export const branchMapToggleOffset = (meta: string): number => meta.length * BRANCH_MAP_META.charWidth + TOGGLE_GAP

/** Width of the eyebrow line: the meta text, and the toggle after it when there is one. */
export function branchMapMetaWidth(meta: string, toggle: BranchMapGroupToggle | null): number {
  return toggle ? branchMapToggleOffset(meta) + branchMapToggleLabel(toggle).length * BRANCH_MAP_META.charWidth : meta.length * BRANCH_MAP_META.charWidth
}

/**
 * The group an expanded id belongs to: the group itself, its "N more" line or one of its bundles
 * (`bundle:<group>:<from>:<to>`). The longest group id wins where ids nest.
 */
export function branchMapGroupOfId(id: string, groupIds: readonly string[]): string | null {
  let best: string | null = null
  for (const g of groupIds) {
    if (id === g || id === moreIdOf(g) || id.startsWith(`bundle:${g}:`)) {
      if (best === null || g.length > best.length) best = g
    }
  }
  return best
}
