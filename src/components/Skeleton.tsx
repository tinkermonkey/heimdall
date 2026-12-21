import React from 'react'
import './Skeleton.css'

export interface SkeletonProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** CSS width: a number is px, a string is any CSS length. Default: the width of the container. */
  width?: number | string
  /** CSS height: a number is px, a string is any CSS length. Default `1em`; `auto` when `aspectRatio` is set. */
  height?: number | string
  /** CSS `aspect-ratio`, a number (`1.5`) or a string (`'16 / 9'`); with it, set `width` and leave `height` out. */
  aspectRatio?: number | string
  /** Corner radius: a number is px, a string is any CSS length (`'50%'` for a circle). Default `var(--radius-sm)`. */
  radius?: number | string
}

/**
 * A loading placeholder: a block on `canvas-surface-2` with a slow sweep, hidden from assistive
 * technology (`aria-hidden`), so mark the region it stands in with `aria-busy` and announce the load
 * elsewhere. The sweep stops under `prefers-reduced-motion`.
 */
export const Skeleton = React.forwardRef<HTMLDivElement, SkeletonProps>(
  ({ width, height, aspectRatio, radius, className = '', style, ...props }, ref) => (
    <div
      ref={ref}
      aria-hidden="true"
      className={['skeleton', className].filter(Boolean).join(' ')}
      style={{
        width,
        height: height ?? (aspectRatio !== undefined ? 'auto' : undefined),
        aspectRatio,
        borderRadius: radius,
        ...style,
      }}
      {...props}
    />
  )
)

Skeleton.displayName = 'Skeleton'

export default Skeleton
