import { useEffect, useState } from 'react'
import { Modal, ConfirmDialog, Toast, ToastProvider, useToast, CommandPalette, Popover, Tooltip, Lightbox, RowMenu, Button, Field, TextInput, Select, type PopoverAlign } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, DemoRow, PropsTable, PropRow } from '../components/ShowcaseSection'

export function ModalShowcase() {
  const [open, setOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [sizeOpen, setSizeOpen] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)

  return (
    <div>
      <PageHeader name="Modal" description="Centered dialog with backdrop. Traps focus, closes on Escape, closes on backdrop click." />
      <ShowcaseSection label="Basic modal">
        <Button onClick={() => setOpen(true)}>Open modal</Button>
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Confirm action"
          subtitle="This cannot be undone"
          footer={
            <DemoRow>
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={() => setOpen(false)}>Confirm</Button>
            </DemoRow>
          }
        >
          <p style={{ margin: 0, fontSize: 13, color: 'rgb(var(--canvas-fg-2, 55 65 81))', lineHeight: 1.65 }}>
            This is the modal body. It can contain any content — text, forms, tables. The footer slot renders below the body with a top border.
          </p>
        </Modal>
      </ShowcaseSection>
      <ShowcaseSection label="Form modal">
        <Button onClick={() => setFormOpen(true)}>Open form modal</Button>
        <Modal
          open={formOpen}
          onClose={() => setFormOpen(false)}
          title="Create class"
          footer={
            <DemoRow>
              <Button variant="ghost" size="sm" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={() => setFormOpen(false)}>Create</Button>
            </DemoRow>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Field label="Name" required>
              <TextInput placeholder="e.g. Organism" />
            </Field>
            <Field label="Identifier" hint="Auto-generated from name">
              <TextInput placeholder="life.organism" mono />
            </Field>
            <Field label="Domain">
              <Select placeholder="Choose…">
                <Select.Item value="life">life</Select.Item>
                <Select.Item value="climate">climate</Select.Item>
                <Select.Item value="software">software</Select.Item>
              </Select>
            </Field>
          </div>
        </Modal>
      </ShowcaseSection>
      <ShowcaseSection label="Size variants">
        <DemoRow>
          <Button variant="ghost" size="sm" onClick={() => setSizeOpen(true)}>Open lg modal</Button>
        </DemoRow>
        <Modal
          open={sizeOpen}
          onClose={() => setSizeOpen(false)}
          title="Large modal"
          subtitle="size='lg' — 640px wide"
          size="lg"
          footer={
            <DemoRow>
              <Button variant="ghost" size="sm" onClick={() => setSizeOpen(false)}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={() => setSizeOpen(false)}>Done</Button>
            </DemoRow>
          }
        >
          <p style={{ margin: 0, fontSize: 13, color: 'rgb(var(--canvas-fg-2, 55 65 81))', lineHeight: 1.65 }}>
            Use <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>size="lg"</code> for wider content like tables or multi-column forms. Available sizes: sm (360px), md (480px, default), lg (640px), xl (820px).
          </p>
        </Modal>
      </ShowcaseSection>
      <ShowcaseSection label="Hint footer">
        <Button variant="ghost" size="sm" onClick={() => setHintOpen(true)}>Open modal with hint</Button>
        <Modal
          open={hintOpen}
          onClose={() => setHintOpen(false)}
          title="Keyboard shortcut"
          hintFooter="Press Escape to dismiss"
          footer={
            <DemoRow>
              <Button variant="primary" size="sm" onClick={() => setHintOpen(false)}>Got it</Button>
            </DemoRow>
          }
        >
          <p style={{ margin: 0, fontSize: 13, color: 'rgb(var(--canvas-fg-2, 55 65 81))', lineHeight: 1.65 }}>
            The <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>hintFooter</code> prop renders a monospace hint strip below the footer — useful for keyboard shortcuts or contextual guidance.
          </p>
        </Modal>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="open" type="boolean" description="Controls visibility" />
          <PropRow name="onClose" type="() => void" description="Called on Escape, backdrop click, or close button" />
          <PropRow name="dismissible" type="boolean" def="true" description="When false, Escape and a backdrop click do nothing and the close button stays, dimmed and disabled" />
          <PropRow name="initialFocus" type="string" description="CSS selector, inside the dialog, for the element that takes focus on open; the first focusable element when left out or when nothing matches" />
          <PropRow name="title" type="string" description="Header title text" />
          <PropRow name="subtitle" type="string" description="Secondary line below the title" />
          <PropRow name="size" type="'sm' | 'md' | 'lg' | 'xl'" def="'md'" description="Width preset: sm 360px, md 480px, lg 640px, xl 820px" />
          <PropRow name="footer" type="ReactNode" description="Footer slot — typically action buttons" />
          <PropRow name="hintFooter" type="string" description="Monospace hint strip rendered below the footer" />
          <PropRow name="children" type="ReactNode" description="Modal body content" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function ConfirmDialogShowcase() {
  const [dangerOpen, setDangerOpen] = useState(false)
  const [primaryOpen, setPrimaryOpen] = useState(false)
  const [typedOpen, setTypedOpen] = useState(false)
  const [lastAction, setLastAction] = useState<string | null>(null)
  // Stands in for an app's async work: the dialog shows `loading` until it ends.
  const [deleting, setDeleting] = useState(false)
  useEffect(() => {
    if (!deleting) return
    const timer = setTimeout(() => {
      setDeleting(false)
      setTypedOpen(false)
      setLastAction('Deleted cls_organism')
    }, 2200)
    return () => clearTimeout(timer)
  }, [deleting])

  return (
    <div>
      <PageHeader name="ConfirmDialog" description="Specialized modal for destructive or irreversible actions. Wraps Modal with a confirm/cancel button pair." />
      <ShowcaseSection label="Variants">
        <DemoRow>
          <Button variant="danger" onClick={() => setDangerOpen(true)}>Danger (delete)</Button>
          <Button variant="secondary" onClick={() => setPrimaryOpen(true)}>Primary (confirm)</Button>
        </DemoRow>
        {lastAction && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'rgb(var(--canvas-fg-3, 107 114 128))' }}>
            Last action: {lastAction}
          </div>
        )}
        <ConfirmDialog
          open={dangerOpen}
          onClose={() => setDangerOpen(false)}
          onConfirm={() => { setLastAction('Deleted cls_organism'); setDangerOpen(false) }}
          title="Delete class"
          subtitle="This cannot be undone"
          message={<>Delete <code style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}>cls_organism</code>? 47 individuals will be unlinked.</>}
          confirmLabel="Delete"
          variant="danger"
        />
        <ConfirmDialog
          open={primaryOpen}
          onClose={() => setPrimaryOpen(false)}
          onConfirm={() => { setLastAction('Deployment confirmed'); setPrimaryOpen(false) }}
          title="Deploy to production"
          message="This will push to the production cluster. Active connections will experience a brief restart."
          confirmLabel="Deploy"
          variant="primary"
        />
      </ShowcaseSection>
      <ShowcaseSection label="Typed confirmation and pending state" description="confirmText keeps Confirm (and Enter) off until the name is typed, and the dialog opens with focus in the input. loading shows the action running: both buttons are off, Confirm spins, and Escape, the backdrop and the close button do nothing until it clears.">
        <Button variant="danger" onClick={() => setTypedOpen(true)}>Delete with typed name</Button>
        <ConfirmDialog
          open={typedOpen}
          loading={deleting}
          onClose={() => setTypedOpen(false)}
          onConfirm={() => setDeleting(true)}
          title="Delete class"
          subtitle="This cannot be undone"
          message={<>Delete <code style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}>cls_organism</code>? 47 individuals will be unlinked.</>}
          confirmLabel="Delete"
          confirmText="cls_organism"
        />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="open" type="boolean" description="Controls visibility" />
          <PropRow name="onClose" type="() => void" description="Cancel handler — called on Escape, backdrop click, or Cancel button" />
          <PropRow name="onConfirm" type="() => void" description="Confirm handler — caller is responsible for closing the dialog" />
          <PropRow name="title" type="string" description="Dialog title" />
          <PropRow name="subtitle" type="string" description="Secondary line below the title" />
          <PropRow name="message" type="ReactNode" description="Body text — state the consequence clearly" />
          <PropRow name="confirmLabel" type="string" def="'Confirm'" description="Confirm button label" />
          <PropRow name="cancelLabel" type="string" def="'Cancel'" description="Cancel button label" />
          <PropRow name="variant" type="'primary' | 'danger'" def="'danger'" description="Confirm button color" />
          <PropRow name="loading" type="boolean" def="false" description="The action is running — both buttons off, spinner on Confirm, aria-busy, and the dialog cannot be closed" />
          <PropRow name="confirmDisabled" type="boolean" def="false" description="Keeps Confirm off; Cancel still works" />
          <PropRow name="confirmText" type="string" description="Adds a &quot;Type … to confirm&quot; input; Confirm and Enter wait until it matches exactly. Cleared on close" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function ToastShowcase() {
  const [toasts, setToasts] = useState<Record<string, boolean>>({})
  const show = (key: string) => setToasts(t => ({ ...t, [key]: true }))
  const hide = (key: string) => setToasts(t => ({ ...t, [key]: false }))

  const variants = [
    { key: 'success', label: 'Success', title: 'Pipeline complete', subtitle: 'ingest_organisms ran in 4.2s', variant: 'success' as const },
    { key: 'error', label: 'Error', title: 'Sync failed', subtitle: 'Connection refused at nyx-01:5432', variant: 'error' as const },
    { key: 'warning', label: 'Warning', title: 'Memory high', subtitle: 'aether-01 at 91% — consider scaling', variant: 'warning' as const },
    { key: 'info', label: 'Info', title: 'Schema updated', subtitle: 'life.organism has 3 new fields', variant: 'info' as const },
  ]

  return (
    <div>
      <PageHeader name="Toast" description="Non-blocking notification. Auto-dismisses after `duration` ms (default 4000). Four semantic variants." />
      <ShowcaseSection label="All variants" description="Click a button to show a toast. It auto-dismisses after 4 seconds.">
        <DemoRow>
          {variants.map(v => (
            <Button key={v.key} variant="ghost" size="sm" onClick={() => show(v.key)}>{v.label}</Button>
          ))}
        </DemoRow>
        {variants.map(v => (
          <Toast
            key={v.key}
            open={!!toasts[v.key]}
            onClose={() => hide(v.key)}
            title={v.title}
            subtitle={v.subtitle}
            variant={v.variant}
            style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9999 }}
          />
        ))}
      </ShowcaseSection>
      <ShowcaseSection label="Action and pause" description="Hover the toast or tab into it: the timer pauses and resumes with the time left. The action does not close the toast.">
        <DemoRow>
          <Button variant="ghost" size="sm" onClick={() => show('action')}>Show with action</Button>
        </DemoRow>
        <Toast
          open={!!toasts.action}
          onClose={() => hide('action')}
          title="Deleted cls_organism"
          subtitle="47 individuals were unlinked."
          action={{ label: 'Undo', onClick: () => hide('action') }}
          style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9999 }}
        />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="open" type="boolean" description="Controls visibility" />
          <PropRow name="onClose" type="() => void" description="Called on dismiss or after duration" />
          <PropRow name="title" type="string" description="Primary message" />
          <PropRow name="subtitle" type="string" description="Secondary detail line" />
          <PropRow name="variant" type="'success' | 'error' | 'warning' | 'info'" def="'info'" description="Color and icon" />
          <PropRow name="duration" type="number" def="4000" description="Auto-dismiss delay in ms. Pass 0 to disable." />
          <PropRow name="icon" type="IconName" description="Override the default variant icon" />
          <PropRow name="action" type="{ label: string; onClick: () => void }" description="One text button under the message. Does not dismiss the toast." />
          <PropRow name="pauseOnInteraction" type="boolean" def="true" description="Pauses the auto-dismiss timer while hovered or focused; resumes with the time left." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

