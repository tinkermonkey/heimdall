import { useRef, useState } from 'react'
import { Popover, type PopoverAlign } from '../components/Popover'
import { Drawer } from '../components/Drawer'
import { ChatComposer } from '../components/ChatComposer'
import { ChatMarkdownContent } from '../components/ChatMarkdownContent'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { Icon, type IconName } from '../components/Icon'

/**
 * Slots, alignment and icons (#666, #667, #669, #673, #677, #678): Popover `align`, Drawer header
 * actions, node title and footer, ChatComposer `allowAttachments` and `inputRef`, the icons apps
 * import from other libraries, ChatMarkdownContent `linkTarget` and forwarded attributes, and
 * PageHeader's wrapping actions. Spec: tests/slots-alignment-icons.spec.ts (?example=slots-alignment-icons).
 */

const NEW_ICONS: IconName[] = [
  'externalLink',
  'arrowUpRight',
  'checkCircle',
  'alertCircle',
  'crosshair',
  'globe',
  'network',
  'gitMerge',
  'cpu',
  'mapPin',
  'grid',
  'pin',
  'bookmark',
  'wand',
]

function AlignedPopover({ align, side }: { align: PopoverAlign; side: 'left' | 'right' }) {
  return (
    <div
      data-testid={`popover-${align}-${side}`}
      style={{
        width: 420,
        height: 120,
        display: 'flex',
        justifyContent: side === 'right' ? 'flex-end' : 'flex-start',
        alignItems: 'flex-start',
        border: '1px dashed rgb(var(--canvas-border))',
        boxSizing: 'border-box',
        padding: 8,
      }}
    >
      <Popover placement="bottom" align={align} open onOpenChange={() => {}}>
        <Popover.Trigger>
          <Button variant="secondary" size="sm">
            {align}
          </Button>
        </Popover.Trigger>
        <Popover.Panel aria-label={`${align} aligned popover`}>
          <div style={{ padding: 12 }}>Panel aligned to the {align}</div>
        </Popover.Panel>
      </Popover>
    </div>
  )
}

