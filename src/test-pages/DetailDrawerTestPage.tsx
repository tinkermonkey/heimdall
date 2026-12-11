import { useState } from 'react'
import { DetailDrawer } from '../index'

/**
 * The target of tests/detail-drawer.spec.ts. The drawer carries a consumer class that adds
 * padding and a border (what House's panel does): a closed drawer must still be fully hidden,
 * whatever the consumer adds, and an open one must keep its width animation.
 */
export default function DetailDrawerTestPage() {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ padding: 24, fontFamily: 'var(--font-sans)' }}>
      <button type="button" data-testid="toggle-drawer" onClick={() => setOpen((v) => !v)}>
        {open ? 'close' : 'open'}
      </button>
      <style>{`.consumer-drawer { padding: 24px; border-left: 4px solid rgb(var(--accent-primary)); box-shadow: -4px 0 8px rgb(0 0 0 / 0.2); }`}</style>
      <div style={{ position: 'relative', marginTop: 16, height: 320, border: '1px solid rgb(var(--canvas-border))' }} data-testid="drawer-host">
        <button type="button" data-testid="behind-drawer" style={{ position: 'absolute', top: 8, right: 8 }}>
          behind the drawer
        </button>
        <DetailDrawer open={open} width={300} className="consumer-drawer" data-testid="detail-drawer">
          <p>Drawer content</p>
        </DetailDrawer>
      </div>
    </div>
  )
}
