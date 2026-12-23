import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useControllable } from '../hooks/useControllable'
import { useMediaQuery } from '../hooks/useMediaQuery'
import {
  clampSnap,
  nextSnap,
  resolveSnapHeight,
  snapAfterSwipe,
  snapPointCss,
  stepSnap,
  swipeVelocity,
  SWIPE_START,
  type BottomSheetSnapPoint,
} from '../utils/bottomSheetSnap'
import './BottomSheet.css'

export type { BottomSheetSnapPoint }

export interface BottomSheetProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'defaultValue'> {
  /** The heights the sheet rests at, lowest first. A number is px; a string such as `'62%'` is a percent of the
   *  container's height, which is the sheet's nearest positioned ancestor. The first is the peek: it must be tall
   *  enough for the handle (24px) and the header. Example: `[56, '62%', '100%']`. */
  snapPoints: readonly BottomSheetSnapPoint[]
  /** The snap point the sheet is at, as an index into `snapPoints`. Pass it with `onSnapChange` to control the
   *  sheet; leave it out and the sheet holds its own. */
  snap?: number
  /** The snap point the sheet starts at when uncontrolled. Default 0, the peek. */
  defaultSnap?: number
  /** Called with the new index when the handle, an arrow key or a swipe moves the sheet to another snap point. */
  onSnapChange?: (snap: number) => void
  /** What stays visible beside the handle at the peek: a title, a chip, counts. A swipe on it moves the sheet, a tap
   *  does not, so it may hold buttons. */
  header?: React.ReactNode
  /** The grab handle's accessible name. Default "Resize sheet". */
  handleLabel?: string
  /** The body. It stays mounted at the peek, inert, so what it holds keeps its state. */
  children?: React.ReactNode
}

const DEFAULT_HANDLE_LABEL = 'Resize sheet'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** The height of the sheet's container in px, the box its percent heights resolve against: its nearest positioned
 *  ancestor, or the initial containing block (the viewport, less a scrollbar) when it has none. */
function containerHeightOf(el: HTMLElement): number {
  const parent = el.offsetParent as HTMLElement | null
  const root = document.documentElement
  if (!parent) return root.clientHeight
  if (parent === document.body && getComputedStyle(parent).position === 'static') return root.clientHeight
  return parent.clientHeight
}

interface Gesture {
  pointerId: number
  startY: number
  startHeight: number
  /** Where the sheet is while it is dragged, clamped to the lowest and highest snap point. */
  height: number
  moved: boolean
  samples: { y: number; t: number }[]
  heights: number[]
}

/**
 * A panel on the bottom edge of its nearest positioned ancestor that rests at one of several heights, the
 * `snapPoints`: a peek that shows a header, and one or more taller ones. Like DetailDrawer it is not modal: no
 * backdrop, no focus trap, no scroll lock, so the page behind stays interactive.
 *
 * The grab handle is a disclosure button (`aria-expanded` above the lowest snap point, `aria-controls` the body).
 * A click or Enter moves to the next snap point and, from the last, back to the first; Arrow Up and Down move
 * between snap points and stop at the ends. A swipe on the handle or the header drags the sheet with the pointer
 * and settles on the nearest snap point, or on the next one in the direction of a fling. The height changes over
 * 160ms, not at all under `prefers-reduced-motion`.
 */