export default function SlotsAlignmentIconsTestPage() {
  const [drawer, setDrawer] = useState<'slots' | 'bare' | null>(null)
  const [message, setMessage] = useState('')
  const composerInput = useRef<HTMLTextAreaElement>(null)

  return (
    <div
      style={{
        backgroundColor: 'rgb(var(--canvas-bg))',
        color: 'rgb(var(--canvas-fg-1))',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        gap: 32,
      }}
    >
      {/* The popovers stay open (z-index 1000), so they are hidden while a drawer (220) is, rather than drawn over it. */}
      <section style={{ visibility: drawer ? 'hidden' : 'visible' }}>
        <h2 style={{ margin: '0 0 8px', paddingLeft: 24 }}>Popover align</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
          {/* The trigger sits at the page's left edge: an end-aligned panel would leave the viewport. */}
          <AlignedPopover align="end" side="left" />
          <AlignedPopover align="end" side="right" />
          <AlignedPopover align="start" side="left" />
          <AlignedPopover align="center" side="right" />
        </div>
      </section>

      <section style={{ paddingLeft: 24 }}>
        <h2 style={{ margin: '0 0 8px' }}>Drawer slots</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={() => setDrawer('slots')}>Open slots drawer</Button>
          <Button variant="secondary" onClick={() => setDrawer('bare')}>
            Open drawer without close
          </Button>
        </div>
        <Drawer
          isOpen={drawer === 'slots'}
          onClose={() => setDrawer(null)}
          width="420px"
          title={
            <>
              <span data-testid="drawer-title-node">Edit</span> <Chip form="id-tag">cls_organism</Chip>
            </>
          }
          headerAction={
            <>
              <Button variant="ghost" size="sm">
                Revert
              </Button>
              <Button variant="danger" size="sm">
                Delete
              </Button>
            </>
          }
          footer={
            <>
              <span style={{ flex: 1, fontSize: 12, color: 'rgb(var(--canvas-fg-3))' }}>Saved 2m ago</span>
              <Button variant="ghost" size="sm" onClick={() => setDrawer(null)}>
                Cancel
              </Button>
              <Button size="sm">Save</Button>
            </>
          }
        >
          <p style={{ margin: 0 }}>The body scrolls; the footer stays pinned below it.</p>
        </Drawer>
        <Drawer
          isOpen={drawer === 'bare'}
          onClose={() => setDrawer(null)}
          width="320px"
          title="Own actions"
          hideClose
          headerAction={
            <Button variant="ghost" size="sm" onClick={() => setDrawer(null)}>
              Done
            </Button>
          }
        >
          <p style={{ margin: 0 }}>Escape and a backdrop click still close it.</p>
        </Drawer>
      </section>

      <section style={{ paddingLeft: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2 style={{ margin: 0 }}>ChatComposer</h2>
        <div data-testid="composer-default" style={{ width: 520 }}>
          <ChatComposer value="" onChange={() => {}} onSubmit={() => {}} />
        </div>
        <div data-testid="composer-no-attach" style={{ width: 520 }}>
          <ChatComposer
            value={message}
            onChange={setMessage}
            onSubmit={() => {}}
            allowAttachments={false}
            inputRef={composerInput}
          />
        </div>
        <div>
          <Button variant="secondary" size="sm" onClick={() => composerInput.current?.focus()}>
            Focus composer
          </Button>
        </div>
      </section>

      <section style={{ paddingLeft: 24 }}>
        <h2 style={{ margin: '0 0 8px' }}>Icons</h2>
        <div
          data-testid="new-icons"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7, 112px)',
            gap: 12,
            width: 'fit-content',
            padding: 16,
            border: '1px solid rgb(var(--canvas-border))',
          }}
        >
          {NEW_ICONS.map((name) => (
            <div
              key={name}
              data-testid={`icon-${name}`}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
            >
              <Icon name={name} size={24} />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'rgb(var(--canvas-fg-3))' }}>{name}</span>
            </div>
          ))}
        </div>
      </section>

      <section style={{ paddingLeft: 24, display: 'flex', flexDirection: 'column', gap: 12, width: 520 }}>
        <h2 style={{ margin: 0 }}>ChatMarkdownContent links</h2>
        <ChatMarkdownContent
          data-testid="md-default"
          content="[internal](/notes/one) and [external](https://example.com)"
        />
        <ChatMarkdownContent
          data-testid="md-by-href"
          id="note-body"
          aria-label="Note"
          linkTarget={(href) => (href?.startsWith('/') ? '_self' : '_blank')}
          content="[internal](/notes/one) and [external](https://example.com)"
        />
        <ChatMarkdownContent data-testid="md-self" linkTarget="_self" content="[both stay](https://example.com)" />
      </section>

      <section style={{ paddingLeft: 24 }}>
        <h2 style={{ margin: '0 0 8px' }}>PageHeader</h2>
        <div
          data-testid="page-header-narrow"
          style={{ width: 480, boxSizing: 'border-box', padding: '12px 16px', border: '1px solid rgb(var(--canvas-border))' }}
        >
          <PageHeader
            eyebrow="Architecture"
            title="Production deployment canvas for the platform services"
            subtitle="Services and where they run"
            actions={['Fit', 'Layout', 'Filter', 'Export', 'Share'].map((label) => (
              <Button key={label} variant="secondary" size="sm">
                {label}
              </Button>
            ))}
          />
        </div>
        <div
          data-testid="page-header-wide"
          style={{ width: 1200, boxSizing: 'border-box', padding: '12px 16px', marginTop: 16, border: '1px solid rgb(var(--canvas-border))' }}
        >
          <PageHeader
            eyebrow="Architecture"
            title="Production deployment canvas for the platform services"
            subtitle="Services and where they run"
            actions={['Fit', 'Layout', 'Filter', 'Export', 'Share'].map((label) => (
              <Button key={label} variant="secondary" size="sm">
                {label}
              </Button>
            ))}
          />
        </div>
      </section>
    </div>
  )
}