function ToastProviderDemo() {
  const { toast, dismiss } = useToast()
  return (
    <DemoRow>
      <Button variant="ghost" size="sm" onClick={() => toast({ variant: 'success', title: 'Class saved', subtitle: 'cls_organism' })}>Success (4 s)</Button>
      <Button variant="ghost" size="sm" onClick={() => toast({ variant: 'error', title: 'Apply failed', subtitle: '3 operations are stale. Refresh the run.' })}>Error (stays)</Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          const id = toast({
            title: 'Deleted cls_organism',
            subtitle: '47 individuals were unlinked.',
            action: { label: 'Undo', onClick: () => dismiss(id) },
          })
        }}
      >
        With action (8 s)
      </Button>
    </DemoRow>
  )
}

export function ToastProviderShowcase() {
  return (
    <div>
      <PageHeader name="ToastProvider" description="Wrap the app once and call useToast() anywhere below it. Toasts stack bottom-right, newest at the bottom, and run the width of a phone." />
      <ShowcaseSection label="Show toasts" description="Several at once stack. Errors stay until dismissed; a toast with an action lasts 8 seconds and pauses on hover or focus. Announcements are polite, assertive for errors.">
        <ToastProvider>
          <ToastProviderDemo />
        </ToastProvider>
      </ShowcaseSection>
      <ShowcaseSection label="useToast()">
        <PropsTable>
          <PropRow name="toast" type="(options) => string" description="Shows a toast and returns its id." />
          <PropRow name="dismiss" type="(id: string) => void" description="Removes that toast." />
        </PropsTable>
      </ShowcaseSection>
      <ShowcaseSection label="toast() options">
        <PropsTable>
          <PropRow name="variant" type="'success' | 'error' | 'warning' | 'info'" def="'info'" description="Color and icon" />
          <PropRow name="title" type="string" description="Primary message" />
          <PropRow name="subtitle" type="string" description="Secondary detail line" />
          <PropRow name="duration" type="number" def="4000" description="Auto-dismiss delay in ms; 0 keeps it. Default 0 for error and 8000 with an action. An explicit value wins." />
          <PropRow name="action" type="{ label: string; onClick: () => void }" description="One text button under the message. Does not dismiss the toast; call dismiss(id)." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

const ENTITIES = ['life.organism', 'life.individual', 'life.population', 'schema.class', 'schema.relation']

// A match with its highlight drawn: a node label, filtered by the app rather than by the palette.
function highlight(text: string, query: string) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  )
}

