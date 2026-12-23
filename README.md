# Heimdall UI

Heimdall UI (`@tinkermonkey/heimdall-ui`) is the production component library for the Heimdall design system: React and TypeScript components for dense, tool-style applications, drawn as an always-dark shell around a light or dark working canvas. It is for developers, and the coding agents working with them, who build React apps in that style, such as the Documentation Robotics viewer and Context Studio.

**Every component, live:** the component showcase at https://tinkermonkey.github.io/heimdall/ (built from `docs/` on every push to `main`).

## Install

```bash
npm install @tinkermonkey/heimdall-ui
```

React 18 or 19 (`react` and `react-dom`) is a peer dependency. The package declares Node `^20.19.0 || >=22.12.0`.

Import the stylesheet and the fonts once at the app entry:

```ts
import '@tinkermonkey/heimdall-ui/css'
import '@tinkermonkey/heimdall-ui/fonts'
```

## Example

```tsx
import { Button, Icon, StatGrid, StatTile } from '@tinkermonkey/heimdall-ui'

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
}
```

This renders a row of three stat tiles, each with a colored bar on its left edge and a mono uppercase label over the value, then a primary button with a plus icon. The canvas is light by default; add the `dark-canvas` class to `<body>` to switch every canvas color to its dark value:

```ts
document.body.classList.add('dark-canvas')
```

## What ships

