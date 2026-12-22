/**
 * Where a key moves the Lightbox: ArrowLeft and ArrowRight one image, Home and End to the first and
 * last. Returns null for any other key, at an edge (it does not wrap), or when there is nothing to
 * move to.
 */
export function lightboxMove(index: number, key: string, count: number): number | null {
  if (count <= 0) return null
  const next =
    key === 'ArrowLeft' ? index - 1
    : key === 'ArrowRight' ? index + 1
    : key === 'Home' ? 0
    : key === 'End' ? count - 1
    : null
  if (next === null || next < 0 || next >= count || next === index) return null
  return next
}

/** How far a touch must travel sideways, in px, to count as a swipe. */
export const SWIPE_MIN = 48

/**
 * A swipe's step, from where a touch went down to where it came up: left (dx < 0) shows the next
 * image, right the previous. A short move, or one that is as vertical as it is horizontal, is not a
 * swipe (0).
 */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) <= Math.abs(dy)) return 0
  return dx < 0 ? 1 : -1
}

const CONTROL_SELECTOR = [
  'input',
  'textarea',
  'select',
  "[contenteditable='']",
  "[contenteditable='true']",
  "[role='textbox']",
  "[role='combobox']",
  "[role='slider']",
  "[role='spinbutton']",
  "[role='menu']",
  "[role='listbox']",
  "[role='tablist']",
  "[role='radiogroup']",
  "[role='grid']",
  "[role='tree']",
  "[role='toolbar']",
  'video[controls]',
  'audio[controls]',
].join(', ')

/**
 * Whether a key press belongs to a field, menu or listbox (the target, or an ancestor of it), which
 * keeps its arrow, Home and End keys.
 */
export function keyBelongsToControl(target: EventTarget | null): boolean {
  const el = target as Element | null
  if (typeof el?.closest !== 'function') return false
  return el.closest(CONTROL_SELECTOR) !== null
}
