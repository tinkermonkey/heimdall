# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Repo Is

A design system repository:

**Production component library** — repo root (`src/`, `package.json`), published as `@tinkermonkey/heimdall-ui`, built with Vite + TypeScript. Component styles are plain CSS over the design tokens; Tailwind CSS 3 is used only by the dev app (`src/index.css`).

## Changelog Entries

A PR never edits `CHANGELOG.md`: parallel PRs would conflict on it. Each PR that changes what the package does adds a fragment, `changelog.d/<issue>-<slug>.md`, holding its entry under Keep a Changelog headings (`### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`, `### Security`; format and an example in `changelog.d/README.md`). Entries are written as in `CHANGELOG.md` today: bold lead, issue and PR numbers, what a consumer must do. `npm run check:changelog` (CI) validates the fragments. At release, `npm run changelog` gathers them into the new `## [x.y.z]` section and deletes them (RELEASE.md).

## Scratch Files

When capturing screenshots, saving debug images, or writing any temporary working files during a session, always write them to `.scratch/` at the repo root. This directory is gitignored. Never write temporary files to the repo root or any tracked directory.

## Running Things

```bash
# Production package — dev server (run from repo root)
npm run dev

# Production package — build
npm run build

# Visual regression tests (Playwright) — see "Running the visual regression
# suite" under Visual Regression Tests below before running this: the suite
# is large and CI runs it single-threaded, so a full run genuinely takes a
# long time and that is expected, not a hang.
npm test
```

**Unit tests in a worktree:** run `npm ci` in the worktree first. A worktree has no `node_modules` of its own and would resolve the main checkout's, which may lack a devDependency such as `jsdom`; `npm run test:unit` runs `scripts/check-install.mjs` first and fails at once, saying to run `npm ci` here, when the worktree has no `node_modules` of its own or lacks a package `package-lock.json` pins (a different version only warns). It guards the npm script, not a bare `npx vitest`; it never installs anything, and CI is unaffected (it runs `npm ci` first).

**Layout benchmark:** `npm run bench:layout` times each layout engine (force, force-clustered, organic, orthogonal, galaxy, radial-tree) on the layout loop's scaling fixtures, cold and pinned, and prints the median of up to 3 runs against its budget with an `ok` / `OVER` mark: 1 s up to 250 nodes and 3 s above, a pinned re-layout at most 1.25 x cold + 25 ms, a galaxy drag frame under 16.7 ms. It runs on demand, never in CI (times depend on the machine, so close other work first), and a full run takes several minutes in the foreground: wait for it to exit. `-- --engine orthogonal --fixture spec/all` narrows it, `--runs 1` shortens it (its first run includes JIT warm-up, so it reads higher than the median of 3). The exit code is 0 however many rows are `OVER`, and 1 only for a bad argument or a fixture that did not run. The fixtures, their provenance and `scripts/bench-layout/suite.mjs` (what each engine runs) are in `scripts/bench-layout/`.

**PR CI** (`.github/workflows/ci.yml`, on PRs to `main` and pushes to `main`): `Checks` runs `tsc --noEmit`, `npm run lint`, `npm run test:unit -- --run` (Vitest: `src/**/*.test.{ts,tsx}` and `scripts/**/*.test.mjs` only), `check:skills`, `check:colors`, `check:changelog`, `check:playwright-image`, `build` + `check:package`, then `npm ci` + `npm run build` in `docs/` and `test-app/`. `Visual regression` runs the full Playwright suite in Playwright's official container image (`mcr.microsoft.com/playwright:v<version>-noble`, the exact `@playwright/test` version; RELEASE.md, "Bumping Playwright") with `CI=true` sharded across 4 runners (each still 1 worker, 2 retries, checking `-linux.png` baselines); it is skipped only when every changed file is under `docs/`, `test-app/`, `design-reference/`, `agent-skills/`, `.claude/`, `documentation-robotics/` or is Markdown. On failure, download the `playwright-report-shard-N` artifact. A newer push to the PR cancels the older run.

