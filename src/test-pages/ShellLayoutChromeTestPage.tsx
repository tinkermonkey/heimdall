import { ShellLayout, type ShellLayoutProps } from '../components/ShellLayout'
import { Icon } from '../components/Icon'

// ShellLayout with no sidebar (#608, #609). `?variant=`: `default` (a sidebar), `no-sidebar`
// (`sidebar={{ hide: true }}`, the app title given: only its mark is drawn, in the topbar),
// `sidebar-false` (`sidebar={false}`), `custom-mark` (no sidebar, the app's own mark),
// `no-title` (no sidebar, `appTitle` left out).
type Variant = 'default' | 'no-sidebar' | 'sidebar-false' | 'custom-mark' | 'no-title'

const sections = [
  { title: 'Workspace', items: [{ id: 'board', label: 'Board', icon: 'dashboard' as const }] },
]

export default function ShellLayoutChromeTestPage() {
  const variant = (new URLSearchParams(window.location.search).get('variant') ?? 'default') as Variant
  const common: ShellLayoutProps = {
    appTitle: { title: 'Image board' },
    topbar: { breadcrumbs: [{ label: 'Image board' }, { label: 'Board' }] },
    statusbar: { left: <span>ready</span> },
  }
  const page = <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }}>board_page</div>

  switch (variant) {
    case 'no-sidebar':
      return <ShellLayout {...common} sidebar={{ hide: true }}>{page}</ShellLayout>
    case 'sidebar-false':
      return <ShellLayout {...common} sidebar={false}>{page}</ShellLayout>
    case 'custom-mark':
      return (
        <ShellLayout
          {...common}
          appTitle={{ title: 'Image board', mark: <Icon name="star" size={20} style={{ color: 'rgb(var(--accent-primary))' }} /> }}
          sidebar={{ hide: true }}
        >
          {page}
        </ShellLayout>
      )
    case 'no-title':
      return <ShellLayout {...common} appTitle={undefined} sidebar={{ hide: true }}>{page}</ShellLayout>
    default:
      return <ShellLayout {...common} sidebar={{ sections, activeItemId: 'board' }}>{page}</ShellLayout>
  }
}
