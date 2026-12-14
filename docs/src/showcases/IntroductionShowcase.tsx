import React from 'react'
import { Button, Icon, StatGrid, StatTile } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection } from '../components/ShowcaseSection'

const mono = 'var(--font-mono)'
const fg1 = 'rgb(var(--canvas-fg-1))'
const fg2 = 'rgb(var(--canvas-fg-2))'
const border = 'rgb(var(--canvas-border))'
const link = 'rgb(var(--accent-primary-deep))'

const REPO = 'https://github.com/tinkermonkey/heimdall'

function Prose({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: '0 0 12px', fontSize: 13, color: fg2, lineHeight: 1.65, maxWidth: 720 }}>{children}</p>
}

function Code({ children }: { children: string }) {
  return (
    <pre style={{ margin: '0 0 12px', padding: '10px 12px', background: 'rgb(var(--canvas-bg-2))', border: `1px solid ${border}`, borderRadius: 6, fontFamily: mono, fontSize: 11.5, lineHeight: 1.6, color: fg2, overflowX: 'auto' }}>
      {children}
    </pre>
  )
}

function Inline({ children }: { children: string }) {
  return <code style={{ fontFamily: mono, fontSize: 12, color: fg1 }}>{children}</code>
}

function A({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} style={{ color: link }}>{children}</a>
}

export function IntroductionShowcase() {
  return (
    <div>
      <PageHeader
        name="Heimdall UI"
        description="React and TypeScript components for dense, tool-style applications, drawn as an always-dark shell around a light or dark working canvas. For developers, and the coding agents working with them, who build React apps in that style, such as the Documentation Robotics viewer and Context Studio."
      />

      <ShowcaseSection label="Two surfaces">
        <Prose>
          Every screen is built from two surfaces. The shell (the sidebar, topbar and status bar around this page) stays dark. The canvas, where the work happens, is light by default and switches to dark when the <Inline>dark-canvas</Inline> class is on <Inline>{'<body>'}</Inline>. Each color has its own value for both canvases, read from design tokens, so nothing is inverted with a filter. The moon and sun button in the topbar flips this page.
        </Prose>
      </ShowcaseSection>

      <ShowcaseSection label="Install">
        <Code>npm install @tinkermonkey/heimdall-ui</Code>
        <Prose>
          React 18 or 19 (<Inline>react</Inline> and <Inline>react-dom</Inline>) is a peer dependency. The package declares Node <Inline>{'^20.19.0 || >=22.12.0'}</Inline>. Import the stylesheet and the fonts once at the app entry:
        </Prose>
        <Code>{`import '@tinkermonkey/heimdall-ui/css'
import '@tinkermonkey/heimdall-ui/fonts'`}</Code>
        <Prose>Consumers do not need Tailwind CSS: the published styles are plain CSS over the tokens.</Prose>
      </ShowcaseSection>

      <ShowcaseSection label="A first screen" description="This code, rendered live below it.">
        <Code>{`import { Button, Icon, StatGrid, StatTile } from '@tinkermonkey/heimdall-ui'

export function Overview() {
  return (
    <>
      <StatGrid columns={3}>
        <StatTile label="Services" value={42} color="emerald" />
        <StatTile label="Errors" value={3} color="rose" />
        <StatTile label="P99 latency" value="182 ms" color="cyan" />
      </StatGrid>
      <Button variant="primary"><Icon name="plus" size={14} /> New service</Button>
    </>
  )
}`}</Code>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start', padding: 16, border: `1px solid ${border}`, borderRadius: 8 }}>
          <div style={{ alignSelf: 'stretch' }}>
            <StatGrid columns={3}>
              <StatTile label="Services" value={42} color="emerald" />
              <StatTile label="Errors" value={3} color="rose" />
              <StatTile label="P99 latency" value="182 ms" color="cyan" />
            </StatGrid>
          </div>
          <Button variant="primary"><Icon name="plus" size={14} /> New service</Button>
        </div>
      </ShowcaseSection>

      <ShowcaseSection label="What ships">
        <Prose>
          More than 100 components and their TypeScript prop types, all exported from the package root and grouped in the sidebar here. Alongside them: <Inline>GraphCanvas</Inline> with nine layouts and the headless layout engines behind them, a family of layered-graph views over one shared model, the design tokens as CSS custom properties, and the Inter and JetBrains Mono fonts, self-hosted.
        </Prose>
      </ShowcaseSection>

      <ShowcaseSection label="For coding agents">
        <Prose>
          The package ships <Inline>agent-skills/</Inline>: Claude Code skills that document every exported component (props with defaults, usage examples, gotchas). Link them into a project&apos;s <Inline>.claude/skills/</Inline> so they update with the package:
        </Prose>
        <Code>{`mkdir -p .claude/skills && for d in node_modules/@tinkermonkey/heimdall-ui/agent-skills/*; do ln -sfn "../../$d" ".claude/skills/$(basename "$d")"; done`}</Code>
      </ShowcaseSection>

      <ShowcaseSection label="Where to go next">
        <Prose>
          Start with <A href="?example=colors">Colors</A> and <A href="?example=typography">Typography</A> for the tokens, then browse the components in the sidebar. The <A href={`${REPO}#readme`}>README</A> covers theming, the build output and how to develop the library; the <A href={`${REPO}/blob/main/CHANGELOG.md`}>changelog</A> records each release, published on <A href="https://www.npmjs.com/package/@tinkermonkey/heimdall-ui">npm</A>. Bugs and requests go to <A href={`${REPO}/issues`}>GitHub issues</A>.
        </Prose>
      </ShowcaseSection>
    </div>
  )
}