**Before starting any dev server**, check whether one is already running to avoid accumulating orphaned processes:

```bash
# Check for an existing Vite dev server
lsof -ti :5173 -ti :5174 -ti :5175 -ti :5176 2>/dev/null | head -1
# or
pgrep -fl "vite" 2>/dev/null
```

If a server is already running, use its existing port rather than starting a new instance. Only start a new server if none is found.

Playwright does not use that server: `playwright.config.ts` starts (or reuses) its own with `--strictPort`, so a local `npm test` never screenshots whatever else holds 5173. The port is per checkout, so parallel worktrees never reuse each other's server: CI uses 5199; locally it is a stable hash of the checkout path in 5200–5999. Set `PLAYWRIGHT_PORT=<port>` to pick one yourself (it wins everywhere, CI included).

## Repository Structure

```
(repo root)                        # Production component library (@tinkermonkey/heimdall-ui)
  src/
    components/                # All components (each has .tsx + .css)
    tokens/tokens.css          # CSS custom properties (design tokens)
    index.css                  # Dev app stylesheet: tokens + Tailwind base/utilities (not published)
    index.ts                   # Public API barrel export
    hooks/                     # Shared hooks (useFocusTrap, usePanZoom, useLayeredGraph, ...)
    utils/                     # Headless layout engines, edge routing, trace adapters
    test-pages/                # Per-category test pages for Playwright
  tailwind.config.ts           # Tailwind theme wired to CSS custom properties (dev app only)
  tests/                       # Playwright visual regression tests
  scripts/                     # check:skills, check:colors, check:package, check:sheets, changelog (gather), font setup
  changelog.d/                 # Per-PR changelog fragments, gathered into CHANGELOG.md at release
  agent-skills/                # Published component skills for coding agents (one per category)

design-reference/              # Design reference documentation
docs/                          # Vite + React docs app (showcase pages, deployed to GitHub Pages)
test-app/                      # Small consumer app that installs the package from the repo root
```

## Production Component Library

### Component Inventory

A sample by category. The full list (more than 100 components) is the barrel in `src/index.ts`; the README's agent skills table and `agent-skills/` group every component by category.

**Primitives:** `Icon`, `Button`, `Chip`, `Badge` / `StatusBadge`

**Inputs:** `TextInput`, `TextArea`, `NumberInput`, `Select`, `TriState`, `Checkbox`, `RadioGroup` / `Radio`, `Field` (label/error wrapper)

**Data display:** `StatTile`, `StatGrid`, `Table`

**Navigation:** `NavItem`, `Sidebar`, `Topbar`, `TabBar`

**Shell / layout:** `Titlebar`, `Statusbar`, `ShellLayout`, `SplitPane`, `PaneRail`, `Drawer`, `Panel`

**Overlays:** `Modal`, `ConfirmDialog`, `Toast`, `CommandPalette`, `Lightbox`

**Also:** charts, page patterns, chat, graph views (`GraphCanvas` and its layouts, the layered-graph views, `BranchMap`), observability (`TraceViewer`, `LogStream`, diffs) and planning (`Calendar`, `KanbanBoard`).

All components are exported from `src/index.ts` with their TypeScript prop types.

### Tech Stack

- React + TypeScript (peer dependency `react`/`react-dom` `^18 || ^19`; developed and tested against React 18)
- Plain CSS per component, reading the tokens; Tailwind CSS 3 only in the dev app, with its theme wired to the same CSS custom properties (see `tailwind.config.ts`)
- Vite build + `vite-plugin-dts` for type declarations
- Playwright for visual regression tests, Vitest for unit tests
- Fonts bundled locally in `public/fonts/` (Inter + JetBrains Mono)

### CSS Architecture

