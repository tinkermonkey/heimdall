import { useEffect, useRef, useState, type RefObject } from 'react'
import { hasFiles, isTextField, partitionFiles, type RejectedFile } from '../utils/fileDrop'

export interface UseFileDropOptions {
  /** Which files to take, in the `<input accept>` syntax: MIME types, `image/*`, extensions (`.pdf`). Omitted: every file. */
  accept?: string
  /** The largest file to take, in bytes. A larger one goes to `onRejected` as `size`. Omitted: no limit. */
  maxBytes?: number
  /** Take more than one file at a time. Off, the first file that passes is taken and each later one is rejected as `too-many`. */
  multiple?: boolean
  /** Called with the files that passed, from a drop or a paste. Not called when none did. */
  onFiles: (files: File[]) => void
  /** Called with the files turned away and why (`type`, `size` or `too-many`). Not called when none were. */
  onRejected?: (rejected: RejectedFile[]) => void
  /** While false nothing is listened for. Default true. */
  enabled?: boolean
  /**
   * Listen on this element instead of the window: drags over it and pastes while focus is inside it. The element
   * must exist when the hook's effect runs (a ref to an element rendered in the same tree does). A ref whose element
   * is missing listens for nothing, it never falls back to the window.
   */
  target?: RefObject<HTMLElement | null>
}

export interface UseFileDropReturn {
  /** True while a drag that carries files is over the window or the target. */
  dragging: boolean
}

/**
 * Files dropped on the window (or on one element) and files pasted from the clipboard, checked against `accept`,
 * `maxBytes` and `multiple`.
 *
 * Only a drag that carries files reacts, so dragging text, a link or a tile inside the page leaves the page alone.
 * Enters and leaves are counted, so crossing from one child to the next does not end the drag. A paste is ignored
 * while an input, a textarea or an editable element has focus. A drop or paste that something nearer already took
 * (it called `preventDefault`, as an inner zone does) is not delivered a second time.
 *
 * Dragging cannot be done from the keyboard: always offer a file-picker button that sends its files through the
 * same `onFiles`.
 */
export function useFileDrop(options: UseFileDropOptions): UseFileDropReturn {
  const { enabled = true, target } = options
  const [dragging, setDragging] = useState(false)
  // The handlers read the latest options without the listeners being replaced on every render.
  const latest = useRef(options)
  latest.current = options

  useEffect(() => {
    if (!enabled) {
      setDragging(false)
      return
    }
    const scope: EventTarget | null = target ? target.current : window
    if (!scope) return

    let depth = 0
    const end = () => {
      depth = 0
      setDragging(false)
    }
    const deliver = (list: FileList | null | undefined) => {
      if (!list || list.length === 0) return
      const { onFiles, onRejected, accept, maxBytes, multiple } = latest.current
      const { accepted, rejected } = partitionFiles(list, { accept, maxBytes, multiple })
      if (accepted.length > 0) onFiles(accepted)
      if (rejected.length > 0) onRejected?.(rejected)
    }

    const onEnter = (e: Event) => {
      const event = e as DragEvent
      if (!hasFiles(event.dataTransfer)) return
      event.preventDefault()
      depth += 1
      setDragging(true)
    }
    const onOver = (e: Event) => {
      const event = e as DragEvent
      if (!hasFiles(event.dataTransfer)) return
      event.preventDefault() // without this the browser opens the file instead of dropping it
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const onLeave = (e: Event) => {
      if (!hasFiles((e as DragEvent).dataTransfer)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onDrop = (e: Event) => {
      const event = e as DragEvent
      if (!hasFiles(event.dataTransfer)) return
      const taken = event.defaultPrevented
      event.preventDefault()
      end()
      if (!taken) deliver(event.dataTransfer?.files)
    }
    const onPaste = (e: Event) => {
      const event = e as ClipboardEvent
      if (event.defaultPrevented || isTextField(event.target) || isTextField(document.activeElement)) return
      const list = event.clipboardData?.files
      if (!list || list.length === 0) return
      event.preventDefault()
      deliver(list)
    }

    scope.addEventListener('dragenter', onEnter)
    scope.addEventListener('dragover', onOver)
    scope.addEventListener('dragleave', onLeave)
    scope.addEventListener('drop', onDrop)
    scope.addEventListener('paste', onPaste)
    return () => {
      scope.removeEventListener('dragenter', onEnter)
      scope.removeEventListener('dragover', onOver)
      scope.removeEventListener('dragleave', onLeave)
      scope.removeEventListener('drop', onDrop)
      scope.removeEventListener('paste', onPaste)
      end()
    }
  }, [enabled, target])

  return { dragging }
}
