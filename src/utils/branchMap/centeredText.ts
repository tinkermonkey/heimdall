/**
 * Text for the centered branch map: how a label breaks into lines. The layout counts the lines to
 * size a row and the view draws the same lines, so both call `wrapCenteredRuns` with the same
 * `measureText`. Pure and deterministic.
 */
import type { BranchMapLineItem, CenteredBranchMapMeasureText, CenteredBranchMapTextRole } from './types'

/** How a piece of a label is drawn: the label itself, its meta and steps, the next marker, or what it waits on. */
export type CenteredRunTone = 'label' | 'meta' | 'next' | 'wait'

export interface CenteredTextRun {
  text: string
  tone: CenteredRunTone
}

/** The type sizes labels are measured at, so a view that draws them can measure alike. */
export const CENTERED_BRANCH_MAP_TEXT: Readonly<Record<CenteredBranchMapTextRole, { size: number; lineHeight: number; maxLines: number }>> = {
  plate: { size: 13, lineHeight: 18, maxLines: 2 },
  station: { size: 12.5, lineHeight: 17, maxLines: 2 },
  head: { size: 12, lineHeight: 16, maxLines: 2 },
  task: { size: 11.5, lineHeight: 15, maxLines: 4 },
}

const ELLIPSIS = '…'
const MIN_TEXT_WIDTH = 40

/** A task's text in the pieces it is drawn in: label, meta, steps, next and what it waits on. */
export function centeredTaskRuns(item: Extract<BranchMapLineItem, { kind: 'task' }>): CenteredTextRun[] {
  const runs: CenteredTextRun[] = [{ text: item.label, tone: 'label' }]
  if (item.meta) runs.push({ text: item.meta, tone: 'meta' })
  if (item.steps) runs.push({ text: `${item.steps[0]}/${item.steps[1]}`, tone: 'meta' })
  if (item.next) runs.push({ text: 'NEXT', tone: 'next' })
  if (item.waits) runs.push({ text: `waits for ${item.waits}`, tone: 'wait' })
  return runs
}

/** A head's text in the pieces it is drawn in: label and what it waits on, each starting its own line. */
export function centeredHeadRuns(item: Extract<BranchMapLineItem, { kind: 'head' }>): CenteredTextRun[] {
  const runs: CenteredTextRun[] = [{ text: item.label, tone: 'label' }]
  if (item.waits) runs.push({ text: `waits for ${item.waits}`, tone: 'wait' })
  return runs
}

/**
 * Breaks `runs` into lines no wider than `width` at the type size of `role`: greedy, at spaces
 * (a word wider than the width stands alone), at most the role's `maxLines`, the last ending in an
 * ellipsis when text is left. Each line is runs of one tone, with the spaces between words kept.
 * Without `measure`, a character is half the type size wide.
 */
export function wrapCenteredRuns(
  runs: readonly CenteredTextRun[],
  width: number,
  role: CenteredBranchMapTextRole,
  measure?: CenteredBranchMapMeasureText,
): CenteredTextRun[][] {
  const { size, maxLines } = CENTERED_BRANCH_MAP_TEXT[role]
  const limit = Math.max(MIN_TEXT_WIDTH, width)
  const widthOf = (text: string) => (measure ? measure(text, role) : text.length * size * 0.5)

  type Word = { text: string; tone: CenteredRunTone }
  const words: Word[] = runs.flatMap((r) => r.text.split(/\s+/).filter(Boolean).map((text) => ({ text, tone: r.tone })))
  const plain = (line: Word[]) => line.map((w) => w.text).join(' ')

  const lines: Word[][] = []
  let line: Word[] = []
  for (const word of words) {
    if (line.length && widthOf(plain([...line, word])) > limit) {
      lines.push(line)
      line = []
    }
    line.push(word)
  }
  if (line.length) lines.push(line)

  if (lines.length > maxLines) {
    lines.length = maxLines
    const last = lines[maxLines - 1]
    // Drop words until the line and an ellipsis fit; a single word is cut by characters.
    while (last.length > 1 && widthOf(`${plain(last)}${ELLIPSIS}`) > limit) last.pop()
    const only = last[0]
    while (last.length === 1 && only.text.length > 1 && widthOf(`${only.text}${ELLIPSIS}`) > limit) only.text = only.text.slice(0, -1)
    last[last.length - 1] = { ...last[last.length - 1], text: `${last[last.length - 1].text}${ELLIPSIS}` }
  }
  if (lines.length === 0) return [[{ text: '', tone: 'label' }]]

  return lines.map((words) => {
    const out: CenteredTextRun[] = []
    words.forEach((w, i) => {
      const text = i === 0 ? w.text : ` ${w.text}`
      const prev = out[out.length - 1]
      if (prev && prev.tone === w.tone) prev.text += text
      else out.push({ text, tone: w.tone })
    })
    return out
  })
}

/**
 * The lines a node's label is drawn in, as the layout counts them and the view draws them. A task's
 * pieces wrap together; a head's label and what it waits on each start a line of their own, so the
 * wait never cuts the head's name short; anything else is `text`.
 */
export function wrapCenteredNodeText(
  item: BranchMapLineItem | undefined,
  text: string,
  width: number,
  role: CenteredBranchMapTextRole,
  measure?: CenteredBranchMapMeasureText,
): CenteredTextRun[][] {
  if (item?.kind === 'task') return wrapCenteredRuns(centeredTaskRuns(item), width, role, measure)
  if (item?.kind === 'head') return centeredHeadRuns(item).flatMap((run) => wrapCenteredRuns([run], width, role, measure))
  return wrapCenteredRuns([{ text, tone: 'label' }], width, role, measure)
}