Tokens live in `src/tokens/tokens.css` as CSS custom properties. Tailwind's theme (dev app only) maps every color, radius, shadow, font, spacing, and font-size token to those properties, so Tailwind utility classes there automatically respect the two-surface system.

Dark canvas is toggled by adding `dark-canvas` class to `<body>` — the token file overrides all `--canvas-*` variables under `.dark-canvas`. Never use `filter()` or `invert()`.

Every component color comes from a token: `rgb(var(--token))` in CSS and TypeScript alike (SVG presentation attributes resolve `var()`). No color literals outside `src/tokens/`; pure black and white, at any alpha, are the only exception. A new color gets a token in `tokens.css`. Do not add numeric fallbacks such as `rgb(var(--canvas-border, 30, 42, 68))`. Font families come from `--font-sans` / `--font-mono` the same way: `var(--font-mono)` in CSS and in SVG `fontFamily` alike, never a literal such as `JetBrains Mono, monospace` (the families are named only in `src/tokens/` and `src/index.css`). `npm run check:colors` enforces both and runs in CI after `check:skills`. A downstream mirror restyles the library from `src/tokens/theme.css`, which stays empty upstream: never put palette changes there, and keep colors and fonts reachable from it.

### React Pattern

Components are standard functional React with TypeScript. State management is props + React context only — no external state libraries.

```tsx
import { Button, Icon, StatTile } from '@tinkermonkey/heimdall-ui'
import '@tinkermonkey/heimdall-ui/css'  // import tokens + base styles once at app entry
```

## Design System Architecture

### Two-Surface System

Every screen is built from exactly two surfaces — shell and canvas:

| Surface | Light canvas | Dark canvas |
|---|---|---|
| Shell bg | `#0F1729` | `#0F1729` (always dark — slate navy) |
| Canvas bg | `#FFFFFF` | `#0B1426` |

Dark canvas mode: add `dark-canvas` to `<body>`. Every color has an explicit override — no `filter()`/`invert()`.

### Icon System

Icons live in `Icon.tsx` as a `ICONS` map of SVG path strings. Always render via `<Icon name="…" size={16} />`. Never paste raw SVG inline. Adding an icon = adding a key + path string to the `ICONS` map.

Icon spec: Lucide-style outline, 24×24 viewBox, `strokeWidth={1.75}`, `currentColor`, round caps/joins.

## Key Design Tokens

**Shell surface tokens (always dark — slate navy):**
```css
--shell-bg:        #0f1729   /* outermost shell */
--shell-bg-2:      #13203a   /* secondary shell layer */
--shell-surface:   #1b2949   /* surfaces/panels */
--shell-surface-2: #243763   /* elevated surfaces */
--shell-border:    #1e2a44   /* shell dividers */
--shell-border-2:  #2a3a5c   /* input border, scrollbar thumb */
```

**Accent — amber is the primary brand/highlight color:**
```css
--accent-primary:       #fbbf24   /* amber-400, active states */
--accent-primary-hover: #f59e0b   /* amber-500, hover */
--accent-primary-deep:  #b45309   /* amber-700, CTA / links in light canvas */
```

**Semantic status colors:** emerald=ok/running, rose=error/failed, cyan=updating/pulling, violet=secondary, neutral=stopped/idle.

**Typography:**
- Sans: Inter — UI, body, headings
- Mono: JetBrains Mono — all identifiers, eyebrow labels (`SCHEMA`, `UPTIME`), table headers, keyboard shortcuts, status bar, tabular numbers
- Body default: 14px (`text-sm`); page H1: 24px (IDE density, not typical web)
- Mono eyebrows: 10–11px, `letter-spacing: 0.06–0.12em`, uppercase, `canvas-fg-3` color

