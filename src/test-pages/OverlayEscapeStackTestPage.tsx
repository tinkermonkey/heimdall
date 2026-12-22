import { useState } from 'react'
import { Button } from '../components/Button'
import { CommandPalette } from '../components/CommandPalette'
import { Lightbox } from '../components/Lightbox'
import { Modal } from '../components/Modal'
import { Popover } from '../components/Popover'

// Escape through the shared overlay stack (#744): a Popover and a CommandPalette inside a Modal, and a Popover
// inside a Lightbox. Behaviour only: the specs assert what is open after each Escape, no screenshots.

const commands = [{ id: 'go', label: 'Go somewhere', onSelect: () => {} }]

function EditPopover({ name }: { name: string }) {
  return (
    <Popover>
      <Popover.Trigger>
        <Button variant="secondary" size="sm" data-testid={`${name}-popover-trigger`}>
          Edit
        </Button>
      </Popover.Trigger>
      <Popover.Panel aria-label={`${name} popover`}>
        <div style={{ padding: 12 }} data-testid={`${name}-popover-content`}>
          <input aria-label={`${name} field`} data-testid={`${name}-popover-field`} />
        </div>
      </Popover.Panel>
    </Popover>
  )
}

export default function OverlayEscapeStackTestPage() {
  const [modalOpen, setModalOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [viewerOpen, setViewerOpen] = useState(false)

  return (
    <div style={{ padding: 24, display: 'flex', gap: 12 }}>
      <Button data-testid="open-modal" variant="secondary" onClick={() => setModalOpen(true)}>
        Open modal
      </Button>
      <Button data-testid="open-viewer" variant="secondary" onClick={() => setViewerOpen(true)}>
        Open viewer
      </Button>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Edit item">
        <div style={{ display: 'flex', gap: 12 }}>
          <EditPopover name="modal" />
          <Button data-testid="open-palette" variant="secondary" size="sm" onClick={() => setPaletteOpen(true)}>
            Open palette
          </Button>
        </div>
      </Modal>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />

      <Lightbox
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        label="Image viewer"
        index={0}
        count={1}
        onIndexChange={() => {}}
        stage={<div style={{ color: '#fff' }}>The image</div>}
        details={
          <div style={{ padding: 16 }}>
            <EditPopover name="viewer" />
          </div>
        }
      />
    </div>
  )
}
