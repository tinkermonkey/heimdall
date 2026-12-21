---
name: heimdall-shell
description: Heimdall component guide for Shell: AppTitle, Titlebar, Statusbar, ShellLayout, ShellPage
---

Import all components from `@tinkermonkey/heimdall-ui`. Import the CSS once at your app entry point:

```tsx
import '@tinkermonkey/heimdall-ui/css'
```

## AppTitle

Brand row with the amber mark, application name, optional version tag, and an optional trailing action; sits at the top of the sidebar column.

```tsx
import { AppTitle } from '@tinkermonkey/heimdall-ui'
```

### Props

| Prop | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `title` | `string` | required | Application name |
| `version` | `string` | — | Mono version tag below the name |
| `collapsed` | `boolean` | `false` | Hides name and version; mark only |
| `mark` | `ReactNode` | amber mark | The app's own logo, drawn in the 28 px mark slot (collapsed or not); an `img` or `svg` child fills it |
| `action` | `ReactNode` | — | Trailing control, e.g. a collapse toggle |
| `aria-label` | `string` | `` `${title} ${version}` `` | Accessible label; `title` alone without `version` |
| `role` | `AriaRole` | `'banner'` | Landmark role of the root |
| `...divProps` | | | Remaining props spread onto the root `<div>` (ref forwarded) |

### Usage

```tsx
<AppTitle title="Heimdall" version="v0.9.0" />
```

```tsx
// Trailing action, and the collapsed form for a 64px column
<>
  <div style={{ width: 256 }}>
    <AppTitle
      title="Heimdall"
      version="v0.9.0"
      action={
        <Button variant="ghost" size="sm" icon aria-label="Collapse sidebar" onClick={() => setCollapsed(true)}>
          <Icon name="chevronLeft" size={16} />
        </Button>
      }
    />
  </div>
  <div style={{ width: 64 }}>
    <AppTitle title="Heimdall" version="v0.9.0" collapsed />
  </div>
</>
```

### Gotchas

- The mark is the amber gradient unless `mark` is given. The slot is decorative (`aria-hidden`), so `title` names the app; a `mark` is clipped to the 28 px slot, and an `img`/`svg` child is scaled to fit it.
- `version` is rendered uppercase by CSS (`v0.9.0` displays as `V0.9.0`).
- `collapsed` hides the text and centers the mark; `action` still renders.
- The root has `role="banner"`. Next to a `Titlebar` (also `banner`) the page has two banner landmarks; pass `role` to change one.
- Inside `Sidebar` (via `appTitle`) or `ShellLayout`, `collapsed` is driven by the sidebar and the collapse toggle fills `action` when none is given. Do not set `collapsed` yourself there.
- The root carries right and bottom borders sized for the sidebar column; it is not meant for the topbar row.

---

## Titlebar

48px full-width chrome bar with left, center, and right slots, rendered above the sidebar and content.

```tsx
import { Titlebar } from '@tinkermonkey/heimdall-ui'
```

### Props

| Prop | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `left` | `ReactNode` | — | Natural-width left slot |
| `center` | `ReactNode` | — | Flexible slot; content centered |
| `right` | `ReactNode` | — | Natural-width right slot |
| `role` | `AriaRole` | `'banner'` | Landmark role of the root |
| `aria-label` | `string` | `'Application titlebar'` | Accessible label of the root |
| `...divProps` | | | Remaining props spread onto the root `<div>` (ref forwarded) |

### Usage

```tsx
<Titlebar
  left={<span className="font-mono text-sm">heimdall</span>}
  right={
    <Button variant="ghost" size="sm">
      <Icon name="settings" size={14} /> Settings
    </Button>
  }
/>
```

```tsx
<Titlebar
  left={<span className="font-mono text-sm">heimdall</span>}
  center={<span className="font-mono text-xs uppercase tracking-widest">env_production</span>}
  right={<Icon name="bell" size={14} />}
/>
```

### Gotchas

- A slot renders only when its value is truthy; omitted slots leave no empty element. Without `center`, `left` and `right` are pushed to the edges.
- `center` is centered in the space between `left` and `right`, not in the window, so unequal side slots shift it.
- The bar is `overflow: hidden` at a fixed 48px height; oversized slot content is clipped.

---

## Statusbar

27px bottom bar with left, center, and right slots; each slot takes React nodes or a typed `StatusbarItem[]` of pulses, icons, and dividers.

```tsx
import { Statusbar, type StatusbarItem } from '@tinkermonkey/heimdall-ui'
```

### Props