**Radius:** 4px `--radius-sm` and 6px `--radius-md` for chips, buttons and inputs, 8px `--radius-lg` for cards/panels, 10–12px `--radius-xl` for modals only (`--radius-xl` is 12px). Tailwind's `rounded-sm/md/lg/xl` map to the same tokens. Pills are status dots (`Badge`, `StatusBadge`, a chip's dot) and the `version` chip, plus the round shapes some components own (avatars, counts); the `env` chip is not one: it uses `--radius-md`.

**Shadows:** almost never. Modal: `shadow-modal` (`0 24px 64px -16px rgba(0,0,0,0.55)`). Cards use border only.

## Content & Voice Rules

- Sentence case for headings; UPPER + monospace for section eyebrow labels
- Identifiers always monospace lowercase snake_case: `life.organism`, `cls_4f3a`
- Terse, impersonal. No "we", no exclamation marks, no emoji — ever
- Empty states: _"No individuals match these filters."_ not _"Looks like nothing here yet!"_
- Confirmations state the consequence: _"Delete `cls_organism`? 47 individuals will be unlinked."_

## Component Conventions

- **Active nav:** 2px amber left border + `shell-surface` background (never a tint fill)
- **Focus ring:** `var(--focus-ring)` (`0 0 0 3px rgba(251, 191, 36, 0.18)`, amber-400) on inputs and buttons
- **Hover:** background lifts one neutral step, never a color tint
- **Status pulse (live indicator):** `1.6s ease-out infinite` scale 0.6→1.4 + opacity 0.5→0 on an absolutely-positioned glow circle behind a solid colored dot
- **Animations:** 80–180ms ease for hovers and modals. No bouncy easing, no transforms on press, no ripples.
- **Prop names for state:** boolean state is `x` / `onXChange` / `defaultX`, and open state is `open` / `onOpenChange` / `defaultOpen`, never `isOpen`. `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` and `WorkspaceSwitcherDialog` take `open` only; the `isOpen` alias was removed in 0.27.0. The dialogs keep `onClose`.

## Layout Primitives

- **`SplitPane`:** two resizable panes (`first`, `second`), `direction` `'horizontal'` (default) or `'vertical'`. The split is a percentage: `initialSplitPercent` (default 50), or controlled with `splitPercent` + `onSplitChange`; it's clamped by `minSize`/`maxSize` in px (defaults 200/800). For a fixed-width side pane, use `DetailDrawer` or a flex layout instead.
- **`Sidebar`:** 256px expanded, 64px collapsed (icons only)
- **`StatGrid`:** 4-column grid, 14px gap; each `StatTile` has a 2px colored left bar
- **`ShellLayout`:** composes `Sidebar` + `Topbar` + `Statusbar` into the full IDE chrome
- Canvas inner padding: `22px 26px 32px`, reduced at `1024px` and `640px` breakpoints (no min-width — canvas reflows instead of scrolling horizontally)

## Visual Regression Tests

