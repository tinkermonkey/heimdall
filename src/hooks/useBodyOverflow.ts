import { useEffect } from 'react'

let overflowRefCount = 0
let originalOverflow: string | null = null
let originalPaddingRight: string | null = null

/**
 * Locks the window's scroll while `isActive`. Hiding the overflow removes a classic scrollbar,
 * and the page, which fills the freed width, would jump sideways: the body takes the removed
 * width as `padding-right` while it is locked, so everything stays where it was, a sticky
 * titlebar, topbar and statusbar included. An overlay scrollbar (width 0) changes nothing.
 * Both styles go back to what they were when the last lock lets go.
 */
export function useBodyOverflow(isActive: boolean) {
  useEffect(() => {
    if (!isActive) return

    if (overflowRefCount === 0) {
      const { body, documentElement } = document
      originalOverflow = body.style.overflow
      originalPaddingRight = body.style.paddingRight
      const widthBefore = documentElement.clientWidth
      body.style.overflow = 'hidden'
      // Measured, not read from the scrollbar: it is the width the lock actually released.
      const released = documentElement.clientWidth - widthBefore
      if (released > 0) {
        const padding = parseFloat(getComputedStyle(body).paddingRight) || 0
        body.style.paddingRight = `${padding + released}px`
      }
    }
    overflowRefCount++

    return () => {
      overflowRefCount--
      if (overflowRefCount === 0 && originalOverflow !== null) {
        document.body.style.overflow = originalOverflow
        document.body.style.paddingRight = originalPaddingRight ?? ''
        originalOverflow = null
        originalPaddingRight = null
      }
    }
  }, [isActive])
}
