import { useState } from 'react'
import {
  Modal,
  ConfirmDialog,
  Toast,
  CommandPalette,
  Drawer,
  WorkspaceSwitcherDialog,
  ToastProvider,
  useToast,
  Lightbox,
  Button,
  type ModalSize,
  type ConfirmDialogVariant,
  type ToastVariant,
} from '@tinkermonkey/heimdall-ui'
import { BareSection, AxisRow, Caption } from '../components/BareSection'
import { BareSplitPane } from './Shell'

const MODAL_SIZES: ModalSize[] = ['sm', 'md', 'lg', 'xl']
const TOAST_VARIANTS: ToastVariant[] = ['success', 'error', 'warning', 'info']
const CONFIRM_VARIANTS: ConfirmDialogVariant[] = ['primary', 'danger']

function Trigger({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <Button onClick={onClick}>{children}</Button>
}

export function BareModal() {
  const [open, setOpen] = useState<ModalSize | null>(null)
  return (
    <BareSection name="Modal">
      <AxisRow label="default">
        <Trigger onClick={() => setOpen('md')}>Open default</Trigger>
      </AxisRow>
      <AxisRow label="size">
        {MODAL_SIZES.map(size => (
          <Caption key={size} label={size}>
            <Button onClick={() => setOpen(size)}>{`Open ${size}`}</Button>
          </Caption>
        ))}
      </AxisRow>
      {open && (
        <Modal
          open
          onClose={() => setOpen(null)}
          size={open}
          title={`${open} modal`}
          subtitle="Default styling"
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(null)}>Cancel</Button>
              <Button onClick={() => setOpen(null)}>Confirm</Button>
            </>
          }
          hintFooter="Press Esc to close."
        >
          <p style={{ margin: 0 }}>
            Default modal body for size <code>{open}</code>.
          </p>
        </Modal>
      )}
    </BareSection>
  )
}

export function BareConfirmDialog() {
  const [open, setOpen] = useState<ConfirmDialogVariant | null>(null)
  return (
    <BareSection name="ConfirmDialog">
      <AxisRow label="default (danger)">
        <Button onClick={() => setOpen('danger')}>Open default</Button>
      </AxisRow>
      <AxisRow label="variant">
        {CONFIRM_VARIANTS.map(v => (
          <Caption key={v} label={v}>
            <Button onClick={() => setOpen(v)}>{`Open ${v}`}</Button>
          </Caption>
        ))}
      </AxisRow>
      {open && (
        <ConfirmDialog
          open
          variant={open}
          onClose={() => setOpen(null)}
          onConfirm={() => setOpen(null)}
          title="Delete record"
          subtitle="cls_organism"
          message={<>This will unlink 47 individuals. Continue?</>}
        />
      )}
    </BareSection>
  )
}

export function BareToast() {
  const [open, setOpen] = useState<ToastVariant | 'default' | null>(null)
  return (
    <BareSection name="Toast">
      <AxisRow label="default">
        <Button onClick={() => setOpen('default')}>Show default</Button>
      </AxisRow>
      <AxisRow label="variant">
        {TOAST_VARIANTS.map(v => (
          <Caption key={v} label={v}>
            <Button onClick={() => setOpen(v)}>{v}</Button>
          </Caption>
        ))}
      </AxisRow>
      {open && (
        <Toast
          open
          onClose={() => setOpen(null)}
          variant={open === 'default' ? undefined : open}
          title={`${open} toast`}
          subtitle="Default styling demo."
          action={{ label: 'Undo', onClick: () => setOpen(null) }}
          duration={0}
        />
      )}
    </BareSection>
  )
}

function ToastTriggers() {
  const { toast, dismiss } = useToast()
  return (
    <>
      <AxisRow label="default">
        <Button onClick={() => toast({ title: 'Saved', subtitle: 'cls_organism updated.' })}>Show default</Button>
      </AxisRow>
      <AxisRow label="variant">
        {TOAST_VARIANTS.map(v => (
          <Caption key={v} label={v}>
            <Button onClick={() => toast({ variant: v, title: `${v} toast`, subtitle: 'Default styling demo.' })}>{v}</Button>
          </Caption>
        ))}
      </AxisRow>
      <AxisRow label="action">
        <Button
          onClick={() => {
            const id = toast({
              variant: 'info',
              title: 'Record archived',
              subtitle: 'cls_organism',
              action: { label: 'Undo', onClick: () => dismiss(id) },
            })
          }}
        >
          Show with action
        </Button>
      </AxisRow>
      <AxisRow label="duration">
        <Caption label="duration=0 (stays)">
          <Button onClick={() => toast({ title: 'Stays until dismissed', duration: 0 })}>Show sticky</Button>
        </Caption>
      </AxisRow>
    </>
  )
}

export function BareToastProvider() {
  return (
    <ToastProvider>
      <BareSection name="ToastProvider">
        <ToastTriggers />
      </BareSection>
    </ToastProvider>
  )
}

