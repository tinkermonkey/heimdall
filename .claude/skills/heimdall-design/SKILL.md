---
name: heimdall-design
description: Build and style components that conform to the heimdall design system. Use this skill when the user asks to create, add, or modify UI components, pages, views, or styles within this repo.
---

This skill governs component authoring in this repo. The source of truth is, in order: `CLAUDE.md` ("Key Design Tokens", "Component Conventions", "Content & Voice Rules", "CSS Architecture"), `src/tokens/tokens.css`, and the components in `src/components/`. This file is a short orientation. Where it and those disagree, they win; fix this file.

For how to use an existing component (props, variants, gotchas) read the matching skill in `agent-skills/`; the README's agent skills table groups every component by category. Do not restate that detail here.

## Environment

Components are React + TypeScript, built with Vite. Each lives in `src/components/<Name>.tsx` with a plain `<Name>.css` beside it, and is exported from the barrel `src/index.ts` with its prop types. State is props and React context only. Consumers import from `@tinkermonkey/heimdall-ui` and load `@tinkermonkey/heimdall-ui/css` once.

- Tokens live in `src/tokens/tokens.css` as space-separated RGB channels: read a color as `rgb(var(--canvas-fg-1))`, with alpha as `rgb(var(--accent-primary) / 0.18)`.
- Every color comes from a token. No color literals outside `src/tokens/` (pure black and white, at any alpha, excepted), and no numeric fallbacks such as `rgb(var(--x, 30, 42, 68))`. A new color gets a token in `tokens.css`. `npm run check:colors` enforces it.
- Font families come from `var(--font-sans)` and `var(--font-mono)`, in CSS and in SVG `fontFamily` alike. Never name a family.
- Tailwind is used only by the dev app (`src/index.css`); component styles are plain CSS.
- `src/tokens/theme.css` stays empty upstream. Never put palette changes there.

## Two-surface system

Every screen is built from exactly two surfaces, shell and canvas.

| Surface | Light canvas | Dark canvas |
|---|---|---|
| Shell bg (`--shell-bg`) | `#0f1729` | `#0f1729` (always dark) |
| Canvas bg (`--canvas-bg`) | `#ffffff` | `#0b1426` |

Dark canvas is toggled by `dark-canvas` on `<body>`. Every color has an explicit override: never use `filter()`, `invert()` or JS-computed colors.

- Shell: `--shell-bg`, `--shell-bg-2`, `--shell-surface`, `--shell-surface-2`, `--shell-border`, `--shell-border-2`, `--shell-fg-1` to `--shell-fg-4`.
- Canvas: `--canvas-bg`, `--canvas-bg-2`, `--canvas-surface`, `--canvas-surface-2`, `--canvas-card`, `--canvas-border`, `--canvas-border-2`, `--canvas-border-strong`, `--canvas-fg-1` to `--canvas-fg-4`.

## Color: accent and status

Amber is the brand and highlight color. The accent tokens carry it:

```css
--accent-primary:       #fbbf24   /* amber-400: active states, focus, brand */
--accent-primary-hover: #f59e0b   /* amber-500: hover */
--accent-primary-deep:  #b45309   /* amber-700: CTA fill, links on light canvas */
--accent-primary-ink:   #0b0f14   /* marks drawn on an accent fill */
```

Roles:

- Active nav (`NavItem`): 2px `--accent-primary` left border and a `--shell-surface` background. Active `TabBar` tab: `--accent-primary` bottom border.
- `Button` `variant="accent"` is the brand CTA (`--accent-primary-deep`; use sparingly). `variant="primary"` is near-black on light canvas and `--accent-primary` on dark canvas.
- Focus ring on inputs and buttons: `box-shadow: var(--focus-ring)` (`0 0 0 3px` of `--accent-primary` at 0.18). Never write the ring out.

Status colors are a separate set, used only for their meaning. `StatusColor` (`src/components/statusColors.ts`) is `'emerald' | 'amber' | 'rose' | 'cyan' | 'violet' | 'neutral'`:

