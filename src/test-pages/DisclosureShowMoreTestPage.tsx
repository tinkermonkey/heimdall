import { useState } from 'react'
import { Disclosure } from '../components/Disclosure'
import { ShowMore } from '../components/ShowMore'

// Disclosure and ShowMore (#675). tests/disclosure-show-more.spec.ts screenshots each section in both
// canvases and drives the behaviour (?example=disclosure-show-more).

const eyebrow = {
  fontFamily: 'var(--font-mono)',
  fontSize: '10px',
  letterSpacing: '0.1em',
  textTransform: 'uppercase' as const,
  color: 'rgb(var(--canvas-fg-3))',
  marginBottom: '10px',
}

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: '28px' }}>
      <div style={eyebrow}>{title}</div>
      <div data-testid={testId} style={{ padding: '14px', backgroundColor: 'rgb(var(--canvas-bg))', width: '560px', boxSizing: 'border-box' }}>
        {children}
      </div>
    </section>
  )
}

const LONG_TEXT =
  'A changeset records a planned change to the model. It is staged through the dr MCP server, pressure-tested against the model with a brief and an impact report, built from its brief, and verified against an as-built changeset extracted from the code once the build is committed. When it lands, the merged model describes the merged code.'

export default function DisclosureShowMoreTestPage() {
  const [log, setLog] = useState<string[]>([])
  const [controlled, setControlled] = useState(false)
  const note = (s: string) => setLog((l) => [...l, s])

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <Section title="Disclosure open and closed" testId="disclosure-states">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <Disclosure summary={<><strong>Cancel out</strong> · added, then removed in the same changeset</>} count="3 pairs" defaultOpen>
            <code>api.endpoint.get-user</code> and two others were added and removed again, so landing changes nothing for them.
          </Disclosure>
          <Disclosure summary="Unchanged since your review · decisions carried over" count="12">Hidden</Disclosure>
          <Disclosure summary="Steps" count="7">Hidden</Disclosure>
        </div>
      </Section>

      <Section title="Disclosure quiet" testId="disclosure-quiet">
        <Disclosure summary="Identifier" variant="quiet" defaultOpen>
          <code>application.service.changeset-api</code>
        </Disclosure>
        <Disclosure summary="Raw payload" variant="quiet">
          <code>cls_4f3a</code>
        </Disclosure>
      </Section>

      <Section title="ShowMore clamp" testId="show-more">
        <ShowMore lines={3} data-testid="show-more-long">{LONG_TEXT}</ShowMore>
        <div style={{ height: '16px' }} />
        <ShowMore lines={3} data-testid="show-more-short">A short note that fits.</ShowMore>
      </Section>

      <Section title="Behaviour" testId="behaviour">
        <Disclosure summary="Uncontrolled" data-testid="d-uncontrolled" onOpenChange={(o) => note(`uncontrolled:${o}`)}>
          <span data-testid="d-uncontrolled-body">uncontrolled body</span>
        </Disclosure>
        <Disclosure summary="Controlled" data-testid="d-controlled" open={controlled} onOpenChange={(o) => { note(`controlled:${o}`); setControlled(o) }}>
          controlled body
        </Disclosure>
        <Disclosure summary="Refuses" data-testid="d-refuses" open={false} onOpenChange={(o) => note(`refuses:${o}`)}>
          refused body
        </Disclosure>
        <Disclosure summary="Lazy" lazy data-testid="d-lazy">
          <span data-testid="d-lazy-body">lazy body</span>
        </Disclosure>
        <Disclosure summary="Eager" data-testid="d-eager">
          <span data-testid="d-eager-body">eager body</span>
        </Disclosure>
        <pre data-testid="log">{log.join('\n')}</pre>
      </Section>
    </div>
  )
}