export const BottomSheet = React.forwardRef<HTMLDivElement, BottomSheetProps>(
  (
    {
      snapPoints,
      snap: snapProp,
      defaultSnap = 0,
      onSnapChange,
      header,
      handleLabel = DEFAULT_HANDLE_LABEL,
      children,
      className = '',
      style,
      ...props
    },
    ref
  ) => {
    const count = snapPoints.length
    const [rawSnap, setRawSnap] = useControllable<number>(snapProp, defaultSnap, onSnapChange)
    const snap = clampSnap(rawSnap, count)
    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
    const bodyId = useId()

    const sheetRef = useRef<HTMLDivElement | null>(null)
    const bodyRef = useRef<HTMLDivElement | null>(null)
    const handleRef = useRef<HTMLButtonElement | null>(null)
    const setRefs = useCallback(
      (element: HTMLDivElement | null) => {
        sheetRef.current = element
        if (typeof ref === 'function') ref(element)
        else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = element
      },
      [ref]
    )

    const goTo = (next: number) => {
      if (next !== snap) setRawSnap(next)
    }

    // The body stays mounted at the peek (so its state survives) but must not stay reachable: it is clipped
    // away, and aria-hidden alone would leave its controls in the Tab order. `inert` covers both. It is set as a
    // DOM property because @types/react does not know the attribute and an `inert="false"` string still inerts.
    // Focus inside a body that goes inert is dropped to the page, so it moves to the handle first, before paint.
    const collapsed = snap === 0
    useIsomorphicLayoutEffect(() => {
      const body = bodyRef.current
      if (!body) return
      if (collapsed && body.contains(document.activeElement)) handleRef.current?.focus()
      body.inert = collapsed
    }, [collapsed])

    // --- swipe -----------------------------------------------------------------------------------------
    // A press on the handle or the header starts a gesture. The move and the lift are read on the window, not on
    // the head: a mouse that has left the head (the sheet follows it, a frame behind) would otherwise stop
    // reporting, and capturing the pointer at the press would move the click off a button in the header.
    const swallowClick = useRef(false)
    const stopGesture = useRef<(() => void) | null>(null)
    const [dragHeight, setDragHeight] = useState<number | null>(null)
    const latest = useRef({ goTo, count })
    latest.current = { goTo, count }
    useEffect(() => () => stopGesture.current?.(), [])

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      // A header control that handles its own press (a slider, say) keeps it.
      if (e.defaultPrevented) return
      const sheet = sheetRef.current
      // A second finger while one is down is not a second swipe.
      if (!sheet || latest.current.count < 2 || (e.pointerType === 'touch' && !e.isPrimary)) return
      // A press that never saw its lift (released outside the window) does not block the next one.
      stopGesture.current?.()
      const containerHeight = containerHeightOf(sheet)
      const heights = snapPoints.map((p) => resolveSnapHeight(p, containerHeight))
      const min = Math.min(...heights)
      const max = Math.max(...heights)
      const g: Gesture = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startHeight: sheet.offsetHeight,
        height: sheet.offsetHeight,
        moved: false,
        samples: [{ y: e.clientY, t: e.timeStamp }],
        heights,
      }

      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== g.pointerId) return
        const travelled = g.startY - ev.clientY
        // Until it has travelled this far it is still a press, and a button in the header gets its click.
        if (!g.moved && Math.abs(travelled) < SWIPE_START) return
        g.moved = true
        g.samples.push({ y: ev.clientY, t: ev.timeStamp })
        if (g.samples.length > 12) g.samples.shift()
        g.height = Math.min(max, Math.max(min, g.startHeight + travelled))
        setDragHeight(g.height)
      }
      const end = (ev: PointerEvent, cancelled: boolean) => {
        if (ev.pointerId !== g.pointerId) return
        stop()
        if (!g.moved) return
        // The click that follows a drag that began on the handle or a header button is not a press.
        swallowClick.current = true
        setTimeout(() => {
          swallowClick.current = false
        }, 0)
        if (cancelled) return
        g.samples.push({ y: ev.clientY, t: ev.timeStamp })
        latest.current.goTo(snapAfterSwipe(g.heights, g.height, swipeVelocity(g.samples)))
      }
      const up = (ev: PointerEvent) => end(ev, false)
      const cancel = (ev: PointerEvent) => end(ev, true)
      const stop = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', cancel)
        stopGesture.current = null
        // A gesture that stops without its lift (a new press, an unmount) must not leave the sheet at the drag height.
        setDragHeight(null)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', cancel)
      stopGesture.current = stop
    }

    const onClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!swallowClick.current) return
      swallowClick.current = false
      e.preventDefault()
      e.stopPropagation()
    }

    // --- keyboard --------------------------------------------------------------------------------------
    const onHandleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      goTo(stepSnap(snap, count, e.key === 'ArrowUp' ? 1 : -1))
    }

    const dragging = dragHeight !== null
    const heightStyle = dragging ? `${dragHeight}px` : snapPointCss(snapPoints[snap])

    return (
      <div
        ref={setRefs}
        role="region"
        className={['bottom-sheet', dragging && 'bottom-sheet--dragging', className].filter(Boolean).join(' ')}
        data-snap={snap}
        data-motion={reducedMotion ? 'reduced' : undefined}
        style={{ ...style, height: heightStyle }}
        {...props}
      >
        <div
          className="bottom-sheet__head"
          onPointerDown={onPointerDown}
          onClickCapture={onClickCapture}
        >
          <button
            ref={handleRef}
            type="button"
            className="bottom-sheet__handle"
            aria-label={handleLabel}
            aria-expanded={snap > 0}
            aria-controls={bodyId}
            disabled={count < 2}
            onClick={() => goTo(nextSnap(snap, count))}
            onKeyDown={onHandleKeyDown}
          >
            <span className="bottom-sheet__grip" aria-hidden="true" />
          </button>
          {header != null && <div className="bottom-sheet__header">{header}</div>}
        </div>
        <div ref={bodyRef} id={bodyId} className="bottom-sheet__body">
          {children}
        </div>
      </div>
    )
  }
)

BottomSheet.displayName = 'BottomSheet'

export default BottomSheet