- emerald: ok, running
- amber: warning, degraded (the status, not the brand accent: do not use `--accent-primary*` to mean "warn")
- rose: error, failed
- cyan: updating, pulling
- violet: secondary, pending
- neutral: stopped, idle

Tokens: `--status-ok`, `--status-warn`, `--status-error` (each with `-bg` and `-fg`), `--status-emerald`, `--status-amber`, `--status-rose`, `--status-cyan`, `--status-violet`, `--status-neutral`, and the `--semantic-{cyan,amber,violet,emerald,rose,neutral,id-tag}-{fg,bg,border}` set for chips and tags. For a color that must stay the same in both canvas modes (a gradient stop, a filled danger button) use a non-flipping token such as `--status-*-deep` or `--status-error-solid`.

## Typography

- Sans: Inter, `var(--font-sans)`: UI, body, headings.
- Mono: JetBrains Mono, `var(--font-mono)`: identifiers, eyebrow labels, table headers, keyboard shortcuts, the status bar, tabular numbers.
- Body 14px. Page H1 24px (`--type-h1-size`): IDE density, not marketing scale. Stat value 28px (`--type-stat-size`).
- Eyebrow labels (section headings, table headers, stat labels): mono, 10–11px, `letter-spacing` 0.06–0.12em, uppercase, `--canvas-fg-3`. `--type-eyebrow-size`, `--type-eyebrow-weight` and `--type-eyebrow-tracking` hold the defaults.
- Identifiers are mono lowercase snake_case: `life.organism`, `cls_4f3a`.

## Radius, shadows, motion

- Radius tokens: `--radius-sm` 4px, `--radius-md` 6px, `--radius-lg` 8px, `--radius-xl` 12px. Chips take `--radius-sm` (4px); buttons and inputs `--radius-md` (6px); cards and panels `--radius-lg` (8px); modals only `--radius-xl` (10–12px; the token is 12px). No pills except status dots and the version chip (`--radius-full`).
- Shadows almost never. Cards use a border only (`1px solid rgb(var(--canvas-border))`). Modal: `var(--shadow-modal)`; toast: `var(--shadow-toast)`.
- Hover: the background lifts one neutral step, never a color tint.
- Animations: 80–180ms ease for hovers and modals. No bouncy easing, no transforms on press, no ripples.
- Status pulse (live indicator): `1.6s ease-out infinite`, scale 0.6 to 1.4 and opacity 0.5 to 0 on an absolutely-positioned glow circle behind a solid dot (`StatusBadge`, `Statusbar`; `Badge` pulses the dot itself).

## Icons

All icons live in the `ICONS` map in `src/components/Icon.tsx`. Always render `<Icon name="…" size={16} />`; never paste raw SVG inline. Spec: Lucide-style outline, 24×24 viewBox, `strokeWidth` 1.75, `currentColor`, round caps and joins. To add an icon, add a key and path string to `ICONS`.

## Prop naming for state

- Boolean state is `x` / `onXChange` / `defaultX`: the controlled value, the change callback, the uncontrolled starting value.
- Open state is `open` / `onOpenChange` / `defaultOpen`. Never `isOpen`. `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` and `WorkspaceSwitcherDialog` take `open` only: the `isOpen` alias was removed in 0.27.0.
- Dialogs keep `onClose` (a request to close). A new component with its own open state adds `onOpenChange` and `defaultOpen`.

## Components

Use the real component, never a hand-written class. The class names are BEM-style (`btn--accent`, `chip--cyan`, `stat-tile--cyan`, `nav-item--active`) and belong to the component's own CSS.

