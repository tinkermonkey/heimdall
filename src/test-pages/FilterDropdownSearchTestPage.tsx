import { useState } from 'react'
import { FilterDropdown } from '../components/FilterDropdown'

const LAYERS = ['motivation', 'business', 'security', 'application', 'technology', 'api', 'data-model', 'datastore', 'ux', 'navigation', 'apm', 'testing']
const KINDS = ['entity', 'relationship', 'attribute', 'graph']

export default function FilterDropdownSearchTestPage() {
  const [layers, setLayers] = useState<string[]>(['api'])
  const [kind, setKind] = useState<string[]>(['entity'])

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <h1 style={{ color: 'rgb(var(--canvas-fg-1))', marginBottom: '32px' }}>FilterDropdown search</h1>

      <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '16px' }}>
        <span data-testid="checkbox-search">
          <FilterDropdown
            searchable
            searchAriaLabel="Search layers"
            searchPlaceholder="Search layers..."
            defaultValue={['api']}
            onChange={setLayers}
          >
            <FilterDropdown.Trigger label="Layers" summary={layers.length === 0 ? 'None' : `${layers.length} selected`} />
            <FilterDropdown.Panel>
              <FilterDropdown.Section title="Model">
                {LAYERS.slice(0, 6).map((l) => (
                  <FilterDropdown.Checkbox key={l} value={l} label={l} />
                ))}
              </FilterDropdown.Section>
              <FilterDropdown.Section title="Views">
                {LAYERS.slice(6).map((l) => (
                  <FilterDropdown.Checkbox key={l} value={l} label={l} />
                ))}
              </FilterDropdown.Section>
            </FilterDropdown.Panel>
          </FilterDropdown>
        </span>

        <span data-testid="radio-search">
          <FilterDropdown mode="radio" searchable searchAriaLabel="Search kinds" defaultValue={['entity']} onChange={setKind}>
            <FilterDropdown.Trigger label="Kind" summary={kind[0] ?? 'Any'} />
            <FilterDropdown.Panel>
              <FilterDropdown.Section>
                {KINDS.map((k) => (
                  <FilterDropdown.Radio key={k} value={k} label={k} />
                ))}
              </FilterDropdown.Section>
            </FilterDropdown.Panel>
          </FilterDropdown>
        </span>
      </div>

      <div data-testid="layers-selected" style={{ color: 'rgb(var(--canvas-fg-2))', fontSize: '13px' }}>
        {layers.length === 0 ? 'none' : [...layers].sort().join(',')}
      </div>
      <div data-testid="kind-selected" style={{ color: 'rgb(var(--canvas-fg-2))', fontSize: '13px' }}>
        {kind[0] ?? 'none'}
      </div>
    </div>
  )
}
