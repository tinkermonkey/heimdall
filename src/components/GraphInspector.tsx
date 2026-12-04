import React from 'react'
import { Chip, type ChipVariant } from './Chip'
import { KVGrid } from './KVGrid'
import './GraphInspector.css'

export interface GraphNodeMetadata {
  id: string
  title: string
  kind?: string
  domain?: string
  description?: string
  metadata?: Record<string, string | number | boolean | null | undefined>
}

export interface RelationshipLink {
  id: string
  target: string
  targetTitle: string
  targetDomain?: string
  predicate: string
  direction: 'in' | 'out'
  /** Layered graphs: reach hop of the target (1 = direct, 2+ = followed). Hops past 1 show a `+n` badge. */
  hop?: number
  /** Layered graphs: the node and predicate the target was reached through, shown under the row. */
  via?: { id: string; title: string; predicate: string }
  /** Layered graphs: the target's layer. Its color fills the row swatch. */
  layer?: { id: string; label: string; color: string }
}

export interface GraphInspectorProps extends React.HTMLAttributes<HTMLDivElement> {
  node?: GraphNodeMetadata | null
  relationships?: RelationshipLink[]
  onNodeSelect?: (nodeId: string) => void
  /** Chip color for the node's domain label, keyed by domain. A domain with no entry renders neutral. */
  domainVariants?: Record<string, ChipVariant>
  emptyStateText?: string
  /** What a relationship's `layer` is called in the row's accessible name, singular. Default `layer`
   *  ("Navigate to Web app, API layer"). `type` for a by-type view. Match the `layerNoun` of the
   *  layered index the relationships came from. */
  layerNoun?: string
}

export const GraphInspector = React.forwardRef<HTMLDivElement, GraphInspectorProps>(
  (
    {
      node,
      relationships = [],
      onNodeSelect,
      domainVariants,
      emptyStateText = 'Select a node to inspect.',
      layerNoun = 'layer',
      className = '',
      ...props
    },
    ref
  ) => {
    const classNames = ['graph-inspector', className].filter(Boolean).join(' ')

    if (!node) {
      return (
        <div ref={ref} className={classNames} {...props}>
          <div className="graph-inspector__empty" data-testid="inspector-empty">
            {emptyStateText}
          </div>
        </div>
      )
    }

    const outgoing = relationships.filter((r) => r.direction === 'out')
    const incoming = relationships.filter((r) => r.direction === 'in')

    return (
      <div ref={ref} className={classNames} {...props}>
        <div className="graph-inspector__head">
          <div className="graph-inspector__head-eyebrow">
            {node.kind && <Chip dot={false}>{node.kind}</Chip>}
            {node.domain && (
              <Chip dot={false} variant={domainVariants?.[node.domain] ?? 'neutral'}>
                {node.domain}
              </Chip>
            )}
          </div>
          <div className="graph-inspector__title" data-testid="inspector-title">
            {node.title}
          </div>
          <div className="graph-inspector__id" data-testid="inspector-id">
            {node.id}
          </div>
        </div>

        <div className="graph-inspector__body">
          {node.description && (
            <p className="graph-inspector__description" data-testid="inspector-description">
              {node.description}
            </p>
          )}

          {node.metadata && Object.keys(node.metadata).length > 0 && (
            <KVGrid
              className="graph-inspector__kv"
              data-testid="inspector-metadata"
              rows={Object.entries(node.metadata).map(([key, value]) => ({ key, value: String(value) }))}
            />
          )}

          {outgoing.length > 0 && (
            <>
              <div className="graph-inspector__section-label">Outgoing · {outgoing.length}</div>
              <ul className="graph-inspector__rels" data-testid="inspector-outgoing">
                {outgoing.map((rel) => (
                  <li key={rel.id} className="graph-inspector__rel">
                    <span className="graph-inspector__rel-dir graph-inspector__rel-dir--out">
                      →
                    </span>
                    <span className="graph-inspector__rel-pred">{rel.predicate}</span>
                    <button
                      type="button"
                      className="graph-inspector__rel-target"
                      data-domain={rel.targetDomain}
                      onClick={() => onNodeSelect?.(rel.target)}
                      aria-label={`Navigate to ${rel.targetTitle}${rel.layer ? `, ${rel.layer.label} ${layerNoun}` : ''}`}
                      data-testid={`inspector-rel-${rel.id}`}
                    >
                      <span
                        className="graph-inspector__rel-swatch"
                        style={rel.layer ? { background: rel.layer.color } : undefined}
                      ></span>
                      <span>{rel.targetTitle}</span>
                    </button>
                    {rel.hop !== undefined && rel.hop > 1 && (
                      <span className="graph-inspector__rel-hop">+{rel.hop - 1}</span>
                    )}
                    {rel.via && (
                      <span className="graph-inspector__rel-via">
                        via {rel.via.title} · {rel.via.predicate}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {incoming.length > 0 && (
            <>
              <div className="graph-inspector__section-label">Incoming · {incoming.length}</div>
              <ul className="graph-inspector__rels" data-testid="inspector-incoming">
                {incoming.map((rel) => (
                  <li key={rel.id} className="graph-inspector__rel">
                    <span className="graph-inspector__rel-dir graph-inspector__rel-dir--in">
                      ←
                    </span>
                    <span className="graph-inspector__rel-pred">{rel.predicate}</span>
                    <button
                      type="button"
                      className="graph-inspector__rel-target"
                      data-domain={rel.targetDomain}
                      onClick={() => onNodeSelect?.(rel.target)}
                      aria-label={`Navigate to ${rel.targetTitle}${rel.layer ? `, ${rel.layer.label} ${layerNoun}` : ''}`}
                      data-testid={`inspector-rel-${rel.id}`}
                    >
                      <span
                        className="graph-inspector__rel-swatch"
                        style={rel.layer ? { background: rel.layer.color } : undefined}
                      ></span>
                      <span>{rel.targetTitle}</span>
                    </button>
                    {rel.hop !== undefined && rel.hop > 1 && (
                      <span className="graph-inspector__rel-hop">+{rel.hop - 1}</span>
                    )}
                    {rel.via && (
                      <span className="graph-inspector__rel-via">
                        via {rel.via.title} · {rel.via.predicate}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {relationships.length === 0 && (
            <div className="graph-inspector__empty-mini">No relationships yet.</div>
          )}
        </div>
      </div>
    )
  }
)

GraphInspector.displayName = 'GraphInspector'

export default GraphInspector