const LIGHTBOX_HUES = [
  ['#fbbf24', '#b45309'],
  ['#22d3ee', '#0e7490'],
  ['#34d399', '#047857'],
  ['#a78bfa', '#5b21b6'],
]

function lightboxImage(i: number, w = 1200, h = 800): string {
  const [a, b] = LIGHTBOX_HUES[i % LIGHTBOX_HUES.length]
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.3}" cy="${h * 0.38}" r="${h * 0.14}" fill="#fff" fill-opacity="0.85"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(body)}`
}

const LIGHTBOX_IMAGES = LIGHTBOX_HUES.map((_, i) => ({
  key: `img-${i}`,
  src: lightboxImage(i),
  thumb: lightboxImage(i, 96, 96),
  alt: `Sample image ${i + 1}`,
}))

export function BareLightbox() {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const image = LIGHTBOX_IMAGES[index]
  return (
    <BareSection name="Lightbox">
      <AxisRow label="default">
        <Button onClick={() => setOpen(true)}>Open viewer</Button>
      </AxisRow>
      <Lightbox
        open={open}
        onClose={() => setOpen(false)}
        label="Image viewer"
        index={index}
        count={LIGHTBOX_IMAGES.length}
        onIndexChange={setIndex}
        stage={
          <img
            src={image.src}
            alt={image.alt}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }}
          />
        }
        thumbs={LIGHTBOX_IMAGES.map(m => ({ key: m.key, src: m.thumb, alt: m.alt }))}
        details={
          <div style={{ padding: 20 }}>
            <p style={{ margin: 0 }}>{image.alt}</p>
          </div>
        }
      />
    </BareSection>
  )
}

export function BareCommandPalette() {
  const [open, setOpen] = useState(false)
  return (
    <BareSection name="CommandPalette">
      <AxisRow label="default">
        <Button onClick={() => setOpen(true)}>Open</Button>
      </AxisRow>
      <CommandPalette
        open={open}
        onClose={() => setOpen(false)}
        commands={[
          { id: 'new', label: 'New schema', icon: 'plus', group: 'Create', onSelect: () => setOpen(false) },
          { id: 'open', label: 'Open workspace', icon: 'folder', group: 'Navigate', onSelect: () => setOpen(false) },
          { id: 'search', label: 'Search records', icon: 'search', group: 'Navigate', onSelect: () => setOpen(false) },
          { id: 'settings', label: 'Open settings', icon: 'settings', group: 'Recent', onSelect: () => setOpen(false) },
          { id: 'help', label: 'Show keyboard shortcuts', icon: 'help', group: 'Recent', onSelect: () => setOpen(false) },
        ]}
      />
    </BareSection>
  )
}

export function BareDrawer() {
  const [open, setOpen] = useState<'left' | 'right' | null>(null)
  return (
    <BareSection name="Drawer">
      <AxisRow label="default (right)">
        <Button onClick={() => setOpen('right')}>Open right</Button>
      </AxisRow>
      <AxisRow label="position">
        <Caption label="right"><Button onClick={() => setOpen('right')}>Open right</Button></Caption>
        <Caption label="left"><Button onClick={() => setOpen('left')}>Open left</Button></Caption>
      </AxisRow>
      {open && (
        <Drawer open onClose={() => setOpen(null)} position={open} title={`${open} drawer`}>
          <p style={{ margin: 0 }}>Drawer body. Default width 320px.</p>
        </Drawer>
      )}
    </BareSection>
  )
}

export function BareWorkspaceSwitcherDialog() {
  const [open, setOpen] = useState(false)
  return (
    <BareSection name="WorkspaceSwitcherDialog">
      <AxisRow label="default">
        <Button onClick={() => setOpen(true)}>Open</Button>
      </AxisRow>
      <WorkspaceSwitcherDialog
        open={open}
        onClose={() => setOpen(false)}
        onPickRecent={() => setOpen(false)}
        current={{ id: 'cur', name: 'Untitled workspace', path: '~/work/heimdall', classCount: 12, individualCount: 412 }}
        recent={[
          { id: 'a', name: 'biome-sandbox', path: '~/work/biome', classCount: 8, individualCount: 124 },
          { id: 'b', name: 'climate-eval', path: '~/work/climate', classCount: 3, individualCount: 56 },
        ]}
        onOpenFolder={() => setOpen(false)}
        onNewWorkspace={() => setOpen(false)}
        onCloneFromGit={() => setOpen(false)}
      />
    </BareSection>
  )
}

export function BareOverlays() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      <BareModal />
      <BareConfirmDialog />
      <BareToast />
      <BareToastProvider />
      <BareCommandPalette />
      <BareDrawer />
      <BareWorkspaceSwitcherDialog />
      <BareLightbox />
    </div>
  )
}

export function BareAdvancedOverlays() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      <BareCommandPalette />
      <BareDrawer />
      <BareSplitPane />
    </div>
  )
}
