# Heimdall UI Design System

Production component library for the Heimdall design system. Built with React 18, TypeScript, Tailwind CSS, and self-hosted fonts.

**Live component showcase:** https://tinkermonkey.github.io/heimdall/

## Phase 1: Foundation & Core Components

This phase establishes the token system, build infrastructure, and core component library.

### ✅ Completed

- Vite + React 18 + TypeScript + Tailwind CSS build pipeline
- CSS custom property token system (light canvas default mode)
- Cyan accent tokens (brand primary color)
- Self-hosted Inter and JetBrains Mono fonts (local file declarations)
- Tailwind theme extending with CSS variable references
- Playwright testing infrastructure with animation freezing utilities
- Base test utilities for font loading, dark-canvas toggle, and token validation
- 28 UI components across 7 categories (primitives, forms, data display, shell, navigation, dialogs, containers)
- Comprehensive test suite (5 spec files covering foundations, primitives, data display, shell, and overlays)

### Getting Started

```bash
# Install dependencies
npm install

# Development server
npm run dev

# Build for production
npm run build

# Run tests
npm test

# Run tests with UI
npm run test:ui
```

### Agent skills

The package ships `agent-skills/`: Claude Code skills that document every exported component (props with defaults, usage examples, gotchas) for coding agents building on Heimdall. Link them into a consumer project's `.claude/skills/` so they update with the package:

```bash
mkdir -p .claude/skills && for d in node_modules/@tinkermonkey/heimdall-ui/agent-skills/*; do ln -sfn "../../$d" ".claude/skills/$(basename "$d")"; done
```

| Skill | Covers |
| ----- | ------ |
| `heimdall-primitives` | Icon, Avatar, Button, Chip, Badge, StatusBadge, VersionPill, SegmentedControl |
| `heimdall-inputs` | TextInput, TextArea, NumberInput, Select, TriState, Field, FilterDropdown, EntityPicker, KeyValueEditor, OrderedList, RelationshipBuilder |
| `heimdall-data-display` | StatTile, StatGrid, Table, KVGrid, InspectorPanel, ResultCard, AssetCard, AssetGrid, MapCanvas |
| `heimdall-navigation` | NavItem, Sidebar, Topbar, TabBar |
| `heimdall-shell` | AppTitle, Titlebar, Statusbar, ShellLayout |
| `heimdall-overlays` | Modal, ConfirmDialog, Toast, Tooltip, Popover, CommandPalette, WorkspaceSwitcherDialog, Drawer |
| `heimdall-layout` | Panel, SplitPane, `useMediaQuery` |
| `heimdall-charts` | ChartWrapper, Sparkline, LineChart, BarChart, BarV, BarH, StackedBar, Donut, Heatmap, StatusTimeline, ProgressBar, MetricRow |
| `heimdall-page-patterns` | PageHeader, FilterBar, ActivityTimeline, AlertStrip, QuickAccessGrid, QuickAccessTile, ConfigTile, PipelineCard, FormCallout, RowMenu |
| `heimdall-chat` | ChatMessage, ToolBlock, ThinkingBlock, ChatDivider, ChatSuggestions, ChatComposer, ChatContainer, ChatMarkdownContent |
| `heimdall-graph` | GraphCanvas and its parts, the headless layout engines, HierarchyTree, DetailDrawer, the layered graph views (LayerStack, AdjacencyMatrix, HivePlot, LayeredGraphExplorer), BranchMap |
| `heimdall-observability` | TraceViewer (with OTLP and X-Ray adapters), LogStream, DiffViewer, HashSetDiff, SideBySideDiff, VersionTimeline, LineageRail |
| `heimdall-planning` | Calendar, MiniCalendar, KanbanBoard |

`npm run check:skills` fails when an exported component or utility has no skill coverage, or when a props table names a prop the code doesn't have or leaves one out. The category list lives in `.claude/commands/refine-component-skills.md`.

### Project Structure