| Prop | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `left` | `ReactNode \| StatusbarItem[]` | — | Natural-width left slot; shrinks first in mobile mode |
| `center` | `ReactNode \| StatusbarItem[]` | — | Flexible, centered slot |
| `right` | `ReactNode \| StatusbarItem[]` | — | Natural-width right slot; shrinks in mobile mode |
| `mobileBreakpoint` | `number \| false` | `768` | Max-width in px for mobile mode; `false` disables |
| `role` | `AriaRole` | `'status'` | Root role; `status` is a polite live region |
| `...divProps` | | | Remaining props spread onto the root `<div>` (ref forwarded) |

### Data types

`StatusbarItem` is the union `StatusbarPulseItem | StatusbarIconItem | StatusbarDividerItem`, discriminated by `kind`. All four types are exported.

#### StatusbarPulseItem

Solid 8px dot with the animated glow (1.6s) and a label.

| Field | Type | Description |
| ----- | ---- | ----------- |
| `kind` | `'pulse'` | Discriminator |
| `tone` | `StatusbarTone` | Dot color |
| `label` | `string` | Text after the dot |
| `mono` | `boolean` | JetBrains Mono label in a brighter color |

#### StatusbarIconItem

| Field | Type | Description |
| ----- | ---- | ----------- |
| `kind` | `'icon'` | Discriminator |
| `icon` | `IconName` | Rendered at 14px |
| `label` | `string` | Optional visible text; also the item's `aria-label` |
| `mono` | `boolean` | Brightens the icon only; label font is unchanged |

#### StatusbarDividerItem

| Field | Type | Description |
| ----- | ---- | ----------- |
| `kind` | `'divider'` | 1×12px vertical separator |

#### StatusbarTone

`'emerald' | 'cyan' | 'rose' | 'amber' | 'violet' | 'neutral'` — emerald for ok/running, cyan for updating, rose for error, amber for the accent, violet for secondary, neutral for idle.

### Usage

```tsx
<Statusbar
  left={<span>svc_ingest · v0.4.1</span>}
  right={<span>12,480 individuals · 128 classes</span>}
/>
```

```tsx
const left: StatusbarItem[] = [
  { kind: 'pulse', tone: 'emerald', label: 'connected' },
  { kind: 'divider' },
  { kind: 'icon', icon: 'check', label: 'no errors' },
]
const right: StatusbarItem[] = [
  { kind: 'pulse', tone: 'cyan', label: 'syncing', mono: true },
  { kind: 'divider' },
  { kind: 'icon', icon: 'gitBranch', label: 'main' },
]

<Statusbar left={left} center={<span>ws_production</span>} right={right} mobileBreakpoint={640} />
```

### Gotchas

- Slot type detection checks only the first array element: if it has a `kind` property the whole array renders as items, otherwise the array renders as React nodes. Do not mix items and elements in one array. An empty array still renders an empty slot.
- The root is `role="status"`, so screen readers announce every content change. For content that updates constantly (cursor position, clocks), pass a different `role`.
- Mobile mode applies when the viewport is at or below `mobileBreakpoint`: the center slot clips its overflow, item labels become single-line with ellipsis, and `left` and `right` shrink to keep the bar within the screen, `left` first (plain text in a slot ends in an ellipsis). Slots are not hidden or stacked, so keep them short. On desktop `left` and `right` keep their content's width.
- `mobileBreakpoint={false}` keeps desktop styling at every width; the root's `data-mobile` attribute overrides the built-in 768px media query. `data-mobile` is absent in server-rendered HTML and until hydration, so the built-in 768px media query applies until then.
- Inside `ShellLayout` the statusbar inherits ShellLayout's `mobileBreakpoint` unless the `statusbar` config sets its own.

---

## ShellLayout

Full-viewport IDE chrome: optional Titlebar on top, Sidebar (with AppTitle) on the left, Topbar above a scrolling canvas `<main>`, optional Statusbar at the bottom, and a drawer-based sidebar below a mobile breakpoint. An app with no sidebar leaves it out.

```tsx
import { ShellLayout } from '@tinkermonkey/heimdall-ui'
```

### Props

| Prop | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `titlebar` | `TitlebarProps & { hide?: boolean }` | — | Full-width bar above everything |
| `appTitle` | `AppTitleProps & { hide?: boolean }`, or `{ hide: true }` alone | — | Brand; becomes the sidebar header. With no sidebar only its mark is drawn, at the start of the topbar |
| `topbar` | `TopbarProps & { hide?: boolean }` | — | Bar above the canvas |
| `sidebar` | `SidebarProps & { hide?: boolean }`, `{ hide: true }` alone, or `false` | — | Left navigation column. Left out, `false` or `{ hide: true }` means no sidebar; `sections` is not needed then |
| `statusbar` | `StatusbarProps & { hide?: boolean }` | — | Full-width bar below everything |
| `mobileBreakpoint` | `number \| false` | `768` | Max-width in px for drawer mode; `false` disables |
| `children` | `ReactNode` | — | Canvas content, rendered inside `<main>` |
| `...divProps` | | | Remaining props spread onto the root `<div>` (ref forwarded) |

