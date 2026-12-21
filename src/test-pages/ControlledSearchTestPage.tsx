import { useEffect, useRef, useState } from 'react'
import { Topbar } from '../components/Topbar'
import { Button } from '../components/Button'
import { CommandPalette, type Command } from '../components/CommandPalette'

const ENTITIES = ['life.organism', 'life.individual', 'schema.class', 'schema.relation']

// A highlighted match, as an app searching elsewhere would draw it.
const highlight = (text: string, query: string) => {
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

// Topbar search controlled by the page (cleared, submitted, focused from a button and a shortcut), and a
// CommandPalette that opens with a query, reports each keystroke and shows results filtered by the page.
export default function ControlledSearchTestPage() {
  const [search, setSearch] = useState('')
  const [submitted, setSubmitted] = useState<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [typed, setTyped] = useState<string[]>([])
  const [chosen, setChosen] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement === document.body) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const commands: Command[] = ENTITIES.filter((id) => id.includes(query.toLowerCase())).map((id) => ({
    id,
    label: highlight(id, query),
    description: <span className="entity-kind">entity</span>,
    onSelect: () => setChosen(id),
  }))

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'rgb(var(--canvas-bg))' }}>
      <Topbar
        breadcrumbs={[{ label: 'Search' }]}
        searchPlaceholder="Search entities"
        searchValue={search}
        onSearch={setSearch}
        onSearchSubmit={(value) => setSubmitted((s) => [...s, value])}
        searchRef={searchRef}
        searchInputProps={{ 'data-testid': 'page-search' }}
      >
        <Button variant="ghost" size="sm" data-testid="clear-search" onClick={() => setSearch('')}>
          Clear
        </Button>
        <Button variant="ghost" size="sm" data-testid="focus-search" onClick={() => searchRef.current?.focus()}>
          Focus
        </Button>
      </Topbar>
      <div style={{ padding: 24, display: 'grid', gap: 12, color: 'rgb(var(--canvas-fg-1))' }}>
        <div data-testid="search-state">{search}</div>
        <div data-testid="submitted">{submitted.join('|')}</div>
        <div>
          <Button
            data-testid="open-palette"
            onClick={() => {
              setQuery('life')
              setOpen(true)
            }}
          >
            Open with query
          </Button>
        </div>
        <div data-testid="typed">{typed.join('|')}</div>
        <div data-testid="chosen">{chosen}</div>
      </div>
      <CommandPalette
        isOpen={open}
        onClose={() => setOpen(false)}
        commands={commands}
        query={query}
        onQueryChange={(q) => {
          setQuery(q)
          setTyped((t) => [...t, q])
        }}
        filter={false}
        data-testid="entity-palette"
      />
    </div>
  )
}
