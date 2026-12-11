/**
 * Dropped work for the centered branch map: counting it, and leaving it out. A pure and
 * deterministic function of `BranchMapData`, run before the fold pass and the layout, so a hidden
 * line or station is in neither the layout, the fold's summary nor the line weights.
 *
 * Dropped work is the group's lines with `status: 'dropped'` (with every head, task and station
 * they carry) and its stations with `status: 'dropped'`. Leaving it out cleans up what points at it:
 * - a wait (`after`, a dependency link) on a hidden station or item is removed;
 * - a line that forks from a hidden station, line or item forks from Now instead (else from the
 *   start of the trunk);
 * - a line that ends at a hidden station or line is left open;
 * - a `fold` that starts at a hidden station is dropped, so the fold pass can choose again.
 *
 * See design-reference/branch-map/README.md, "Dropped work".
 */
import type { BranchMapData, BranchMapLine, BranchMapLineItem, BranchMapStation } from './types'

export interface CenteredDroppedOptions {
  /** Group to read. Default: the first group, as the layout draws. */
  group?: string
}

interface Dropped {
  stations: Set<string>
  lines: Set<string>
  /** Every id that goes: stations, lines and the items of hidden lines. */
  ids: Set<string>
}

function findDropped(data: BranchMapData, options: CenteredDroppedOptions): Dropped {
  const group = options.group ?? data.groups[0]?.id
  const lines = data.lines.filter((l) => l.group === group && l.status === 'dropped')
  const stations = new Set(data.stations.filter((s) => s.group === group && s.status === 'dropped').map((s) => s.id))
  const ids = new Set<string>(stations)
  for (const line of lines) {
    ids.add(line.id)
    for (const item of line.items ?? []) {
      ids.add(item.id)
      if (item.kind === 'station') stations.add(item.id)
    }
  }
  return { stations, lines: new Set(lines.map((l) => l.id)), ids }
}

/** How much dropped work the group has: its dropped lines plus its dropped stations (those on a dropped line included). */
export function countDroppedWork(data: BranchMapData, options: CenteredDroppedOptions = {}): number {
  const d = findDropped(data, options)
  return d.lines.size + d.stations.size
}

/** `data` without the group's dropped lines and stations. Data with none comes back as it is. */
export function withoutDroppedWork(data: BranchMapData, options: CenteredDroppedOptions = {}): BranchMapData {
  const d = findDropped(data, options)
  if (d.ids.size === 0) return data
  const gone = (id: string) => d.ids.has(id)
  const keep = (ids: readonly string[] | undefined) => ids?.filter((id) => !gone(id))
  /** `after`, with what is gone taken out and the key left off when nothing remains. */
  const waits = <T extends { after?: readonly string[] }>(x: T): T => {
    if (!x.after?.some(gone)) return x
    const { after: _after, ...rest } = x
    const left = keep(x.after)!
    return (left.length ? { ...rest, after: left } : rest) as T
  }

  const stations: BranchMapStation[] = data.stations.filter((s) => !gone(s.id)).map(waits)
  const forkFallback = data.now?.id ?? null
  const lines: BranchMapLine[] = data.lines
    .filter((l) => !d.lines.has(l.id))
    .map((l) => {
      const items = l.items?.filter((i): i is BranchMapLineItem => !gone(i.id)).map((i) => (i.kind === 'task' ? waits(i) : i))
      const from = l.from !== null && gone(l.from) ? forkFallback : l.from
      const to = l.to !== null && gone(l.to) ? null : l.to
      return { ...l, from, to, ...(items ? { items } : {}) }
    })
  const links = data.links?.filter((l) => !gone(l.from) && !gone(l.to))
  const { fold, ...rest } = data
  return { ...rest, stations, lines, ...(links ? { links } : {}), ...(fold && !gone(fold.from) ? { fold } : {}) }
}
