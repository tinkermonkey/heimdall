import { useLayoutEffect, useRef, useState } from 'react'
import { usePanZoom } from '../hooks/usePanZoom'
import { GraphToolbar } from '../components/GraphToolbar'

// A custom diagram with no GraphCanvas: usePanZoom frames the content in a layout effect on mount
// (zoomTo + panTo), and the stock GraphToolbar drives it through its `controls` prop.
export default function PanZoomMountTestPage() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [locked, setLockedState] = useState(false)
  const pz = usePanZoom({ containerRef, locked })
  const { zoomTo, panTo, viewport } = pz

  useLayoutEffect(() => {
    zoomTo(2)
    panTo(40, 50)
  }, [zoomTo, panTo])

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div data-testid="pz-viewport" style={{ padding: '8px 12px', fontSize: 12 }}>
        {JSON.stringify(viewport)}
      </div>
      <div ref={containerRef} {...pz.bind} data-testid="pz-container" style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <svg width="100%" height="100%">
          <g data-testid="pz-content" transform={pz.transform}>
            <rect x={0} y={0} width={100} height={60} fill="none" stroke="currentColor" />
          </g>
        </svg>
        <GraphToolbar
          controls={{
            zoomBy: (factor) => zoomTo(pz.viewport.zoom * factor),
            zoomToFit: () => {
              zoomTo(1)
              panTo(0, 0)
            },
            locked,
            setLocked: setLockedState,
            isFullscreen: false,
            toggleFullscreen: () => {},
          }}
        />
      </div>
    </div>
  )
}