### Usage

```tsx
<ShellLayout
  appTitle={{ title: 'Heimdall', version: 'v0.9.0' }}
  sidebar={{
    sections: [
      {
        title: 'Workspace',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { id: 'schema', label: 'Schema', icon: 'schema' },
        ],
      },
    ],
    activeItemId: activeId,
    onSelectItem: setActiveId,
    collapsed,
    onCollapse: setCollapsed,
  }}
  topbar={{ breadcrumbs: [{ label: 'Dashboard' }] }}
>
  <DashboardPage />
</ShellLayout>
```

```tsx
// An app with no sidebar: its mark leads the topbar
<ShellLayout
  appTitle={{ title: 'Image board' }}
  sidebar={{ hide: true }}
  topbar={{ breadcrumbs: [{ label: 'Board' }] }}
>
  <BoardPage />
</ShellLayout>
```

```tsx
// Full chrome: expandable nav, sidebar footer, topbar actions, structured statusbar
<ShellLayout
  appTitle={{ title: 'Heimdall', version: 'v0.9.0' }}
  sidebar={{
    sections: [
      {
        title: 'Workspace',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          {
            id: 'schema',
            label: 'Schema',
            icon: 'schema',
            count: 128,
            children: [
              { id: 'cls_organism', label: 'life.organism', count: 42 },
              { id: 'cls_cell', label: 'life.cell', count: 18 },
            ],
          },
          { id: 'pipelines', label: 'Pipelines', icon: 'pipeline', count: 17 },
        ],
      },
      {
        title: 'Tools',
        items: [{ id: 'settings', label: 'Settings', icon: 'settings' }],
      },
    ],
    activeItemId: activeId,
    onSelectItem: setActiveId,
    collapsed,
    onCollapse: setCollapsed,
    defaultExpandedIds: ['schema'],
    footer: <span className="font-mono text-xs">usr_ops_admin</span>,
  }}
  topbar={{
    breadcrumbs: [{ label: 'Schema' }, { label: 'life.organism' }],
    searchPlaceholder: 'Search classes…',
    searchHint: '⌘K',
    onSearch: setQuery,
    children: (
      <Button variant="ghost" size="sm" icon aria-label="Toggle dark canvas" onClick={toggleDarkCanvas}>
        <Icon name="moon" size={14} />
      </Button>
    ),
  }}
  statusbar={{
    left: [
      { kind: 'pulse', tone: 'emerald', label: 'connected' },
      { kind: 'divider' },
      { kind: 'icon', icon: 'gitBranch', label: 'main' },
    ],
    right: <span>12,480 individuals</span>,
  }}
  mobileBreakpoint={900}
>
  <SchemaPage />
</ShellLayout>
```

### Gotchas