More than 100 components and their TypeScript prop types, all exported from the package root. The [agent skills](#agent-skills) table below lists them by category. Alongside the components:

- **Graph views.** `GraphCanvas` with nine layouts (`manual`, `force`, `organic`, `orthogonal`, `galaxy`, `force-clustered`, `radial-tree`, `layer-lanes`, `compound`), the headless layout engines behind them, and a family of layered-graph views (`LayerStack`, `AdjacencyMatrix`, `HivePlot`, `LayeredGraphExplorer`) over one shared model.
- **Design tokens** as CSS custom properties, in `src/tokens/tokens.css`. See [Design tokens](#design-tokens).
- **Fonts:** Inter and JetBrains Mono, self-hosted. See [Font files](#font-files).
- **Agent skills** for coding agents. See [Agent skills](#agent-skills).

The published CSS is plain CSS, one stylesheet per component module, built on the tokens. Tailwind CSS is used only by this repo's own dev app (`src/index.css`); consumers do not need it.

## Agent skills

The package ships `agent-skills/`: Claude Code skills that document every exported component (props with defaults, usage examples, gotchas) for coding agents building on Heimdall. Link them into a consumer project's `.claude/skills/` so they update with the package:

```bash
mkdir -p .claude/skills && for d in node_modules/@tinkermonkey/heimdall-ui/agent-skills/*; do ln -sfn "../../$d" ".claude/skills/$(basename "$d")"; done
```

| Skill | Covers |
| ----- | ------ |
| `heimdall-primitives` | Icon, Skeleton, Avatar, Button, Chip, Badge, StatusBadge, VersionPill, SegmentedControl |
| `heimdall-inputs` | TextInput, TextArea, NumberInput, Select, TriState, Checkbox, RadioGroup, Radio, Field, FilterDropdown, EntityPicker, KeyValueEditor, OrderedList, RelationshipBuilder, DropZone, `useFileDrop` |
| `heimdall-data-display` | StatTile, StatGrid, Table, Pagination, KVGrid, InspectorPanel, ResultCard, AssetCard, ImageTile, AssetGrid, MasonryGrid, MapCanvas, EmptyState |
| `heimdall-navigation` | NavItem, Sidebar, Topbar, TabBar |
| `heimdall-shell` | AppTitle, Titlebar, Statusbar, ShellLayout, ShellPage |
| `heimdall-overlays` | Modal, ConfirmDialog, Toast, ToastProvider, Tooltip, Popover, CommandPalette, WorkspaceSwitcherDialog, Drawer, BottomSheet, Lightbox |
| `heimdall-layout` | Panel, Disclosure, ShowMore, SplitPane, PaneRail, `useMediaQuery` |
| `heimdall-charts` | ChartWrapper, Sparkline, LineChart, BarChart, BarV, BarH, StackedBar, Donut, Heatmap, StatusTimeline, ProgressBar, MetricRow |
| `heimdall-page-patterns` | PageHeader, FilterBar, ActivityTimeline, AlertStrip, QuickAccessGrid, QuickAccessTile, ConfigTile, PipelineCard, FormCallout, RowMenu |
| `heimdall-chat` | ChatMessage, ToolBlock, ThinkingBlock, ChatDivider, ChatSuggestions, ChatComposer, ChatContainer, ChatMarkdownContent |
| `heimdall-graph` | GraphCanvas and its parts, the headless layout engines (including the `OrthogonalLayout` class), HierarchyTree, DetailDrawer, the layered graph views (LayerStack, AdjacencyMatrix, HivePlot, LayeredGraphExplorer) and their controls, BranchMap |
| `heimdall-observability` | TraceViewer (with OTLP and X-Ray adapters), LogStream, DiffViewer, HashSetDiff, SideBySideDiff, VersionTimeline, LineageRail |
| `heimdall-planning` | Calendar, MiniCalendar, KanbanBoard |

`npm run check:skills` fails when an exported component or utility has no skill coverage, or when a props table names a prop the code doesn't have or leaves one out. The category list lives in `.claude/commands/refine-component-skills.md`.

## Design tokens

### Two surfaces

Every screen is built from two surfaces:

- **Shell:** always dark slate navy (`--shell-bg`, `#0f1729`), for the chrome around the work.
- **Canvas:** light by default (`--canvas-bg`, `#ffffff`), dark (`#0b1426`) under `body.dark-canvas`.

Components read the tokens, so they need no conditional rendering for either canvas mode. Dark canvas overrides every `--canvas-*` token explicitly rather than inverting colors.

### Accent and status colors

Color tokens are space-separated RGB triplets, read as `rgb(var(--token))`. Amber is the accent:

```css
--accent-primary:       251 191 36;   /* #fbbf24, active states */
--accent-primary-hover: 245 158 11;   /* #f59e0b, hover */
--accent-primary-deep:  180 83 9;     /* #b45309, CTA and links on a light canvas */
```

Semantic status colors:

```css
--status-ok:      34 197 94;    /* #22c55e, ok / running */
--status-warn:    234 179 8;    /* #eab308, warn / degraded */
--status-error:   239 68 68;    /* #ef4444, error / failed */
--status-emerald: 16 185 129;   /* #10b981 */
--status-amber:   245 158 11;   /* #f59e0b */
--status-rose:    244 63 94;    /* #f43f5e */
--status-cyan:    34 211 238;   /* #22d3ee */
--status-violet:  139 92 246;   /* #8b5cf6 */
--status-neutral: 107 114 128;  /* #6b7280 */
```

`src/tokens/tokens.css` holds the full set: shell and canvas ramps, radius, spacing, type, shadows, and the chart and trace palettes.

## Font files

Inter (300–900, by Rasmus Andersson) and JetBrains Mono (400–600, by JetBrains) ship with the package as `.woff2` files. Import the stylesheet once at the app entry, next to the main one:

```tsx
import '@tinkermonkey/heimdall-ui/css'
import '@tinkermonkey/heimdall-ui/fonts'
```

Its `url()`s are relative to the stylesheet, so the app's bundler (Vite, webpack) resolves them and emits the font files with the rest of the build. Nothing has to serve `/fonts/`.

In this repo the files live in `public/fonts/`: the dev server serves them at `/fonts/` (the Playwright helpers load them from there) and the build copies the directory to `dist/fonts/`. `npm run setup` refetches them from `@fontsource` if they go missing.

Both fonts are licensed under the SIL Open Font License 1.1. Each font directory carries its licence as `OFL.txt` (`dist/fonts/inter/OFL.txt`, `dist/fonts/jetbrains-mono/OFL.txt`), and the OFL requires it to travel with the font files. An app that redistributes the `.woff2` files outside its bundled build output should ship the licence with them.

## Build output

The library builds to ES modules with TypeScript types, one module per source file, so an app's
bundler keeps only the components it imports (`import { Button }` bundles to under 0.4 KB of
minified heimdall code). No JS module imports CSS, so Node, SSR builds (Astro, Next, `vite build --ssr`) and
test runners such as Vitest load the package without any CSS handling.

```
dist/
├── index.js                 # Public API barrel (re-exports the modules below)
├── index.d.ts               # TypeScript declarations
├── components/Button.js     # One module per component
├── hooks/, utils/           # Shared modules
├── style.css                # Every stylesheet ("@tinkermonkey/heimdall-ui/css")
├── css/base.css             # Tokens, base element styles, utilities ("…/css/base")
└── css/Button.css           # One sheet per component module ("…/css/Button")
```

## Stylesheets

Import the full stylesheet once at the app entry. This is the default and covers every component:

```ts
import '@tinkermonkey/heimdall-ui/css'
```

A page or site that renders only a few components can load less CSS with the opt-in sheets
instead: the base sheet once, first, then one sheet per component it renders.

```ts
import '@tinkermonkey/heimdall-ui/css/base'
import '@tinkermonkey/heimdall-ui/css/Button'
import '@tinkermonkey/heimdall-ui/css/Sidebar'
```

- `css/base` holds the design tokens, base element styles and shared utilities. Component sheets
  hold no tokens, so it must load before them.
- A component sheet is named after the component's module (`ToolBlock` lives in `ChatMessage`,
  `StatusBadge` in `Badge`) and is complete for that component: it includes the CSS of every
  component it renders, so `css/ShellLayout` covers `Sidebar`, `Topbar` and the rest. Sheets can
  repeat each other's rules and load in any order after `css/base`.
- Components with no CSS of their own (`Icon`, the charts) have no sheet.
- For a `Button`-only page, `css/base` + `css/Button` is about 12 KB (3.3 KB gzip), against 213 KB
  (about 30.5 KB gzip) for `/css`. Use one approach per app: loading both repeats every rule.
- `npm run check:sheets` (after `npm run build`, with the dev server running) loads every test
  page with base + all component sheets in several orders and fails if any element's computed
  style differs from `/css`.

## Theming

A team that mirrors this repo with its own brand colors keeps every difference in one file,
`src/tokens/theme.css`. It is empty upstream (a header comment and an example), so merging a
release tag never conflicts with it. It loads right after `tokens.css` everywhere `tokens.css`
loads (`src/index.ts`, `src/index.css`, and last in `BASE_SHEETS` in `vite.config.mjs`), so it
ships in both `dist/style.css` and `dist/css/base.css`.

Use the same selectors as `tokens.css`: `:root` and `body.dark-canvas`. The theme loads later, so
rules of equal specificity win.

```css
/* src/tokens/theme.css */
:root {
  --accent-primary: 37 99 235; /* RGB triplet, space-separated, no rgb() */
}
```

Color tokens are bare RGB triplets; components read them as `rgb(var(--token))`.

**Derived tokens.** These follow `--accent-primary`, so changing it recolors them with no further
work: `--focus-ring`, `--accent-primary-bg-alpha-xs/sm/md` and
`--accent-primary-border-alpha-sm/md/lg`. They resolve on `:root`. A theme that changes
`--accent-primary` only under `body.dark-canvas` must redeclare the derived tokens there too, or
they keep the `:root` value.

**Token families for colors that were hard-coded.** Defaults match what the code painted before.

| Tokens | Used by |
| ------ | ------- |
| `--chart-series-1` to `--chart-series-6` | Chart series palette: cyan, emerald, amber, indigo, violet, rose |
| `--chart-light-*` and `--chart-dark-*` (`fg-1` to `fg-4`, `grid`, `border`, `card`, `inset`) | Chart text, grid, border and inset colors per `tone` |
| `--trace-service-1` to `--trace-service-10` | `TraceViewer` default service colors |
| `--accent-primary-ink` | Marks drawn on an accent fill (the `AppTitle` glyph) |
| `--shadow-tint` | The slate tint in the `GraphNode` and `TopologyNode` shadows |

Both chart sets are defined on `:root` and are not overridden under `.dark-canvas`: charts pick a
palette with their `tone` prop, not the body class.

**Charts need the tokens on the page.** Chart colors, status colors and the trace service palette
are `rgb(var(--…))` strings, so load `@tinkermonkey/heimdall-ui/css` or `…/css/base`. Code that
parses the exported `DEFAULT_SERVICE_PALETTE` as hex, or uses it in a canvas 2D context, must resolve
it first with `getComputedStyle`. `Heatmap.baseColor` and `MapCanvas.heatmapColor` default to
`rgb(var(--status-emerald))` and accept any CSS color.

**Keeping literals out.** `npm run check:colors` scans `src/**/*.{css,ts,tsx}` (not `src/tokens/`,
`src/test-pages/` or tests) and fails on hex colors, numeric `rgb()`, `rgba()`, `hsl()` and
`hsla()`, and `var(--x, N, N, N)` fallbacks. Pure black and white at any alpha are allowed. It
also fails on a `font-family` that is not `inherit` or `var(--font-sans)` / `var(--font-mono)`
(CSS declarations and SVG `fontFamily`; `src/index.css` is exempt for its `@font-face` rules), so
a theme's `--font-sans` and `--font-mono` reach chart text too. It runs in CI after `check:skills`.

**Workflows that run only here.** `release.yml` (npm publish on `v*` tags) and `deploy-docs.yml`
(GitHub Pages) are guarded with `github.repository == 'tinkermonkey/heimdall'`, so a mirror that
receives upstream's tags publishes nothing. In the same way the CI visual regression shards skip
in any other repository, since they check this palette's baselines; the `Visual regression`
summary job treats the skipped shards as passing, so branch protection stays green. A pull
request from a GitHub fork runs in this repo's context and is unaffected.

## Developing

```bash
npm install          # also builds dist/ (the prepare script)
npm run dev          # Vite dev app: the test pages, chosen with ?example=<page>
npm run build        # build the package into dist/
npm run lint         # ESLint over src/, docs/src/ and scripts/
npm run test:unit    # Vitest unit tests (watch mode; add -- --run for one pass); a worktree needs its own npm ci first
npm test             # Playwright visual regression suite
npm run test:ui      # the same suite in Playwright's UI
```

The component showcase is its own Vite app in `docs/`, built against this repo's source:

```bash
cd docs && npm install && npm run dev
```

`test-app/` is a small consumer app that installs the package from the repo root (`file:..`).

### Testing

- **Unit tests** (Vitest, `npm run test:unit`, `src/**/*.test.{ts,tsx}`) cover the layout engines, edge geometry, the check scripts and other logic under `src/`.
- **Visual regression tests** (Playwright, `npm test`) screenshot the dev app's test pages and compare them with the baselines in `tests/*.spec.ts-snapshots/`. The suite is large, and baselines are per operating system (`-darwin.png` locally, `-linux.png` in CI); `CLAUDE.md` explains how to regenerate the linux baselines with the `Update Visual Snapshots` workflow.
- **Checks:** `check:skills` (agent-skill coverage), `check:colors` (no color or font literals outside the tokens), `check:package` (after a build, every export points at a published file) and `check:sheets` (the opt-in stylesheets don't depend on load order; not run in CI).

CI (`.github/workflows/ci.yml`) runs the type check, lint, unit tests, the checks and the build on every pull request, then the visual regression suite.

## Documentation

- [Component showcase](https://tinkermonkey.github.io/heimdall/): every component, live, from `main`.
- [`agent-skills/`](agent-skills/): props, defaults and usage for every exported component.
- [CHANGELOG.md](CHANGELOG.md): what changed in each release.
- [RELEASE.md](RELEASE.md): how a release is cut and published to npm.
- [`design-reference/`](design-reference/): design prototypes and the design notes behind some components.

## Contributing

Report a bug or ask for a component in [GitHub issues](https://github.com/tinkermonkey/heimdall/issues). To send a change, open a pull request against `main`; CI must pass, and a change that alters what a component looks like updates its visual baselines in the same pull request. `CLAUDE.md` holds the conventions every change follows: tokens rather than color literals, the icon system, the voice of UI text, and how the visual tests run.

## License

MIT; see [LICENSE](LICENSE). Inter and JetBrains Mono are licensed under the SIL Open Font License 1.1.
