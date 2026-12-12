/**
 * The selection a click on a node produces, primary first. A plain click selects the node, or
 * clears when it is already the only selected node; an additive click (shift) adds the node at
 * the end, or removes it when selected.
 */
export function nodeClickSelection(selectedIds: readonly string[], id: string, additive: boolean): string[] {
  if (additive) return selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
  return selectedIds.length === 1 && selectedIds[0] === id ? [] : [id]
}
