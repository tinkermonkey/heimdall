import { ShellLayout } from '../components/ShellLayout'
import { AppTitle } from '../components/AppTitle'
import { Icon } from '../components/Icon'

// AppTitle's `mark` prop (#467) and ShellLayout's positioned canvas (#488).
export default function AppTitleMarkTestPage() {
  return (
    <ShellLayout
      appTitle={{ title: 'Custom mark', mark: <Icon name="star" size={20} style={{ color: 'rgb(var(--accent-primary))' }} /> }}
      sidebar={{ sections: [{ items: [{ id: 'home', label: 'Home', icon: 'dashboard' }] }], activeItemId: 'home' }}
      topbar={{ breadcrumbs: [{ label: 'Home' }] }}
    >
      <div id="mark-gallery" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 256 }}>
        <AppTitle title="Default mark" version="v0.1.0" />
        <AppTitle title="Custom mark" version="v0.1.0" mark={<Icon name="star" size={20} style={{ color: 'rgb(var(--accent-primary))' }} />} />
        <AppTitle title="Custom mark" collapsed mark={<Icon name="star" size={20} style={{ color: 'rgb(var(--accent-primary))' }} />} />
      </div>
      {/* Visually hidden, absolutely positioned far below the fold: the canvas is its containing block, so the page grows to hold it. */}
      <div
        data-testid="canvas-probe"
        style={{ position: 'absolute', top: '300vh', left: 0, width: 1, height: 1, overflow: 'hidden' }}
      />
    </ShellLayout>
  )
}