Tests live in `tests/`. Each spec captures screenshots of test pages and compares against snapshots in `tests/*.spec.ts-snapshots/`. Run `npm test` to check; after an intentional visual change, run `npm test -- --update-snapshots` locally to regenerate baselines for both platforms (see [Playwright snapshot baselines are per-OS](#playwright-snapshot-baselines-are-per-os) below).

One spec file per component/feature area, named for what it covers (e.g. `primitives.spec.ts`, `graph-layout.spec.ts`, `overlay-advanced.spec.ts`). The suite has grown well past a size worth enumerating here and will keep growing — run `ls tests/*.spec.ts` for the current list rather than trusting a hard-coded one in this file.

### What a screenshot proves

A screenshot is a backstop, not the assertion. `maxDiffPixelRatio` stays at 1% and is not tuned to catch small changes: a ring or a border is too few pixels for any ratio to tell it from rasterization noise.

- A state that matters (focus, selection, disabled, error, open) is asserted in the DOM or in computed style: `toBeFocused`, `toBeChecked`, `toBeDisabled`, `toHaveAttribute`, `toHaveCSS`. Keep the screenshot beside it.
- A new focus check on a ring drawn with `box-shadow: var(--focus-ring)` uses `expectFocusRing(locator)` from `tests/utils/test-helpers.ts`. It asserts the element holds focus and that its computed `box-shadow` contains `var(--focus-ring)` as resolved in the page, so it fails when the ring is missing or sits on the wrong element. Do not write `expect(boxShadow).not.toBe('none')`: any shadow passes it. A ring that is not that token (the rose error ring, an SVG stroke) is asserted against its own value.

### Running the visual regression suite

`npm test` runs the *entire* suite (there is no default subset) via `playwright.config.ts`, which in CI (`CI=1`/`CI=true`) sets `workers: 1` (single-threaded, so screenshots rasterize under consistent load) and `retries: 2` (each failing test reruns up to 2 more times before it counts as failed). With dozens of spec files, that combination makes a full CI run genuinely slow — tens of minutes is expected, not a sign anything is stuck or broken.

**Run it as a single blocking foreground command and wait for it to actually exit — do not background it, do not poll it with a separate watcher process, and do not end a turn on a status update like "tests are still running, I'll check back."** There is no later turn in which the result gets checked: whatever process runs `npm test` must be the one that blocks until Playwright's own summary line (or `PLAYWRIGHT_EXIT=...`, if you captured the exit code) appears in its output, however long that takes. Scope to one spec file (`npx playwright test tests/<name>.spec.ts`) when you only need to verify a change to one component — that's faster and still a single blocking call, not a workaround for waiting on the full suite.

### Playwright snapshot baselines are per-OS

Snapshot filenames are suffixed by platform (`-darwin.png`, `-linux.png`). You only ever generate `-darwin.png` locally; `release.yml`'s `Test` job and CI's Visual regression jobs run in Playwright's official image (`mcr.microsoft.com/playwright:v<version>-noble`, on `ubuntu-latest`) and check the `-linux.png` baselines. **A change that passes `npm test` on your Mac can still fail the linux comparison in CI** — most often because your machine's Chromium build, installed font packages, or subpixel/hinting behavior isn't byte-identical to that image's, so the two environments rasterize the same DOM to slightly different pixels. Playwright's `toHaveScreenshot` tolerates up to 1% pixel difference (`maxDiffPixelRatio` in `playwright.config.ts`) before failing.

**If a Docker-based local regen doesn't clear that threshold either** — worth trying first, running the same `mcr.microsoft.com/playwright:v<version>-noble` image (on Apple silicon it is arm64, so it still may not match the amd64 CI runner) — use the `Update Visual Snapshots` workflow (`.github/workflows/update-snapshots.yml`) to regenerate baselines *inside* an actual GitHub Actions runner:

1. From the Actions tab, run **Update Visual Snapshots** (or `gh workflow run update-snapshots.yml -f spec="tests/foo.spec.ts tests/bar.spec.ts"`). Leave `spec` blank to update the whole suite; passing specific spec file(s) is faster and keeps the diff reviewable.
2. It runs `npx playwright test --update-snapshots` on `ubuntu-latest`, in the same Playwright image as the Visual regression jobs (#769), then uploads only the changed `-linux.png` files as a build artifact named `updated-linux-snapshots` (nothing is committed automatically).
3. Download and apply: `gh run download <run-id> -n updated-linux-snapshots -D /tmp/updated-snapshots`, then copy the files into their matching `tests/*.spec.ts-snapshots/` paths.
4. **Visually review every changed PNG before committing** — this workflow updates on any mismatch, including ones that would be catching a real bug. Diff against `git show HEAD:<path>` for the pre-change version if you're not sure whether a difference is legitimate.
5. Commit the corrected baselines alongside your change.

This is also the tool to reach for if a release's `Test` job fails on baseline drift alone (see `RELEASE.md`) — regenerate against the exact failing spec files, verify, commit, and retag.