- The root is `height: 100vh` (`100dvh` where supported, so a phone's address bar does not push the statusbar off screen) with `overflow: clip`. `<main>` is the scroll container; do not add another page-level scroller. To embed the shell in a smaller box, override the height with `className` or `style`.
- The canvas already has padding (`22px 26px 32px`, `18px 20px 28px` at ≤1024px, `14px 16px 24px` at ≤640px) and an 8px top-left radius. Do not add outer padding or a `<main>` of your own. The canvas is `position: relative` and the one scroller, so an absolutely positioned element in a page is positioned against it and scrolls with it; the document itself never scrolls.
- The canvas is a flex column, and a direct child keeps its height (`flex-shrink: 0`, at zero specificity, so a page's own `flex` wins). Under a page header, a body that fills the rest takes `flex: 1; min-height: 0` and scrolls inside itself (`overflow: auto`) or holds a `height: 100%` component such as `SplitPane` or `GraphCanvas`. Never `calc(100vh - …)`: the shell's chrome changes, the calc does not. The canvas reserves its scrollbar's width (`scrollbar-gutter: stable`), so content does not shift when a page grows past the screen.
- A page that is edge to edge (a board, a chat, a split view) wraps itself in `<ShellPage mode="fill">`, not CSS on `.shell-layout__*`: see ShellPage below. Never select `.shell-layout__canvas` or another `.shell-layout__*` class from an app.
- A region renders only when its config object is passed and `hide` is not `true`; `hide` is stripped before props reach the child. Topbar actions go in the `children` key of the `topbar` config.
- `appTitle` with a sidebar becomes the sidebar's header (it overrides `sidebar.appTitle`), the collapse toggle moves into its action slot, and its `collapsed` follows the sidebar. Without a sidebar (`sidebar` left out, `false`, or `{ hide: true }`) there is no left rail: only its `mark` is drawn, at the start of the topbar (named for the app, `role="img"`), and the name and version are not, so put the name in the breadcrumb. With no topbar nothing is drawn. `appTitle={{ hide: true }}` needs no `title`.
- ShellLayout holds no collapse state: the sidebar's toggle works on its own (seed it with `defaultCollapsed`), or pass `collapsed` and `onCollapse` in the `sidebar` config to control it.
- At or below `mobileBreakpoint` (viewport `max-width`):
  - The sidebar column is removed. A menu button (`aria-label="Open sidebar menu"`) is prepended to the topbar's `leadingContent`, or shown in a 56px header row when there is no topbar.
  - The button opens a 280px left `Drawer` holding the sidebar with `collapsed` forced to `false` and `showCollapseToggle` forced to `false`. Focus is trapped, Escape and backdrop clicks close it, and body scroll is locked. The drawer stays mounted, so expansion state survives.
  - Selecting a leaf item calls `onSelectItem` and then closes the drawer; toggling a parent does not. Clicking a link in the drawer (a sidebar item with `href`, or an `<a href>` in the sidebar `footer`) closes it too, unless it opens elsewhere: a modifier or middle click, or a link with `target="_blank"`. A click your router `preventDefault`s still closes it.
  - Widening past the breakpoint closes the drawer. The consumer's `collapsed` value is ignored while mobile and applies again on desktop.
  - The breakpoint is forwarded to `Topbar` (search box hides, breadcrumbs truncate) and `Statusbar` (labels truncate) unless their configs set their own `mobileBreakpoint`.
- With `appTitle` set, the drawer's AppTitle still shows the collapse caret (Sidebar ignores `showCollapseToggle` when it hosts an AppTitle). Clicking it calls `onCollapse(true)` but the drawer stays expanded.
- `mobileBreakpoint={false}` disables drawer mode; the sidebar stays inline at every width.
- The root carries `data-mobile="true" | "false"` for styling once the viewport is known on the client. Server rendering (SSR, static generation) and hydration render the desktop layout with no `data-mobile`, so the HTML hydrates without a mismatch; ShellLayout's CSS `@media (max-width: 768px)` hides the sidebar column (and Topbar's the search box) until hydration swaps in the drawer layout. With a custom `mobileBreakpoint`, those pre-hydration rules still use 768px. A client-only render (`createRoot`) gets the right layout on its first render.
- For a static site, give sidebar items `href` so navigation works before (and without) hydration; see Sidebar in heimdall-navigation.

## ShellPage

A page inside `ShellLayout`'s canvas that declares how it sits there. The default, `mode="scroll"`, is the canvas as it is: padded, and scrolling when the page is taller than the window. `mode="fill"` makes the page edge to edge: the canvas drops its padding and its scrolling, the page fills the canvas exactly, and the page's own regions scroll. The page declares this itself, so a route can switch it (a chat that is edge to edge, a settings page that scrolls) with nothing on the shell.

```tsx
import { ShellPage } from '@tinkermonkey/heimdall-ui'
```

### Props

| Prop | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `mode` | `'scroll' \| 'fill'` | `'scroll'` | `'fill'` removes the canvas's padding and scrolling and fills it; it must be a direct child of `ShellLayout` |
| `...divProps` | | | Remaining props spread onto the `<div>` (ref forwarded) |

### Usage

```tsx
// An image board: a header strip, then a grid and a detail pane that each scroll.
<ShellLayout sidebar={false} appTitle={{ title: 'Image board' }} topbar={{ breadcrumbs: [{ label: 'Board' }] }}>
  <ShellPage mode="fill">
    <header className="board-header">…</header>
    <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>…grid…</div>
      <aside style={{ width: 320, overflow: 'auto' }}>…detail…</aside>
    </div>
  </ShellPage>
</ShellLayout>

// A split view: a body that is `flex: 1; min-height: 0` holds a `height: 100%` SplitPane.
<ShellPage mode="fill">
  <div style={{ flex: 1, minHeight: 0 }}>
    <SplitPane first={…} second={…} />
  </div>
</ShellPage>
```

### Gotchas

- A fill page is a flex column. Give each region that should take the rest of the height `flex: 1; min-height: 0` (and `min-width: 0` in a row); without `min-height: 0` a region grows to its content and the page overflows instead of scrolling inside it.
- A direct child of a page keeps its natural height (`flex-shrink: 0`, zero specificity), so a header strip stays as tall as it is.
- A fill page has no padding: give a region its own if it needs it. The canvas's rounded top-left corner stays.
- The edge-to-edge rule matches only a direct child (`.shell-layout__canvas:has(> .shell-page--fill)`), so wrap the whole page, not a part of it. It needs `:has()` (Chrome 105, Safari 15.4, Firefox 121). Where `:has()` is missing the page still fills, but the canvas keeps its padding and scrolls.
- `mode="scroll"` adds nothing but a flex-column wrapper: use it to give the page a ref or class, or leave the wrapper out and put the content straight in `ShellLayout`.