```
src/
├── components/                # 28 UI components
│   ├── Icon.tsx              # Icon renderer
│   ├── Button.tsx            # Button component
│   ├── Modal.tsx             # Modal dialog
│   └── [24 more components]
├── test-pages/               # Test page implementations
├── tokens/
│   └── tokens.css             # Design tokens as CSS custom properties
├── index.css                  # Main stylesheet (tokens + Tailwind)
├── index.ts                   # Barrel export (28 components)
├── main.tsx                   # Vite entry point
└── App.tsx                    # Root component

public/fonts/                  # Self-hosted fonts, copied to dist/fonts/ by the build
├── fonts.css                  # @font-face declarations ("@tinkermonkey/heimdall-ui/fonts")
├── inter/                     # Inter .woff2 files + OFL.txt
└── jetbrains-mono/            # JetBrains Mono .woff2 files + OFL.txt

tests/
├── foundation.spec.ts         # Token system validation tests
├── primitives.spec.ts         # Primitive components tests
├── data-display.spec.ts       # Data display components tests
├── shell-framework.spec.ts    # Shell framework tests
├── overlay-components.spec.ts # Overlay components tests
├── overlay-advanced.spec.ts   # Advanced overlay tests
└── utils/
    └── test-helpers.ts        # Test utilities

tailwind.config.ts             # Tailwind theme extending CSS variables
playwright.config.ts           # Playwright testing configuration
postcss.config.js              # PostCSS + Tailwind + Autoprefixer
vite.config.ts                 # Vite build configuration
```

### Design Token Reference

#### Two-Surface Architecture

Every screen has exactly two surfaces:

- **Shell**: Always dark (`#0B0F14`)
- **Canvas**: Light default (`#FFFFFF`)

Token variables automatically resolve based on surface context. No component-level conditional rendering needed.

#### Accent Color (Cyan)

```css
--accent-primary:       #22d3ee   /* bright, active states */
--accent-primary-hover: #06b6d4   /* hover state */
--accent-primary-deep:  #0e7ea3   /* deep/CTA */
```

#### Semantic Status Colors

```css
--status-ok:       #22c55e   /* emerald, ok/running */
--status-warn:     #eab308   /* amber, warn/degraded */
--status-error:    #ef4444   /* rose, error/failed */
--status-emerald:  #10b981
--status-amber:    #f59e0b
--status-rose:     #f43f5e
--status-violet:   #8b5cf6
```

### Font Files

Inter (300–900) and JetBrains Mono (400–600) ship with the package as `.woff2` files. Import the stylesheet once at the app entry, next to the main one:

```tsx
import '@tinkermonkey/heimdall-ui/css'
import '@tinkermonkey/heimdall-ui/fonts'
```

Its `url()`s are relative to the stylesheet, so the app's bundler (Vite, webpack) resolves them and emits the font files with the rest of the build. Nothing has to serve `/fonts/`.

In this repo the files live in `public/fonts/`: the dev server serves them at `/fonts/` (the Playwright helpers load them from there) and the build copies the directory to `dist/fonts/`. `npm run setup` refetches them from `@fontsource` if they go missing.

Both fonts are licensed under the SIL Open Font License 1.1. Each font directory carries its licence as `OFL.txt` (`dist/fonts/inter/OFL.txt`, `dist/fonts/jetbrains-mono/OFL.txt`), and the OFL requires it to travel with the font files. An app that redistributes the `.woff2` files outside its bundled build output should ship the licence with them.

### Build Output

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

### Stylesheets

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

### Theming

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

### Testing

Tests validate:

- Light canvas tokens applied by default
- Cyan accent color (brand primary)
- Semantic status colors
- Radius and spacing scale
- Animation freezing for consistent screenshots
- Font loading and dark-canvas class application

Run tests:

```bash
npm test              # Headless mode
npm run test:ui       # Interactive UI
```

## Upcoming Work

Future phases will expand the design system with:

- Advanced layout components
- Data visualization components
- Enhanced accessibility features
- Visual regression testing refinements
- Storybook documentation
