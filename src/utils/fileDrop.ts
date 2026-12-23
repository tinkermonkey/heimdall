// The pure parts of useFileDrop (#616): what a drag carries, which element is a text field, and which of a
// set of files pass `accept`, `maxBytes` and `multiple`. Kept apart from the hook so they run without a DOM.

/** Why a file was not passed to `onFiles`. */
export type FileRejectReason = 'type' | 'size' | 'too-many'

/** A file the hook turned away, and why. */
export interface RejectedFile {
  file: File
  reason: FileRejectReason
}

/** True when a drag carries files from outside the page. Text, links and a tile dragged inside the page do not. */
export function hasFiles(dataTransfer: Pick<DataTransfer, 'types'> | null | undefined): boolean {
  return Array.from(dataTransfer?.types ?? []).includes('Files')
}

// `<input>` types a person types text into. A checkbox, a button or a file input holds focus without taking a paste.
const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'url', 'email', 'password', 'tel', 'number'])

/** True for an `<input>` that takes text, a `<textarea>` and anything editable (`contenteditable`), or inside one. */
export function isTextField(node: unknown): boolean {
  const el = node as Element | null | undefined
  if (!el || typeof el.closest !== 'function') return false
  const tag = el.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') return TEXT_INPUT_TYPES.has(((el as HTMLInputElement).type ?? '').toLowerCase())
  return el.closest('[contenteditable]:not([contenteditable="false"])') !== null
}

/**
 * Whether a file passes an `accept` string in the `<input accept>` syntax: comma-separated MIME types
 * (`image/png`), type wildcards (`image/*`) and extensions (`.pdf`), compared without regard to case.
 * An empty or missing `accept` takes every file.
 */
export function acceptsFile(file: Pick<File, 'name' | 'type'>, accept?: string): boolean {
  const tokens = (accept ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return tokens.some((token) => {
    if (token.startsWith('.')) return name.endsWith(token)
    if (token.endsWith('/*')) return type.startsWith(token.slice(0, -1))
    return type === token
  })
}

export interface FileLimits {
  accept?: string
  maxBytes?: number
  multiple?: boolean
}

/**
 * Splits files into the ones to pass on and the ones to turn away. A file is checked for its type, then its size.
 * With `multiple` off the first file that passes is kept and each later one that passes is `too-many`.
 */
export function partitionFiles(files: ArrayLike<File>, { accept, maxBytes, multiple = false }: FileLimits = {}): { accepted: File[]; rejected: RejectedFile[] } {
  const accepted: File[] = []
  const rejected: RejectedFile[] = []
  for (const file of Array.from(files)) {
    if (!acceptsFile(file, accept)) rejected.push({ file, reason: 'type' })
    else if (maxBytes !== undefined && file.size > maxBytes) rejected.push({ file, reason: 'size' })
    else if (!multiple && accepted.length >= 1) rejected.push({ file, reason: 'too-many' })
    else accepted.push(file)
  }
  return { accepted, rejected }
}
