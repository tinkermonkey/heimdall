import { useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { DropZone } from '../components/DropZone'
import { TextInput } from '../components/TextInput'
import type { RejectedFile } from '../utils/fileDrop'

// DropZone and useFileDrop (#616). The page reads its options from the query string so the spec can try each:
// ?mode=element (default window), accept=, maxBytes=, multiple=1, enabled=0, label=.
// The picker button sends its files through the same handler, as the docs ask of every use.

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: 10.5,
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
}

const tile = (i: number) => (
  <div
    key={i}
    style={{
      height: 96 + (i % 3) * 28,
      borderRadius: 8,
      border: '1px solid rgb(var(--canvas-border))',
      background: 'rgb(var(--canvas-bg-2))',
    }}
  />
)

export default function DropZoneTestPage() {
  const params = new URLSearchParams(window.location.search)
  const element = params.get('mode') === 'element'
  const accept = params.get('accept') ?? undefined
  const maxBytes = params.has('maxBytes') ? Number(params.get('maxBytes')) : undefined
  const multiple = params.get('multiple') === '1'
  const enabled = params.get('enabled') !== '0'
  const label = params.get('label') ?? undefined

  const [received, setReceived] = useState<string[]>([])
  const [rejected, setRejected] = useState<string[]>([])
  const targetRef = useRef<HTMLDivElement>(null)
  const pickerRef = useRef<HTMLInputElement>(null)

  const onFiles = (files: File[]) => setReceived((r) => [...r, ...files.map((f) => f.name)])
  const onRejected = (list: RejectedFile[]) => setRejected((r) => [...r, ...list.map((x) => `${x.file.name}:${x.reason}`)])

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 960 }}>
      <div style={eyebrow}>Image search</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <TextInput data-testid="words" aria-label="Words" placeholder="Search by words" style={{ width: 280 }} />
        <Button variant="secondary" data-testid="pick-file" onClick={() => pickerRef.current?.click()}>
          Choose a file
        </Button>
        <input
          ref={pickerRef}
          data-testid="picker-input"
          type="file"
          accept={accept}
          multiple={multiple}
          hidden
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? [])
            if (picked.length) onFiles(picked)
            e.target.value = ''
          }}
        />
        <Chip variant="neutral">{element ? 'element mode' : 'window mode'}</Chip>
      </div>

      {element ? (
        <div
          ref={targetRef}
          data-testid="drop-target"
          tabIndex={0}
          role="group"
          aria-label="Photo drop area"
          style={{
            minHeight: 200,
            padding: 24,
            borderRadius: 8,
            border: '1px solid rgb(var(--canvas-border))',
            background: 'rgb(var(--canvas-card))',
            color: 'rgb(var(--canvas-fg-2))',
            fontSize: 14,
          }}
        >
          <span data-testid="drop-target-child">Drop photos here, paste one while this area has focus, or choose a file.</span>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 }}>{Array.from({ length: 10 }, (_, i) => tile(i))}</div>
      )}

      <p data-testid="received">{received.join(', ')}</p>
      <p data-testid="rejected">{rejected.join(', ')}</p>

      <DropZone
        accept={accept}
        maxBytes={maxBytes}
        multiple={multiple}
        enabled={enabled}
        label={label}
        target={element ? targetRef : undefined}
        onFiles={onFiles}
        onRejected={onRejected}
      />
    </div>
  )
}