| Need | Component | Notes |
|---|---|---|
| Button | `<Button variant="primary\|accent\|secondary\|ghost\|danger\|link" size="sm\|md" icon>` | 34px (`md`) or 28px (`sm`) tall, 13px / 12px text, `--radius-md` |
| Chip, tag | `<Chip variant={StatusColor} form="default\|id-tag\|version\|env\|inferred">` | mono 11px, `--radius-sm` (the `version` form is a pill, `env` is `--radius-md`); `variant` defaults to `neutral` |
| Status dot | `<Badge color pulse>` (the dot), `<StatusBadge color pulse>` (dot with a halo) | `color` defaults to `cyan` |
| Stat tile | `<StatGrid columns={4}>` of `<StatTile label value delta color>` | 14px gap; 2px colored left bar; `color` defaults to `cyan`, set `emerald`, `amber`, `rose`, `violet` or `neutral` for meaning |
| Panel, card | `<Panel title subtitle headerAction footer>` | border only, `--radius-lg` |
| Table | `<Table columns data>` | mono 10.5px uppercase headers, 13px cells |
| Text field | `<TextInput>`, `<TextArea>`, `<NumberInput>`, `<Select>`, wrapped in `<Field>` | focus ring is `var(--focus-ring)`; `error` prop for the rose state |
| Tabs | `<TabBar>` | active tab has a 2px `--accent-primary` bottom border |
| Nav | `<Sidebar sections activeItemId>` for the standard nav; `<NavItem>` only to build a custom nav column | active state as under Color |
| Detail pane | `<DetailDrawer open>` (non-modal, over the right edge of its positioned parent), `<Drawer open>` (modal, with backdrop) | |
| Empty state | `<EmptyState>` | copy per Content and voice |

Prop details, variants and gotchas are in the `agent-skills/` skill for the component's category (`heimdall-primitives`, `heimdall-inputs`, `heimdall-data-display`, `heimdall-navigation`, `heimdall-shell`, `heimdall-layout`, `heimdall-overlays`, and the rest). Read it before using a component you have not used, and before writing a new one that overlaps.

## Layout primitives

- `Sidebar`: 256px expanded, 64px collapsed (icons only).
- `ShellLayout` composes `Sidebar`, `Topbar` and `Statusbar` into the IDE chrome.
- `SplitPane`: two resizable panes as a percentage split. For a fixed-width side pane use `DetailDrawer` or a flex layout.
- `StatGrid`: 4 columns by default, 14px gap.
- Canvas inner padding is `22px 26px 32px`, reduced at the 1024px and 640px breakpoints. There is no min-width: the canvas reflows instead of scrolling horizontally.

## Content and voice

- Sentence case for headings; UPPER mono for eyebrow labels.
- Terse, impersonal. No "we", no exclamation marks, no emoji, ever.
- Empty states: _"No individuals match these filters."_ not _"Looks like nothing here yet!"_
- Confirmations state the consequence: _"Delete `cls_organism`? 47 individuals will be unlinked."_

## Dark canvas

A new rule that uses canvas tokens usually needs no override: the `--canvas-*` values redefine under `body.dark-canvas`. Add a `body.dark-canvas` block only for what does not flip on its own: a hand-set alpha tint, a hover `box-shadow`, or a color with no canvas-aware token. Pattern:

```css
.my-component {
  background: rgb(var(--canvas-card));
  border: 1px solid rgb(var(--canvas-border));
  color: rgb(var(--canvas-fg-1));
}

body.dark-canvas .my-component:hover {
  /* only what the tokens do not already change */
}
```

The `--semantic-*`, `--status-{ok,warn,error}-{bg,fg}` and `--semantic-version-fg` tokens flip under `body.dark-canvas` (deep tint bg, light -300 fg, mid-tone border), so `rgb(var(--semantic-…))` consumers need no override. Any new canvas-facing color token in `:root` must get a matching `body.dark-canvas` value in `tokens.css`.

## Visual regression

A change to a component's look needs its Playwright spec (`tests/*.spec.ts`) and baselines. Assert a state that matters (focus, selection, disabled, error, open) in the DOM or computed style, with the screenshot beside it; `expectFocusRing(locator)` from `tests/utils/test-helpers.ts` checks a `var(--focus-ring)` ring. See CLAUDE.md, "Visual Regression Tests".
