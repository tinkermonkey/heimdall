import { isValidElement, useEffect, useLayoutEffect, type ReactNode } from 'react'

/** `useLayoutEffect` in the browser; `useEffect` where there is no window, so a
 *  server render doesn't warn (React 18 warns on the server for a layout effect). */
export const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** The plain text of a React node: strings and numbers, joined through arrays
 *  and the children of elements. Anything else (a component that renders its
 *  own text, a boolean, null) contributes nothing. */
export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join('')
  if (isValidElement(node)) return nodeText((node.props as { children?: ReactNode }).children)
  return ''
}

/** Whether an option shows for a search query: a case-insensitive substring of
 *  its label's text, or of its value when the label has no text of its own.
 *  A blank query matches everything. */
export function matchesQuery(query: string, label: ReactNode, value: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const text = nodeText(label).trim() || value
  return text.toLowerCase().includes(needle)
}