export function CommandPaletteShowcase() {
  const [open, setOpen] = useState(false)
  const [lastCommand, setLastCommand] = useState<string | null>(null)
  const [entityOpen, setEntityOpen] = useState(false)
  const [query, setQuery] = useState('')
  const entityCommands = ENTITIES.filter((id) => id.includes(query.toLowerCase())).map((id) => ({
    id,
    label: highlight(id, query),
    icon: 'data' as const,
    onSelect: () => setLastCommand(id),
  }))

  const commands = [
    { id: 'open-graph', label: 'Graph view', description: 'Switch to graph visualization', icon: 'graph' as const, group: 'Navigate', onSelect: () => setLastCommand('Graph view') },
    { id: 'search-individuals', label: 'Search individuals', description: 'Full-text search across all records', icon: 'search' as const, group: 'Navigate', onSelect: () => setLastCommand('Search individuals') },
    { id: 'settings', label: 'Open settings', description: 'Workspace preferences', icon: 'settings' as const, group: 'Navigate', onSelect: () => setLastCommand('Open settings') },
    { id: 'new-class', label: 'Create class', description: 'Add a new schema class', icon: 'plus' as const, group: 'Actions', onSelect: () => setLastCommand('Create class') },
    { id: 'run-pipeline', label: 'Run pipeline', description: 'Execute a data pipeline', icon: 'pipeline' as const, group: 'Actions', onSelect: () => setLastCommand('Run pipeline') },
    { id: 'export', label: 'Export data', description: 'Download current view as CSV or JSON', icon: 'download' as const, group: 'Actions', onSelect: () => setLastCommand('Export data') },
  ]

  return (
    <div>
      <PageHeader name="CommandPalette" description="⌘K-style command launcher. Filters a list of commands by substring, or lists what the app gives it. Keyboard navigable (↑↓ Enter Escape)." />
      <ShowcaseSection label="Interactive demo">
        <DemoRow>
          <Button onClick={() => setOpen(true)}>
            Open command palette
            <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, marginLeft: 8, opacity: 0.6 }}>⌘K</span>
          </Button>
        </DemoRow>
        {lastCommand && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'rgb(var(--canvas-fg-3, 107 114 128))' }}>
            Last selected: {lastCommand}
          </div>
        )}
        <CommandPalette
          open={open}
          onClose={() => setOpen(false)}
          commands={commands}
          placeholder="Search or run command…"
        />
      </ShowcaseSection>
      <ShowcaseSection label="Controlled query, app-side filtering and node labels">
        <DemoRow>
          <Button
            onClick={() => {
              setQuery('life')
              setEntityOpen(true)
            }}
          >
            Open with the query "life"
          </Button>
        </DemoRow>
        <CommandPalette
          open={entityOpen}
          onClose={() => setEntityOpen(false)}
          commands={entityCommands}
          query={query}
          onQueryChange={setQuery}
          filter={false}
          placeholder="Search entities…"
        />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="open" type="boolean" description="Controls visibility" />
          <PropRow name="onClose" type="() => void" description="Called on Escape or backdrop click" />
          <PropRow name="commands" type="Command[]" description="Array of { id, label, description?, searchText?, icon?, group?, onSelect }. label and description can be nodes" />
          <PropRow name="Command.searchText" type="string" description="Matched by the built-in filter; needed when label is a node" />
          <PropRow name="query" type="string" description="Controls the search text. The palette calls onQueryChange and shows what you pass back; clear it yourself on close" />
          <PropRow name="defaultQuery" type="string" def="''" description="Starting text when uncontrolled: taken each time the palette opens, and again on close and after a selection" />
          <PropRow name="onQueryChange" type="(query: string) => void" description="Called on every change of the input" />
          <PropRow name="filter" type="false | (command, query) => boolean" description="false lists commands as given (the app filters); a function decides per command; left out, the built-in substring match applies" />
          <PropRow name="...divProps" type="HTMLAttributes<HTMLDivElement>" description="className, data-testid and aria-* go on the role=dialog element (data-testid='command-palette' by default)" />
          <PropRow name="Command.group" type="string" description="Optional section. Commands sharing a group render under one header, in first-appearance order." />
          <PropRow name="placeholder" type="string" def="'Search commands…'" description="Search input placeholder" />
          <PropRow name="emptyMessage" type="string" def="'No commands found'" description="Message shown when no commands match the search query" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

function AlignDemo({ align, justify }: { align: PopoverAlign; justify: 'flex-start' | 'flex-end' | 'center' }) {
  return (
    <div style={{ width: 360, display: 'flex', justifyContent: justify, padding: 8, border: '1px dashed rgb(var(--canvas-border))', borderRadius: 6 }}>
      <Popover placement="bottom" align={align}>
        <Popover.Trigger>
          <Button variant="secondary" size="sm">align="{align}"</Button>
        </Popover.Trigger>
        <Popover.Panel aria-label={`Popover aligned to the ${align}`}>
          <div style={{ padding: 12 }}>Panel aligned to the {align}</div>
        </Popover.Panel>
      </Popover>
    </div>
  )
}

export function PopoverShowcase() {
  return (
    <div>
      <PageHeader name="Popover" description="Click-to-open, non-modal panel anchored to a trigger. A compound component: Popover, Popover.Trigger and Popover.Panel." />
      <ShowcaseSection label="Placement" description="placement picks the side of the trigger the panel opens on; it flips to the opposite side at the viewport edge.">
        <DemoRow>
          {(['top', 'bottom', 'left', 'right'] as const).map(side => (
            <div key={side} style={{ padding: '56px 120px' }}>
              <Popover placement={side}>
                <Popover.Trigger>
                  <Button variant="secondary" size="sm">{side}</Button>
                </Popover.Trigger>
                <Popover.Panel aria-label={`Popover on the ${side}`}>
                  <div style={{ padding: 12 }}>Opens {side}</div>
                </Popover.Panel>
              </Popover>
            </div>
          ))}
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Alignment" description="align lines the panel's start or end edge up with the trigger's, for a trigger at the edge of a column. The default, center, centres the panel on the trigger. A start or end panel that would leave the viewport swaps to the other edge.">
        <DemoRow>
          <AlignDemo align="start" justify="flex-start" />
          <AlignDemo align="center" justify="center" />
          <AlignDemo align="end" justify="flex-end" />
        </DemoRow>
        <div style={{ height: 80 }} />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="placement" type="'top' | 'bottom' | 'left' | 'right'" def="'bottom'" description="Side of the trigger the panel opens on" />
          <PropRow name="align" type="'start' | 'center' | 'end'" def="'center'" description="Which trigger edge the panel lines up with: start is the left edge (top for left and right placements), end the right edge (bottom)" />
          <PropRow name="offset" type="number" def="8" description="Gap between trigger and panel in px" />
          <PropRow name="open" type="boolean" description="Controlled open state; requires onOpenChange" />
          <PropRow name="onOpenChange" type="(open: boolean) => void" description="Open-state change handler; required with open" />
          <PropRow name="disableOutsideClick" type="boolean" def="false" description="Keep open on outside mousedown" />
          <PropRow name="autoFocus" type="boolean" def="false" description="Focus the first focusable element in the panel on open" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function TooltipShowcase() {
  const [pinned, setPinned] = useState(true)
  const clip = { width: 280, height: 64, overflow: 'hidden', padding: 8, border: '1px dashed rgb(var(--canvas-border))', borderRadius: 6 } as const
  return (
    <div>
      <PageHeader name="Tooltip" description="Short hover or focus hint on a single child. The card renders in a portal on document.body, so a panel with overflow: hidden doesn't clip it." />
      <ShowcaseSection label="Placement" description="placement picks the preferred side. The card flips to a side with room, stays inside the viewport and follows the trigger on scroll and resize.">
        <DemoRow>
          {(['top', 'bottom', 'left', 'right'] as const).map(side => (
            <Tooltip key={side} content={`Opens ${side}`} placement={side}>
              <Button variant="secondary" size="sm">{side}</Button>
            </Tooltip>
          ))}
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Inside overflow: hidden" description="Both triggers sit in a 64px-high box that clips its content. The default card is drawn over the page; portal={false} keeps the card inside the wrapper, where the box clips it.">
        <DemoRow>
          <div style={clip}>
            <Tooltip content={<>Delete <code>cls_organism</code>? 47 individuals will be unlinked.</>} delay={0}>
              <Button variant="secondary" size="sm">Portal (default)</Button>
            </Tooltip>
          </div>
          <div style={clip}>
            <Tooltip content={<>Delete <code>cls_organism</code>? 47 individuals will be unlinked.</>} delay={0} portal={false}>
              <Button variant="secondary" size="sm">portal=false</Button>
            </Tooltip>
          </div>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Dismiss, hover and describedby" description="Focus the button or hover it, then press Escape: the card hides and focus stays. The pointer can move onto the card. Tab to the button and the card stays while the pointer passes over it and off; blur or Escape hides it. After a mouse click the card hides when the pointer leaves. The trigger's own aria-describedby is kept, with the tooltip id appended.">
        <DemoRow>
          <div>
            <p id="tooltip-demo-hint" style={{ margin: '0 0 8px', fontSize: 12 }}>Removes the class from the schema.</p>
            <Tooltip content="Unlinks 47 individuals." delay={0}>
              <Button variant="secondary" size="sm" aria-describedby="tooltip-demo-hint">Delete class</Button>
            </Tooltip>
          </div>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Controlled, with onOpenChange" description="open is the app's, and onOpenChange is how the tooltip asks it to change: hover and focus ask to show it, and pointer leave (not while keyboard focus that arrived on the trigger is still there), blur and Escape ask to hide it. This one starts shown; press Escape or move off the button, and the app hides it. Without onOpenChange, a controlled tooltip takes none of these and stays off the Escape stack.">
        <DemoRow>
          <Tooltip content="Unlinks 47 individuals." open={pinned} onOpenChange={setPinned} delay={0}>
            <Button variant="secondary" size="sm">Delete class</Button>
          </Tooltip>
          <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)' }}>open = {String(pinned)}</span>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="content" type="ReactNode" description="Card body; null or undefined shows nothing" />
          <PropRow name="children" type="ReactElement" description="The single trigger. Its own aria-describedby is kept while the tooltip shows, with the tooltip's id appended" />
          <PropRow name="placement" type="'top' | 'bottom' | 'left' | 'right'" def="'top'" description="Preferred side; flips to one with room and stays inside the viewport" />
          <PropRow name="delay" type="number" def="200" description="Show delay in ms (uncontrolled only)" />
          <PropRow name="offset" type="number" def="6" description="Gap between trigger and card in px" />
          <PropRow name="portal" type="boolean" def="true" description="Render the card in a portal on document.body. false keeps it inside the wrapper, clipped by an overflow ancestor" />
          <PropRow name="open" type="boolean" description="Controlled visibility. With no onOpenChange it ignores hover, focus and Escape, and is not on the Escape stack" />
          <PropRow name="defaultOpen" type="boolean" def="false" description="Whether an uncontrolled tooltip starts shown" />
          <PropRow name="onOpenChange" type="(open: boolean) => void" description="Fires on every show and dismissal (hover or focus show, pointer leave unless keyboard focus that arrived on the trigger is still there, blur, Escape, disabled). Controlled with this callback, they are requests, and Escape reaches it while the tooltip is shown" />
          <PropRow name="disabled" type="boolean" def="false" description="Suppresses the tooltip" />
          <PropRow name="id" type="string" description="Id of the card, for a trigger elsewhere that references it with aria-describedby" />
          <PropRow name="className" type="string" description="Extra class on the card" />
          <PropRow name="ref" type="Ref<HTMLSpanElement>" description="Forwarded to the .tooltip-wrapper span around the trigger" />
          <PropRow name="...divProps" type="HTMLAttributes<HTMLDivElement>" description="data-testid, aria-* and style go on the card (role=tooltip)" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

// Inline SVG, so the page needs no image files.
const LIGHTBOX_HUES = [['#fbbf24', '#b45309'], ['#22d3ee', '#0e7490'], ['#34d399', '#047857'], ['#a78bfa', '#5b21b6'], ['#fb7185', '#9f1239']]
function lightboxImage(i: number, size: number): string {
  const [a, b] = LIGHTBOX_HUES[i % LIGHTBOX_HUES.length]
  const w = size
  const h = Math.round(size * 0.66)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.3}" cy="${h * 0.38}" r="${h * 0.14}" fill="#fff" fill-opacity="0.85"/><path d="M0 ${h} L${w * 0.38} ${h * 0.55} L${w * 0.62} ${h * 0.78} L${w * 0.8} ${h * 0.6} L${w} ${h * 0.82} L${w} ${h} Z" fill="#000" fill-opacity="0.35"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}
const LIGHTBOX_IMAGES = LIGHTBOX_HUES.map((_, i) => ({ key: `img-${i}`, src: lightboxImage(i, 1200), thumb: lightboxImage(i, 96), alt: `Sample image ${i + 1}` }))

export function LightboxShowcase() {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const [generating, setGenerating] = useState(false)
  const image = LIGHTBOX_IMAGES[index]
  return (
    <div>
      <PageHeader name="Lightbox" description="A full-window image viewer frame. The app renders the image into the stage; the Lightbox owns the scrim, previous and next, the keys, touch swipe, the filmstrip, the counter and focus." />
      <ShowcaseSection label="Viewer" description="Arrow keys, Home and End move and stop at the ends; a field or menu in the details keeps its keys; Escape closes an open menu first, then the viewer. Press G to toggle the pending cell. On a phone the surface fills the screen, the filmstrip goes and the details sit below the stage.">
        <DemoRow>
          <Button onClick={() => setOpen(true)}>Open viewer</Button>
        </DemoRow>
        <Lightbox
          open={open}
          onClose={() => setOpen(false)}
          label="Image viewer"
          index={index}
          count={LIGHTBOX_IMAGES.length}
          onIndexChange={setIndex}
          counter={`${index + 1} / ${LIGHTBOX_IMAGES.length} · All`}
          stage={<img src={image.src} alt={image.alt} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block', borderRadius: 4 }} />}
          thumbs={LIGHTBOX_IMAGES.map((m) => ({ key: m.key, src: m.thumb, alt: m.alt }))}
          pending={generating ? { at: LIGHTBOX_IMAGES.length, label: 'Generating image' } : null}
          shortcuts={{ g: () => setGenerating((g) => !g) }}
          details={
            <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 15.5, fontWeight: 600, color: 'rgb(var(--canvas-fg-1))' }}>{image.alt}</div>
              <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>The details column is the app's: what the image is and what can be done with it.</div>
              <TextInput aria-label="Caption" defaultValue="Ridge at dusk" />
              <div>
                <RowMenu
                  actions={[{ id: 'download', label: 'Download', icon: 'download' }, { type: 'separator' }, { id: 'delete', label: 'Delete', icon: 'trash', danger: true }]}
                  onAction={() => {}}
                  triggerLabel="Image actions"
                />
              </div>
            </div>
          }
        />
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="open" type="boolean" description="Whether the viewer is shown" />
          <PropRow name="onClose" type="() => void" description="Escape (topmost overlay only), the close button and a click on the scrim" />
          <PropRow name="label" type="string" description="The dialog's accessible name" />
          <PropRow name="index" type="number" description="Position of the shown image, 0-based" />
          <PropRow name="count" type="number" description="How many images there are" />
          <PropRow name="onIndexChange" type="(index: number) => void" description="The position a key, swipe, button or thumbnail asks for; never outside the set" />
          <PropRow name="stage" type="ReactNode" description="The image, drawn by the app as large as fits" />
          <PropRow name="details" type="ReactNode" description="The column beside the stage, below it on a phone; no padding of its own" />
          <PropRow name="counter" type="ReactNode" def="'3 / 12'" description="The counter over the stage, in a polite live region" />
          <PropRow name="thumbs" type="{ key, src, alt }[]" description="The filmstrip; not drawn for one image or on a phone" />
          <PropRow name="pending" type="{ at, label }" description="A dashed placeholder cell before thumbs[at]" />
          <PropRow name="shortcuts" type="Record<string, () => void>" description="Single keys (lower case) the app handles; ignored in fields and menus" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
