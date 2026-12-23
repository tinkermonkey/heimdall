# Changelog

All notable changes to `@tinkermonkey/heimdall-ui` are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.28.0] - 2026-12-23

Components for an image board, and `GraphCanvas` controls a mouse can reach: `BottomSheet`, `MasonryGrid`, `ImageTile`, and `DropZone` with `useFileDrop`, plus a pressable `Chip`. A few changes alter what an app's tests or styles see: check the list below before upgrading from 0.27.0.

**Upgrading from 0.27.0: what breaks or changes without an error**

- A `Chip` given `onClick` renders a `<button>`, not a `<span>` (#617). A chip that holds its own link or button must not take `onClick`: a button cannot hold a button.
- In `BranchMap`'s centered layout, a workstream head's label text no longer takes clicks or hover (#800). Tests that click the label text: click `[data-head-id="<id>"]` instead. The head's hit rectangle is now its first child, and its bounding box is wider than the drawn mark.
- `Table` rows take `scroll-margin-top` equal to the header's height (#785): drop your own `.table__row { scroll-margin-top }` workaround. A row scrolled to the window's top in a table with no sticky header also stops that far below it.
- `GraphCollapseControl`'s `bridgeGap` prop is deprecated and does nothing (#798). `GraphCanvas` keeps the control open with a pointer-move check, and holds it on a tall node (#777), so the prop can be dropped.
- A direct `orthogonalLayout` or `OrthogonalLayout.layout` call that passes a full unpinned sketch with `drawnGrid` now returns the sketch in place, laid out as a pinned re-run would be (#633). `GraphCanvas` pins every positioned node and does not change.
- `CHANGELOG.md` now ships in the package (#785): the 0.26.0 and 0.27.0 upgrade notes are in `node_modules/@tinkermonkey/heimdall-ui/CHANGELOG.md`.

**New:** `BottomSheet` (#612), `MasonryGrid` and `placeMasonry` (#614), `ImageTile` (#615), `DropZone` and `useFileDrop` (#616), and `Chip`'s pressable form and `accent` prop (#617), all under Added. Fixed: an orthogonal sketch re-run keeps its nodes (#633), `GraphCanvas` keeps a tall node's collapse control open when the pointer leaves the node away from it (#777), `BranchMap`'s head hit area stays in its column (#782, #800), and `MasonryGrid` holds its column count at a breakpoint edge (#811).

### Added

- **`BottomSheet`: a non-modal panel that rests at snap points on the bottom edge of a layout (#612, PR #810).** It sits on `DetailDrawer`'s surface and never blocks the page: no backdrop, focus trap or scroll lock. Props: `snapPoints` (heights lowest first; a number is px, `'62%'` a percent of the container; image-board's is `[56, '62%', '100%']`), `snap` / `onSnapChange` / `defaultSnap` (an index into `snapPoints`), `header`, `handleLabel` and `children`. The grab handle is a disclosure button (click, Enter or Space goes to the next snap point; Arrow Up and Down move between them), and a swipe on the handle or header settles on the nearest snap point or, for a fling, the next. The height change is dropped under `prefers-reduced-motion`. Give it an `aria-label` and a positioned parent with a height. The type `BottomSheetSnapPoint` is exported. See the `heimdall-overlays` skill.

- **`MasonryGrid`: columns of tiles at their own aspect ratio (#614, PR #803).** Each item, in item order, goes in the shortest column (a tie goes to the leftmost), so the grid reads across and the first items are the top row; CSS `column-count` reads down each column instead. Give it `items`, `getKey` and `renderItem`, and `getAspectRatio` (an item's width / height, e.g. from an asset record) so tiles are placed before any image loads and never move; an item with no ratio uses `defaultAspectRatio` (4 / 3). `columns` is a count or a map of min-width px to count, matched against the grid's own width, not the viewport (default `{ 0: 2, 768: 3, 1100: 4, 1400: 5 }`); `gap` defaults to 12px; `extraHeight` adds a fixed px under each tile for a caption. The markup is a flat `<ul role="list">` of `<li>` in item order, so reading and Tab order are item order, and no focus is trapped. `renderItem`'s tile fills its slot (`width: 100%; height: 100%`). The placement is also exported as `placeMasonry` (with `resolveMasonryColumns`, `DEFAULT_MASONRY_COLUMNS` and the `Masonry*` types), a pure function returning each item's column, row and box and the item indices in each column, for arrow-key navigation by column. Documented in the MasonryGrid showcase and `agent-skills/heimdall-data-display`.

- **`ImageTile` (#615, PR #804).** An image at its own ratio in a bordered figure (8px card radius, a border and no shadow), with an action bar, a caption, a status tag and a busy bar. The `<figure>` is focusable and takes the amber `--focus-ring`. `width` and `height` (an asset record's own) set `aspect-ratio` before the image loads; without them the tile takes the image's ratio once it loads. `actions` is `{ id, label, icon?, disabled?, onSelect, shortcut? }[]`: the first is a labelled accent button and the rest secondary icon buttons (`compact` makes all of them icon buttons). The bar is a WAI-ARIA `toolbar` of `Button`s with one tab stop (Left, Right, Home and End move along it), drawn on the shell tokens so it is dark on both canvases, shown on hover, keyboard focus, selection or `keepBar`. A `shortcut` key (matched against `KeyboardEvent.key`, ignoring case) runs its action only while the tile or a control inside it has focus, and is declared with `aria-keyshortcuts` on the button and the tile. `caption` is the `<figcaption>` under the image; `tag` (`{ label, variant?, icon? }`) is a dotless `Chip` in the top-left corner; `busy` draws a 3px cyan indeterminate `ProgressBar` named by `busyLabel` and sets `aria-busy`; a broken image shows an `image` icon block (and calls `onImageError`). With no hover (`(hover: none)`, a phone) the first tap selects the tile and shows its bar (`selected`, `defaultSelected`, `onSelectedChange`); with a mouse a click on the image calls `onOpen`, as does Enter or Space on the focused tile when no shortcut claims the key. `badge` is an always-visible mark in the top-right corner and `corner` a control there that shows with the bar (over the badge). `caption` is set in mono, for the image's domain. `extra` puts further controls (a `RowMenu`) in the toolbar, after the actions. It stands alone in any container and fills the width it is given. Exports `ImageTile`, `ImageTileProps`, `ImageTileAction` and `ImageTileTag`. Documented in the ImageTile showcase and `agent-skills/heimdall-data-display`.

- **`useFileDrop` and `DropZone` take dropped and pasted files (#616, PR #806).** `DropZone` is a drop target over the window, or over one element with `target` (a ref): while a file is dragged over, an amber dashed overlay covers it with a `label`, and a visually hidden polite status region says the label to screen readers. `useFileDrop` is the hook under it and returns `{ dragging }`, for an overlay of your own. Both take `onFiles(files)`, `onRejected(rejected)` (each `{ file, reason }`, the reason `'type'`, `'size'` or `'too-many'`), `accept` (the `<input accept>` syntax: MIME types, `image/*`, extensions), `maxBytes`, `multiple` (default off: the first file that passes is taken and later ones are `too-many`) and `enabled` (default on). Only a drag that carries files reacts, so dragging text, an image or a tile inside the page opens nothing; enters and leaves are counted, so crossing between children does not flicker the overlay; a paste is ignored while an input, textarea or editable element has focus; and a drop that an inner zone already took is not delivered twice. The types `FileRejectReason` and `RejectedFile` are exported. Dragging cannot be done from the keyboard: always pair a `DropZone` with a button that opens a file picker and sends its files through the same `onFiles`. See the `heimdall-inputs` skill.

- **`Chip` has a pressable form (#617, PR #797).** Give it `onClick` and it renders a `<button type="button">` instead of a `<span>`, with a hover (the fill lifts one neutral step; every variant keeps its hue), a focus ring (`--focus-ring`) on `:focus-visible` and a `disabled` state (faded, no click). New `accent` prop draws an amber border on either element, to mark one chip among several (a best guess). Without `onClick` a chip is the `<span>` it was, with the same classes and look. There is no `as` prop. `ChipProps` now extends `HTMLAttributes<HTMLElement>` and the ref is a `Ref<HTMLElement>` (the span or the button). The button is always `type="button"`; ARIA and other global attributes go on it as on any element. A consumer that already passes `onClick` to a `Chip` gets a button now (see Changed). Documented in the Chip showcase and `agent-skills/heimdall-primitives`.

- **`CHANGELOG.md` ships in the package, with an Upgrading list for 0.26.0 and 0.27.0 (#785, PR #805).** `package.json` `files` now holds `CHANGELOG.md`, so an app upgrading reads the migration notes in `node_modules/@tinkermonkey/heimdall-ui/CHANGELOG.md`, and `npm run check:package` fails when it is missing from the tarball. The 0.26.0 and 0.27.0 sections each have an "Upgrading" list of what breaks a test or a query without an error: portalled `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette` and `Tooltip`, `Select`'s `role="combobox"` trigger, `HierarchyRow`'s `treeitem` with `aria-selected`, the removed `isOpen` alias, Escape closing one overlay at a time, and a sticky `Table` header intercepting a click. The overlays, inputs, graph and data-display agent skills carry the same notes.

### Changed

- **A `Chip` given `onClick` renders a `<button>`, not a `<span>` (#617, PR #797).** Such a chip is now focusable, takes hover and focus styles, and can be disabled. A chip that holds its own link or button (as `FilterBar`'s does) must not be given `onClick`: a button cannot hold a button. Remove `onClick` from it, or make the inner control the pressable one. `LineageRail` nodes with `onClick` stay span chips.

- **`Table` rows take `scroll-margin-top` equal to the header's height (#785, PR #805).** A row scrolled into view (`scrollIntoView`, Playwright's scroll-into-view before a click, keyboard focus) now stops below a header the app made sticky instead of under it, where the header intercepted the click. The value is `var(--table-header-height)`, which `.table` builds from `--table-header-padding-y`, `--table-header-font-size`, `--table-header-line-height` and `--table-header-border-width` (10px, 10.5px, 1.5 and 1px, the header's own; a selectable table's header is 3px taller for its checkbox, which the margin includes), so the header's size does not change where the page's `line-height` is the library's 1.5 (the header now sets it from the variable instead of inheriting it). An app that restyles the header's padding or type sets those variables on the table (`className` or `style`; `--table-header-line-height` is a unitless number) so the margin follows. **Check:** drop your own `.table__row { scroll-margin-top: … }` workaround. A table with no sticky header is unchanged except that a row scrolled to the window's top stops that far below it. An app's own `.table__row { scroll-margin-top }` rule still wins when it is more specific or later in the cascade.

### Deprecated

- **`GraphCollapseControl`'s `bridgeGap` prop does nothing (#798, PR #799).** It drew an invisible hit area over the gap between the node and the control (added in 0.27.0, #773). The control no longer draws one: `GraphCanvas` keeps it open with a pointer-move check instead. A consumer rendering the control itself and passing `bridgeGap` can drop the prop; to keep the control open across the gap in its own canvas, check the pointer against the strip between the node and the control (the node's full height, from its right edge to the control's far edge) instead of drawing a hit area. The prop is still accepted, so existing code compiles.

### Fixed

- **An orthogonal sketch re-run given the grid it drew keeps its nodes (#633, PR #795).** A sketch (every node positioned, none pinned) of `orthogonalLayout`'s own channel output, passed back with that run's `grid` as `drawnGrid`, was read as a sketch on a uniform grid of its own when nine in ten of its positions sat on one pitch, and redrawn on that pitch: on the DR spec's motivation layer, 9 nodes moved at 138 x 30 cards and 3 at 48 x 20. It is now read on the drawn grid and drawn by the channel router on the cells it sits on. A sketch whose nodes all sit on the base lattice's lines is still left to the lattice router.

  A sketch read on the drawn grid is now also held there as pins are: its first node by id keeps its place exactly, the routes keep to the grid's room, and a channel packs its tracks before it pushes a cell. Before, a sketch of a drag's output re-run with its grid could move every node (motivation layer: up to all 10 nodes, in 7 to 19 of 20 drags per card size). So a direct `orthogonalLayout` or `OrthogonalLayout.layout` caller that passes a full unpinned sketch together with `drawnGrid` now gets the sketch back in place, laid out as a pinned still re-run would be; `stats.heldPin` still names only a pin. A sketch without `drawnGrid`, or input that two nodes share one cell of, is laid out as before. GraphCanvas pins every positioned node, so its layouts do not change. Nothing to do.

- **`GraphCanvas` keeps a node's collapse control when the pointer leaves a tall node away from the control (#777, #798, PRs #793 and #799).** The control was held open only over a 24-unit band beside the node, so on a node taller than that a mouse leaving the node's right edge above or below the band crossed bare canvas and the control unmounted before the pointer reached it. It now stays while the pointer is inside the corridor between the node and the control: the node's full height, from its right edge to the control's far edge, mapped through the current zoom and pan. A pointer-move check closes it once the pointer leaves the corridor without reaching the control; reaching the control holds it as before. Any straight path from the node's right side onto the control stays inside the corridor, including a diagonal from a corner. Nothing is drawn or hit-tested in the corridor, so an edge leaving the node's right side, a group border or the canvas under it keeps its hover, click, cursor and drag. `onNodeHover`, the other hover callbacks, node drag and keyboard behaviour are unchanged, and nothing visible changes.

- **`BranchMap`'s centered layout keeps a workstream head's click and hover inside the head's own column (#782, follow-up to #772, PR #801).** A head takes its click and hover through a transparent rectangle over its mark, its label's box and the gap between them. In a column narrower than the 54px a label reaches from its line (a crowded side, or a small `layoutOptions.width`), that rectangle ran across the next column's line, so a click or hover on that line selected or hovered this head's line instead. The rectangle now stops short of the next column's line, on both sides of the head. Nothing is drawn differently and nothing changes in columns wide enough for the label; in a narrower column, the part of the label's box beyond the next column's line no longer takes the head's click or hover (nor, since #800, does the label's text). A consumer needs to do nothing.

- **`BranchMap`'s centered layout no longer lets a workstream head's label text take the click or hover that belongs to a neighbouring column's line (#800, follow-up to #782, PR #808).** SVG text hit-tests on its character cells, so where a head's label crossed the next column's line (a small `layoutOptions.width`, or a crowded side), a click or hover on that line there still selected or hovered the head. The head's label and its meta line now take no pointer events (`pointer-events: none` on `.branch-map-centered__head .branch-map-centered__label`); the head's hit rectangle, which already covers the label's box and stops short of the next column's line, takes the click and hover there, and the head's mark still takes its own. The hit rectangle (`[data-head-hit-id]`) is now the first child of the head (`[data-head-id]`, it was its sibling), so the head's box takes the click and `locator('[data-head-id="<id>"]').click()` works on every head. A click or hover on the head's mark, the gap or the label's box still lands on the head, and nothing is drawn differently. **Upgrading:** tests that click a head's label text: Playwright's actionability check now reports the head's hit rectangle intercepting the click on the text. Click the head (`[data-head-id="<id>"]`) instead. Anything that measured the head's bounds (`[data-head-id]`'s bounding box or an element screenshot of it) now gets the hit rectangle's box too, as wide as the label column (tens of pixels wider than a short label) and a few pixels taller than the drawn mark and text.

- **`MasonryGrid` keeps its column count at a breakpoint edge, and its tiles have a height before the first measure (#811, PR #814).** The grid measures its own width on the client, which left two limits. On a system with classic scrollbars, a column change could show or hide the page's scrollbar, move the grid's width back across the breakpoint, and flip the count again; the count now follows the width only once it is more than 24px past a breakpoint (about a scrollbar and a half), and is exactly the `columns` map's away from breakpoints, so nothing changes unless a width sits within 24px of an edge. And before the first measure (a server render, a hidden grid) the tiles no longer stack with no height: each is placed in CSS, at its own aspect ratio, at the smallest breakpoint's column count (the one at width 0 of `columns`, so 2 by default), and the list is as tall as its columns, so the page does not start at zero. The first paint is close to the measured layout, and the same only with a numeric `columns`, no `gap` and no `extraHeight`; otherwise a server-rendered page can change column count, and move a tile, once, when it hydrates. `placeMasonry` and `resolveMasonryColumns` do not know the hysteresis, so an app that walks the grid should read each tile's `data-column` (or count the distinct `left` values) instead of recomputing the count. No new prop, and an app need do nothing; `scrollbar-gutter: stable` on the scrolling element also keeps the width steady and is worth setting. Documented in the MasonryGrid showcase and `agent-skills/heimdall-data-display`.

## [0.27.0] - 2026-12-22

Components the apps asked for: `RadioGroup`, `Pagination`, `Disclosure` and `ShowMore`, `Lightbox`, `ToastProvider`, a keyboard-operable `HierarchyTree`, and a `Table` with loading, a footer and a controllable sort. Also a `ShellLayout` that clears a phone's notch and home indicator, and overlays that share one Escape stack. This release removes the four APIs deprecated in 0.26.0, and several changes alter what an app's users or tests see: check the first two groups before upgrading.

**Removed (#711), deprecated in 0.26.0:** the `isOpen` alias on `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` and `WorkspaceSwitcherDialog` (pass `open`), `LayoutNode.gravityTarget` and `gravityStrength`, `OrthogonalLayoutOptions.busTreeEdges`, and `radialTreeLayout`'s `edges` argument. Each has a migration line under Removed.

**Behaviour changes**

- `Tooltip` renders its card in a portal on `document.body` and can be hovered; an uncontrolled tooltip closes on Escape, and the card stays while its trigger has keyboard (`:focus-visible`) focus (#665, #765). Tests that look for the card inside the wrapper should query the document, or pass `portal={false}`.
- A `HierarchyRow` inside a `HierarchyTree` is a `treeitem`, not a `button`, and the tree is one tab stop (#670).
- `Table`'s select-all adds or removes only the rows it renders and keeps other selected keys (#663).
- Escape closes only the topmost overlay. The open panel of a `RowMenu`, `Select`, `FilterDropdown` or `EntityPicker` (#676), and `Popover`, `CommandPalette` and `MapCanvas`'s pin popover (#744), now take Escape through the shared overlay stack, so one press inside a `Modal`, `Drawer` or `Lightbox` no longer closes both. The stack listens on `document`, so an ancestor's Escape handler now runs before a `Popover`'s: if it calls `stopPropagation()` the `Popover` stays open, and if it doesn't, it also fires on the Escape that closes the `Popover`. An IME composition keeps its Escape, Enter and arrow keys (#757, #765).
- `ShellLayout`'s `--shell-*-h` and `--shell-sticky-top` variables include the safe-area inset (`calc(...)`, not a plain pixel value): read them through `var()` (#743, #746, #750, #755). Pages without `viewport-fit=cover` see no visual change.
- In `GraphCanvas`, keys pressed in a popover's field or button go to it, not to pan and zoom (#768), and a node's collapse control now stays while the pointer crosses the strip between the node and the control (#773). On a node taller than the control, a pointer that leaves above or below that strip still loses it (#777, planned for 0.28.0). In `BranchMap`'s centered layout, the whole workstream head takes the click and hover (#772).

**Upgrading from 0.26.0: what breaks without an error**

- Code that passes `isOpen` to `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` or `WorkspaceSwitcherDialog`: pass `open`. In JavaScript, and in a test mock that reads `isOpen`, the overlay given only `isOpen` stays closed with no error (#711).
- Tests that find a `HierarchyRow` with `getByRole('button')`, or check `aria-pressed`: use `getByRole('treeitem')` and `aria-selected`. The tree is one tab stop with a roving tabindex, so a test that Tabs from row to row must use the arrow keys (#670).
- Tests that look for a `Tooltip` card inside its wrapper (`wrapper.querySelector('[role="tooltip"]')`): query `document`, or pass `portal={false}`. The card hides 100ms after the pointer leaves, not at once: assert with a retrying `expect` (#665).
- Tests that press Escape once to close a `Modal` or `Drawer` and an open panel, `Popover` or `CommandPalette` inside it: the first Escape closes only the panel, the second the dialog (#676, #744).
- Code with an Escape handler on an ancestor of a `Popover`: the overlay stack listens on `document`, so your handler runs first. `stopPropagation()` there keeps the `Popover` open, and without it your handler also fires on the Escape that closes the `Popover` (#744).
- Tests that count a `Table`'s container children, or `getByRole('status')`, while it loads: a visually hidden `role="status"` element follows the `<table>` while `loading` is set (#663).
- Tests that expect `Table` select-all to replace the selection: it adds or removes only the rendered rows and keeps other selected keys (#663).
- Code that reads a `--shell-*-h` variable's computed text as pixels: it is a `calc()` with the safe-area inset, so read it through `var()` as a length, or measure the element (#743).

**New:** `RadioGroup` and `Radio`, `Pagination` and `Table`'s `footer`, `ToastProvider` and `useToast()`, `Disclosure` and `ShowMore`, `Lightbox`, `HierarchyRow`'s `kind`, `tone`, chevron and "more" variant, `Tooltip`'s `portal`, `onOpenChange` and `defaultOpen`, and `ShellLayout`'s bar-height variables (under Added). `Table`'s `onSort` is deprecated in favour of `onSortChange`.

### Added

- **`RadioGroup` and `Radio`: a choose-one input on native radios (#662, PR #731).** A `fieldset` with a `legend` (`role="radiogroup"`) holds `Radio` options, drawn as a 14px round version of `TriState`'s box: amber when selected, the focus ring, and disabled and error states in both canvases. An ancestor `<fieldset disabled>` disables the options too, and the legend, the label and the card dim as they do for the `disabled` prop. `RadioGroup` takes `value` / `onValueChange` / `defaultValue` (`onValueChange` gets the option's `value`, a string; `value` is `string | null`, where `null` is controlled with nothing selected, so a controlled group can go back to empty, and `undefined` is uncontrolled: clear with `null`, not `undefined`), `name`, `error` (`true` for the state, or any content as a message linked with `aria-describedby`), `disabled`, `orientation` (`'vertical'` by default, or `'horizontal'`) and `variant="card"`, which draws each option as a bordered card that selects on a click anywhere in it, with an amber border when selected. `Radio` takes `value`, `label` and `description` (any content, so a card can hold badges) and `disabled`; `data-testid` and the ref go on the `<input>`. The options share one `name`, so the browser does the keyboard work: Tab enters at the selected option (with none selected, at the first option, and Shift+Tab at the last) and the arrow keys move to the next enabled option and select it. Do not add a key handler or `tabIndex`. `Radio` throws outside a `RadioGroup`. Pill pickers stay `SegmentedControl`. Documented in `heimdall-inputs`.

- **`Table` has a loading state, takes the table's HTML attributes, has `rowProps`, a controllable sort and a select-all that is safe for paged data (#663, PR #730).**
  - `loading` draws skeleton rows in place of the rows (5 by default, `loadingRows` changes it) and sets `aria-busy`. A screen reader is told "Loading" by a visually hidden `role="status"` element rendered after the `<table>` while `loading` is set (outside the table, since `aria-busy` holds back announcements from inside it); nothing more is drawn, though the table's container holds one extra child after the `<table>` while loading. The header stays, select-all is disabled, and `emptyState` is not shown while loading. A skeleton row is as tall as a one-line row, so the table does not jump when the data arrives. Pass `loading={isFetching}` instead of building a skeleton table by hand.
  - `TableProps` extends the `<table>`'s attributes: `data-testid`, `aria-label`, `id`, `style` and the rest go on the `<table>`, so a wrapper element for them is no longer needed.
  - `rowProps(row, index)` returns a `className` (added to the row's own classes), `data-*`, `aria-*` and the like for a row (type `TableRowAttributes`). `onClick`, `onKeyDown`, `tabIndex` and `data-row-key` stay the table's: use `onRowClick`.
  - `sort`, `defaultSort` and `onSortChange(sort: TableSort | null)` make the sort controllable, with `TableSort` (`{ key, direction }`) exported. Pass `sort` to start a list sorted (from the URL, say) and to reset it (`sort={null}`); the table shows it and reports clicks, and still never reorders `data`. Without `sort` the table behaves as before.

- **`Pagination`, a page-based pager, and a `footer` slot on `Table` (#664, PR #737).** Apps no longer write their own "1–50 of 208, previous, next" footer with their own class names.
  - `<Pagination page pageSize total onPageChange pageSizes onPageSizeChange compact />`; `page` counts from 1 and the owner holds `page` and `pageSize`. It is a `<nav aria-label="Pagination">` (pass `aria-label` to name a second pager on a page) showing the range ("51–100 of 208", a polite live region), then "Page 2 of 5", then previous and next icon buttons with `aria-label`s, disabled at the ends. There are no first or last buttons. When the button just used becomes disabled, focus moves to the other, so a keyboard user is not dropped on the page.
  - `pageSizes` with `onPageSizeChange` adds a small `Select` labelled "Rows"; the current `pageSize` is offered even when it is not listed. The component does not reset the page when the size changes: set `page` back to 1 in `onPageSizeChange`.
  - `compact` drops "Page X of Y" and the size picker, for narrow cards. With `total` 0 nothing is rendered.
  - `Table` takes `footer`: it is drawn in a `<tfoot>` row that spans every column, and the table draws the border between the rows and the footer. Pass `footer={<Pagination ... />}`; the pager draws no border or padding of its own, so no app CSS is needed. A footer that renders nothing leaves no bar. Tables without `footer` are unchanged.

- **`Tooltip` takes `portal`, forwards `ref` and passes other props to its card (#665, PR #732).** `portal` (default `true`) renders the card in a portal on `document.body`; `portal={false}` keeps it inside the wrapper. `ref` goes to the `.tooltip-wrapper` span, which stays around the trigger, so existing grid CSS still holds. `data-testid`, `aria-*`, `style` and other div attributes go on the card (`role="tooltip"`); `TooltipProps` now extends them, minus `onPointerEnter` and `onPointerLeave`.

- **`HierarchyRow` takes any `kind`, a `tone`, a chevron and a "more" variant, and `HierarchyTree` is a keyboard-operable tree (#670, PR #736).**
  `kind` accepts any string: `taxonomy`, `scheme`, `class` and a new `individual` keep their own look, and any other kind is drawn neutral. `tone` (`amber`, `cyan`, `emerald`, `rose`, `violet`, `neutral`) sets the swatch and kind colour from the status tokens. `expanded` / `onExpandedChange` / `defaultExpanded` draw a chevron that opens and closes the row while a click on the row only selects; the app still renders the children and keeps any lazy loading. `variant="more"` is the dashed "+ N more" action row. `kind` and `domain` are now optional.

  `HierarchyTree` now has `role="tree"`, and its rows are `treeitem`s with `aria-level` (from `depth`), `aria-expanded` and `aria-selected`. Up and Down move between rows, Right opens a row or steps into its first child, Left closes it or goes to its parent, Home and End jump, and Enter and Space select. Focus is a roving tabindex, so the tree is one tab stop. When the row that has focus leaves the tree (Enter on a "+ N more" row swaps it for the loaded rows, or its parent closes) and the tree re-renders for it, which it does when the state is held above it, the tab stop and focus move to the row that took its place (the first loaded row), else the row above it, else the selected row, else the first; focus that was outside the tree is not taken, and the tab stop then goes to the selected row, else the first. Space on a row with no `onSelect` does not scroll the page.

  The chevron is mouse-only (`aria-hidden`, no tab stop). Inside a `HierarchyTree` the Right and Left keys open and close a row; a standalone `HierarchyRow` with `expanded` has no keyboard way to toggle, so the app gives one.

- **`ToastProvider` and `useToast()` stack an app's toasts (#671, PR #735).** Wrap the app once in `<ToastProvider>`; any component under it calls `const { toast, dismiss } = useToast()`. `toast({ variant, title, subtitle, duration, action })` shows a toast and returns its id; `dismiss(id)` removes it. Toasts stack bottom-right, newest at the bottom, in a `role="region"` named "Notifications", and run the width of the screen at 640px and narrower. A toast lasts 4 s, an `error` stays until dismissed, a toast with an `action` lasts 8 s and pauses on hover or focus (#637), and an explicit `duration` always wins. Each toast is announced politely, and assertively for `error` only. Each one is a `Toast`, so the plain `Toast` keeps working on its own. There is no maximum stack, de-duplication, promise helper or other corner. The stack keeps its offsets above the device's safe area: each adds `env(safe-area-inset-*)`, which is 0 unless the page sets `viewport-fit=cover` (#740, PR #741). `useToast()` throws outside a provider.

- **`Disclosure` and `ShowMore` (#675, PR #734).** `Disclosure` is a section that opens and closes, built on the native `<details>` / `<summary>`, so the keyboard, the expanded state for assistive technology and find-in-page opening come from the browser. It takes `summary` (any content), `count`, `open` / `onOpenChange` / `defaultOpen`, `lazy` (the children render only while open) and `variant="quiet"` (a borderless small summary); a chevron turns when it opens. `onOpenChange` is called for every change, including the browser opening the section for a find-in-page match. `ShowMore` clamps its content to `lines` lines and shows a Show more / Show less button (`aria-expanded`, `aria-controls`) only when the content is actually cut off, measured with a `ResizeObserver`; it takes `expanded` / `onExpandedChange` / `defaultExpanded` too. Replaces hand-styled `<details>` and hand-written `aria-expanded` buttons; there is no collapsible `Panel` and no accordion. Both are documented in the `heimdall-layout` agent skill.

- **`Lightbox`: a full-window image viewer frame that takes slots (#676, PR #738).** The app renders the image into `stage`; the Lightbox owns the rest. Props: `open` / `onClose`, `label` (the dialog's accessible name), `index` / `count` / `onIndexChange` (controlled; the callback is never called with a position outside the set), `stage`, `details`, `counter` (default `"3 / 12"`), `thumbs` (`{ key, src, alt }[]`), `pending` (`{ at, label }`, a dashed placeholder cell in the filmstrip) and `shortcuts` (`Record<key, () => void>`). It draws a scrim and a surface inset 24px from the window, the stage on `canvas-bg-2` beside a 360–380px details column, previous and next buttons that stop at the ends (`aria-disabled`, no wrap-around), and a close button. ArrowLeft, ArrowRight, Home and End move, and are left alone inside fields, menus and listboxes and with Ctrl, Meta or Alt held; a touch swipe of 48px or more, mostly horizontal, moves. The filmstrip is one roving tab stop with `aria-current` and the current thumbnail scrolled into view (also on open); keys pressed in a dialog opened from the details do not move the viewer; the counter is a polite live region. Focus goes to the dialog on open, is trapped, returns on close, and comes back into the dialog when a move removes the control that had it. On a phone (`max-width: 768px`) it is full screen with no filmstrip and the details below the stage. Escape closes only the topmost overlay, so an open `RowMenu` or `Tooltip` inside the viewer closes first. Not built: zoom, preloading, fullscreen, wrap-around and autoplay. Exports `LightboxProps`, `LightboxThumb` and `LightboxPending`; documented in the `heimdall-overlays` skill.

- **Changelog entries are per-PR fragments (#712).** A PR adds `changelog.d/<issue>-<slug>.md` instead of editing `CHANGELOG.md`, so parallel PRs no longer conflict on it. `npm run changelog` gathers the fragments into the release's section and deletes them; `npm run check:changelog` validates them in CI. Repo tooling only: nothing in the published package changes.

- **`ShellLayout` bar heights are set through CSS variables (#752).** `--shell-titlebar-height` (default 48px), `--shell-topbar-height` (48px), `--shell-mobile-header-height` (56px) and `--shell-statusbar-height` (27px) each hold a bar's own height, without the safe-area inset. ShellLayout builds `--shell-titlebar-h`, `--shell-topbar-h`, `--shell-statusbar-h` and `--shell-sticky-top` from them and adds the inset on top, so the bars, the sidebar column, `--shell-sticky-top` and the root's `scroll-padding` all follow an app's height again. Set them on `:root` (or `html`), which the shell and the page root both inherit; set lower down, the root's `scroll-padding` can't see them. The `--shell-*-h` variables are computed and set inline on the shell, so a stylesheet rule can't override them. The titlebar, topbar and statusbar height rules keep their specificity, so a single-class `height` on one of them still doesn't win; with the variables unset every height is as before. Documented in the `heimdall-shell` agent skill and the ShellLayout docs page.

- **`Tooltip` takes `onOpenChange` and `defaultOpen` (#757).** `onOpenChange(open)` fires on every show and every dismissal: the delayed hover or focus show, pointer leave, blur, Escape, and `disabled` turning on while the tooltip is shown. `defaultOpen` starts an uncontrolled tooltip shown. A controlled tooltip (`open`) that has `onOpenChange` is on the Escape stack while it is shown, so Escape, pointer leave and blur ask the app to close it (`onOpenChange(false)`) and hover and focus ask it to open, which makes a controlled tooltip dismissible (WCAG 1.4.13). A controlled tooltip with `open` and no `onOpenChange` behaves as before: it ignores hover, focus and Escape, and stays off the Escape stack, so an Escape reaches the `Modal` under it.

### Changed

- **`Table` select-all works on the rows it renders (#663, PR #730).** It adds their keys to `selectedRows`, or removes only theirs, and leaves other selected keys alone, so a paged table keeps the selection from other pages and no longer needs a patch in `onSelectRows`. The header checkbox is checked when every rendered row is selected and indeterminate when only some are; keys of rows that are not in `data` are not counted. Before, select-all replaced the whole selection and compared its length with `data`. A table whose `selectedRows` only ever holds rows of `data` behaves as before.

- **`Tooltip` is portalled, hoverable and dismissible with Escape, and keeps the trigger's `aria-describedby` (#665, PR #732).** The card used to sit inside the wrapper, where an `overflow: hidden` or scrolling ancestor (a `Panel`, a `Modal` body, a table cell) clipped it. It now renders in a portal on `document.body` (in the fullscreen element, or a maximized `GraphCanvas`, when the trigger is inside one) with `position: fixed` and `z-index: 2000` (above dropdown panels, the `CommandPalette` and `Modal`, so a tooltip inside one is not hidden by it), placed by `computeTooltipPosition`: it flips to a side with room, stays inside the viewport, and follows the trigger on scroll and resize. The pointer can move onto the card: it hides 100ms after the pointer leaves the trigger and the card, not at once. Escape hides it without moving focus (inside a `Modal` the first Escape hides the tooltip, the second closes the Modal); a controlled tooltip (`open`) is not hidden by Escape. A trigger's own `aria-describedby` is kept and the tooltip's id appended, where before it was replaced. An app or test that looks for the card inside the wrapper (`wrapper.querySelector('[role="tooltip"]')`) should query the document, or pass `portal={false}`, which renders and places the card as before.

- **A `HierarchyRow` inside a `HierarchyTree` is a `treeitem`, not a `button` (#670, PR #736).** It carries `aria-selected` instead of `aria-pressed`, and rows are no longer each a tab stop: Tab reaches the tree once and the arrow keys move within it. A row used outside a tree is unchanged. Add an `aria-label` to the tree.

- **`Toast` stops its slide-in under `prefers-reduced-motion` (#671, PR #735).** No change is needed.

- **A Playwright browser that can't launch now fails setup by name, in CI and in `Dockerfile.agent` (#724, PR #729).** `ci.yml`, `release.yml`, `update-snapshots.yml` and the agent image each ran `playwright install --with-deps chromium firefox webkit` and, if apt failed, fell back to installing the browsers alone, so Firefox and WebKit could be left without their system libraries and fail later as launch errors in the tests (in the image, not at all until used). All four now run `scripts/install-playwright-browsers.mjs`, which keeps the 900 s install and the fallback, then starts each browser headless and exits 1 with `<browser> cannot launch: <reason>` for every one that doesn't. Repo tooling only: nothing in the published package changes. If your own CI or image copies the old command, call the script (or add the same launch check) so a failed apt step stops there.

- **`Tooltip` stays while keyboard focus is on its trigger (#765).** The card used to hide 100ms after the pointer left the trigger and the card, even when the trigger still had keyboard focus, which WCAG 1.4.13 (persistent) does not allow. Now, when focus arrived on the trigger as `:focus-visible` (a Tab), pointer leave does not hide the card for as long as that focus is there; a focus show still pending is not cancelled by the pointer passing over. Blur, Escape, `disabled` and the app setting `open` to false still hide it, and after Escape a later hover shows the card again and the pointer leaving hides it as before. The focus a mouse click gives a button is not keyboard focus, so after a click the card still hides when the pointer leaves, and a pointer leave with focus on something else hides it after 100ms as before. A click into a text field counts as keyboard focus to `:focus-visible`, so a tooltip around a field holds after one. A controlled tooltip with `onOpenChange` is not asked to close by a pointer leave while that focus is there, so an app that relied on that request now hears `onOpenChange(false)` from blur or Escape only. A browser without `:focus-visible` treats any focus on the trigger as keyboard focus.

- **CI's browser jobs run in Playwright's official image (#769, PR #770).** `ci.yml`'s visual regression, `release.yml`'s `test` and `update-snapshots.yml` run in `mcr.microsoft.com/playwright:v1.63.0-noble`, with `@playwright/test` pinned to the same version, so nothing is downloaded at test time. A slow Ubuntu mirror had timed out the WebKit apt install on `main` three times. `npm run check:playwright-image` fails, naming both versions, when the image tag and the pin differ. The jobs run `install-playwright-browsers.mjs --check-only` as a launch check, and `Dockerfile.agent` keeps the install path above. Some `-linux.png` baselines were regenerated in the image. `RELEASE.md` has a "Bumping Playwright" section. Repo tooling only: nothing in the published package changes.

- **A click or hover anywhere on a workstream head in `BranchMap`'s centered layout now selects and highlights it (#772, PR #774).** The head's mark and its label took the click and the hover, but the gap between them, and any of the label's box the text didn't fill, let both through to the canvas behind: a click there selected nothing, and the pointer there showed no tooltip. The head's whole box (its mark, its label's box and the gap between) now takes both, through a transparent rect beside the head; nothing is drawn differently and the head's own bounds are unchanged. An app that renders `layout="centered"` sees a click in that gap select the head's line, as a click on its mark or text already did, where before it fell through to whatever the canvas does with a background click. The columns layout has no workstream heads, and its stations' dots and labels leave no such gap.

### Deprecated

- **`Table`'s `onSort` (#663, PR #730).** Use `onSortChange`, which gets `{ key, direction }` or `null` in place of `(key, direction)`. `onSort` still works and is called as before.

### Removed

- **The `isOpen` alias on `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` and `WorkspaceSwitcherDialog` (#711, deprecated in 0.26.0 by #684).** Migration: pass `open` instead of `isOpen` (find-and-replace `isOpen=` on these six components, and in any test mock of them that reads `isOpen`). `open` behaves as before, and the dialogs keep `onClose`. TypeScript rejects `isOpen` now. In JavaScript, an overlay given only `isOpen` stays closed; given both, `open` decides, and React warns in development that it does not recognise `isOpen` on a DOM element (`WorkspaceSwitcherDialog` ignores it silently). `Table`'s `onSort` is not part of this and stays.
- **`LayoutNode.gravityTarget` and `gravityStrength` (#711, deprecated in 0.26.0 by #574).** Migration: delete them from your nodes. The force layout's center-gravity term pulls every node toward the origin at `centerStrength`; to pull toward another point, move the nodes' positions or lay out around that point and translate the result.
- **`OrthogonalLayoutOptions.busTreeEdges` (#711, deprecated in 0.26.0 by #574).** Migration: delete the option. GraphCanvas never set it. The layout still declares hub buses where a node side cannot hold its edge ends (`hubBuses`, on by default), and the shared edges are still reported in `groups`. A layout that set `busTreeEdges: true` is now refined and no longer shares a trunk per parent, so its drawing changes.
- **`radialTreeLayout`'s second argument, `edges` (#711, deprecated in 0.26.0 by #574).** Migration: call `radialTreeLayout(nodes, dims, forest, options?)`, dropping the edges you passed (or the `[]`). The hierarchy has always come from `forest`.

### Fixed

- **Escape in an open `RowMenu`, `Select`, `FilterDropdown` or `EntityPicker` closes only that menu, also inside a `Modal`, `Drawer` or `Lightbox` (#676, PR #738).** Their shared hook, `useDropdownMenu`, listened for Escape on the document itself, outside the overlay stack, so one press closed the menu and the dialog under it. The open panel now joins the stack (`useOverlayEscape`), while it is drawn (an `EntityPicker` with no results is not on it): the first Escape closes the panel, the second the dialog. It no longer calls `preventDefault()` on that Escape.
- **`useFocusTrap` wraps Shift+Tab from the trapped element itself (#676, PR #738).** When the dialog element had focus (a dialog focused programmatically, as `Lightbox` does so its keys work), Shift+Tab left the trap for the page behind it, because only the first control wrapped. The dialog element now counts as before the first control, so Shift+Tab goes to the last one.

- **`Drawer` keeps its header and last row clear of the device's safe area (#742, PR #745).** On a page that sets `viewport-fit=cover` the panel's header sat under the status bar and notch, its last row could sit under the home indicator, and in landscape its outer side sat under the side notch. The panel now pads its top and bottom by `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` and its outer side (left for `position="left"`, right for `"right"`) by that side's inset; its background still reaches the screen's edge. The insets are 0 unless the page sets `viewport-fit=cover`, so an app without it sees no change; an app that has it needs no other change.

- **`ShellLayout`'s titlebar, mobile header and statusbar clear the device's safe area (#743, PR #745).** On a page that sets `viewport-fit=cover`, the bars pinned at `top: 0` and `bottom: 0` sat under the notch and the home indicator. The bar at the top edge (the titlebar, else the topbar or the mobile header) now adds `env(safe-area-inset-top)` to its height and pads its content by it, and the statusbar does the same with `env(safe-area-inset-bottom)`. `--shell-titlebar-h`, `--shell-topbar-h`, `--shell-statusbar-h` and `--shell-sticky-top` include the inset, so the sidebar column's height and the root's `scroll-padding` still match the bars; `top: var(--shell-sticky-top)` on your own sticky elements needs no change. Those variables are now written as `calc(48px + env(safe-area-inset-top, 0px))` rather than `48px`, so use them through `var()` as a length; code that reads the computed text and expects a plain pixel value needs to measure the length instead. The insets are 0 unless the page sets `viewport-fit=cover`, and an embedded or nested shell (one given `--shell-height`) takes none, so an app without it sees no change.

- **`Popover`, `CommandPalette` and `MapCanvas`'s pin popover close on Escape through the overlay stack (#744, PR #748).** Each handled Escape on its own, so Escape in an open palette over a `Modal` or `Lightbox` closed both, and so did Escape in a `Popover` when focus was outside its wrapper (on the page body after a click on the panel's text, say). All three now join the stack that `Modal`, `Drawer`, `Lightbox`, `Tooltip` and the dropdown panels are on: Escape closes the topmost overlay only, and the next Escape closes the one under it. A closed `Popover`, one open with no `Popover.Panel` drawn, and a closed palette are not on the stack. Two differences an app may notice. A `Popover` now takes Escape wherever focus is (the palette and the pin popover already did). And it no longer stops Escape at its wrapper: the stack listens on `document`, so a key handler on an ancestor of the `Popover` sees Escape first, and if it calls `stopPropagation()` the `Popover` stays open. The other side of that: an ancestor or `document` Escape handler that does not stop propagation now also fires on the Escape that closes a `Popover`, which it did not before, when the `Popover` stopped the key at its wrapper. Focus still returns to the `Popover`'s trigger, and nothing is drawn differently.

- **`ShellLayout` clears a landscape phone's side notch, and its sidebar column clears the top and bottom edge no bar covers (#746, PR #749).** On a page that sets `viewport-fit=cover`, the shell is the desktop layout on a landscape phone, and its sidebar column, the bars' content and the canvas sat under the side notch. The titlebar and statusbar now pad their content by `env(safe-area-inset-left)` and `env(safe-area-inset-right)` with their backgrounds still reaching the screen's edge; the topbar, mobile header and canvas take the right inset, and the left inset too when there is no sidebar column (no sidebar, or the phone layout, where the sidebar is the drawer). The sidebar column pads itself by the left inset on the Sidebar's own surface, so the Sidebar starts inside it. With no titlebar it also takes the top inset, where only the topbar did, and with no statusbar the bottom inset, so its bottom clears the home indicator; the canvas takes the bottom one too, so the end of the page does. A `<ShellPage mode="fill">` canvas keeps no padding but the insets. The mobile menu's colour now extends into its safe-area strips: the band beside the Sidebar under a landscape phone's side notch and the band below it above the home indicator are the Sidebar's surface (`--shell-bg-2`), where a strip of the darker shell surface (`--shell-bg`) showed at the bottom edge; the band above, joined to the close button's row, is unchanged. The shell sets `--shell-inset-left`, `--shell-inset-right`, `--shell-content-inset-left`, `--shell-main-inset-top` and `--shell-main-inset-bottom` on its own element for this (each `0px` for an embedded or nested shell, which is at no edge). The root's `scroll-padding-bottom` is the bottom inset when there is no statusbar. The insets are 0 without `viewport-fit=cover`, so a page without it sees no visual change. The bars' side padding is set at the specificity of their own `padding`, so an app's single-class `padding` on a bar still wins; add `var(--shell-inset-left, 0px)` and `var(--shell-inset-right, 0px)` to it to keep the bar's content inside the notch.

- **`ShellLayout`: a shell with no top bar keeps its canvas out from under the notch, and a narrow landscape phone is clear of it before hydration (#750).** On a page with `viewport-fit=cover`, a page shell with no titlebar, no topbar and no mobile header had nothing at the top edge to take the top inset, so the canvas's content (a `ShellPage mode="fill"` page's too) sat under the notch. The canvas now adds `--shell-canvas-inset-top` to its top padding (`env(safe-area-inset-top)` then, `0px` when a bar is at the top edge or the shell is embedded), its background still reaching the screen's edge; `--shell-sticky-top` and the root's `scroll-padding-top` take the same inset (#755), so an app's own sticky element in such a canvas is still `top: var(--shell-sticky-top)`. Separately, the topbar's and canvas's left inset followed the JS `isMobile`, false on the server and before hydration, so a landscape phone narrower than 768px with a left inset showed them under the notch until hydration. The same `max-width: 768px` query that hides the sidebar column now gives them the left inset until `data-mobile` is set, so the server HTML is right; with a custom `mobileBreakpoint` or `false` the server HTML follows 768px, as the column does, and is right once hydrated. Nothing changes without insets. An overlay pinned to the canvas's edge (a `DetailDrawer`, or a `position: absolute; right: 0` child of a fill page) still sits at the screen's edge: the `heimdall-shell` skill and the docs say to keep it inside with `right: var(--shell-inset-right, 0px)` and the other inset variables.

- **`ShellLayout`: with no bar at the top edge, `--shell-sticky-top` and the root's `scroll-padding-top` take the top inset (#755).** On a page with `viewport-fit=cover`, a page shell with no titlebar, topbar or mobile header pads its canvas by the top inset (#750), but the sticky offset and the root's scroll-padding were still `0px`: an app's own sticky element at `top: var(--shell-sticky-top)` stuck under the notch, and anchors and `scrollIntoView` landed at the window's top. For such a shell both are now `env(safe-area-inset-top, 0px)`, so the sticky element sticks just under the notch and an anchor lands clear of it. They are unchanged for every other shell: one with a bar at the top edge, and an embedded or nested one (given `--shell-height`). Without `viewport-fit=cover` they still compute to `0px`; only the variable's text changes, so read it through `var()` as a length. An app's own sticky element in such a canvas is `top: var(--shell-sticky-top)`, with no `calc()` adding `--shell-canvas-inset-top`, which would count the inset twice.

- **Escape and Enter during an IME composition go to the composition (#757).** An Escape pressed to cancel a Japanese or Chinese composition closed the overlay on the Escape stack: a `CommandPalette` search, or a `Select`, `EntityPicker` or `Popover` field inside a `Modal`. And an Enter that committed a candidate in the palette's search ran the highlighted command. A key with `isComposing` is now left to the composition, as `ConfirmDialog`'s typed-name field and `Topbar`'s search already did. The palette's arrow keys and `GraphCanvas`'s own Escape handler follow in #765. Safari sends the Enter that commits a candidate after `compositionend`, so `isComposing` is false for that one: it is not covered.
- **`Tooltip`'s card can be pressed while the trigger holds focus (#757).** After a click or Tab to the trigger, a press on the card's text, or on a link in `content`, blurred the trigger and hid the card before the press finished. A blur that moves focus into the card or within the trigger's wrapper no longer hides it, nor does the blur from a press on the card, and the card hides when focus leaves it for somewhere else. Pointer behaviour is unchanged here: the card hides 100ms after the pointer leaves the trigger and the card (while the trigger holds keyboard focus it now stays, #765).
- **A server-rendered portalled `Tooltip` no longer names an id that is not in the document (#757).** A tooltip rendered open on the server (`open`, or `defaultOpen`) draws no card, since the portal is on the client, but its trigger carried `aria-describedby` pointing at the card's id. The attribute is set only once the card is drawn.

- **An IME composition keeps the palette's arrow keys and the in-canvas Escape (#765, follows #757).** `CommandPalette`'s ArrowUp and ArrowDown, pressed during a composition (`isComposing`), moved the palette's highlight and were prevented, so the IME's own candidate list never got them; they are now left to the composition, as Enter and Escape already were. `GraphCanvas`'s own Escape handler closed the open node or edge popover on an Escape that only cancelled a composition in a field inside it; an Escape with `isComposing` now closes nothing.

- **A field in a `GraphCanvas` popover keeps its own keys (#768, follows #765).** Every key pressed inside a `nodePopover` or `edgePopover` bubbled to the canvas's pan/zoom key handler, which prevented the default and panned or zoomed on the arrows, `+`, `-`, `=` and `_`. In a popover text field `-` and `+` could not be typed, ArrowLeft and ArrowRight did not move the caret, and an ArrowDown during an IME composition was prevented, so candidate navigation broke. The canvas now leaves a key to its target when the target is an editable element (`input`, `textarea`, `select`, `contenteditable`) or sits inside the popover layer, content the popover portals out of it included (a `Select`'s panel, a `Modal`): in a popover field those keys go to the field, IME composition included. This also holds for an editable element inside a custom `renderNode`, and for a button or link inside a popover, or inside the content of a click-triggered `nodeTooltip` / `edgeTooltip` (which draws in the same layer), which no longer pans the canvas on an arrow key. Keys pressed on the canvas itself still pan and zoom, Escape in a popover still closes it (unless composing), and keyboard navigation between nodes is unchanged. `usePanZoom`, `BranchMap` and `MapCanvas` are unchanged: neither `BranchMap`'s tooltip nor `MapCanvas`'s pin popover holds an editable element, so no field's key reaches their handler.

- **`GraphCanvas`: a node's collapse control now stays while the pointer moves onto it, so a mouse can click it (#773, PR #776).** The control is drawn outside its node, a few units to its right, and only while the node is hovered, so a real mouse leaving the node for the control un-hovered the node and the control unmounted under the pointer. It now stays while the pointer is on it or on the gap between it and its node, and goes when the pointer leaves the control and the node together. `onNodeHover`, edge reveal, tooltips, selection and keyboard behaviour are unchanged: the control is held by its own state, not by `hoveredNodeId`. `GraphCollapseControl` gains an optional `bridgeGap` prop that draws the invisible hit area over that gap (off by default; `GraphCanvas` sets it). A graph that passes `onToggleCollapse` will see the control stay reachable by mouse; no baseline changes. The hit area is as tall as the control (24 units) and centred on the node, so on a taller node a pointer that leaves above or below it still loses the control; #777 (0.28.0) covers the rest of the node's side.

## [0.26.0] - 2026-12-21

Layout engines that hold on any graph, and a `ShellLayout` that is an ordinary page. Several changes alter what an app draws or how its tests find things: check the first group before upgrading.

**Behaviour changes**

- `ShellLayout` is document flow: the window scrolls and the chrome sticks (#610, PR #688). Pages that filled the canvas's height must be `<ShellPage mode="fill">`; see Changed for the list of app CSS to remove.
- `Modal`, `ConfirmDialog`, `Drawer` and `CommandPalette` render in a portal on `document.body` (#706, PR #714). CSS that reaches into a dialog through the page's ancestors, and tests that query inside the page's container, no longer find it.
- `force` and `force-clustered` change appearance (#567, #568, #698, PRs #680 and #702): springs scale with a node's degree, so connected nodes are held looser, and no overlapping pair is left after cleanup. New, exported from `graphLayout.ts` for the layouts' own use: `clearOverlaps()`, `settleOverlaps()` and `finitePositions()`.
- `Select`'s trigger is `role="combobox"` (#690), and a `Select.Item` with value `''` is a choice of its own (#660). `ChatMarkdownContent` opens internal links in the same tab (#696). `Command.label` is a `ReactNode`, `ProgressBarProps` is a union and `Field`'s hint is outside the `<label>`.

**Upgrading from 0.25.0: what breaks without an error**

- Tests that query a `Modal`, `ConfirmDialog`, `Drawer` or `CommandPalette` inside a wrapper element (`within(container)`, `container.querySelector`, a page-scoped locator): query from `document` (`screen` in Testing Library, `page` in Playwright). They render in a portal on `document.body` (#706). CSS that reaches in through the page (`.my-page .modal`) no longer matches: style the dialog through its `className`.
- Tests that find a `Select`'s trigger with `getByRole('button')`: use `getByRole('combobox')`. It is named by `aria-label`, `aria-labelledby` or a `<label>`, not by the value it shows, so give a Select a label or `ariaLabel`. `.select__trigger` and the `<id>-trigger` test id are unchanged (#690).
- Tests that click a row under a `Table` header the app made sticky (`top: var(--shell-sticky-top)`, possible since `Table` clips with `overflow: clip`): Playwright reports the `th` intercepting the click, because a row scrolled to the window's top sits under the header. From 0.28.0 each `Table` row takes `scroll-margin-top: var(--table-header-height)`; before that, set `.table__row { scroll-margin-top }` to the header's height (#785).
- Tests and code that treat the canvas as the scroller: read `window.scrollY`, not the canvas's `scrollTop`; `position: sticky; top: 0` in the canvas is `top: var(--shell-sticky-top)`; a page that filled the canvas's height is `<ShellPage mode="fill">`. Read `--shell-sticky-top` and the other `--shell-*-h` variables from an element inside the shell, not `:root` (#610, #705). The root's `data-shell-page` attribute is gone (#715).
- Tests that match a `Field`'s control by a name that includes its hint: the hint is outside the `<label>` and is the control's description (`aria-describedby`, `toHaveAccessibleDescription`), not part of its name (#661).
- Tests that read `href` from a disabled link-form `Button`: a disabled link has no `href` and `role="link"` (#672).
- Tests that expect `ChatMarkdownContent`'s internal links to open a new tab: a relative, `#hash` or same-origin link has no `target` now (#696).
- Code that passes `isOpen` to an overlay: it works in 0.26.0 and is deprecated; pass `open` before 0.27.0 removes it (#684, #711).

**Deprecated, removed in 0.27.0 (#711):** the `isOpen` alias on six overlays, `LayoutNode.gravityTarget` and `gravityStrength`, `OrthogonalLayoutOptions.busTreeEdges`, and `radialTreeLayout`'s `edges` argument. They all still work; see Deprecated.

**New:** `Checkbox`, `EmptyState`, `Skeleton` and `ShellPage`; props on `ShellLayout`, `RowMenu`, `Select`, `FilterDropdown`, `LineageRail`, `Toast`, `Button`, `ConfirmDialog` and others (under Added); layout engines that return finite positions on any graph (under Fixed).

### Changed

- **`ShellLayout` is an ordinary page: the window scrolls, not the canvas (#610, PR #688).** The shell is `min-height: 100dvh` (`100vh` where unsupported), has no fixed height, and grows with its page, so the browser's own scroll restoration, find in page and keyboard scrolling work. The titlebar, topbar (or the 56px mobile header), statusbar and the sidebar column are `position: sticky` (z-index 20, under Modal, Drawer and Toast), so they stay in view; the sidebar column is the window's height between the titlebar and statusbar, its nav scrolling inside itself, and the canvas redraws its 8px top-left corner under the sticky bar. The canvas is a plain padded block (no longer a scroll container), at least as tall as the room left, so a short page reaches the statusbar. A shell that fills the window gives `html` the shell's background, so overscroll never shows white. `Modal` and `Drawer` still lock `document.body` scroll, which now locks the page behind them. **Breaking for apps that treated the canvas as a fixed-height region:** a page with `height: 100%` content or absolutely positioned against the canvas (`SplitPane`, `GraphCanvas`, `BranchMap`, `PaneRail`, `KanbanBoard`, `TraceViewer`, `DetailDrawer`, an image board) has no height to fill and must be `<ShellPage mode="fill">`. Also update: `position: sticky; top: 0` inside the canvas becomes `top: var(--shell-sticky-top)`; remove `html, body, #root { height: 100% }`, `body { overflow: hidden }`, a fixed-height wrapper around the shell (use `min-height`), `overflow: visible` workarounds that let a sticky header escape the canvas, and rules on `.shell-layout__canvas`; read `window.scrollY` where code read the canvas's `scrollTop`; a sticky header inside a `Table` or `Panel` (which clip with `overflow: clip`, so they are not scroll containers) needs a background of its own. A shell in a fixed-height box sets `--shell-height` on itself and gives the box `overflow: auto`. Content wider than the canvas now spills past it and scrolls the window sideways: wrap wide content in its own `overflow-x: auto` box.

- **`Modal`, `ConfirmDialog`, `Drawer` and `CommandPalette` render in a portal on `document.body` (#706, PR #714).** As dropdown panels already do (`useDropdownPortal`), so a dialog opened from a `ShellLayout` titlebar, topbar or sidebar slot is above all of the shell, not under its sticky chrome (z-index 20): the "render overlays from the page" workaround is no longer needed. Open overlays stack in the order they opened, so a `Modal` opened from a `Drawer` is above it, and the order starts over once none is open. The focus trap starts once the overlay is in its portal, and focus returns to the button that opened it. Server rendering and hydration draw an open overlay in place (so the server's HTML has it and hydration matches); it moves into the portal before paint, and one that mounts or opens later on the client goes straight there. A `Popover` panel is now z-index 190 (was 1000), below the overlays, so a dialog it opened is above it. Inside a fullscreen element or a `GraphCanvas` maximized view, an overlay renders in it (a `data-overlay-root` element), since `document.body` is hidden or covered there. `containsAcrossPortals` counts an overlay as inside whatever rendered it, so a `Popover`'s outside-click handler ignores clicks in a dialog the `Popover` opened. **Check:** CSS in your app that reaches into a dialog through an ancestor of where you render it (`.my-page .modal`) no longer matches: a dialog is a child of `body`, so style it through its `className` or a selector that does not depend on the page, and tests that look for the dialog with `container.querySelector` need `document.body` or `screen`. The dialogs' backdrops carry `data-overlay-portal` and an inline `z-index` (200 and up, 1000 and up for the palette) that follows the order they opened.

- **`force` and `force-clustered` no longer return NaN around a high-degree hub (#567, PR #680).** Each edge added its own spring at a flat strength, so a hub of degree k had stiffness 0.04·k, and under the damped update that diverges past about 109 edges: a 400-leaf star ended with all 401 positions NaN, and `force-clustered` inherited it, since Louvain puts the star in one cluster. A spring's strength is now scaled by degree as d3-force does it (`springStrength` / the lesser degree of its two ends, the pull shared between the ends by their degrees), so a node's total stiffness stays between one and two times `springStrength` however many edges it has. Each step is also capped at two spring lengths, a node with no finite coordinates is seeded on a circle (free, even if pinned), and `GraphCanvas` draws a node whose engine position is not finite where it started, so one bad value no longer reaches the viewport fit. The same star now lays out with every position finite and no pair overlapping. Because springs are scaled for every graph, `force` and `force-clustered` drawings change appearance: a node's springs now total about `springStrength` where they totalled `springStrength` per edge, so connected nodes are held looser. A repeated edge is merged before layout (#573), so it no longer doubles its spring. First unit tests for `forceLayout`, `clusteredForceLayout`, `louvainCluster` and `packClusters`, a 400-leaf star included; `packClusters` packs a radius that is not a finite number as 0.

- **`force` leaves no overlapping node pair after its cleanup (#568, PR #680).** The 400 capped separation passes swung between two states instead of settling (football: 81 pairs overlapping, up to 16 px deep; a 150-card mixed-size random graph standing in for the layout loop's `medium/mixed-random`: 62 pairs, up to 13 px), because spring-relaxation steps pull connected nodes back into each other and a push of 6 px splits between two neighbours that cancel. After them, `settleOverlaps()` pushes the pairs that remain apart without a cap, over-relaxed so a dense block opens up, and moves a node a push cannot clear to the nearest free spot; only nodes that overlap move. Both graphs now end with no overlapping pair (`force-clustered` ends with none too, by the same step); a pair of pinned nodes that overlap each other is the one pair left. Unit tests on football and on mixed-size random graphs.

- **`force-clustered` no longer blends clusters whose pins sit close together (#698, PR #702).** Pins from different clusters placed near one another fixed those clusters in place, so the clusters piled on top of one another and their nodes interleaved (two cliques of 6 with pins 60 px apart: every node's nearest neighbour was in the other clique, and the two cluster circles overlapped by 472 px; four cliques of 10 with pins within 170 px: 40 of 40 nodes). A cluster that holds pins is laid out in its own local frame again, like any other, and each pin is put back at its own coordinates at the end, so the clusters stay apart as they did before the pin pull (2 of 12 and 4 of 40 nodes next to another cluster; 83 px of circle overlap). Pinned members sit as far from their pin as they did before: with a node pinned at (900, 600), its five clique mates are 1,289 to 1,667 px away (the pull that brought them to about 200 px, #572, is taken back; keeping members near their pin without blending clusters is a follow-up). The no-NaN hub fix (#567), the degree-scaled springs and the no-overlap pass (#568) are unchanged. Unit tests for both pin scenarios, each failing on the pin pull.

- **`ShellLayout` sets its chrome variables on its own element, not on the page's root (#705, PR #714).** `--shell-titlebar-h`, `--shell-topbar-h`, `--shell-statusbar-h` and `--shell-sticky-top` are inline style on the `.shell-layout`, computed from the slots it renders: in server-rendered HTML, per shell (a nested or embedded shell has its own, and an embedded one no longer changes the host page's `scroll-padding`, `html` background or an outer shell's offsets), and with no `:root:has()` rules. Only a shell that fills the window (one not given `--shell-height`) styles the page's root: it renders a `<style>` with the root's `scroll-padding-top`/`-bottom` and background, which goes when it unmounts (see #715 under Fixed). **Check:** an app that read `--shell-sticky-top` off `:root` or `body` (`getComputedStyle(document.documentElement)`) should read it from an element inside the shell, where CSS `var(--shell-sticky-top)` already resolves.

- **A page-level `ShellLayout` styles the window's scrollbar (#707).** A shell that fills the window sets `scrollbar-color` on the root: a `--shell-border-2` thumb on a transparent track over the shell's background. Only the window's scrollbar changes (`body` resets it to `auto`, so the canvas's own scrollers and the portalled overlays keep the platform's).

- **`useBodyOverflow` pads the body by the scrollbar it removes (#707).** Locking scroll for a `Modal`, `Drawer` or `CommandPalette` hides the window's overflow, which removes a classic scrollbar and let the page, sticky titlebar, topbar and statusbar included, widen by its width and jump sideways. The body now takes that width as `padding-right` while locked, measured from what the lock released (nothing for an overlay scrollbar, or when the window keeps its scrollbar), and both styles go back when the last overlay closes.

- **`Panel` and `Table` clip with `overflow: clip` (#610).** Both still clip rounded corners, but as `overflow: clip` (with `hidden` as the fallback) they are not scroll containers, so a `position: sticky` header inside one sticks to the window under the topbar with no `overflow: clip` of the app's own. They also take `min-width: 0` and `min-height: 0`, which `hidden` implied for a flex item.

- **`ShellLayout` draws no app title rail without a sidebar, and keeps the app's mark in the topbar (#609).** The title is the sidebar's header, so with no sidebar (left out, `false` or `{ hide: true }`) a given `appTitle` is no longer drawn on its own at the left of the main row: the topbar and canvas start at the left edge, and the app's mark (the amber mark, or `appTitle.mark`) leads the topbar, named for the app. The name and version are not drawn; with no topbar nothing is. An app with a sidebar is unchanged.

- **`Select`'s trigger has `role="combobox"` instead of the implicit `button` (#690).** It follows the WAI-ARIA select-only combobox pattern (`aria-haspopup="listbox"`, `aria-expanded`, `aria-controls` to the listbox), which makes `aria-required`, `aria-invalid` and `aria-errormessage` valid on it: an axe run over a `required` Select with an error reported `aria-allowed-attr` before. It is still a `<button>`, so the keyboard is unchanged, and `.select__trigger` and the `<id>-trigger` test id are the same. **Tests and assistive-technology queries that find the trigger with `getByRole('button')` (Testing Library, Playwright) now need `getByRole('combobox')`.** A combobox is named from `aria-label`, `aria-labelledby` or a `<label>`, not from the value it shows, so a Select with no label or `aria-label` has no name: pair it with `Field htmlFor` or pass `ariaLabel`.

- **A Select item with value `''` is a choice of its own (#660): its label now shows in the trigger instead of the placeholder.** `<Select.Item value="">None</Select.Item>` is selected while the value is `''`, shows "None" in the trigger and a check in the panel, and can be picked and reached by keyboard. Before, an item with value `''` was never selected and could not be focused, and the trigger showed the placeholder. A Select with no item whose value is `''` is unchanged: `''` still means nothing is selected and the placeholder shows. Nothing in the library uses an empty item. If your Select has `<Select.Item value="">` and relied on the placeholder showing, give it the label you want shown.

- **`Field`'s hint is no longer inside the `<label>` (#661).** It sits beside the label in the same row, as before, but is no longer part of the control's accessible name; it is named by `aria-describedby` instead. The required `*` is `aria-hidden` (`aria-required` says it). A `hint` without a `label` is now drawn (it was dropped).

- **`PageHeader` actions wrap under the title on a narrow canvas instead of crushing it (#678).** The text block keeps about 240px (or its content's width if that is less); when the title and the actions don't fit side by side, the actions drop to the next row, right-aligned. A header wide enough for both is drawn as before.

- **`ProgressBarProps` is now a union (#659).** `percent` is required unless `indeterminate` is set, and is not allowed with it. A type that `extends` `ProgressBarProps` as an interface no longer compiles (use an intersection type), `Omit<ProgressBarProps, …>` no longer keeps the pairing, and `percent` with a non-literal `indeterminate: boolean` matches neither branch (spread `{ percent }` or `{ indeterminate: true }` by case). Existing `<ProgressBar percent={…} />` calls are unchanged.

- **`Command.label` and `description` are `ReactNode` (#657).** They were `string`. Code that passes strings is unchanged; code that reads `command.label` as a string (a custom filter, a sort) needs a `typeof` check or `searchText`.

- **`ChatMarkdownContent` opens internal links in the same tab by default (#696).** Before, every link opened in a new tab, a relative or `#hash` link included. Now a relative path (`/x`, `./x`), a `#hash` or `?query` link and an absolute URL on the page's own origin have no `target` and open in the current tab; an external link keeps `target="_blank"` and `rel="noopener noreferrer"`. An app that relied on its own links opening in a new tab sees a difference: pass `linkTarget="_blank"` for the old behaviour on every link. `linkTarget` (`'_blank'`, `'_self'` or a function of the `href`) still overrides the default. Same-origin is read from `window.location`; with no `window` (server rendering) an absolute URL counts as external, and so does it on a hydrating client's first render (#709).

- **Dead layout code is gone; no drawing changes (#574).** Internal only: `channelRouter.ts` is now `routedEdge.ts` (it wraps a polyline and anchors labels; it never routed anything after #419), `drawingScore` is dropped (`drawingStats(...).score` is the same number), the two copies of `portOffsets` are one, and the guards that #573's cleaning step made redundant are removed from the force springs, organic's first stage, compound's node and edge lookups, the orthogonal engine's own dropped-edge count (`stats.droppedEdges` is still filled in by `OrthogonalLayout.layout`) and GraphCanvas's compound node list. Nothing exported from the package is removed. The deprecated galaxy options (`settleCycles`, `separateGroups`, `resolvedAspectScale`, `resolveAspectRatioScale`) stay until the next major release.

### Deprecated

- **The `isOpen` alias on `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` and `WorkspaceSwitcherDialog` (#684, PR #701).** Use `open`. `isOpen` still works (`@deprecated` in the types, no warning is logged; `open` wins when both are passed) and is removed in 0.27.0 (#711). Move to `open` with a find-and-replace of `isOpen=` on these six components.

- **`LayoutNode.gravityTarget` and `gravityStrength`, `OrthogonalLayoutOptions.busTreeEdges` and `radialTreeLayout`'s second argument (#574, PR #710).** Nothing in the library sets them: `clusteredForceLayout` stopped using the gravity fields when it began laying clusters out one by one, GraphCanvas never passes `busTreeEdges`, and `radialTreeLayout` takes its hierarchy from `fullForest` and ignores `edges`. They still work as before (`@deprecated` in the types; the force layout still honours the gravity fields) and are removed in 0.27.0 (#711). The argument stays positional: pass your edges or `[]`.

### Added

- **`ShellPage`, and `--shell-sticky-top`, `--shell-height` on the shell (#610, PR #688).** `<ShellPage mode="fill">` is a page that is a region exactly the window tall, edge to edge, whose own regions scroll (a board, a map, a chat, a split view); `mode="scroll"` (default) is an ordinary block in the canvas. The page declares it, so a route can switch it with nothing on the shell, and no app styles `.shell-layout__*`. `--shell-sticky-top` is the height of the chrome above the page (titlebar plus topbar, 0 when absent), set on the shell itself (#705) for an app's own `position: sticky` elements; a shell that fills the window also sets `scroll-padding` for its chrome on the root. `--shell-height` (default `100dvh`) is the shell's height, set on the shell to embed it in a smaller box. `ShellPage` and `ShellPageProps` are exported, with the `heimdall-shell` skill, docs and a migration note.

- **`ConfirmDialog` takes `loading`, `confirmDisabled` and `confirmText`, and `Modal` takes `dismissible` (#668).** `loading` marks the action as running: both buttons are off, Confirm shows `Button`'s spinner (and stays focusable), the dialog is `aria-busy`, and it cannot be closed, because Escape, a backdrop click and the close button do nothing until the app clears `loading`. `confirmDisabled` keeps Confirm off for a condition the app holds. `confirmText` adds a "Type `<text>` to confirm" label over a mono `TextInput`: Confirm stays off until the input equals the text exactly, Enter in the input confirms once it does, and the input is cleared when the dialog closes. The app still owns the async work. `Modal`'s `dismissible` (default `true`) is what `loading` sets: with `false`, Escape and a backdrop click do nothing and the close button stays in place, dimmed and disabled; a modal that cannot be dismissed still takes Escape, so an overlay under it stays open. With none of the new props a dialog is drawn as before. jsdom (a dev dependency) now runs the unit tests that need a DOM.

- **A `ConfirmDialog` with `confirmText` opens with focus in its input, and `Modal` takes `initialFocus` (#718).** `initialFocus` is a CSS selector, resolved inside the dialog, for the element that takes focus when it opens; left out, or when nothing matches or the match is disabled, the first focusable element (the close button) takes it as before. `useFocusTrap`'s `initialFocus` option, a boolean until now, also takes the selector. Focus still returns to the opener on close. Other dialogs open with focus where they did. The typed dialog's `loading` state also hands focus to Confirm when it disables the input that held it.

- **`open` on `Modal`, `ConfirmDialog`, `Drawer`, `CommandPalette`, `Toast` and `WorkspaceSwitcherDialog` (#684).** Open state is named `open` here, as on `Popover`; the convention is boolean state `x` / `onXChange` / `defaultX`, and open state `open` / `onOpenChange` / `defaultOpen`. `isOpen` still works as a deprecated alias (see Deprecated); when both are passed `open` wins, and neither logs a warning. `onClose` is unchanged. Nothing is drawn differently.

- **`RowMenu`, `Select` and `FilterDropdown` take `open`, `defaultOpen` and `onOpenChange` (#611).** `open` controls whether the panel is open, so a long-press, a right-click or a keyboard shortcut can open the menu without clicking the trigger through the DOM; `defaultOpen` sets the starting state when `open` is not given. `onOpenChange(open)` is called when the trigger, Escape, an outside click or a pick (an action in `RowMenu`, a single-mode item in `Select`, a radio option in `FilterDropdown`) asks to open or close the panel, once per change and only when the state would change. Controlled, the panel stays as `open` says until the caller re-renders with the new value, and a change the caller made through `open` is not reported back. Focus is the same either way: the first row (a `Select`'s chosen row) takes focus on open and the trigger takes it back on close. A disabled `Select` stays closed whatever `open` says. Nothing is renamed here; the six overlays name it `open` (#684). New hook `useControllableOpen` backs the three and is not exported.

- **`Icon` takes `spin`, `Skeleton` is a loading placeholder, and `Button` takes `loading` (#672).** `<Icon name="spinner" spin />` turns the icon, one turn a second. `Skeleton` is a block on `canvas-surface-2` with a slow sweep and `aria-hidden`; it takes `width`, `height` (default `1em`), `aspectRatio` and `radius` (numbers are px). `Button loading` draws a spinner over the label, which keeps its place so the button keeps its width, and sets `aria-busy` and `aria-disabled`; clicks are ignored (and cancelled, so a submit button does not submit) and the button stays focusable, so focus is not lost when it starts loading. A loading link (`href`) also leaves the tab order and has no `href`, so it cannot be followed. `disabled` still wins. The spin and the sweep stop under `prefers-reduced-motion`. New export `Skeleton`, `SkeletonProps`.

- **`Field` links its label, hint and error to the control (#661).** Field generates the control's `id` and gives its single element child `id`, `aria-describedby` (the hint, then the error), `aria-invalid` (with `error`) and `aria-required` (with `required`), by `cloneElement`; `TextInput`, `TextArea`, `NumberInput` and `Select` pick it up with no extra props. A prop the control sets itself wins, its own `aria-describedby` is kept ahead of Field's, and `htmlFor` and `errorId` still override the generated ids. The error is a polite live region (`aria-live="polite"`).

- **`href` on Button, LineageRail nodes, TabBar tabs, Table rows and ResultCard actions (#655, #599, #656).** One pattern, the one NavItem, Sidebar and QuickAccessGrid already use: with `href` the element is a real `<a href>` (new tab on cmd/ctrl-click, address on hover, copy link), and a component's own callback is called for a plain primary click only, so a router calls `preventDefault()` there and navigates. `Button` takes `href` (and `target`, `rel` and the rest of the anchor props), keeps every variant, size and the icon form, and a disabled link is `aria-disabled`, leaves the tab order and does not navigate; its `onClick` and `ref` are the anchor's (`ButtonLinkProps`, `ButtonAnyProps`). `LineageNode` takes `href`, `variant` (a Chip tone: cyan, amber, emerald, rose, violet; `neutral` keeps the rail's look) and `attributes` (`data-*`/`aria-*`, such as `data-testid`, on the node's link); its `onClick` gets the event. `Tab.href` renders `<a role="tab">`; `onSelectTab(id, event?)` gets the event for a link tab. `Table` takes `rowHref(row, index)`, an anchor in the first cell that covers the row; `onRowClick(row, key, event?)` gets the event for a linked row. `ResultCard` actions can be `{ label, href, onClick?, target?, rel? }` (`ResultCardAction`, `ResultCardButtonAction`, `ResultCardLinkAction`; `rel` defaults to `noopener noreferrer` for `_blank`). A button-form component or action behaves as before and is called with the same arguments. There is no `as` or link-component prop: a router app uses `onClick` and `preventDefault`.

- **`isPlainLinkClick` and `isModifiedClick` are exported.** The helpers the link forms use to tell a plain click from a cmd/ctrl/shift/alt or non-primary click, for an app that routes from `onClick`.

- **Select takes `aria-*`, `required`, `onBlur`/`onFocus`, item `className` and `data-*`, and test ids (#660).** Any `aria-*` prop (`aria-describedby`, `aria-labelledby`, `aria-errormessage`) is set on the trigger, after Select's own `aria-haspopup`, `aria-expanded` and `aria-controls`; `aria-label` works next to `ariaLabel`. `required` sets `aria-required`. `onBlur` is called when focus leaves the Select (trigger and open panel) and `onFocus` when it enters the trigger; moving between trigger and panel calls neither. `Select.Item` and `Select.CheckboxItem` take `className` and `data-*`. From `data-testid="verdict"` on the root: the trigger is `verdict-trigger`, the panel `verdict-panel` and each item `verdict-item-<value>` (an item's own `data-testid` wins).

- **`Popover` takes `align`: `'start' | 'center' | 'end'` (#666).** The panel lines up with the trigger's start edge (left; top for a `left` or `right` placement), its end edge (right; bottom), or is centred on it, which is the default and today's drawing. A start or end panel that would leave the viewport on that axis swaps to the other edge. New type `PopoverAlign`.

- **`Drawer` takes `headerAction`, `footer` and `hideClose`, and `title` takes a node (#667).** `headerAction` sits in the header before the close button; `footer` is pinned below the scrolling body; `hideClose` leaves out the close button (Escape and the backdrop still close it). `title` is now a `ReactNode` drawn inside the `<h2>` that names the dialog, so a name with a chip or an editable title works. A drawer with a string `title` draws as before.

- **`ChatComposer` takes `allowAttachments` and `inputRef` (#669).** `allowAttachments={false}` leaves out the attach button and its file input (default `true`, as before). `inputRef` is a `Ref<HTMLTextAreaElement>` for the message textarea, so an app can focus it without querying the DOM.

- **14 icons for glyphs apps import from other libraries (#673).** `externalLink`, `arrowUpRight`, `checkCircle`, `alertCircle`, `crosshair`, `globe`, `network`, `gitMerge`, `cpu`, `mapPin`, `grid`, `pin`, `bookmark` and `wand`, in the Lucide style of the rest of `ICONS`.

- **`ChatMarkdownContent` takes `linkTarget` and forwards other attributes to its root (#677).** `linkTarget` is `'_blank'` (default, as before, with `rel="noopener noreferrer"`), `'_self'` to keep every link in the page, or a function of the `href` to choose per link. `id`, `data-*`, `aria-*`, `style` and handlers now land on the root `<div>`. New type `ChatMarkdownLinkTarget`.

- **`Checkbox` (#637).** A labelled checkbox: `checked` / `defaultChecked` / `onChange` / `label` / `disabled` / `indeterminate`. It draws `TriState`'s box inside a `<label>`, so a click on the text toggles it. `onChange` takes the native change event, as `TriState` and `TextInput` do (read `event.target.checked`), so `name` and `value` work in a plain form; `className` goes on the label, the ref and the other props on the input. Exported with `CheckboxProps`.

- **`Toast` takes an `action`, and pauses on hover and focus (#637).** `action={{ label, onClick }}` draws one text button under the message; `onClick` does not dismiss the toast, the caller closes it. The auto-dismiss timer now pauses while the pointer is over the toast or focus is inside it, and resumes with the time that was left; `pauseOnInteraction={false}` keeps the old behaviour. `ToastAction` is exported.

- **`ProgressBar` has an `indeterminate` state (#659).** For work of unknown length: the fill slides, there is no `aria-valuenow`, `aria-valuemin` or `aria-valuemax`, and `aria-busy` is set. Every colour works. Under `prefers-reduced-motion` the fill stops and shows as a still, dimmed bar across the track.

- **`EmptyState` (#674).** The empty slot of a list, table, panel or page: an optional `icon` (an icon name or an element), `title`, `description` (nodes allowed) and `action` (a `Button` or an `<a href>`), centred in its box, with `compact` for a table cell or a panel and `role="status"` by default. Fits `Table`'s `emptyState`. Exported with `EmptyStateProps`.

- **`CommandPalette` can be controlled, filtered by the app and drawn with nodes (#657).** `query` / `onQueryChange` / `defaultQuery` set and read the search text, as `EntityPicker` does: with `query` the palette stores nothing and shows what is passed back; uncontrolled, the text returns to `defaultQuery` on close and after a selection. `filter={false}` lists `commands` as given (an app searching a server), and `filter={(command, query) => boolean}` replaces the substring match; `defaultCommandFilter` and `CommandFilter` are exported. `Command.label` and `description` accept nodes (a highlighted match); the built-in filter reads them only as strings, so `Command.searchText` carries the text for a node label. The palette takes `className` and other attributes for its `role="dialog"` element, and carries `data-testid`s: `command-palette` (overridable), `command-palette-input`, `command-palette-item-<id>` and `command-palette-empty`. A new query puts the selection on the first match, and the selection stays on a row when the list shrinks under it. An app that wraps the palette in its own `data-testid="command-palette"` element now has two matches: rename the wrapper's id or pass another `data-testid` to the palette. `aria-label` on the palette replaces the dialog's `aria-labelledby` name.

- **`Topbar`'s search input can be controlled, submitted and focused (#658).** `searchValue` / `defaultSearchValue` set the text (`onSearch` still reports each change, and `searchValue=""` clears the field), `onSearchSubmit` is called with the text on Enter (not while an IME composes), `searchRef` is the input's ref, and `searchInputProps` carries other attributes for it (`data-testid`, `name`, `aria-*`, `className`, `onKeyDown`). The input has `data-testid="topbar-search"` by default. The search box is now drawn for `onSearchSubmit`, `searchValue` or `defaultSearchValue` too, not only for `onSearch`.

### Fixed

- **Every layout engine reads duplicates, self-loops and unplaced nodes the same way, and orders labels the same on every machine (#573).** One step (`cleanLayoutGraph`, internal) now runs first in `forceLayout`, `clusteredForceLayout`, `organicLayout`, `orthogonalLayout` / `OrthogonalLayout.layout`, `galaxyLayout`, `galaxySimulationStep`, `radialTreeLayout` and `compoundLayout`: a duplicate node id keeps its first copy (organic and orthogonal kept the last in their id index while still laying out both, and force kept both copies in its repulsion), self-loops and edges with an unknown end are dropped, a repeated `source -> target` edge is merged into the first (a reverse edge is kept; orthogonal and compound keep parallel edges and still route each, so their routes stay one per input edge), and a node whose `x` or `y` is not finite is unplaced and never pinned (galaxy pinned a node with `pinned: true` and `NaN` coordinates at `NaN`). `GraphCanvas` now hands every engine an unplaced node as `NaN`, where `force` and `galaxy` got a circle seed; `force` seeds the same circle itself, so nothing changes on screen. Louvain's synthetic cluster ids (`cluster-root`, `cluster-L{level}-{id}`) get a longer prefix (`_cluster-`, ...) when an input id starts with `cluster-`, so a cluster can no longer take a node's name and its packed circle. Label order in the lanes, layered, matrix, hive, layer-stack, reach and branch-map views uses a fixed English collation instead of the runtime's default locale. A graph with no duplicate ids, repeated edges or self-loops lays out exactly as before; one with them changes only where they are. A cross-engine unit test lays out one graph with duplicate ids, repeated edges, self-loops, an unknown end, a 40-leaf hub and pins in all eight engine layouts and checks a finite position for every node and the same result on a second run.

- **Deep trees no longer overflow the call stack in `radial-tree`, `galaxy`, orthogonal or `compound` (#569).** `radialTreeLayout` threw "Maximum call stack size exceeded" on a 3,000-node chain, and `buildStructuralForest` (which feeds galaxy, radial-tree and orthogonal) and compound's layering did the same on deeper ones. All three now walk with an explicit stack, and so does compound's group nesting, so a 3,000- and a 10,000-node chain lay out in `radial-tree`, `galaxy` and `compound` with finite positions. Also fixed in passing: `structuralDescendants` no longer spreads a wide node's child list into `push`, and `Math.max(...layer)`, `Math.max(...layerCross)` and `galaxyBodyRadii`'s `Math.min`/`Math.max` over every node no longer spread an unbounded array into an argument list. Galaxy no longer keeps every subtree's placed points after its parent has taken them: a 10,000-node chain held about 50 million points and ran the heap out of memory. No drawing changes; output on existing inputs is identical. Galaxy and compound stay quadratic in a chain's length (a 10,000-node chain takes seconds to tens of seconds).

- **Each galaxy canvas keeps its own layout cache and settling state (#571).** The galaxy engine's two cache entries and the settling flag were single module-wide values, so two live galaxy canvases evicted each other's cache every frame, and `galaxySimulationSettling()` reported whichever canvas stepped last (a canvas still separating a drag could be told it had settled). That state now lives in a `GalaxyLayoutSession`, one per `GraphCanvas`. New, all optional and backward compatible: the `GalaxyLayoutSession` export; a last `session` argument on `galaxyLayout`, `galaxySimulationStep`, `galaxySimulationSettling` and `galaxyLastSeparationWork`; and `useGalaxySimulation`'s `session` option (the hook keeps its own when none is given). Calls that pass none share one default session, so callers that never asked for more behave as before. Nothing is removed or deprecated, and no drawing changes.

- **The orthogonal layout returns an empty route for an edge it drops (#570).** A self-loop, or an edge with an unknown end, came back as the route `[{x:0,y:0},{x:0,y:0}]`, and `GraphCanvas` wrapped it into a path at the canvas origin. Its route is now `[]` (still counted in `stats.droppedEdges`), and `polylineToRoutedEdge` makes no path for a route with fewer than two points or no length. A self-loop is omitted rather than drawn as a loop: a loop needs a port and a lane the router never planned. `GraphCanvas` draws such an edge as every other layout draws it.

- **A hub bus's leads keep the router's clearance from other nodes (#589).** The lattice routes every line at least `clearance` (10 px) from a node it does not end on; drawing a hub bus as side-by-side leads (#546) then moved lines up to 9 px toward a node, inside that clearance, and only kept them out of the node's box. A bus whose leads would come within the clearance of a node is now drawn as its trunk. On #589's seeded 25-node graph (as drawn before #621) a lead ran 9 px from a node; no drawing in the visual suite changes.

- **A page-level `ShellLayout`'s root styling is in the server's HTML (#715).** The root's `scroll-padding-top`/`-bottom` for the sticky chrome, the `html` background and the window's `scrollbar-color` (#705, #707) were set in an effect, so on a server-rendered or static page they applied after hydration: a `page#section` link scrolled to a target under the titlebar and topbar, and overscroll and the scrollbar track were the default colours until then. A shell given no `--shell-height` in its `style` prop now renders a small `<style data-shell-root>` with those rules (the same on React 18 and 19, which leaves a plain `<style>` where it is), so they are there at the first paint; an embedded or nested shell, given a `--shell-height`, renders none, and the rules go when the shell unmounts. A `--shell-height` set from a class, not the `style` prop, is only known in the browser: the shell reads it after mounting and drops the `<style>`, so on a server-rendered page give an embedded shell its height in `style`. **Check:** a Content-Security-Policy with a `style-src` (or `style-src-elem`) that does not allow inline styles blocks the `<style>` (the window then has no scroll-padding, shell background or scrollbar colour; before, only the background and scrollbar rules were in a stylesheet and the padding was set from script), so pass the policy's nonce as `ShellLayout`'s new `nonce` prop; the root's `data-shell-page` attribute is gone.

- **Focus moving into the sticky chrome no longer scrolls the window to the top (#713).** The root's `scroll-padding` (which keeps content focus clear of the chrome, WCAG 2.4.11) made the browser see the titlebar, topbar, sidebar and statusbar, stuck at the window's edge, as out of view: Tab, Shift+Tab or `element.focus()` into one while the page was scrolled jumped the window to the top (Chromium) or part way (WebKit). A page-level shell now keeps the window where it was when focus lands in its chrome. `scroll-margin` on the chrome does not do it in Chromium or WebKit, so a `focusin` handler puts the scroll back (in WebKit, which scrolls after `focusin`, it also holds the position for a few frames, until the user scrolls, presses a key or clicks). It acts only for focus into the shell's own chrome: a `Topbar`, `Titlebar` or `Statusbar` the app puts in the canvas, or a nested shell's, scrolls into view as before. Focus into the content still clears the chrome. A `window.scrollTo()` made in the same task as a `focus()` into the chrome is undone with it.

- **`ShellLayout`'s `sidebar` and `appTitle` need no required props when hidden (#608, #609).** `sidebar={{ hide: true }}` no longer needs `sections: []`, and `appTitle={{ hide: true }}` no longer needs a `title` that is never shown. `sidebar` also accepts `false`, and left out means no sidebar, as before. A slot that is not hidden still needs its required props.

- **`ChatMarkdownContent` draws the same link `target` on the server and on a hydrating client (#709).** A same-origin absolute URL was decided from `window.location`, so a server rendered it `target="_blank"` and the client's first render drew none: React reported a hydration mismatch, and the server-rendered link opened in a new tab until hydration finished. The absolute URL is now compared with the page only on the client: a server render, and the first render of a hydrating client, count it as external (the same `target="_blank"`), and the client's next render drops the target as before. A client-only render (no server HTML) decides at once. Relative, `#hash` and external links are unchanged.

- **A disabled link-form `Button` can no longer be opened by a middle click or "open in new tab" (#672).** A disabled link was `aria-disabled` with its click prevented, but kept its `href`, so the browser still opened it from the middle button and the context menu. A disabled (or loading) link now has no `href` and `role="link"`.

- **Arrow Down, Arrow Up and Tab in `FilterDropdown`, `Select`, `RowMenu` and `EntityPicker` move on from the row that has focus (#692).** The shared `useDropdownMenu` hook took the position from state that is set a render after the panel opens, so a key pressed in that gap read "nothing focused" and Arrow Down from the first row landed on the first row again. It now reads the focused row from the key event, and falls back to the tracked item when focus is on the trigger or the search input. `tests/filter-dropdown.spec.ts` ("Arrow Down navigates to next item" in checkbox and radio mode) failed on this under load.

- **`useDropdownMenu` skips no item whose value is `''` (#660).** The hook Select, FilterDropdown, RowMenu and EntityPicker share dropped `''` from its list of items and treated a focused `''` as nothing focused, so arrow keys, Home and End skipped such an item and opening did not focus it. It now takes `null` for nothing focused.

- **`Toast`'s timer no longer restarts when `onClose` changes identity (#637).** An inline `onClose` in a parent that re-rendered often kept postponing the dismissal; the timer now reads the latest `onClose` and restarts only when `open` or `duration` changes.

## [0.25.0]

The orthogonal layout's port rule and page-map routing. Every edge end's side, order and spacing now comes from one port step before routing, for both routers, so attachment points follow one rule. Page maps are placed by their page tree, packed onto shelves, and route with fewer bends and crossings. A pinned drag keeps the other nodes where they are, and re-running a pinned layout with nothing moved moves no node. Orthogonal drawings change appearance (numbers under Changed and Fixed). New, all optional: `OrthogonalLayoutOptions.drawnGrid` and a third argument to `OrthogonalLayout.layout()`, plus `stats.stackedEnds`, `stats.portClashes`, `stats.anchorGrid`, `stats.heldPin` and `stats.anchorRetry`. Deprecated: `sidePorts`, which no longer has any effect.

### Added

- **`OrthogonalLayoutOptions.drawnGrid`, and a third argument to `OrthogonalLayout.layout(nodes, edges, drawnGrid?)` (#606).** The `grid` of the run whose output comes back as pins. A re-run with every node pinned on its lines, and a pin off the base lattice's lines, reads them on it, so it moves no node; see Fixed. Optional: without it a layout is read as before. Pass it only with the same nodes at the same sizes as the run that drew it. It belongs to one run: the `OrthogonalLayout` constructor ignores it, so a kept engine never reads a stale grid. `GraphCanvas` keeps its last orthogonal run's grid and passes it back, with no new prop, only when every node is pinned where that run put it at the same sizes; a drag, a resize or a changed node set gets none. `stats.anchorGrid` is `'drawn'` when it was read.

- **`stats.stackedEnds` on the orthogonal layout (#625).** The edge ends the port plan put on a line another end of their side already holds, because the node is too full for its ends (with `hubBuses: false`, or past what buses free). Reported by both routers; 0 is the goal.

- **`stats.portClashes` on the orthogonal layout (#630).** The channel router's count of pairs of facing stubs on one port line that no order of their turns could separate. It was computed and thrown away; it is now reported, for the channel router only (the lattice router reports `portExceptions`). 0 is the goal.

### Changed

- **A large page map's routes bend less and stay inside the drawing (#636).** On a page map of over 150 edges, the channel router's rip-up re-routed an edge to skip a crossing even when the new path bent more: it traded a one-bend L for three bends. A re-route now searches only the paths that bend no more than the one it replaces, which is also cheaper. A run along the ring outside every cell costs twice its length more, so a route no longer runs round the edge of the drawing. Other drawings route as before. At rendered card sizes, a 150-page sitemap draws at 1.37 bends per edge (was 1.53) and a 500-page one at 1.49 (was 1.64), with no route round the outside (was 1). Both drawings are a little shorter at the same width. Laying them out is faster: a drag on the 500-page sitemap takes 1.15 s (was 1.41 s).

- **The orthogonal layout places a page map by its page tree, and routes cross rather than detour (#559).** A page map is a graph whose `isPageNode` tells pages from views. Each page's row was its distance from a root over every edge, so a navigation route could pull a page, with its views and children, to another row; within each page tree it is now the page's depth. Each page was centred over its child pages, so all but one needed a two-bend Z; it now sits over its last child page, the others one bend away to its left. The trees are packed onto shelves about 1.6 times as wide as tall, and pages with no parent and no child go in a block after them. On a map of up to 150 edges the grid refinement now places views and pages as well (it skipped any graph with view fans), so a view may sit below its page instead of in its fan, never above it; larger maps keep their fans. On a page map the refinement also keeps a candidate that breaks fewer of the bend and crossing bars, within both. Navigation routes paid twice the crossing price and detoured round the drawing; they now pay the same as other edges, and are still routed last. A view with more than one page parent stays in the cell right of its first parent through the refinement. Page maps change appearance, at rendered card sizes: storefront 0.67 bends per edge and 5 crossings (was 1.31 and 21), docs-app 1.20 and 3 (was 1.32 and 11), heimdall-test-page 1.08 and 0 (was 1.32 and 11); a 150-page sitemap 1.43 bends per edge (was 1.71), a 500-page one 1.62 (was 1.89), drawn 6:1 and 7.7:1 wide to tall (was 7.9:1 and 12.8:1). docs-app, heimdall-test-page and the 500-page sitemap are still over their bend bars (#636). Small page maps take longer to lay out, because of the refinement (storefront about 150 ms, was 41 ms), and a drag on a sitemap takes about twice as long (#632).

- **The orthogonal layout draws a graph of up to 150 edges with the channel router when that bends less than the lattice (#621).** A lattice drawing that routed every edge was kept at once, even when an edge left its planned ports to get under 4 bends or still bent more than that; the channel router was never tried. Such a cold drawing is now compared with the channel router's, which is kept when it routes every edge, its most-bent edge bends less, and it has no more bends in all. Anchored input (pins, a sketch) keeps the lattice drawing, so a re-run does not switch routers. The storefront page map now draws at 1.25 bends per edge with default cards, at most 2 (was 1.48, at most 8), with 21 crossings (was 11). Across the DR spec layers and real graphs at four card sizes, 24 other drawings switch, each with fewer bends and fewer crossings. `keepChannel()` (new, exported from `orthogonalLayout.ts`) states the rule.

- **The orthogonal channel router routes every edge end from the port plan (#587, part 2; #621).** Graphs over 150 edges, and drawings the lattice cannot route, now take their ends from `planPorts()` too: a route leaves and enters each node by its planned side, on its planned line, and neither the line sweep nor the refinement moves an end. A planned U or Z runs along the gap the plan chose. A side's ends are dealt its lines in the order their routes turn, and two facing stubs on one line are kept apart by the tracks their turns take. #563's rounds of hub buses inferred from a first drawing are gone: the plan declares the buses, and plans again with a side bused when the router cannot reach that side's ends from their own ports (#590). A straight run holds its port's line through every tile it passes, so another edge's run keeps off it, and ends stacked on one line (`stats.stackedEnds`) turn off their shared stem on the free track nearest the node. A route over capacity still goes around every node and is counted in `stats.fallbackRoutes`; it never takes a port. Channel-routed drawings change appearance. On Zachary's karate club: 1.54 bends per edge (was 1.59), at most 3, 84 crossings (was 108), and ends spread evenly round each side. On hub-heavy graphs, crossings fall by about 30% while bends rise (Les Misérables: 1.91 bends per edge, was 1.77; 1,373 crossings, was 1,959). Lattice drawings are unchanged. The planned search costs time: the DR spec graph (192 nodes, 1,393 edges) lays out in 0.75 s instead of 0.40 s, and a pinned drag of one of its hubs takes 2.9 s instead of 1.9 s (a leaf drag 1.7 s instead of 0.7 s).
- **The orthogonal layout decides every edge end's side, order and spacing in one port step, before routing (#587, part 1: graphs of up to 150 edges).** Each end's side came from the router's search and #550's pass then respaced them, so attachment points still followed no rule a reader could see. `planPorts()` (new, internal, `orthogonalPorts.ts`) now runs after placement and sees every end at once; the lattice router routes from its ports and never moves an end. An edge takes the simplest shape its cells allow: straight; an L, leaving its source by the top or bottom and entering its target from the side that faces it, or the other L where a node stands in the way or where the other crosses fewer legs already planned; or a U or Z through the gap between rows or columns whose legs cross fewest. A side that cannot hold its ends turns some round the corner; only when its node is full do its ends bus, one port per side, direction and class (#554, #590). A side whose ends the lattice cannot reach from their own ports buses them too: the plan is made again with those sides bused and kept when fewer edges leave it, so no edge is drawn off its planned ports where a bus would do. This replaces #443's trigger on the lattice, where more than 4 ends of one direction and class on a side always formed a bus: a hub that holds its ends now draws each one on its own port (the motivation layer's 10 bused edges, for one). Ends are ordered by where their leads turn and spaced 16 px apart (8 px when 16 does not fit) around the side's middle; two sides facing across one gap keep off each other's lines. Refinement of the grid placement is now tried on every graph the lattice routes, not only on drawings that break a bar (provisional): graphs over 150 edges, routed by the channel router, are unchanged and are not refined. Lattice-routed drawings change appearance: on the page maps and spec layers, routes have fewer bends on most graphs (docs-app's page map 1.88 → 1.32 per edge) and a few more crossings on some. `sidePorts` is deprecated and has no effect. The channel router's ends are part 2.
- **The orthogonal layout lays out every node side's edge ends by one rule, inbound and outbound together (#550).** _Superseded by #587's port step on the lattice path; kept as a record._ The router picked each end's port on its own, so one side could show a packed bus band beside loosely spaced ends, or ends bunched toward a corner. After routing, each side's ends are now spaced one pitch apart (16 px, or 8 px when the side is too short), ordered so that a route turning off first sits on the side it turns to, and centred on the side, or placed around a straight edge that already fixes one of them. A bus band stays one unit with its own 3 px packing. An end moves only by sliding its first segment along the side, so no route gains a bend. A placement that would add a crossing, an overlap, a close parallel run or a route nearer a node, or put an end in line with one on the node's opposite side (two edges reading as one line through the node), is refused; the set then tries the nearest placement off centre, in 4 px steps, and a side with none keeps its ends as routed. Lattice-routed drawings (up to 150 edges) change appearance; `sidePorts: false` kept the routed ports.
- **The orthogonal channel router's crossing refinement counts the same crossings in about half the time (#618).** The refinement read its tile index through a `Map`, worked out each pair's extents from scratch, and recounted `before` for every candidate move. It now indexes tiles in arrays, caches each run's extent (refreshed for a moved run's neighbours), and reuses the pre-check's count for a move to an empty line. Layouts are identical; the DR spec graph (192 nodes, 1,393 edges) lays out in 0.44 s instead of 0.93 s, and its pinned re-layout in 0.43 s instead of 0.99 s.
- **The orthogonal layout's anchor snap stage is its own module (#605).** Which grid anchored input sits on, the held pin, contested pins and the rectilinear axis solver moved from `orthogonalLayout.ts` into `orthogonalSnap.ts`, with identical output. It is internal: nothing exported changed.
- **The orthogonal layout's two routers share one plan, route and re-plan loop, and the channel router takes only planned ends (#630).** `latticeRoute` and `channelRoutingIn` each ran their own copy of #590's loop (plan ports, route, bus the sides whose ends the router could not reach, plan again); both now call `planAndRoute()` in `orthogonalPorts.ts`. The channel router's `ports` input is required: its mode with no plan, kept for tests, is gone, with the side accounting only it used. The port order the plan deals a side's ends and the order the router deals them again by their turns are one comparator, `comparePortLeads()`, and a layout's room for a held channel is `channelRoomOf()` beside `packedChannels()`, which it inverts. `lastChannel`, a second cache of the channel routing, is gone. Internal: no drawing changes, checked by hashing every orthogonal fixture's cold layout, three drags and a still re-run of each (560 hashes, identical).
- **The orthogonal engine's modules follow its phases (#630).** `routeChannels`, one closure of about 1,085 lines, is an orchestrator over one router state (`orthogonalChannelState.ts`) and a module per phase: path search with rip-up and overflow, port order and runs, line assignment, stub order, refinement and geometry (`orthogonalChannel*.ts`). `orthogonalLayout.ts` (2,000 lines) keeps the orchestration of one call and the `OrthogonalLayout` class; the cold placement moved to `orthogonalPlacement.ts` and the lattice router (`routeAll`, `fallbackRoute`, `mergeCollinear`) to `orthogonalLattice.ts`. The placement kind and work a run spent are per run, not module state: the cold placement keeps its own work, so `lastPlacement()` and `lastPlacementWork()` (test hooks) read the call's last run. Nothing exported changed. Output is identical on every orthogonal fixture (560 hashes).

### Fixed

- **An orthogonal page map no longer draws a tree's root page straight under a page of another tree (#638).** The grid refinement could put a root page in line under a page of another tree it is joined to: storefront's Storefront under Admin Dashboard, its route running on Admin Console's `contains` line. On a map the grid refinement runs on (up to 150 edges), a root page below a page of another tree it is joined to now sits out of that page's column. Every refinement start is repaired to this by stepping the root aside, lifting it, or stacking it under the other tree, whichever scores best, and the moves keep it. Shelves are unchanged, and roots are not forced onto the top row. A root inside another tree's rows, out of the joined page's column, is lifted after the moves (#641, below).

- **An orthogonal page map no longer draws a root page inside another tree's rows (#641).** Out of the joined page's column, a root page could still sit among another tree's pages below a page it is joined to: docs-app's and heimdall-test-page's Dashboard one row under Settings, where it read as one of Settings' children. After the grid refinement's moves, such a root now goes up level with the highest page joined to it, with any shared view held beside it; the moves themselves still keep only the column rule. Two U-shaped routes between the same two pages that share a gap now nest instead of crossing at their ends (the port order's tie on the turn is broken by the far port). At rendered card sizes: docs-app 0.84 bends per edge and 1 crossing (was 1.20 and 3), heimdall-test-page 1.00 and 2 (was 0.96 and 3); the other page maps are unchanged.

- **A sketch that positions every node on the grid an orthogonal run drew is read on that grid, as pins are (part of #633).** A drag followed by a re-run with positions given as a sketch, not pins, read them on the lattice and could redraw a channel drawing with the lattice router: 26 nodes moved on the DR api layer, 21 on its ux layer and 12 on technology. With the drawn grid (`drawnGrid`), a sketch of every node now reads like pins and moves none of them. A sketch on the lattice's own lines can still move nodes (#633).

- **Re-running a pinned orthogonal layout after a drag the channel router drew on lattice positions moves no node (#627).** The drag's pins sat on the base lattice's lines but for a pin or two, so the still re-run read them on the lattice and redrew them with the lattice router, whose rows are not the channel drawing's: on `spec/navigation-intra` a node moved 34 px. Given the grid the drag drew, a re-run with every node pinned on it and a pin off the lattice's lines now reads that grid first.
- **A pinned orthogonal drag on the channel router no longer pushes rows apart because its routes crowd one channel (#596).** The drag's routing knew nothing of the held grid, so it could pile 17 tracks into a channel with room for 16 and push a row of pins 8 px. On a held grid the router is now told how many tracks each channel holds before a pin moves, and the routing keeps to that room. It is asked only when the plain routing would push a pin, and its routing is kept only when it fits every room, else the plain one, so a still re-run routes the same way and keeps its routes.
- **An orthogonal layout pinned at its own output keeps every node, and a one-node drag moves only that node (#588).** GraphCanvas pins every node it has coordinates for on any re-layout, and several paths moved them anyway: a graph of up to 150 edges drawn by the channel router was snapped at the lattice pitch, so a re-run with nothing dragged moved 105 of 106 nodes; pins were snapped again on each newly drawn grid, so a one-node drag on the DR spec graph moved 160 of 192 pins; and dragging the first node by id re-anchored the grid on it. Pinned input now snaps once, to the grid it sits on (the cold layout's, or the one an earlier drag drew, at whatever offset it was moved to), and is drawn on those cells in one pass. The pin held exactly is the first by id among the pins on that grid whose cell no other such pin takes, so the dragged node snaps to its nearest cell and the rest stay or move only away from it where a gap needs room. A pin dropped on another's cell takes the free cell nearest the drop; the pin already there keeps it. A lattice layout that a drag leaves unroutable by the lattice is drawn by the channel router on its own lines instead of a widened uniform pitch. A lattice layout pinned at any offset (moved as a whole, or drawn around one pin and then re-pinned) stays on the lattice. `orthogonalLayout`'s `stats` now say which grid anchored input was read on (`anchorGrid`) and which pin was held (`heldPin`).
- **A pinned orthogonal drag no longer pushes the drawing apart for one more track, and re-running after a chain of drags moves no node (#596, #597, #600).** A drag re-routes the edges. A channel that came out needing a track or two more than its gap had pushed every cell past it, by 16 px or more per track. With `viewWrap`, a drag above the grid moved 27 other nodes. A drag that sent a lattice layout to the channel router widened single row gaps by 240 px on a 114 px pitch. On a held grid, a channel now packs its extra tracks as close as a node side's port lines (half the lane spacing, at least 8 px) before it pushes a pin, and its routes are drawn at that spacing. A cold layout is unchanged. Separately, a pin that a drag had pushed off the cold grid was snapped back onto it by the next pinned run, so an unchanged re-run could move a node. Pins on nearly every node are now read on the cold grid only when at most one of them is off it, inside its outer lines (the node just dropped). Otherwise they are read on their own lines. A pin pushed along one axis only looks like a dropped node: when reading it on the cold grid would move another pin, the layout also tries the pins' own lines and keeps the run that moves fewer. Pins that their own lines do not fit stay on the cold grid, never the uniform pitch. `stats.anchorRetry` (new, optional) names the run kept when the pins were read twice. A drag's output that the cold grid fits exactly is not read as a lattice drawing because the lattice fits all but one of its pins. A re-run can still move nodes when a drag empties a grid line or leaves a node alone in its row and column (#606, fixed below).
- **Orthogonal routes on large graphs clear nodes and each other (#563).** Above 150 edges the channel router held ports and port lines as hard capacity and drew any edge it could not fit as a straight L from centre to centre, through nodes and over other edges: 119 edges on the DR spec graph and all 360 on a 360-leaf star. When the first routing leaves edges unrouted, the layout now declares hub buses from it (a crowded node side's ends of one direction and class share one port, the lattice's rule; at a node whose edges failed, two ends are enough) and routes again, up to three rounds. What capacity still cannot hold is routed over capacity but around every node, and is still counted in `stats.fallbackRoutes`. Graphs the channel router already routed in full draw exactly as before. Channel-routed buses are returned in `groups`, and a bus may meet its hub on more than one side. `busBranches` takes an optional list of each edge's end ids, so a member alone on its own hub side is still walked from its far end; `GraphCanvas` passes them, which also puts the label of a lattice hub bus whose hub is the source on its own branch (it sat at the hub end). When the lattice falls short and the channel router leaves as many edges unrouted, the channel drawing is kept only when fewer of those are direct Ls. The extra routings cost no time: trial routings skip line refinement (`routeChannels({ refine: false })`, then `refine()`), a search whose source is closed in stops early, and a pinned re-layout reuses the cold layout's routing, so the spec graph lays out faster than before.
- **Re-running a pinned orthogonal layout after a drag that empties a grid line or leaves a node alone moves no node, given the grid it drew (#606).** The pins alone cannot show a line a drag emptied, or the row and column of a node left alone in both, so a re-run read them on the cold grid or the pins' own lines, routed a different set of cells, and pushed nodes: 13 on the DR data-model layer with labelled cards, 12 on Les Misérables with narrow cards, 400 px on a star. Given the drawn grid (`drawnGrid`, above), a run with every node pinned on its lines reads them there and routes the cells the drag routed. A drag (a pin off the drawn grid), a resize and a changed node set read as before. On 1,008 drags over the real fixtures, the re-runs that moved a node went from 5 to 2, with every drag's own result unchanged. The two left are drags the channel router drew on lattice positions, whose re-run reads them on the lattice (#627).

## [0.24.2]

A patch release cut from 0.24.1 on its own, so a page built on Heimdall keeps to a phone's width without waiting for 0.25.0. Desktop is unchanged.

### Fixed

- **A page keeps to the screen's width on a phone (#645).** Text fields were 12 to 14px, and iOS Safari zooms in on a focused field under 16px and doesn't zoom back out, so after a tap the page stayed about 14% wider than the screen. On touch screens (`pointer: coarse`) `TextInput`, `TextArea`, `NumberInput` (mono variants included), the key-value editor's fields, `EntityPicker`, `ChatComposer`, the `Topbar`, `FilterBar` and `FilterDropdown` search fields and the `CommandPalette` input are now 16px; with a mouse they keep their sizes. The `Statusbar`'s `left` and `right` slots never shrank, so on a phone the right slot ran past the screen's edge; in mobile mode both now shrink, `left` first, with an ellipsis. Desktop is unchanged.

## [0.24.1]

A patch release cut on its own so Context Studio can pin it: `FilterDropdown` gets opt-in type-to-filter search, and `FilterBar` names its search input. Both are additive; nothing changes for a caller that does not use them.

### Added

- **`FilterDropdown`: opt-in `searchable` input filters the options as you type (#566).** A list too long to scroll can set `searchable` (with `searchPlaceholder`, `searchAriaLabel` and `emptyMessage`) to put a search input at the top of the panel, styled like `FilterBar`'s. Typing narrows the `Checkbox` and `Radio` options by label (case-insensitive substring; a label with no text falls back to `value`), a section with nothing left hides, and the panel says `emptyMessage` when nothing matches. Options filtered out keep their selection, and the query clears when the panel closes. The input takes focus on open; ArrowDown or Tab moves into the matches and ArrowUp returns to the input, while Home and End stay with the input's caret. A searchable panel is a `dialog` named by the trigger's label with the `listbox` or `radiogroup` inside it, and the trigger's `aria-haspopup` becomes `dialog`. Without `searchable` nothing changes. `useDropdownMenu` skips focusing the first item on open when the panel holds a `data-dropdown-search` input, and ArrowDown or ArrowUp from no focused item now lands on the first or last item.

- **`FilterBar`: `searchAriaLabel` names the search input (#561).** The input's accessible name was fixed at `"Search"`, and an `aria-label` passed to `FilterBar` landed on the root div, which has no role, so a page with more than one search could not tell them apart. `searchAriaLabel` (default `"Search"`) is applied to the input; every other prop still goes to the root div. Nothing changes for a caller that does not pass it.

## [0.24.0]

The navigation layout engine. The orthogonal layout is now a class a viewer subclasses, `GraphCanvas` draws through it with `layoutEngine`, and the old `ux-navigation` layout is removed, so page maps are drawn by the orthogonal layout. **Breaking:** `layout="ux-navigation"`, `uxNavLayout()`, `UxNavLayoutOptions`, `visibleNavigationEdgeIds()`, the `isNavigationRoute` prop and the `bench:router` script are gone (see Changed for the migration). New: `OrthogonalLayout` with `viewWrap`, `layoutEngine`, `revealEdges`, `labelOnlyInFocus` and `pageRouteReveal`. Also port slots shared by edge class, and a fit-to-view that includes routes.

### Added

- **`OrthogonalLayout` is exported as a class, and `viewWrap` wraps a long view fan (#553, part of #419).** `orthogonalLayout()` is now a thin wrapper over `new OrthogonalLayout(options).layout(nodes, edges)`, so existing callers and drawings are unchanged. A subclass, with its own node and edge types, overrides `isPageNode(node)`, `isStructural(edge)`, `isNavigationRoute(edge)` and `defaultOptions()` (constructor options win); the defaults are what the function always did. The new `viewWrap` option wraps a page's view fan after that many cells onto extra lines of the page's row band, under the same columns; the default 0 keeps one line. `OrthogonalLayout` and `OrthogonalLayoutEdge` join the barrel beside the options and result types.
- **`GraphCanvas`: `layoutEngine`, `revealEdges` and `labelOnlyInFocus` (#419).** `layoutEngine` takes an `OrthogonalLayout` (or a subclass, which classifies your own nodes and edges) and draws through it, implying `layout="orthogonal"`; the canvas hands it the measured node sizes and keeps its busy state, hover, drag and fit. `revealEdges` returns the ids of the edges to draw for the hovered or selected focus, the one reveal rule in place of per-layout branches, and `pageRouteReveal(options)` is the page-route rule (a page's routes, and a collapsed page's views' routes too). `labelOnlyInFocus(edge)` holds an edge's label back until it is hovered, selected or touches a focused node. `GraphEngineNode`, `GraphEngineEdge`, `EdgeRevealContext`, `RevealEdges` and `PageRouteRevealOptions` join the barrel.

### Changed

- **BREAKING: the `ux-navigation` layout is removed; page maps draw on the orthogonal layout through `GraphCanvas`'s new `layoutEngine` (#419).** Removed: `layout="ux-navigation"`, the `uxNavLayout()` function and `UxNavLayoutOptions`, `visibleNavigationEdgeIds()`, the `isNavigationRoute` prop (its class member `OrthogonalLayout.isNavigationRoute` stays, and is where a route is classified now), the channel router's `routeNavigationEdge()` and `routeNavigationEdges()`, and the `graph-edge--navigation` class, and the `bench:router` script. `?example=ux-navigation` in the test app is now `?example=layout-engine`. To migrate, subclass `OrthogonalLayout` with `isPageNode`, `isStructural` and `isNavigationRoute`, pass an instance as `layoutEngine`, and pass `revealEdges={pageRouteReveal({ isPageNode, isRoute })}` with `labelOnlyInFocus` for the hover-only routes and their labels (see the heimdall-graph skill). A page's view fans keep their place, on the engine's grid in place of a fixed 40 px gap.

### Fixed

- **The orthogonal layout never ends tree, fan and route edges on one shared port (#554, part of #419).** A node side crowded with more than four ends of one direction used to become one bus whatever the edges were, so a parent's tree edges and its navigation routes (or a page's view fan) ended on a single port. Port slots are now reserved across edge classes: a crowded side gets one bus per class (tree, fan, relational, route), and a class with one end there keeps its own port. A side that holds one class is drawn as before, and `declareHubBuses` takes an optional slot class per edge (without it every edge is one class). Only drawings that mix classes on a crowded side change; no visual baseline does.

- **`GraphCanvas`: `fitView` and `zoomToFit()` frame the routed edges, not only the nodes (#553).** A trunk or bend that ran outside the outermost node could be cut off by a fit. The fit now includes every route's vertices, as it does the labels and decoration circles.

## [0.23.0]

The orthogonal layout's grid and bus work, and fixes. A crowded hub's edges become a declared bus drawn as side-by-side leads, with each label on its own branch (#443, #546, #398), and rows and columns are sized to their own busiest channel, so the DR spec graph draws 9,684 x 3,020 px instead of 9,684 x 7,226 (#444). Orthogonal drawings change appearance; `hubBuses: false` keeps the old hub routing. Also multi-select in the layered views (#417), an AppTitle `mark` (#467), a BranchMap head `waits` tag (#519), and fixes to Escape and overlays, fit-to-view with labels, iPhone fullscreen, ShellLayout positioning and BranchMap arches. Nothing is removed. Visual tests now run on port 5199.

### Added

- **Multi-select in the layered views (#417).** Shift-click adds a node to the selection, or removes it, in `LayerStack`, `HivePlot`, `AdjacencyMatrix` and `BridgeNodeList`; a plain click still selects one node. `LayerStack` draws a drill-through column per selected node, `AdjacencyMatrix` a crosshair per node, and `ReachInspector` an entry per selected node with a button to remove it. `useLayeredGraph` gains `reachBySelected`, each selected node's own reach beside the union in `reach`.
- **`GraphCanvas`: the fullscreen button falls back to a maximized view where the Fullscreen API is missing (#464).** On iPhone Safari (no `requestFullscreen`, or `document.fullscreenEnabled` false) the button used to do nothing. It now fills the window with the canvas, or with the `fullscreenContainerRef` element, as a fixed full-viewport overlay above the page. The button or Escape leaves it, `isFullscreen` tracks it, and the fit on entry still runs. Where the API exists nothing changes.
- **`extendBoundingBoxByRects` in `src/utils/graph.ts`.** Grows a bounding box to take in centre-anchored rectangles, as `extendBoundingBoxByCircles` does for circles.

- **Centered `BranchMap`: a workstream's head can say what it waits on (#519).** `BranchMapHeadItem` gains an optional `waits`, drawn on a line of its own under the head's label as `waits for …` in the wait tone, and added to the line's accessible name. A caller no longer writes the wait into the label, which stays the workstream's name. `centeredHeadRuns` and `wrapCenteredNodeText` (the lines the layout counts and the view draws, for any node) are exported beside `centeredTaskRuns`.
- **AppTitle: a `mark` prop for an app's own logo (#467).** A `ReactNode` drawn in the 28 px mark slot in place of the amber mark, collapsed or not; an `img` or `svg` child fills the slot. An app no longer needs a CSS override to swap the logo. `ShellLayout` and `Sidebar` pass it through `appTitle`.

### Fixed

- **BranchMap: provides arches that find no free row stay apart (#457).** Arches that fall back to an arch over both ends used to share one row just under the headers and run on top of each other. Each now rises one step above any arch already over the same stretch.
- **`GraphCanvas`: `fitView` and `zoomToFit()` frame the edge labels, not only the nodes (#520).** A label placed outside the outermost nodes could end at the viewport edge or past it after a fit. The fit now includes the boxes of the labels drawn at rest, as it does the decoration circles; a label hidden for lack of room doesn't count.
- **ShellLayout: the canvas is the containing block for absolutely positioned page content (#488).** `.shell-layout__canvas` is now `position: relative`, so an absolutely positioned element in a page scrolls with the canvas instead of escaping to the initial containing block and scrolling the whole document under the shell.
- **`GraphCanvas`: Escape closes an overlay over the maximized view before it leaves the view (#541).** The maximized fallback (#464) left on any Escape, so a `Modal`, `ConfirmDialog` or `Drawer` opened over it closed and dropped the graph out of the maximized view in one press. The maximized view is now on the same overlay stack (#472), below anything opened after it, and the canvas's own popover and selection Escape stop before reaching it. Escape leaves only when nothing above it is open. A dialog rendered outside the maximized element still sits behind it; render it inside the `fullscreenContainerRef` element.
- **Escape closes only the topmost overlay (#472).** `Modal`, `ConfirmDialog` and `Drawer` share one stack, ordered by when they opened. A Modal or Drawer opened from inside a Drawer used to close both on one Escape press; now the inner one closes and the outer keeps its state.
- **ConfirmDialog passes remaining props to Modal (#473).** `data-testid`, `className`, `aria-*` and other div attributes now reach the dialog element, as they do on `Modal`.

### Changed

- **`orthogonalLayout`: rows and columns are sized to their own busiest channel (#444).** With the channel router (large graphs, and any graph the lattice router can't finish), every row and column used to be as wide as the busiest channel anywhere in the drawing. Each is now as wide as its own nodes, the port lines its edges use and its busiest neighbouring channel need, so the grid is rectilinear rather than uniform. Routes are unchanged. The DR spec graph's structural view draws 9,684 x 3,020 px instead of 9,684 x 7,226 (138 x 30 cards). The result has a new `grid: { x, y }`, the lines node centres sit on; `cell` is the base pitch. A re-run on the layout's own output keeps the same grid. After a drag with every node pinned (as GraphCanvas does), a pin moves only when a channel between it and the first pin needs more room, and then by that room, away from the first pin. Pinned input not already on that grid, and graphs the lattice router lays out, keep the uniform pitch.
- **`orthogonalLayout`: a hub bus draws as side-by-side leads, one per edge (#546).** The edges of a declared bus group (#443) no longer collapse onto one trunk and one port. Each runs as its own lead, 3 px from the next (2 px on a short side, else the trunk is kept), in an order that keeps the leads from crossing, and each ends on the hub side with its own arrowhead. Where the band would crowd its side (span plus arrowhead over half the side), the leads share one arrowhead: `busBandHeads()` returns it and `GraphEdgeShape` draws it from the new `bandHead` prop. Labels still sit on each edge's own branch (#398).
- **`GraphCanvas`: a bus member's label sits on its own branch, never on the shared trunk (#398).** Under `layout="orthogonal"`, a label on an edge of a declared bus group (#443) is placed only on the part of its route that no other member of the group runs along, from its far end up to where it joins the trunk. Labels no longer stack on the trunk beside the hub. A branch with no room for its label hides it at rest, as any label with no clear spot is; hovering or selecting the edge or an end shows it. Routes are unchanged.
- **`orthogonalLayout` draws a crowded hub as one trunk (#443).** When the lattice router (graphs of up to 150 edges) leaves a node side with more than four edge ends of one direction, those edges are routed again as one declared bus group: they end on the side's one shared port, with one arrowhead, and follow a shared trunk. A hub is the common case. A drawing no side of which crowds is unchanged. On motivation-cross-layer, DR CLI Server Integration's five arrowheads 12 to 14 px apart become one at the top and one at the bottom. The groups are returned in `groups` (as `busTreeEdges` already did) so a check can exempt the overlap, and `stats.busEdges` counts them. The second routing is kept only when it adds no crossings and breaks no bar the first met. New option `hubBuses` (default `true`; `false` keeps the previous drawing). Hub buses come from the lattice router only: a graph above 150 edges, or one whose first lattice routing falls back on an edge (a hub with more ends than the lattice has ports, such as a 25-leaf star), is drawn by the channel router and declares none.

## [0.22.0]

Fixes and additions for House 0.7.1's project map (#529 to #532), and the orthogonal placement refinement (#521). All additive except two appearance changes: the `DetailDrawer` surface is more opaque, and the Zoom to fit button is disabled where zoom in and out already are. A centered branch map with dropped work now shows a second control beside the fold's.

### Added

- **Centered branch map: show or hide dropped work (#530).** `BranchMap layout="centered"` takes `showDropped` (controlled), `defaultShowDropped` (default `true`, as drawn before) and `onShowDroppedChange`, the history fold's pattern. When the data has dropped lines or stations, a control beside the fold's reads "Hide dropped (N)" or "Show dropped (N)". Hidden leaves dropped lines and stations out of the layout, the fold's summary and the weights; waits on them are removed, a line that forked from one forks from Now (a closed line from the start of the trunk), and one that ended at one is left open; a chosen fold's summary is recounted and a selection inside the hidden work is cleared. New `withoutDroppedWork`, `countDroppedWork` and `droppedWorkIds` (and `CenteredDroppedOptions`) run the same pass headless.
- **Centered branch map: `BranchMapStation.rank` orders what nothing orders (#531).** An optional number, lower first, that breaks ties between open stations below Now and between landed stations above it with the same date, before the id. Stations without a rank come after ranked ones; `after` still wins; `chooseCenteredFold` reads the same order. The test pages' House adapter ranks open stations: active before proposed (set aside last), then by the share of tasks done in the workstreams leading to the station, then by ref.

### Changed

- **DetailDrawer: a more opaque surface (#529).** The background is `rgb(var(--canvas-card) / 0.9)`, up from 0.5, with the same 8px blur, so text over a busy view stays readable in both themes.
- **`GraphToolbar`: the fit button follows `zoomDisabled` (#532).** Where the zoom in and zoom out buttons are disabled because the view is locked at a fixed zoom (the branch map with `autoHeight`), the Zoom to fit button is disabled too. A plain lock still leaves all three enabled.

- **`orthogonalLayout` refines a placement whose drawing breaks the drawing bars (#521).** The layered placement is routed first. When that drawing has a mean of more than 1 bend per edge, a route with more than 4 bends, or more than max(2, ⌈0.1·E⌉) crossings, the layout tries refined placements, and keeps the first whose drawing breaks none of these limits without adding bends or crossings the layered drawing didn't have. The candidates are the layered cells moved to shorten grid routes, and stress-majorization starts snapped to the grid. Drawings within every limit are unchanged, as are graphs the lattice router can't route without a fallback. On the layout loop's real fixtures, motivation-cross-layer goes from 1.82 to 1.0 bends per edge and from 16 to 2 crossings. Refinement work is capped per layout: graphs that are refined take up to about 60 ms longer at Stage 1 sizes, and dense graphs where no candidate meets the limits take up to about 5× longer (rand-30x60: 36 to 175 ms). `OrthogonalLayoutStats` is unchanged.

## [0.21.0]

Fixes for the centered branch map and `DetailDrawer` as House 0.7.0 draws them (#523 to #526). One breaking-in-appearance change: with `width="tasks"` the scale runs from each map's lightest lane to its heaviest line, so line widths on an existing map change; pass `lineWidth={{ max: 30 }}` (or your own range) to taste. Otherwise additive.

### Added

- **Branch map: a `planned` line status (#526).** `BranchMapLineStatus` gains `'planned'`, work not started: a lane drawn in its own colour, muted and dashed (in step with a proposed milestone's dashed outline), laid out exactly like `active`. Documented in the branch-map README's routing rules and the docs' model section. The test pages' House adapter marks an active workstream with no task started or done as `planned`.

### Changed

- **Centered branch map: line widths scale per map (#524).** With `width="tasks"`, widths now run from the lightest lane's weight to the heaviest line's onto `lineWidth.min..max`, where they used to run from 0 to the heaviest. Every map's trunk draws at the maximum and its lightest branch at the minimum, so a one-task and a ten-task workstream no longer look alike; a trunk piece lighter than the lightest lane draws at the minimum. The default range is still 2 to 18 px; pass `lineWidth={{ max: 30 }}` for a wider one. `scene.weights` gains `minWeight` (the legend reads "Width = tasks carried, `minWeight` to `maxWeight`"), `centeredLineWidth` takes it as an optional fourth argument (default 0, so existing calls are unchanged), and the weighing pass returns it.
- **Test pages' House adapter: where an open workstream forks from (#526).** An open workstream forks from the latest station, open or closed, that it waits on or a gate opened it from (an open one below Now before a closed one), and from Now only when it has none. A lane forking from an open station below Now lays out under that station.

### Fixed

- **DetailDrawer: a closed drawer is fully hidden (#523).** A consumer class that adds padding, a border or a shadow no longer shows at width 0 and covers the view: a closed drawer drops them, ignores the pointer, and turns `visibility: hidden` once the width transition has run. The open animation is unchanged.
- **Centered branch map: a dropped lane never delivers (#525).** A dropped lane with a `to` now ends in its bar like any dropped lane; it draws no join, adds no weight to the destination and the destination does not wait on it.

## [0.20.0]

`BranchMap` draws one whole project as a centered map (`layout="centered"`, milestone "Centered branch map for one project"): the trunk down the middle, every milestone, gate, workstream and task shown, concurrent workstreams side by side on shared rows, history folded by default, sub-workstreams, and an optional line width by tasks carried. The algorithm is written up in `design-reference/branch-map/README.md` (#501). Additive: without `layout`, or with `layout="columns"`, BranchMap draws as before and its baselines are unchanged.

### Added

- **Docs: the centered branch map shows a whole project (#505).** The BranchMap page's "Centered layout" section draws Heimdall's project from House through the adapter at the page width, history folded by default, with controls for history, line width (tasks carried) and a sample with a sub-workstream, header stats with what the fold pass folded away, and a legend whose width range comes from the scene.
- **Centered branch map: House adapter, test page and visual specs (#500).** The test pages' House adapter maps one project onto the centered model (`houseToCenteredBranchMap`: milestones and gates on the trunk, workstreams as lanes carrying their open tasks, nested workstreams as sub-workstreams, Now, and the fold from `chooseCenteredFold`). `?example=branch-map-centered&data=house` draws the House snapshot, `data=dense` a busy period; new visual specs cover both, light and dark. The sample fixture's fold now comes from the fold pass (9 stops and 5 decisions, 21 lines, 30 tasks, from `r-0191`), not a hand-written summary that disagreed with the data. The reference page gains "Drawing one House project".
- **Centered branch map: line widths by tasks carried (#497).** `<BranchMap layout="centered" width="tasks" />` draws each line as wide as the tasks it carries, done and open, on one linear scale from `lineWidth.min` to `lineWidth.max` (2 and 18 px): the heaviest line anywhere draws at the maximum, a line with no tasks at the minimum. A lane is one width from its head and only steps up, where a later workstream on it starts and where a sub-workstream rejoins; the trunk steps up where each lane lands on it, open lanes add nothing, and with history folded it leaves the plate already carrying the folded tasks. Dots, head squares and dashes grow with the line, a planned trunk is a pale band at the width it will carry, and waits stay thin. Off by default, per graph; `'weight'` is still the columns layout's. `BranchMapWidthMode` gains `'tasks'` (the columns layout draws it as `off`). The router takes the same option, `routeCenteredBranchMap(layout, { width: 'tasks', minWidth, maxWidth })`, and each route gets `segments`, `weight` and `nodeWidths`, each trunk piece `weight` and `planned`, and the scene `weights` (mode, range and `maxWeight` for the legend, "Width = tasks carried, 0 to N"). Also exported: `centeredLineWidth`, the one scale function, and `CENTERED_BRANCH_MAP_WIDTH`. Demo: `?example=branch-map-centered&width=tasks`.
- **Centered branch map: sub-workstreams (#498).** A lane that forks from a head on another lane is a sub-workstream: it forks in the row gap below the parent's head, runs one column out and rejoins in the row gap above the station it delivers into. Its head says `SUB-WORKSTREAM` with its own done and total, and the parent's head counts its subs ("1 SUB"); nesting deeper works the same way. A head now counts the tasks under it, up to the lane's next head, not the whole lane's. The layout adds `lane.parent` and `node.head` (`CenteredBranchMapHeadInfo`). Demo: `?example=branch-map-centered&data=subs`.
- **`BranchMap` draws the centered layout (#499).** `<BranchMap layout="centered" data={data} />` draws one project as plates on a trunk down the middle, lanes either side (heads with done and total, task dots, stations, waits, a faint fill on a decided decision, a coloured border on an active station) and an amber Now tag with LANDED above and IN PLAY below. It fits the container's width with the height following the content, and reuses the toolbar, selection, hover and tooltips, keyboard navigation, canvas text measuring and zoom to fit. History is folded by default (`foldHistory`, `defaultFoldHistory`, `onFoldHistoryChange`), with a control to show all of it. Props are `BranchMapCenteredProps`; callbacks get a `BranchMapCenteredItem`. Without `layout` (or with `layout="columns"`) nothing changes. Also exported: `chooseCenteredFold`, `foldCenteredHistory`, `wrapCenteredRuns` and `centeredTaskRuns`. The layout now sizes a row from the same line breaks the view draws, so a row can be a line taller than before where a label's words wrapped. Demo and test: `?example=branch-map-centered`, `tests/branch-map-centered.spec.ts`.
- **Centered branch map: model and headless layout (#493, #494).** The branch map model can describe one project as a centered map: `line.items` (tasks, heads, station items), lines that start or end on another line or an item (`from`/`to`, `side`, `column`), `data.now` and `data.fold`. `layoutCenteredBranchMap(data, options)` places it with shared rows, width groups, sides and columns (positions only, deterministic, no DOM), with `CENTERED_BRANCH_MAP_DEFAULTS`, `CENTERED_BRANCH_MAP_TEXT` and `CENTERED_BRANCH_MAP_PLATE`. The columns layout is unchanged.
- **Fold branch map history (#496).** `foldCenteredHistory(data)` sets `data.fold` for the centered map: the trunk starts at the last landed station, and everything before it becomes one plate labelled with its date range ("History, 11-25 to 12-04") and counts of the stops, decisions, lines and tasks it hides. `chooseCenteredFold(data)` returns the fold alone; both take `{ group, id }`, leave a `fold` the caller chose alone, and answer nothing when fewer than two stations have landed. Showing all history is leaving the pass out. In the layout, a line that forks from something on a line the fold leaves out now forks from the plate.
- **Centered branch map: routing (#495).** `routeCenteredBranchMap(layout)` reads the centered layout alone and returns the scene geometry: the trunk, a route per lane (forks and joins staggered on a plate, forks from Now, straight runs with rounded corners, a rejoin, a fading tail for an open lane, a bar for a dropped one, white casing, and which routes cross Now) and the dashed waits between lanes with arrowheads. Each lane has one `width` the weights step can set.

### Fixed

- **`useAsyncLayerLayout` and `computeReach` type-check under the docs app's non-strict compiler settings (#516).** No change in behaviour.
- **orthogonalLayout's 400-node timing test no longer flakes (#513).** It takes the best of three runs against a 6000 ms budget, so a busy machine does not fail it and a real slowdown still does.

## [0.19.1]

`GraphCanvas layout="compound"` group label strips are keyboard targets (#489). Additive: the new props are optional. One visible change: with `onNodeSelect` set, each group strip is now a Tab stop (set `groupTabStopId` for one stop across groups and cards).

### Added

- **Keyboard-reachable group headers under `layout="compound"` (#489).** With `onNodeSelect` set, a group's label strip is a `role="button"` named by the group's label, `aria-pressed` when it is `selectedNodeId`, with a focus ring (`--graph-hop-1`, over 3:1 on both canvases); Enter or Space calls `onNodeSelect(groupId)`. For an app's own roving focus: `groupTabStopId` (the one strip left in the Tab order), `onGroupFocus(groupId | null)`, `onGroupKeyDown(groupId, event)` (`preventDefault()` keeps the canvas from panning on that key), and `focusGroup(id)` on the new `groupsRef` handle (`GraphGroupsHandle`) and on `useGraphCanvas()`. The canvas does not move focus between groups and cards itself. Demo and test: `?example=compound-group-keyboard`, `tests/compound-group-keyboard.spec.ts`.

## [0.19.0]

`GraphCanvas` lays out nested (compound) graphs, with a titled `GraphNodeCard` and wrapped edge labels, so an app can draw a diagram with groups natively (#474). Also: `GraphToolbar` works outside a `GraphCanvas`, by-type views can say "type" instead of "layer", `Sidebar` rows carry test ids and accessible names, status rows and selectable parents, and the graph inspectors compose `Chip` and `KVGrid`. One visual change: inspector metadata values are no longer monospace and the key column is wider. Everything else is additive.

### Added

- **`Chip` `dot` prop (#438).** `dot={false}` drops the default form's status dot, for plain labels such as kinds and domains. Defaults to `true`.
- **`GraphInspector` `domainVariants` (#438).** A `Record<string, ChipVariant>` that colors the domain chip. A domain with no entry renders neutral.
- **Tests for `GraphCanvas` `onBackgroundClick` and `onToggleCollapse` (#440, #441).** `tests/graph-callbacks.spec.ts` covers a click within the drag threshold, a pan drag, and a click while pan/zoom is locked; and `GraphCollapseControl` (pointer and keyboard) and Shift+Enter reporting `onToggleCollapse(nodeId)`. No library change.
- **`GraphCanvas` `layout="compound"` lays out nested graphs (#476, part of #474).** A node with `parentId` children is a group, drawn as a labelled rectangle sized to fit them, at any depth. Children are laid out in layers (`compoundDirection`, `'down'` default); edges between nodes in different groups, or to a group itself, are orthogonal routes that cross a group's border only where an endpoint is inside it and go around other groups when a way around exists. A group in `collapsedNodeIds` draws as one node and its edges end on it; `onToggleCollapse` adds a collapse button to each group's label strip. `onGroupRects` (and `groupRects` from `useGraphCanvas()`) report every open group's rectangle. `showGroups={false}` leaves the drawing to the consumer. Nodes are not draggable under this layout. The engine is exported as `compoundLayout`, with `GraphGroupRect` and the `Compound*` types.
- **`GraphNodeCard`, a titled card for `renderNode` (#477, part of #474).** A title, an optional subtitle and an optional wrapped body, at a fixed `width` (default `GRAPH_NODE_CARD_WIDTH`, 220) with the height following the text. GraphCanvas measures the rendered card, so every layout spaces cards by their real size and nothing clips. `onSelect` makes it a focusable button.
- **Edge labels wrap with `edgeLabelMaxWidth` (#478, closes #474).** `GraphCanvas` `edgeLabelMaxWidth` (px, every layout) and `GraphEdge` / `GraphEdgeShape` `labelMaxWidth` wrap a long label after a space or `- _ / . :`; the pill grows taller, not wider. Label placement, collision avoidance and `organic`'s label room use the wrapped size. `edgeLabelSize` takes an optional `maxWidth`, and `wrapEdgeLabel` and `edgeLabelLineOffset` are exported for custom edge renderers. Unset, labels stay on one line as before. The test-app's `?example=compound-cards` shows the whole 0.19.0 set: four levels of compound layout, `GraphNodeCard`s and wrapped labels.

- **`GraphToolbar` works outside a `GraphCanvas` through `controls` (#475).** A custom diagram on `usePanZoom` passes `{ zoomBy, zoomToFit, locked, setLocked, isFullscreen, toggleFullscreen, zoomDisabled? }` instead of copying the `.graph-toolbar` classes. Without a canvas the live-simulation toggle is left out, and with neither a canvas nor `controls` it throws an error that says what to pass. `GraphToolbarControls` is exported; `BranchMap` now uses it in place of a hand-built canvas context.
- **`layerNoun` for by-type views (#475).** `BuildLayeredIndexOptions.layerNoun` (default `layer`) and `GraphInspector` `layerNoun` set what accessible names call a layer: `type` gives "Class type", "cross-type links", "+1 type" and "Across types". It covers `LayerStack`, `AdjacencyMatrix`, `HivePlot`, `LayerList`, `LayerPairList`, `BridgeNodeList`, `FollowControl`, `ReachInspector` and the explorer's status line. `followOptionLabel` and `reachSummaryText` take it as an optional last argument.
- **A regression test for `usePanZoom` on mount (#475).** `zoomTo` and `panTo` called in a layout effect on mount are kept (`?example=pan-zoom-mount`, `tests/pan-zoom-mount.spec.ts`); the report did not reproduce. The docs now say they clamp to `minZoom`..`maxZoom` and `bounds`, which is the likely cause of a frame that looks dropped.
- **`Sidebar` carries what a data-heavy tree needs (#485).** `SidebarItem` takes `attributes` (`data-*`, such as `data-testid`), `title` and `ariaLabel`, set on the row's link or button. `kind: 'status'` makes a row polite status text (`role="status"`: "Loading…", "could not load"), not an item. `selectable` lets a parent without `href` select as well as toggle: the label calls `onSelectItem` and can be the active item, and the chevron is a separate button (a parent with `href` already worked this way). `SidebarSection.title` is optional. `SidebarItemAttributes` is exported. All additive; no existing baselines change. Demo: `?example=sidebar-passthrough`.

### Changed

- **`GraphInspector` and `GraphEdgeInspector` compose `Chip` and `KVGrid` (#438).** Kind, domain and edge-variant labels render as `Chip`, and metadata as `KVGrid`. The hand-built badge and key-value CSS is gone. Domain chips no longer color `life`, `climate` and `software` on their own: pass `domainVariants` to keep them colored (before, any other domain rendered uncolored). Metadata values are no longer monospace and the key column is wider (130px, `KVGrid`'s default); the edge `hot` and `irrelevant` chips now use the `amber` and `rose` `Chip` tones. Baselines regenerated.

## [0.18.0]

`Sidebar` nests to any depth (#469). One behavior change: a parent with an `href` is now a link with its own expand button. One-level sidebars render as before.

### Added

- **`Sidebar` nests to any depth (#469).** `SidebarItem.children` is now `SidebarItem[]`, so a child can have children of its own; each level past the first is indented one more step. A parent with an `href` is now a link, with its chevron as a separate expand/collapse button (before, `href` was ignored on a parent). Apps that built their own deeper trees (the DR viewer's `NavTree`, House's flattened project list) can use `Sidebar` directly. Existing one-level sidebars render as before.

## [0.17.1]

Inspector empty states padded and centred (#465). No API changes; no existing baselines change.

### Fixed

- **`GraphInspector` and `GraphEdgeInspector` empty states (#465).** With nothing selected, `GraphInspector`'s empty-state text ran flush against the panel edge, and `GraphEdgeInspector`'s wrapped text sat left-aligned. Both are now padded `24px 20px` and centred. New visual baselines only (`inspector-empty-state.spec.ts`).

## [0.17.0]

Fixes found putting `BranchMap` on live data in House's browser view (#421, #423), plus a
read-only `KanbanBoard`, an uncontrolled `Sidebar` toggle and a `ProgressBar` track that reads on a
light canvas. `BranchMap` now shows the graph toolbar by default and routes links orthogonally, so
its pictures change, and `BranchMapRoutedLink.points` now holds a route's corners. Link accessible
names change from "Dependency: A to B" to "Depends on: A → B" / "Provides: A → B".

### Added

- **`KanbanBoard` read-only mode (#422).** New `readOnly` prop disables drag and keyboard moves while
  cards stay selectable, and `onMoveCard` is now optional; a board without it is read-only too, so
  it never offers a move it cannot complete. Empty columns read "No cards" instead of "Drop cards
  here" when read-only; the new `emptyLabel` prop overrides either text.
- **`ProgressBar` `showLabel` (#422).** Draws `label` above the bar as a mono eyebrow; it is still the
  `aria-label`.
- **Touch pan and pinch zoom (#445).** `usePanZoom`, and so `BranchMap`, `GraphCanvas` and
  `MapCanvas`, now pans with one finger (same inertia and bounds as the mouse drag) and zooms with a
  two-finger pinch about the pinch centre, within `minZoom` / `maxZoom`, panning as the centre
  moves. The container sets `touch-action: none` while unlocked; `locked` turns touch off and hands
  touch back to the page, so a locked map sits in a page that still scrolls. Taps on nodes and
  stations are unchanged.
- **`BranchMap` toolbar (#423).** `BranchMap` now draws the standard `GraphToolbar` (zoom in, zoom out,
  zoom to fit, lock, fullscreen), on by default at the bottom right, with `GraphCanvas`'s
  `showToolbar`, `toolbarPosition` and `fullscreenContainerRef`. New `locked` / `defaultLocked` /
  `onLockedChange` props hold the lock (controlled or uncontrolled); locked, wheel, drag, touch and
  keys do nothing, while the toolbar's buttons still zoom. The zoom floor is now 0.05 so a wide map
  fits a phone. Every `BranchMap` visual baseline changes.
- **`BranchMap` `initialView: 'fit'` (#448).** Fits the whole map in the view when it opens (never
  magnified past 1:1, so a small map is centred), and fits again when the set of groups in `data`
  changes. Uses the view's computed frame, so link arches above the group headers are inside it.
  The toolbar's zoom to fit is the same fit. `'top'` stays the default.
- **`BranchMap` `autoHeight` (#450).** For a map inside a scrolling page: the map fits its container's
  width (`min(1, width / content width)`, never magnified) and takes the content's height at that
  zoom, so the page needs to give it none. It opens locked (a controlled `locked` or an explicit
  `defaultLocked={false}` wins), and locked it is a plain page element: wheel and touch scroll the
  page. The height is worked out again when the width changes, the groups change, a group expands
  or collapses, and when fonts load. Unlocking keeps the height and brings pan and zoom back;
  locking again snaps back to the fit. While locked in `autoHeight`, the toolbar's zoom in and out
  are disabled (new optional `zoomDisabled` on `GraphCanvasContextValue`, read by `GraphToolbar`)
  and zoom to fit refits to the width. With the toolbar shown, the map reserves a band below the
  content for it (`BRANCH_MAP_TOOLBAR_BAND`, 60px) so the toolbar never covers the map; its position
  moves to the bottom edge. New helper `fitBranchMapWidth`. New visual baselines only.
- **`BranchMap` links by keyboard (#449, completes #421).** Dependency and provides links are now
  keyboard-reachable: one extra Tab stop after the stations and lines, then arrow keys, Home and End
  move between links (top to bottom). Focus shows what hover shows (label, tooltip, `onHoverChange`)
  with the amber focus ring on the link; Enter or Space selects it, as a click does. Each is a
  `role="button"` named "Depends on: A → B" or "Provides: A → B" (was "Dependency: A to B"). A focused
  link off screen is panned into view; on a locked `autoHeight` map the page scrolls instead.

### Fixed

- **`ProgressBar` track on a light canvas (#422).** The track used `--shell-surface`, so a 0% bar read
  as a full dark bar. It now uses `--canvas-border-strong`, which reads as an empty track on both
  canvases. Visual baselines that include a `ProgressBar` change.
- **`BranchMap` links route clear of labels (#446).** A dependency link used to be a curve that could run straight through a station's label, such as a gate waited on by the next project's milestone. Links are now orthogonal routes, found around label boxes, group headers and station marks, that leave and arrive vertically. `BranchMapRoutedLink.points` is the route's corners rather than a Bezier's four control points, and `mid`, the label point, is the middle of its longest horizontal stretch. Where no clear route exists, a plain step or arch is drawn.
- **`BranchMap` group meta lines no longer overlap (#447).** A group's column was as wide as its stations and lines, so with narrow groups side by side the left group's meta line (`2 LINES · 1 STOP · …`) ran under the right group's. A column is now at least as wide as its name and its meta line with the EXPAND / COLLAPSE toggle.
- **`Sidebar` collapse toggle works uncontrolled (#424).** The toggle was shown by default but kept
  no state, so an app passing neither `collapsed` nor `onCollapse` got a button that did nothing.
  `Sidebar` (and `ShellLayout`'s `sidebar` prop) now holds its own collapsed state when `collapsed`
  is omitted, seeded from the new `defaultCollapsed` prop; `onCollapse` is called either way. A
  controlled `collapsed` behaves as before.

## [0.16.2]

Fixes for teams that theme and mirror the library (#425): chart text follows the font tokens,
dependency advisories are patched, and workflow actions are pinned to commit SHAs. No breaking
changes; the published package's dependencies are unchanged.

### Fixed

- **Chart text follows the font tokens (#427).** `Donut`, `BarChart`, `BarH`, `BarV`, `Heatmap`,
  `LineChart`, `StackedBar` and `StatusTimeline` named Inter / JetBrains Mono in their SVG
  `fontFamily`, so a theme that overrides `--font-sans` / `--font-mono` never reached chart labels.
  They now use `var(--font-sans)` / `var(--font-mono)`; the defaults are the same fonts, so nothing
  changes without a theme.

### Changed

- **`docs/` and `test-app/` move to Vite 6 (#429).** `vite` goes from `^5.0.10` to `^6.4.6` in both, and their lockfiles pick up patched `postcss`, `nanoid`, `source-map-js`, `esbuild`, `@babel/core`, `browserslist` and `baseline-browser-mapping`, so `npm audit` reports nothing in either. Neither is published; the library is unchanged.
- PR CI builds both (`npm ci` + `npm run build`) in the `Checks` job, so a Vite or dependency update to the showcase or the consumer app is caught before merge. A change confined to `test-app/` now skips the visual suite, as `docs/` already did.
- `npm run check:colors` also fails on a `font-family` literal (CSS or SVG `fontFamily`) outside
  `src/tokens/` and `src/index.css`. `inherit` and `var(--font-*)` pass.

### Security

- Workflow actions are pinned to full commit SHAs, with the tag kept as a comment, so the workflows run in organizations that require SHA-pinned actions. Dependabot opens one weekly PR for all action updates.
- Root dev dependencies updated within their declared ranges, so `npm audit` reports nothing: `vite` 6.4.6, `vitest` and `@vitest/mocker` 4.1.12, `@typescript-eslint/*` 8.74.0 (with `minimatch` 11.0.10), `source-map-js` 1.3.0, `postcss-selector-parser` 6.1.6 and `cross-spawn` 7.1.2 (GHSA-ghv9-86vm-4v8m, critical). Build tooling only: the published package and its dependencies are unchanged (#428).

## [0.16.1]

Fixes found using `BranchMap` and `ShellLayout` in House's browser view (tinkermonkey/house#205, #207, #208, #211). No breaking changes.

### Added

- **`BranchMap` `initialView`.** `'start'` opens the map scrolled to the start markers when history
  above them would otherwise fill the first view; `'top'` (the default) keeps today's behavior.

### Fixed

- **`BranchMap` link labels** no longer sit over a third group's lines: a label whose midpoint
  falls in another group's column shows on hover or selection only.
- **`BranchMap` labels** are hidden from assistive technology, since each station's and line's
  own control already carries its full name; wrapped labels no longer read as run-together words.
- **`Sidebar`** honours `showCollapseToggle={false}` when it has an `appTitle`.
- **`ShellLayout` mobile menu** is the sidebar itself: shell surface edge to edge, with no canvas
  frame around it and no collapse toggle.

## [0.16.0]

A branch map of project organization. No breaking changes: everything here is new.

### Added

- **`BranchMap` (proof of concept; its API may change).** A vertical branch map, drawn as Metro
  bands: one column per group, each with a trunk running down from a start marker; lines fork off
  at 45°, run along their own lane and rejoin at the station they deliver to; stations sit in
  dependency-rank bands with their labels beside them; links cross between groups. It interprets
  the metro map metaphor for project plans (Nesbitt, IV 2004; Stott et al., IV 2005) and
  `git log --graph` lane assignment. The model is vocabulary-free: groups, stations (`stop` or
  `decision`), lines and links (`dependency` or `provides`); mapping a tracker onto
  `BranchMapData` is the app's job. Selection, hover and expansion can be controlled
  (`selectedId`/`onSelect`, `hoveredId`/`onHoverChange`, `expanded`/`onExpandedChange`), with
  keyboard access, pan and zoom, and a `renderTooltip` slot.
  - **Defaults:** each group fits in 8 lanes (`maxLanes`); past that, lines with the same fork and
    destination bundle, the lightest collapse into one "N more" line, and a bundle, "N more" or
    whole group expands on activation. The trunk is the heaviest chain of stations, through any
    waypoints named in `group.trunk`. Line width is flat (`width: 'off'`); `'weight'` thins the
    trunk where work forks off and thickens it where work rejoins. Labels wrap to two lines at
    `maxLabelWidth` (180) and are measured in the map's fonts, or with `measureText`.
  - **Headless stages:** `layoutBranchMap(data, options)` places groups, stations, lines, bundles
    and label boxes and reports `issues` (duplicate ids, dangling references, cycles, invalid
    trunks) instead of throwing; `routeBranchMap(layout)` adds the geometry from the layout alone;
    `branchMapScene` runs both. `resolveBranchMapOptions` fills in `BRANCH_MAP_DEFAULTS`.
  - Exports `BranchMap`, `BranchMapProps`, `BranchMapItem`, the four functions and
    `BRANCH_MAP_DEFAULTS`, and the `BranchMap*` model, option, layout and scene types. Documented in
    the `heimdall-graph` skill and the docs site's BranchMap page.

## [0.15.0]

### Changed

- **Theme slot: restyle the library from `src/tokens/theme.css`.** A mirror of the repo keeps its
  brand colors in one file that upstream never edits. `theme.css` is empty upstream, loads right
  after `tokens.css` (in `src/index.ts`, `src/index.css`, and last in the base sheets, so it ships
  in `dist/style.css` and `dist/css/base.css`) and uses the same selectors (`:root`,
  `body.dark-canvas`). `--focus-ring`, `--accent-primary-bg-alpha-xs/sm/md` and
  `--accent-primary-border-alpha-sm/md/lg` now derive from `--accent-primary` (same computed
  values); a theme that changes the accent only under `body.dark-canvas` must redeclare them there.
  New tokens, all with the values the code painted before: `--chart-series-1..6`,
  `--chart-light-*` and `--chart-dark-*` (`fg-1..4`, `grid`, `border`, `card`, `inset`; both on
  `:root`), `--trace-service-1..10`, `--accent-primary-ink` and `--shadow-tint`. Every component
  color in `src/` is now a token reference (`rgb(var(--token))`) in CSS and TypeScript, and the
  numeric fallbacks in the chat stylesheets are gone. Default rendering is unchanged.
- **`Heatmap.baseColor` and `MapCanvas.heatmapColor` accept any CSS color.** They default to
  `rgb(var(--status-emerald))`. Cells and points are filled with the color and a `fill-opacity`
  (the same 1/255-quantized alpha as before), so a color that already has alpha renders fainter.
  Before, only `#RRGGBB` worked.
- **Breaking-ish (pre-1.0):** the exported `DEFAULT_SERVICE_PALETTE` now holds
  `rgb(var(--trace-service-N))` strings instead of hex, as do the charts' internal palettes. Code
  that parses it as hex, or uses it in a canvas 2D context, must resolve it first with
  `getComputedStyle`.
- **Charts need the tokens on the page.** Load `/css` or `/css/base`, as for every other component;
  charts used to render their colors with no heimdall CSS loaded. An SVG serialized out of the
  page (for example exported to a file) no longer carries its colors.

### Added

- **`PaneRail`.** A folded pane as a 40px vertical rail: an expand button (`aria-expanded="false"`,
  `aria-keyshortcuts` when `shortcut` is set), a map of the pane's items as toned marks at their
  0..1 positions (`marks: { id, position, tone, label }[]`, the `Chip` tones), an amber notch at
  `selectedPosition`, an optional `positionLabel` such as `5 / 37`, the pane's name written up the
  rail and its key hint. The expand button and a click on the rail's empty area call `onExpand`; a
  mark calls `onMarkClick`, and mouse enter or focus call `onMarkHover(id, anchor)` (leave or blur,
  `onMarkLeave`) so the app can show its own hover card. Marks are a vertical toolbar
  (`role="toolbar"`, `aria-orientation="vertical"`) with one tab stop, moved with the arrow keys,
  Home and End, which returns next to the notch when focus leaves; each mark has a 24px hit area
  (an invisible extension under every bar, so a visible mark always takes the pointer), stays visible in
  forced-colors mode, and repeated ids still get distinct React keys. Hundreds of marks render as
  plain buttons. The rail holds no folding
  state and does not bind its key: the app shows it while the pane is folded. Exports `PaneRail`,
  `PaneRailProps` and `PaneRailMark`.
- **`npm run check:colors`.** Fails on color literals in `src/` outside `src/tokens/`: hex colors,
  numeric `rgb()`, `rgba()`, `hsl()` and `hsla()`, and `var(--x, N, N, N)` fallbacks. Pure black
  and white are allowed. Runs in CI after `check:skills`.
- **Release, docs deploy and visual regression run only in `tinkermonkey/heimdall`.** `release.yml`
  and `deploy-docs.yml` are guarded by repository, and CI skips the visual shards elsewhere, so a
  mirror that merges release tags publishes nothing and stays green.

## [0.14.0]

Graph readability. Large orthogonal graphs no longer route edges through nodes, and `GraphCanvas`
edge labels no longer print over each other or over cards. No breaking changes; two new fields,
`OrthogonalLayoutStats.router` and `EdgeGeometry.labelHidden`.

### Changed

- **`orthogonalLayout` routes large graphs through channels between nodes.** The lattice router
  still draws graphs of up to 150 edges when it routes every edge. Above that, or when it leaves an
  edge on a fallback route (a direct L through whatever is in the way), a new channel router runs;
  of the two, the one with fewer fallbacks wins, the lattice router on a tie. Channel routes keep
  to the gaps between nodes, and the grid pitch widens to fit the busiest channel.
- **`orthogonalLayout` keeps pins and drags stable.** Two pinned nodes never share a cell: a
  contested pin takes the nearest free cell. A re-run after dragging one node keeps the grid of
  the previous output instead of falling back to a cold layout, and a drag onto an occupied cell
  with every node pinned no longer throws.
- **`GraphCanvas` places every edge label at once.** Labels no longer print over each other: each
  label first takes the spot it would take alone, and only colliding labels move along their own
  edge. Where two labelled straight-segment routes (orthogonal, ux-navigation) run parallel closer
  than a label, each label moves beside its own line, on the side away from the other line.
- **A label with no clear spot is hidden until its edge is in focus.** When no spot on its edge
  clears the cards and the other labels, the label is not drawn at rest. It shows when its edge or
  one of the edge's endpoints is hovered or selected, without moving any other label. It stays in
  the DOM with `visibility: hidden` and `data-label-state="no-room"`. During a node drag, labels
  whose route is moving are hidden (`data-label-state="drag"`) and placed again on release.

### Added

- **`OrthogonalLayoutStats.router`.** `'lattice'` or `'channel'`: which router drew the edges.
- **`EdgeGeometry.labelHidden`.** `renderEdge` receives `labelHidden: true` when GraphCanvas would
  not draw the edge's label right now (no clear spot and not in focus, or mid-drag). A
  `renderEdge` that draws its own label should hide it when this is set; honouring it is opt-in, and
  a callback that ignores it draws every label as before.

## [0.13.0]

Static and server-rendered sites. The package is one module per source file, so an app's bundler
keeps only the components it imports: bundling `import { Button }` with React external now
yields 365 B of minified heimdall code, where 0.12 yielded 669 KB. The JS still imports no CSS, so
Node, SSR builds (Astro, Next, `vite build --ssr`) and Vitest load the package with no
configuration, as in 0.12. The full stylesheet stays the default; a base sheet plus per-component
sheets are an opt-in alternative (12 KB of CSS for a page that uses only `Button`, against
213 KB). `Sidebar`, `NavItem`,
`QuickAccessTile` and `QuickAccessGrid` items take `href` and render real links. `useMediaQuery`,
`ShellLayout`, `Topbar` and `Statusbar` hydrate server HTML without mismatches, and the timelines
and calendars take a fixed `now` / `today` that prints the same text on a server and in any
browser, whatever their timezones.

### Breaking

- **`NavItemProps` and `QuickAccessTileProps` are unions.** Each is now
  `NavItemButtonProps | NavItemLinkProps` (`QuickAccessTileButtonProps |
  QuickAccessTileLinkProps`), discriminated by `href`, and the ref is
  `HTMLButtonElement | HTMLAnchorElement`. TypeScript rejects `interface X extends NavItemProps`
  (an interface can't extend a union), and `Omit<NavItemProps, 'label'>` no longer keeps the
  members apart, because `Omit` isn't distributive. **Migration:** extend or omit from the member
  you render: `interface MyNavItemProps extends NavItemButtonProps { … }`, or
  `Omit<NavItemButtonProps, 'label'>`. All four member types are exported from the package root.
  A wrapper that should accept both forms can use a distributive omit:
  `type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never`.
- **`ShellLayout`, `Topbar` and `Statusbar` leave `data-mobile` off until the client knows the
  viewport.** Server HTML and the hydration render have no `data-mobile` attribute, so their
  existing CSS `@media (max-width: 768px)` rules lay out the page (sidebar column and search box
  hidden on a phone) until the client re-renders with the drawer layout. **Migration:** CSS that
  selects `[data-mobile="false"]` to mean "desktop" no longer matches before hydration; select
  `:not([data-mobile="true"])` instead.
- **Dark-canvas link colours no longer beat a link's own class.** `tokens.css` colours every `a`
  amber-400 on dark canvas. Those rules were `body.dark-canvas a` and `body.dark-canvas a:hover`,
  specificity (0,1,2) and (0,2,2), so they overrode single-class link styles such as
  `.breadcrumbs__link` (`Topbar` breadcrumbs with `href` turned amber on dark canvas) and the new
  link variants. They are now `:where(body.dark-canvas) a` and `:where(body.dark-canvas) a:hover`,
  the same specificity as the plain `a` / `a:hover` rules. **Migration:** an app whose own link
  class should still turn amber on dark canvas sets that colour itself, e.g.
  `body.dark-canvas .my-link { color: rgb(var(--accent-primary)); }`. The dark-canvas rule is now
  only as specific as `a`, so an app reset that loads after heimdall's CSS also beats it: with
  Tailwind's preflight (`a { color: inherit }`) after `/css`, plain links on dark canvas lose
  their amber at rest. Restore it in the app's own CSS, after the reset:
  `body.dark-canvas a { color: rgb(var(--accent-primary)); }`.

### Changed

- **One module per source file; JS imports no CSS.** `dist/` mirrors `src/` (`dist/index.js`
  re-exports `dist/components/Button.js`, …) and `"sideEffects": ["**/*.css"]` stays, so a
  consumer's bundler drops every module and dependency (d3, react-markdown) an app doesn't
  import. Measured from the packed tarballs: bundling `export { Button } from
  '@tinkermonkey/heimdall-ui'` with esbuild (minified, React external) gives 365 B (281 B gzip)
  with 0.13 and 668,505 B with 0.12, which bundled d3 and react-markdown into its one module. A
  Vite 6 production app that renders one `Button` ships 144,022 B of JS with 0.13 and 837,081 B
  with 0.12; a bare React app is 142,595 B, so the 1,427 B difference is heimdall plus the app's
  entry and Vite's modulepreload polyfill. No JS module imports a
  stylesheet, which is what lets plain Node import the package: checked from the tarball with
  `node -e "import('@tinkermonkey/heimdall-ui')"`, a `vite build --ssr` bundle run in Node, and a
  Vitest test, each with no config file. **Migration:** none.
- **Stylesheets.** `import '@tinkermonkey/heimdall-ui/css'` (`dist/style.css`) is still the one
  import an app needs, and still holds every rule in 0.12's order. New and optional, for a page
  that uses a few components:

  ```ts
  import '@tinkermonkey/heimdall-ui/css/base'     // once, first: tokens, base element styles, shared utilities
  import '@tinkermonkey/heimdall-ui/css/Button'   // then one sheet per component module you render
  import '@tinkermonkey/heimdall-ui/css/Sidebar'
  ```

  `css/base` (`dist/css/base.css`, 9.9 KB) must load before any component sheet, which holds no
  tokens of its own. Each component sheet (`dist/css/<Name>.css`, named after the component's
  module: `ToolBlock` is in `ChatMessage`) is complete for its component: it includes the CSS of
  every component and helper the component renders (`ShellLayout`'s includes `Sidebar`,
  `Topbar`, …), so sheets repeat shared rules and can load in any order. Components with no CSS
  (`Icon`, the charts) have no sheet. For a `Button`-only page, `dist/css/base.css` +
  `dist/css/Button.css` is 12,126 B (3.3 KB gzip) against 213,409 B (about 30.5 KB at `gzip -9`)
  for `dist/style.css`. Use one approach per app, not both.

### Added

- **`href` on `SidebarItem` and its children.** A leaf item or child with `href` renders
  `<a href>` with the same classes and `aria-current="page"` when active. A plain click calls
  `onSelectItem`, then the browser follows the link; a parent with `children` stays the button
  that expands them.
- **`href` on `NavItem` and `QuickAccessTile`** (and on `QuickAccessGridItem`): they render `<a>`
  (see Breaking for the prop types). The link variants reset `text-decoration` so a site's
  `a` / `a:hover` rules don't underline them, and match the button variant's box and colours, on
  light and dark canvas.
- **Click callbacks receive the event.** `Sidebar`'s `onSelectItem(id, event)` and
  `QuickAccessGrid`'s `onAction(id, event)` take the `MouseEvent` as a second argument (existing
  one-argument callbacks are unaffected). For a link they run on plain primary clicks only, not on
  cmd/ctrl/shift/alt-click, middle-click, or a click already `preventDefault`ed, so opening a link
  in a new tab doesn't also select it here. A client-side router keeps `href` and calls
  `event.preventDefault()` in the callback to route itself.
- **`ShellLayout` closes the mobile drawer on a link click** inside it (a sidebar item with
  `href`, or a link in the sidebar `footer`), except a modifier or middle click or a link with a
  `target` such as `_blank`, which open elsewhere. A click a router `preventDefault`s still closes
  it.
- **`useMediaQuery` is hydration-safe.** It uses `useSyncExternalStore` with a server snapshot:
  server rendering and hydration see `serverValue` (new optional second argument, default
  `false`), then the client re-renders with the real match. 0.12 read `window.matchMedia` in its
  initial state, so a server-rendered `ShellLayout`, `Topbar` or `Statusbar` (and `useTween`'s
  reduced-motion check) rendered different markup on a phone than the server did and React
  reported a hydration mismatch. A client-only render still gets the real value on its first
  render.
- **`now` and `formatTimestamp` on `ActivityTimeline` and `VersionTimeline`.** `now` fixes the
  time relative labels (`5m ago`) are measured from; with it the text depends only on `now` and
  the timestamps, and a timestamp older than a week prints as an `en-US` date in UTC
  (`11/3/2026`) rather than in the runtime's locale and timezone. `formatTimestamp` replaces the
  label (e.g. another date format, or a `<time>` element). These props are the public way to fix
  the reference time; the date helpers behind them aren't exported.
- **`today` on `Calendar` and `MiniCalendar`**: the day highlighted as today. A fixed `today` is a
  date: a `YYYY-MM-DD` string, or an instant read as the UTC day it falls on, so a UTC build
  server and a browser in Los Angeles highlight the same cell. Prefer the string: `new Date()`
  just after midnight east of UTC is still the previous day in UTC. Without `today` the calendars
  use the clock's local day, as in 0.12.

### Fixed

- `Topbar` breadcrumbs with `href` stay `shell-fg-2` on dark canvas instead of turning amber (see
  Breaking).

### Internal

- `vite.config.mjs`: `preserveModules` (root `src`) and `cssCodeSplit`, plus a plugin that learns
  each module's stylesheets from Vite's `/* empty css */` markers, deletes the markers, and writes
  `dist/style.css`, `dist/css/base.css` and the component sheets in ESM evaluation order (0.12's
  rule order; the only rules added to `style.css` are the three `a.*` link resets). Three modules
  render another module's classes without importing its CSS (`GraphEdgeShape`, `AdjacencyMatrix`,
  `TraceDetailPanel`); an `EXTRA_SHEETS` map adds those stylesheets to their sheets.
- Rules that won only by coming later in the full sheet now carry the specificity to win in any
  sheet order, with the same result in `/css`: `.filter-bar .filter-bar__chip`,
  `.activity-timeline__dot-container .activity-timeline__dot`, `.hash-set-diff .hash-set-diff__pill`,
  `.side-by-side-diff .side-by-side-diff__pill`, `.dropdown-panel.row-menu__dropdown`, the
  `ReachInspector` eyebrow colours, and `LineageRail`'s light-canvas node rules
  (`.lineage-rail .lineage-rail__node`, `--head`, `--interactive`), which beat `Chip`'s only by
  loading later. `FilterDropdown`'s `.filter-dropdown__panel { min-width: 220px }`,
  which `.dropdown-panel` always overrode in 0.12's sheet, is removed. The comment-only chart
  stylesheets (`BarChart`, `BarH`, `BarV`, `Donut`, `Heatmap`, `LineChart`, `Sparkline`,
  `StackedBar`, `StatusTimeline`) are deleted.
- `npm run check:sheets` (`scripts/check-sheet-order.mjs`, not in CI) loads every dev-app test page,
  swaps the library CSS for `dist/style.css`, then for base + every component sheet in
  alphabetical, reversed and two shuffled orders, and fails if any element's computed style
  differs. `--dark` repeats each page on dark canvas. Run it after `npm run build` with the dev
  server up.
- `check:package` fails if a published JS module imports a stylesheet, if plain Node can't import
  `dist/index.js`, if a published stylesheet isn't reachable through an export or a
  `css/<Name>` export doesn't resolve, or if a component module renders a heimdall class its sheet
  doesn't define. It also checks every JS module for bundled dependencies and undeclared imports,
  and that relative imports resolve.
- `tests/static-links.spec.ts` (page `?example=static-links`): link variants match the button
  variants' box and colours under a site's link styles, on light and dark canvas, at rest and on
  hover; modifier clicks skip the callbacks and a callback can `preventDefault` to route; server
  HTML hydrates without recoverable errors or console mismatch warnings at desktop and phone
  widths; the phone layout is right before hydration; drawer links close the drawer, links that
  open elsewhere don't. `src/components/__tests__/serverRender.test.ts` renders the same components
  in Node, and `src/utils/dateUtils.test.ts` runs the fixed-`now` / `today` cases under five
  timezones.

## [0.12.0]

Accessibility and frame cost for the layered graphs, plus package hygiene. `AdjacencyMatrix`
exposes a grid to screen readers, so they can navigate it by cell. `LayerStack` batches links into
one SVG path per style, cutting the elements Chrome restyles per frame on the full DR spec by about
two thirds. LineageRail and TabBar chips keep their colours on dark canvas, the package ships the
fonts' OFL licences, docs props tables wrap instead of overflowing the page, and visual baselines
agree on macOS and linux.

### Breaking

- **`AdjacencyMatrix` cells are grid cells, not buttons** (tinkermonkey/heimdall#378,
  tinkermonkey/heimdall#386). A visually hidden HTML `role="grid"` mirrors the drawn matrix and
  holds cell focus. It carries the matrix's accessible name, `aria-rowcount` / `aria-colcount`
  (nodes + 1), a header row of `columnheader`s, and one `row` per node with a `rowheader` and a
  `gridcell` per drawn cell, each with its real `aria-rowindex` / `aria-colindex` (also in virtual
  mode). Cells are named `Row A, column B, linked: A serves B` (`linked both ways: …` for a
  symmetric cell, `N links: …` for several, `, selected` for `selectedLinkId`). The drawn
  `<g class="adjacency-matrix__cell">` loses `role="button"` and `tabindex` and sits under
  `aria-hidden`; its `<title>` tooltip stays. In non-virtual mode the body SVG stays
  `role="group"` but is named `Rows` and holds only the row-header buttons; in virtual mode it is
  `aria-hidden`. The Tab stop, arrow / Home / End / Enter / Space keys and callbacks are unchanged,
  and the drawn cell shows the amber focus ring (`.adjacency-matrix__cell-focus--on`). Row-header
  buttons and the `aggregate="layer"` heat map (still `role="button"`) are unchanged.
  **Migration:** tests or scripts that find cells with `getByRole('button')` or
  `.adjacency-matrix__cell[role="button"]` should use `getByRole('gridcell')` inside
  `getByRole('grid')`; focus checks should look at the grid cell, not the drawn `<g>`.
- **`LayerStack` per-link DOM only for the selection's reach** (tinkermonkey/heimdall#379,
  tinkermonkey/heimdall#388). `.layer-stack__link[data-link-id]` and `.layer-stack__arrow` used to
  exist for every drawn link; they now exist only for links in the selection's reach (none
  without a selection). Every other link is part of a `.layer-stack__link-batch` path carrying
  `data-link-count`, and other arrowheads are `.layer-stack__arrow-batch`. Pills keep
  `data-link-id`. **Migration:** count links by summing `data-link-count` over
  `.layer-stack__link-batch` plus the per-link paths; don't look up a non-reach link's path by id.

### Changed

- **`LayerStack` draws links as batched SVG paths** (tinkermonkey/heimdall#379,
  tinkermonkey/heimdall#388). Links outside the selection's reach share one `<path>` per style
  bucket (z, colour, opacity, dash, width rounded to 0.1), painted imperatively; a frame writes
  only each bucket's `d`. On the full DR spec (897 links, 34 buckets) elements restyled per frame
  drop from about 1,300 to 450, and style recalc per frame drops by roughly a third at 1× CPU and
  by half or more at 4× throttle. Visible effects, accepted as part of the change: links in one
  bucket no longer darken each other where they cross, overlapping links of different styles
  are ordered by their bucket's mean depth, and widths are rounded to 0.1. On the full spec the
  dense middle is slightly lighter.

### Fixed

- **LineageRail and TabBar keep their chip colours on dark canvas** (tinkermonkey/heimdall#390).
  Chip's dark-canvas `.chip--neutral` and `.chip--id-tag` rules outranked the components' own
  single-class rules, so every LineageRail node turned into a grey neutral chip (the head lost
  its amber) and the active tab's count chip went grey. Each component rule now carries a
  dark-canvas selector that outranks Chip's; Chip is unchanged.
- **Font licences ship with the fonts** (tinkermonkey/heimdall#383, tinkermonkey/heimdall#385).
  `dist/fonts/inter/OFL.txt` and `dist/fonts/jetbrains-mono/OFL.txt` carry the SIL Open Font
  License 1.1 with each font's copyright line, as the licence requires for redistributed font
  files; `check:package` fails if either is missing.

### Docs

- **Props tables wrap long types** (tinkermonkey/heimdall#380, tinkermonkey/heimdall#387). Types
  break only between tokens, `renderNode`'s full signature moves to a code block under the
  GraphCanvas table, and no reference table overflows the page at 1400 or 1024 px.
- **`RELEASE.md` describes Trusted Publishing as the only npm auth** (tinkermonkey/heimdall#381,
  tinkermonkey/heimdall#384), with operational notes on registry lag, runs stuck "queued" and the
  apt-mirror fallback. The unused `NPM_TOKEN` repo secret is deleted.
- AdjacencyMatrix and LayerStack pages and the `heimdall-graph` skill describe the grid and the
  batched links.

### Internal

- `npm run lint` covers `scripts/**/*.{js,mjs}` with Node globals (tinkermonkey/heimdall#383).
- **Visual baselines agree across platforms** (tinkermonkey/heimdall#382,
  tinkermonkey/heimdall#389). 55 drifted darwin baselines regenerated, 110 missing darwin
  baselines added, and 17 stale linux baselines refreshed (they passed CI within the 1%
  tolerance while predating their pages). Specs use relative `page.goto('/?example=…')` URLs, so
  they run against any Playwright `baseURL`.

## [0.11.0]

A smaller, ESM-only package and the second wave of layered graphs. The tarball drops `src/`, the
CJS build and bundled copies of four dependencies (1.43 MB → 0.69 MB packed), and the fonts load
in consumer builds. Dropdown panels render in a portal, and the semantic and status tokens have
dark-canvas values. Layered graphs gain a symmetric, clustered, virtualized adjacency matrix with
a link inspector, hive axes by any attribute, gutter-routed and bundled lanes with keyboard
navigation, a LayerStack that holds a controlled camera and draws the full 13-layer DR spec
without React commits per frame, explorer snapshots for URL sync, and opt-in async layout.

### Breaking

- **ESM only; `src/` no longer ships** (tinkermonkey/heimdall#343, tinkermonkey/heimdall#352).
  `dist/index.cjs` is no longer built, `files` is `["dist", "agent-skills"]`, `d3-delaunay`,
  `d3-hierarchy`, `react-markdown` and `remark-gfm` are imported from `node_modules` instead of
  being bundled (they stay in `dependencies` and dedupe with the app's copies), and `sideEffects`
  is `["**/*.css"]`. Declarations no longer include test-page, `App` or `main` types. Packed size
  1.43 MB → 0.69 MB, unpacked 5.19 MB → 1.95 MB, 578 → 188 files, `dist/index.js` 963 kB → 750 kB.
  **Migration:** import only from the package entry, `/css` and `/fonts`; deep imports of
  `dist/index.cjs` or `src/...` no longer resolve, and loaders without node resolution (a CDN
  import with no import map) must supply the four dependencies.
- **Dropdown panels render in a portal by default** (tinkermonkey/heimdall#328,
  tinkermonkey/heimdall#349). `RowMenu`, `Select`, `FilterDropdown` and `EntityPicker` panels
  mount on `document.body` with `position: fixed`, positioned from the trigger, flipping when
  there is no room and following scroll and resize, so scroll containers no longer clip them. The
  panel is no longer a DOM descendant of the component root, so CSS such as
  `.row-menu .dropdown-panel`, root-scoped DOM queries and document-level outside-click checks
  stop matching it. **Migration:** target the panel's own class (`.row-menu__dropdown`,
  `.select__panel`, `.filter-dropdown__panel`, `.entity-picker__dropdown`), query from `document`,
  use `containsAcrossPortals` in outside-click handlers, or pass `portal={false}` to keep in-place
  rendering.
- **`LayerStack` controlled `camera` and `layerGap` are strictly held** (tinkermonkey/heimdall#335,
  tinkermonkey/heimdall#361). The view shows only the props; an orbit, wheel, pinch, preset, focus
  or turntable only proposes values. With `camera` set, `onCameraChange` fires every frame of a
  move plus a settle call carrying the move's last proposal; with `layerGap` set,
  `onLayerGapChange` fires every frame of a preset's gap move. Uncontrolled behaviour is
  unchanged. **Migration:** a stack given `camera` without `onCameraChange` is now frozen on those
  fields; use `defaultCamera`, or pass each report back unchanged and synchronously.
- **`GraphCanvasProps.nodes` is optional** (tinkermonkey/heimdall#334,
  tinkermonkey/heimdall#363). Lanes can draw from a `layeredGraph` or context alone; every other
  layout still needs `nodes` and warns in development without it. **Migration:** wrappers that
  read `props.nodes` under strict null checks need a default (`props.nodes ?? []`).

### Changed

- **Fonts use relative URLs** (tinkermonkey/heimdall#353). `@tinkermonkey/heimdall-ui/fonts`
  references `./inter/...` and `./jetbrains-mono/...`, so a consumer's bundler emits the `.woff2`
  files; before, the root-absolute `/fonts/...` URLs only loaded if the app served `/fonts/`
  itself. The stale `dist/fonts/README.md` files no longer ship. **Migration:** drop any
  workaround that copied the fonts to the app's `/fonts/`.
- **Semantic and status tokens have dark-canvas values** (tinkermonkey/heimdall#329,
  tinkermonkey/heimdall#350). Every `--semantic-*` triplet, `--semantic-version-fg` and
  `--status-{ok,warn,error}-{fg,bg}` is redefined under `body.dark-canvas` (16% tint background,
  35% border, -300 foreground, each at least 8.4:1 except id-tag at 5.7:1), so ActivityTimeline,
  TraceViewer, KanbanBoard, VersionTimeline and version chips no longer show light pastels on the
  dark canvas. **Migration:** code that reads one of these as a fixed deep colour in both modes
  should use the new non-flipping `--status-error-solid` or `--status-{emerald,violet,neutral}-deep`.
- **Library components use `.heimdall-visually-hidden` instead of `.sr-only`**
  (tinkermonkey/heimdall#340, tinkermonkey/heimdall#347). The class ships in
  `@tinkermonkey/heimdall-ui/css`; `.sr-only` was never in the library stylesheet, so
  SideBySideDiff's gutter labels showed as visible text in consuming apps. `LayeredGraphControls`
  drops its `.layered-visually-hidden` copy. **Migration:** CSS that targeted `.sr-only` or
  `.layered-visually-hidden` inside library components should target `.heimdall-visually-hidden`.
- **An explorer matrix cell click opens the link panel** (tinkermonkey/heimdall#336,
  tinkermonkey/heimdall#365). In `LayeredGraphExplorer`'s matrix view a click shows the link in a
  "Link details" panel instead of selecting the source. **Migration:** pass
  `matrixProps.onCellSelect` (or the deprecated `onLinkSelect`) to replace the panel with your own
  handler, or turn `controls.inspector` off to keep selecting the source.
- **Deprecated: `AdjacencyMatrix.onLinkSelect`** (tinkermonkey/heimdall#365). **Migration:**
  rename it to `onCellSelect`, which takes the same `(link, links)` arguments; `onLinkSelect` is
  ignored when both are set. `HivePlot.onLinkSelect` is unchanged.
- **Small adjacency matrices widen to fit their caption** (tinkermonkey/heimdall#359). Matrices of
  about nine nodes or fewer at 18px cells are wider than before, so the caption is no longer
  clipped. **Migration:** none, unless a layout relied on the old width.
- **Lanes on a shared state with `nodeLabels: false` draw chips** (tinkermonkey/heimdall#363). An
  unset `laneOptions.nodeLabels` follows the layered state, so `false` gives `'reached'` (24px
  chips with name tags for the selection, its reach, hover and focus) instead of labeled boxes.
  **Migration:** set `laneOptions.nodeLabels: 'all'` to keep labeled boxes.
- **Node labels are shared layered-graph state** (tinkermonkey/heimdall#338,
  tinkermonkey/heimdall#354). An uncontrolled `LinkCategoryFilter` label toggle, and the
  explorer's, now write `useLayeredGraph`'s `nodeLabels`, which `LayerStack`, `HivePlot` and lanes
  read by default. **Migration:** pass `nodeLabels` to the filter, or `nodeLabels` / `axisLabels`
  to the views, to keep them independent.
- **Tall stacks close up and frame on mount** (tinkermonkey/heimdall#368,
  tinkermonkey/heimdall#371). Past five layers a preset's gap scales by 4 / (layers − 1)
  (`presetLayerGap`), and a stack whose planes overflow the scene fits its zoom on mount, on a
  layer-count change and on `applyPreset`, reporting `onCameraChange(camera, 'fit')`. Stacks of
  five layers or fewer are unchanged; the fit is skipped for a controlled camera, a layer focus or
  a `defaultCamera` zoom or target of its own.
- **`HivePlot` keeps its angles when a layer is hidden** (tinkermonkey/heimdall#337,
  tinkermonkey/heimdall#362). Hidden layers keep their slot, leaving a gap; the other axes and the
  viewBox don't move. Adding or removing a layer in the data still re-divides the angles.
  `HiveAxis.position` is now the slot among all layers.
- **`AdjacencyMatrix` cells are focusable** (tinkermonkey/heimdall#369): cells get
  `role="button"`, a roving `tabIndex` and an `aria-label`. Queries that counted
  `.adjacency-matrix [role="button"]` as headers should use `.adjacency-matrix__header[role="button"]`.
- **`LayerStack` paints frames without React commits** (tinkermonkey/heimdall#368). Tween, orbit,
  wheel, pinch and turntable frames write SVG attributes directly; on the full DR spec (13 layers,
  193 nodes, 897 links) a turntable second goes from 36 commits to 0 and script time per frame
  roughly halves (preset tween 8.1 → 3.5 ms). Rendering is unchanged.
- **`useLayeredGraph` compares `followCategories` by content**, so an inline array no longer
  recomputes reach on every render (tinkermonkey/heimdall#363).

### Added

- **AdjacencyMatrix**
  - `symmetric`: `A→B` and `B→A` share one cell above the diagonal, with a notch when it holds both
    directions (tinkermonkey/heimdall#359).
  - `aggregate="layer"`: a layers-by-layers heat map; a cross-layer cell toggles the layer-pair
    filter, a diagonal cell or header toggles layer focus, and `onLayerCellSelect` replaces both.
    Type `LayerMatrixCell` (tinkermonkey/heimdall#359).
  - `onCellSelect(link, links)`, `selectedLinkId` (outlined, and scrolled into view when set from
    outside), `order="cluster"` (deterministic Louvain within each layer) and
    `linkEdgeMetadata(index, link)` for feeding a `GraphEdgeInspector` (tinkermonkey/heimdall#365).
  - `virtualizeAbove` (default 150): past that many nodes only the rows and columns in view render,
    with sticky labels. `--adjacency-matrix-max-height` (default `80vh`) and
    `--adjacency-matrix-bg` style the scroll area (tinkermonkey/heimdall#369).
  - Roving keyboard focus over cells: one Tab stop, arrows, Home/End, Enter/Space
    (tinkermonkey/heimdall#369).
- **HivePlot**
  - `axes: 'layer' | (node) => axisId`, `axisOrder` (list or comparator) and `axisLabel`; non-layer
    axes take `--graph-layer-<n>` colours by order, and nodes without an axis are not drawn, with
    a development warning. `hiveAxisGroups` is exported and `rankWithinLayers` takes optional
    groups (tinkermonkey/heimdall#366).
  - `hiveLayout` takes `hiddenLayers` and returns every layer's `slots`; `HIVE_MIN_LOOP_BULGE` is
    exported (tinkermonkey/heimdall#362).
- **LayerStack**
  - Pinch zoom on touch (0.4–3, gated by `interactions.zoom`); two-finger `touchmove` no longer
    scrolls the page (tinkermonkey/heimdall#361).
  - Labels behind a nearer plane fade to 30% of their emphasis opacity, recomputed every frame;
    the selection, its reach, hover, focus and the top view never fade (tinkermonkey/heimdall#371).
  - `LayerStackHandle.getLayerGap()` (tinkermonkey/heimdall#356), `presetLayerGap` and
    `PRESET_GAP_FULL_LAYERS` (tinkermonkey/heimdall#368), and the `StackFocus` type; `stackPlaneY`
    accepts several focus entries (tinkermonkey/heimdall#361).
- **Lanes** (`GraphCanvas layout="layer-lanes"`, tinkermonkey/heimdall#334)
  - `laneOptions.nodeLabels: 'all' | 'reached'` (type `LaneNodeLabels`), with `laneTagSize` and
    `laneTagRoom`; pills hold their place while a node is dragged (tinkermonkey/heimdall#363).
  - `laneOptions.skipLayerRouting: 'gutter'` routes links two or more lanes apart down a side
    gutter, each route on its own track, with one shared stub per node and side in each gap.
    Exports `routeLaneGutters`, `retraceLaneGutters` and `laneGutterGapTracks`; `layoutLanes`
    takes `gutterLinks` (tinkermonkey/heimdall#367, tinkermonkey/heimdall#370).
  - `laneOptions.intraLinks: 'bundled'` runs a row's links along one shared trunk; the selection's
    reach and the hovered or focused node's links fan out as arcs. Exports `laneBundler` and
    `laneBundleCurve` (tinkermonkey/heimdall#372).
  - Keyboard focus between lanes: one Tab stop, arrows across and along lanes following the
    orientation, Home/End, and a hint linked by `aria-describedby` (tinkermonkey/heimdall#373).
- **LayeredGraphExplorer / useLayeredGraph** (tinkermonkey/heimdall#338)
  - Shared `nodeLabels` state; multi-select reserved through `selectedIds`, `defaultSelectedIds`,
    `onSelectedIdsChange`, `setSelectedIds` and `toggleSelected` (the views still select one node
    per click); `computeReach` accepts several origins; `useControllable` is exported
    (tinkermonkey/heimdall#354).
  - Serializable explorer snapshots: `explorerRef` (`getSnapshot`, `restore`, `stack`),
    `defaultSnapshot`, `onSnapshotChange`, `layeredGraphSnapshotDefaults`, and the sanitizers
    `sanitizeLayeredGraphExplorerSnapshot` and `sanitizeLayeredGraphSnapshot` for untrusted input
    such as URLs (tinkermonkey/heimdall#356).
  - Opt-in async layout: `asyncLayoutMinNodes` (recommended `ASYNC_LAYOUT_MIN_NODES` = 200),
    `layoutPending` and `layoutLayersAsync` with an abort signal. Default behaviour stays
    synchronous (tinkermonkey/heimdall#357).
  - The matrix view's "Link details" panel (`GraphEdgeInspector`) with Reverse for symmetric cells
    (tinkermonkey/heimdall#365), and the label toggle on the Lanes view (tinkermonkey/heimdall#363).
- **GraphCanvas**: `tooltipDelay` (ms, default 200) for hover `nodeTooltip` and `edgeTooltip`
  (tinkermonkey/heimdall#323, tinkermonkey/heimdall#351).
- **SegmentedControl**: `surface: 'canvas' | 'shell'` (type `ChromeSurface`), also on
  `ViewSwitcher`, `FollowControl`, `PredicateLabelControl`, `PlaneLayoutControl` and
  `LinkCategoryFilter`. The explorer's shell chrome uses it instead of remapping canvas tokens
  (tinkermonkey/heimdall#339, tinkermonkey/heimdall#358).
- **Dropdowns**: `portal` prop (default `true`) on `RowMenu`, `Select`, `FilterDropdown` and
  `EntityPicker`, and `containsAcrossPortals(container, target)`; `Select`'s trigger gets
  `aria-controls` (tinkermonkey/heimdall#349).
- **Tokens**: `--status-error-solid` and `--status-{emerald,violet,neutral}-deep`, fixed in both
  canvas modes (tinkermonkey/heimdall#350); the `.heimdall-visually-hidden` utility
  (tinkermonkey/heimdall#347).

### Fixed

- **`GraphCanvas` node measurement** (tinkermonkey/heimdall#331, tinkermonkey/heimdall#348): nodes
  are measured without the host's line-height strut and widths round up, so edges end on the node
  outline and labels held to their box no longer ellipsize. Node boxes can be 1–3px shorter than
  before. Development builds warn once per node that measures 0×0.
- **`GraphCanvas` hover tooltips** sit 6px beside the node box or the edge's drawn label, trying
  top, bottom, right, then left, instead of covering the label, and follow pan, zoom and drag
  (tinkermonkey/heimdall#323, tinkermonkey/heimdall#351).
- **`LinkCategoryFilter`** no longer leaves a divider at the start or end of a wrapped line, and
  empty children render no trailing divider (tinkermonkey/heimdall#339,
  tinkermonkey/heimdall#358).
- **`LayerStack` focus and preset moves** run on independent tween channels: switching focus from
  one layer to another eases instead of snapping shut and reopening, and a `focusLayer` right
  after `applyPreset` keeps the preset's yaw turning (tinkermonkey/heimdall#361).
- **`HivePlot` labels and loops**: loops between near neighbours on an unsplit axis keep a minimum
  bulge so arrowheads no longer cover them; labels avoid loop ends, arrowheads, rings and dots,
  taking the clear side or dropping (the selection is always labeled); hovering never moves
  another label (tinkermonkey/heimdall#362, tinkermonkey/heimdall#366).
- **`LayerStack` plane titles on tall stacks** stay inside the scene: a title column that runs off
  the bottom moves up, and one taller than the scene closes up evenly over its height
  (tinkermonkey/heimdall#335, tinkermonkey/heimdall#376). Before, the last titles of a 13-layer
  stack fell outside the scene at docs width.
- **Skill and JSDoc corrections** (tinkermonkey/heimdall#376): the explorer's matrix link panel
  returns focus to the clicked cell, not the row header; the `linkFilter` control description
  matches the code; `sanitizeLayeredGraphExplorerSnapshot` drops a `layerGap` above
  `MAX_LAYER_GAP` (5000).

### Docs

- Galaxy: the even-orbits versus round-systems trade-off for many-satellite and dominant-branch
  systems, in `galaxyLayout.ts`, the Graph Layouts page and the skill (tinkermonkey/heimdall#288,
  tinkermonkey/heimdall#360).
- Props and tokens from this release: `surface`, `portal`, the GraphCanvas tooltip props, the
  semantic and status token table, and a Utilities page for `.heimdall-visually-hidden`
  (tinkermonkey/heimdall#374).
- Layered graphs reference: `LayeredGraphExplorer` props and `controls`, the matrix link panel,
  snapshots and URL sync, `useLayeredGraph` options and state, multi-select, async layout, the
  LayerStack 0.11 camera contract, occlusion, fit on load and the full DR spec demo, and lanes
  props on the GraphCanvas page (tinkermonkey/heimdall#375).

### Internal

- CI runs type, lint, unit, skill and package checks and the visual suite in four shards on every
  pull request (tinkermonkey/heimdall#341, tinkermonkey/heimdall#346). When apt can't reach the
  Ubuntu mirrors, CI installs the Playwright browser alone (tinkermonkey/heimdall#364).
- `npm run check:package` also fails on files outside `dist/` and `agent-skills/`, bundled copies
  of dependencies, unresolvable imports, non-relative font URLs and a missing
  `.heimdall-visually-hidden` rule (tinkermonkey/heimdall#347, tinkermonkey/heimdall#352,
  tinkermonkey/heimdall#353).
- The heimdall-layout-loop `systems-round` gate is relaxed for many-satellite and dominant-branch
  galaxy systems (tinkermonkey/heimdall-layout-loop#16).
- Unit tests for `reachRelationships` and `ReachInspector` (tinkermonkey/heimdall#355); a stale
  GraphEdge darwin baseline regenerated (tinkermonkey/heimdall#345).

## [0.10.0]

Layered graphs: a component family that shows one graph split into layers by a node attribute (3D
layer stack, lanes, adjacency matrix and hive plot) on shared selection, link-following and
filter state, with controls, an inspector and a ready-made explorer. Also faster organic and
orthogonal layouts and cleaner ux-navigation routes.

### Added

- **Layered graph framework** (tinkermonkey/heimdall#330). Input is the `GraphCanvas` node and
  edge model; one node attribute (`layerBy`) assigns layers, with `multiValue` (`first`, `last`,
  `exclude`, `all`) and `missingValue` policies.
  - **`buildLayeredIndex`** bundles parallel edges into links and derives categories, cross-layer
    flags, layer pairs, degrees and two-letter predicate codes; bad input goes to `issues`
    instead of throwing.
  - **`computeReach`**: selecting a node lights its direct links, then follows cross-layer links
    away from the clicked layer for `follow` more hops.
  - **Shared state:** `useLayeredGraph` and `LayeredGraphContext` own selection, follow, filters,
    predicate-label mode, layer focus and plane layout, controlled or uncontrolled, with
    `snapshot` / `restore`. One instance can drive several views.
  - **Helpers:** `isLinkVisible`, `linkEmphasis`, `nodeEmphasis`, `layoutLayers`,
    `mixLayerPositions`, orderings, `placeEdgeLabels` with sampled `lineCurve` / `quadCurve` /
    `cubicCurve`, and `arrowHeadPoints`.
  - **Tokens:** `--graph-hop-1…3` (amber reach ramp), `--graph-link-1…6` (link categories),
    `--graph-layer-1…12` (layer palette), `--graph-pill-bg` and `--graph-plane-fill-alpha`, for
    light and dark canvas.
  - `GraphNodeData` and `GraphEdge` gain an optional `attributes` bag (`GraphAttributeValue`),
    which `GraphCanvas` ignores.
- **`LayerStack`** (tinkermonkey/heimdall#332): layers as stacked translucent planes in an SVG
  perspective projection, with cross-layer links between them and a drill-through column under
  the selection.
  - Camera presets (`stack`, `exploded`, `top`, `profile`), drag to orbit, wheel zoom once the
    scene has focus, a turntable (off under reduced motion), layer gap, layer focus and an
    animated independent/coupled plane layout.
  - An imperative handle (`applyPreset`, `setCamera`, `zoomBy`, `fit`, `setTurntable`,
    `focusLayer`, `select`).
  - Keyboard navigation of node labels. The projection math (`createProjector`, presets, …) and
    `useTween` are exported.
- **`GraphCanvas layout="layer-lanes"`** (tinkermonkey/heimdall#332): one swimlane per layer,
  nodes packed in rows ordered so linked nodes line up, arcs within a lane and curves between
  lanes, horizontal or vertical. Keeps tooltips, popovers, `renderNode`, pan/zoom and the
  toolbar. New props `layeredGraph`, `layering`, `layeredGraphOptions` and `laneOptions`; the
  geometry is exported as `layoutLanes` and `laneLinkCurve`.
- **`AdjacencyMatrix`** (tinkermonkey/heimdall#330): a directed block matrix grouped by layer,
  with cross-layer block counts, category-coloured cells, the reach ramp, predicate codes and a
  code legend.
- **`HivePlot`** (tinkermonkey/heimdall#332): one axis per layer, doubled so links within a layer
  span the gap; nodes ranked outward; keyboard navigation along and between axes. Geometry
  exported as `hiveLayout` and `hiveLinkGeometry`.
- **Controls and inspector** (tinkermonkey/heimdall#332): `FollowControl`,
  `PredicateLabelControl`, `PlaneLayoutControl`, `LinkCategoryFilter`, `LayerList`,
  `LayerPairList`, `BridgeNodeList` and `ReachInspector` (with `reachRelationships`). Each reads
  a `graph` prop or the context.
- **`LayeredGraphExplorer`** (tinkermonkey/heimdall#332): the views, controls, inspector and a
  status line in one component, with `ViewSwitcher` and `CameraControls`. A `controls` prop turns
  each piece of chrome on or off. Selection, follow and filters carry across view switches, and
  the stack keeps its camera.
- **`GraphInspector`**: `RelationshipLink` gains optional `hop`, `via` and `layer` fields
  (layer swatch, `+n` hop badge, "via X · predicate" line). Existing output is unchanged.
- **Docs**: a "Layered graphs" section with a page per component
  (tinkermonkey/heimdall#333).

### Changed

- **`organicLayout`** is about 3x faster on large graphs (tinkermonkey/heimdall#326): 1000-node
  random graph 2.1 s → 0.6 s, DR spec graph 140 ms → 62 ms. A stress polish now runs before
  overlap removal on components of 300 nodes or fewer, so small layouts can shift slightly;
  incremental re-solves are unchanged.
- **`orthogonalLayout`** is several times faster on large graphs (tinkermonkey/heimdall#327):
  DR spec graph 14.6 s → 5.2 s (39 s → 3.5 s with all predicates); a 400-node community graph
  and a 401-node star that did not finish in 180 s now take 12 s and 0.5 s. Output is unchanged
  except on components with more than 64 candidate roots (for example long chains), where the
  root search is now capped.

### Fixed

- **`layout="ux-navigation"` navigation routes** go through free gaps between boxes and take the
  cheapest clear path, instead of detouring round the whole drawing (tinkermonkey/heimdall#324).
  Routes leave and arrive perpendicular to their port side, parallel routes are kept apart, and
  routing cost is bounded (400 boxes / 400 routes: about 140 ms).
- **Large ux-navigation sitemaps**: routes no longer pass through other nodes or take long
  detours (tinkermonkey/heimdall#325). On a 582-node sitemap, segments through nodes go from 26
  to 0 and the worst route-length ratio from 8.1 to 1.2. A shifted segment no longer lands on
  another route's line.

## [0.9.5]

Two pan inertia fixes in `usePanZoom`, so `GraphCanvas` and `MapCanvas` drags settle when they look settled.

### Fixed

- **`usePanZoom`** — a drag held still and then released no longer flings
  (tinkermonkey/heimdall#321). The release velocity came from the last `pointermove`, however
  long ago it was, so a drag that had come to rest still glided on release. It is now the
  average over the last 100 ms before the release, counting time the pointer was held still: a
  100 ms hold gives no glide, and a slowdown just before the release gives a gentler one.
- **`usePanZoom`** — an inertia glide now ends when it visibly stops
  (tinkermonkey/heimdall#320). It ran until the speed fell below 0.1 px/s, about a second of
  sub-pixel creep after the view looked still, which delayed the `'end'` gesture phase and so
  `GraphCanvas`'s `onViewportDwell` (about 4.6 s after a flick with `dwellMs` 1500). The glide
  now ends once under half a pixel of travel is left; a 2000 px/s flick ends after about 2.3 s
  instead of 3.2 s, and the view comes to rest within half a pixel of where it did before.

## [0.9.4]

Galaxy drag performance, a layout-busy state, and viewport history for `GraphCanvas`.

### Changed

- **`GraphCanvas` engine layouts now apply one frame after their inputs change, not during the
  same commit** (tinkermonkey/heimdall#307). This lets the new busy state paint before a slow
  engine (for example `orthogonal`) blocks the main thread. **Code or tests that read node
  positions immediately after rendering or after changing `layout`, `nodes` or `edges` must
  now wait**: for `data-layout-state="idle"` on `.graph-canvas`, or for `onLayoutStateChange`
  to report `'idle'`. While a new layout computes, the previous positions stay on screen. Before
  the first layout, nodes and edges without a position are hidden rather than stacked at the
  origin, so the first visible frame is the laid-out (and, with `fitView`, fitted) graph. If
  inputs change again before the deferred run starts, the stale run is dropped. An engine error
  still reaches the nearest error boundary.

### Fixed

- **`GraphCanvas`** (`layout="galaxy"`, live simulation) — dragging a node no longer stalls on
  larger graphs (tinkermonkey/heimdall#287). Each drag frame re-resolved overlaps around the
  dragged system with an all-pairs pass repeated up to 400 times: about 260 ms per frame at 252
  nodes and 30 s at 3000. Overlaps are now found through a spatial grid, only boxes that moved
  are re-checked, and a live frame spends a bounded amount of work on them, finishing any
  remainder over the next frames. A drag frame now costs about 1 ms at 252 nodes and under 10 ms
  at 3000. The settled layout, and static `galaxyLayout()` output, are unchanged.

### Added

- **`GraphCanvas` — layout busy state** (tinkermonkey/heimdall#307).
  - **Reporting:** `onLayoutStateChange` and a `data-layout-state` root attribute report
    `'computing'` while an engine layout runs, `'simulating'` while galaxy live simulation moves
    nodes, and `'idle'` otherwise.
  - **Indicator:** a "Laying out…" status chip (`role="status"`, `aria-live="polite"`) appears
    once a layout has been busy for 150 ms. Turn it off with `showLayoutIndicator={false}`.
  - **Exported type:** `GraphLayoutState`.
  - **Not included:** running engines in a Web Worker.
- **`GraphCanvas` — viewport history** (tinkermonkey/heimdall#309).
  - **`onViewportDwell`** (with `dwellMs`, default 1500) fires once the viewport has been still
    after a user pan/zoom (drag, wheel, pinch, keyboard, toolbar `+`/`-`). It never fires
    mid-gesture or while inertia is still gliding.
  - **`onViewportNavigate`** reports moves the canvas or the app made, with a
    `GraphViewportCause`: `center-on-select` (with `nodeId`), `fit` (`mount`, `toolbar`,
    `fullscreen` or `resize`; `layout` is reserved) or `imperative`.
  - **`initialViewport`** replaces the mount fit and centring, for deep links and reloads.
  - **`setViewport(viewport, { animate, silent })` and `getViewport()`** are on a new
    `viewportRef` handle and on `useGraphCanvas()`. `silent` suppresses `onViewportNavigate`,
    so restoring a history entry doesn't record a new one. `animate` is a 150 ms ease, a jump
    under `prefers-reduced-motion`.
  - **Snapshots** are in world coordinates (`center`, `zoom`, `bounds`).
  - **New types:** `GraphViewportSnapshot`, `GraphViewport`, `GraphViewportCause`,
    `GraphViewportHandle`, `GraphSetViewportOptions`.
- **`usePanZoom`** — optional `onUserGesture('start' | 'change' | 'end')` option and a
  `getViewport()` return value. Existing callers are unaffected.

## [0.9.3]

Canvas interaction and accessibility fixes from downstream testing.

### Fixed

- **`usePanZoom`** (`GraphCanvas`, `MapCanvas`) — wheel or pinch zoom right after a drag-pan now
  zooms around the cursor (tinkermonkey/heimdall#306). The pan inertia glide kept writing its own
  pan every frame and overwrote the zoom's cursor-anchored pan, so the zoom pivoted around an
  unrelated point. Wheel, keyboard, `zoomTo`, `panTo` and `reset` now stop the glide, and wheel
  events that arrive within one frame compound instead of all but the last being dropped.
- **`usePanZoom`** (`GraphCanvas`, `MapCanvas`) — `+`/`-` keyboard zoom now scales about the
  view centre instead of the top-left corner (tinkermonkey/heimdall#302). Each press now
  multiplies or divides the zoom by 1.2 instead of adding or subtracting 0.1, so it is the same
  relative step at any zoom.
- **`GraphCanvas`** — `fitView` and the toolbar's zoom-to-fit now frame cluster boundary circles
  (`showClusterBoundaries`) and radial-tree hierarchy rings (`showHierarchyRings`), not just the
  nodes (tinkermonkey/heimdall#305). Radial-tree trunk boundaries were clipped by up to ~176px
  after fit, and force-clustered bubbles slightly. The initial fit also waits for the current
  layout's positions and boundaries, so it never frames a previous layout's.
- **`GraphCanvas`** — interactive edges and `nodePopover` / `edgePopover` dialogs get their
  accessible names from node labels instead of ids, so screen readers no longer announce opaque
  ids such as UUIDs (tinkermonkey/heimdall#304). An edge is announced as "monitors: WebSocket
  Disconnect Alert to Connection State Gauge", a popover as "Details for <node label>" or
  "Details for <edge name>". Each name falls back to the id when a node has no label.

### Added

- **`GraphEdge`** — optional `sourceLabel` / `targetLabel` props for the interactive edge's
  accessible name, falling back to `sourceId` / `targetId`. `GraphCanvas` passes them
  automatically; pass them yourself when rendering `GraphEdge` standalone with opaque ids.

## [0.9.2]

Hotfix: the stylesheet import works again.

### Fixed

- **Package `./css` export** — `import '@tinkermonkey/heimdall-ui/css'` failed to resolve in 0.9.0
  and 0.9.1 (tinkermonkey/heimdall#303). The build-tool upgrade in 0.9.0 renamed the emitted
  stylesheet from `dist/style.css` to `dist/heimdall-ui.css`, and the `exports` map still pointed
  at the old name. The stylesheet is back at `dist/style.css`. `dist/heimdall-ui.css` remains as
  a deprecated one-line forwarder, so apps that aliased that file directly as a workaround keep
  building; switch back to the documented import.

### Added

- **`npm run check:package`** (`scripts/check-package-exports.mjs`) — fails when a path in
  `package.json`'s `exports`, `main` or `types` is missing from the packed tarball. The release
  workflow runs it after building, before the visual tests, so a release can't publish an export
  consumers can't resolve.

## [0.9.1]

Bug fixes for `MapCanvas`, `LineChart` and `KanbanBoard`, and agent skills regenerated to cover
every public export.

### Fixed

- **`MapCanvas`** — the initial view now fits the data (tinkermonkey/heimdall#296). It used to open
  on an empty grid at the top-left of the world with pins, tracks and heatmaps off-screen: the fit
  misread its own zoom calculation, never applied the zoom it computed, and panned in a different
  coordinate space from the one content is drawn in. Content is now projected once, at the level
  that frames the data (or `bounds`) with 60px padding at scale 1, and centred; a single point
  opens at level 12, the fit stops at level 16, and no data shows the whole world. Zooming only
  scales that projection, so it no longer jumps as you zoom. Tiles come from the integer level
  nearest the on-screen zoom. `onViewportChange`'s `center` is now the map point under the middle
  of the view; `zoom` is still the scale factor, 1 being the fitted view.
- **`usePanZoom`** — `onViewportChange` no longer fires again just because the callback's identity
  changed. A caller that set state from an inline callback, the usual way to write it, re-rendered
  forever (`MapCanvas` with an inline `onViewportChange` logged "Maximum update depth exceeded").
- **`LineChart`** — no longer throws when `series` switches between empty and non-empty data
  (tinkermonkey/heimdall#297). A hook ran after the empty-data early return, so the hook count
  changed between renders.
- **`KanbanBoard`** — `onMoveCard`'s `index` is now the card's final position for pointer drags
  downward within the card's own column too (tinkermonkey/heimdall#298). It was one slot too high,
  so a remove-then-insert handler landed the card one slot low. Keyboard and cross-column moves
  were already correct.

### Added

- **`agent-skills/heimdall-observability`** — new skill for `TraceViewer` (with the `fromOTLP` /
  `fromXRay` adapters and the trace-model helpers), `LogStream`, `DiffViewer`, `HashSetDiff`,
  `SideBySideDiff`, `VersionTimeline` and `LineageRail`.
- **`agent-skills/heimdall-planning`** — new skill for `Calendar`, `MiniCalendar` and `KanbanBoard`.
- **`npm run check:skills`** (`scripts/check-skill-coverage.mjs`) — fails when an exported
  component has no section in its assigned skill, a hook or utility export is never named, a skill
  documents a component that is not exported, or a props table names a prop the component type
  does not accept or leaves out one declared in `src/`. The release workflow runs it before the
  visual tests.

### Changed

- **Every agent skill regenerated against the current source.** The skills were written in May
  and had drifted: 22 public components were in no skill, and many props tables were incomplete.
  All 13 skills now cover every value exported from `src/index.ts`. Notable corrections:
  - `heimdall-charts` documented a `PieChart` that does not exist; it is removed, and the pie case
    is described under `Donut`. `ChartWrapper` and `BarChart` gained sections.
  - `heimdall-inputs` described `Select` as a native `<select>` wrapper. It is a custom dropdown
    with single and multi modes and `Select.Item` / `Select.CheckboxItem` / `Select.Separator` /
    `Select.SectionTitle` children.
  - `heimdall-data-display` implied `Table` sorts its rows; it only tracks the sort header, and
    the consumer sorts in `onSort`. Added `ResultCard`, `AssetCard`, `AssetGrid` and `MapCanvas`.
  - `heimdall-shell` no longer tells consumers to pad the `ShellLayout` canvas (it pads itself),
    and documents the mobile drawer behavior behind `mobileBreakpoint`.
  - Added `Avatar` (primitives), `Tooltip` and `Popover` (overlays), `ChatMarkdownContent`
    (chat), `useMediaQuery` (layout), and in `heimdall-graph`: `GraphEdgeShape`, `GraphToolbar`,
    `GraphCollapseControl`, `GraphEdgeInspector`, `DetailDrawer`, `usePanZoom` and the geometry
    utilities.
  - Missing props added across `Sidebar`, `Topbar`, `AppTitle`, `Statusbar`, `VersionPill`,
    `Drawer`, `FilterDropdown`, `EntityPicker`, `RowMenu`, `PipelineCard`, `ChatComposer`,
    `GraphCanvas`, `GraphNode`, `GraphEdge` and six charts. `Icon` points at `ICONS` instead of a
    stale list of names.
- **`/refine-component-skills`** — the category table now assigns every public export to a skill
  (two new categories: observability, planning). Prop tables use backticked names so the checker
  can read them.
- **README** — new "Agent skills" section with setup instructions and the skill list.
- **`agent-skills/heimdall-graph`** — brought up to date with 0.9.0. The skill now covers all
  eight `GraphCanvas` layouts (what data each suits, the props it reads, and its limits; `organic`
  and `orthogonal` are marked proof of concept), the hierarchy and collapse props,
  `nodePopover` / `edgePopover` and the tooltip triggers, the `renderNode` fourth `props` argument
  a custom renderer must wire for popovers, click tooltips and `aria-describedby`, the new
  `GraphNode` props, and the headless `organicLayout`, `orthogonalLayout`, `radialTreeLayout`,
  `uxNavLayout` and `galaxyLayout` functions.

## [0.9.0]

Graph layout release: four new `GraphCanvas` layout engines (`organic`, `orthogonal`,
`radial-tree`, `ux-navigation`), a rewritten `galaxy`, a fixed `force-clustered`, and
interactive popovers.

### Added

- **`GraphCanvas`** — `layout="organic"`, the first mode of the layout-engine rework and the
  intended successor to `force` / `force-clustered`. A headless, deterministic
  `organicLayout()` (also exported): stress majorization seeded by classical MDS, with a
  GTree-style overlap-removal stage that makes zero overlap and `nodeMargin` (as a minimum
  box-to-box gap, default 24 px) hard post-conditions, and a warm-start rule under which
  re-running the engine on its own output is a no-op. Nodes with explicit `x`/`y` are pinned
  and held exactly. On the 31-node technology-layer benchmark, neighborhood preservation goes
  from 0.34 (`force`) to 0.62 and scale-fitted stress from 0.151 to 0.039; 400-leaf stars,
  which drove `force` to `NaN`, stay finite. Proof of concept: no clustering option yet, and
  isolates are circle-packed rather than gridded.
- **`GraphCanvas`** — `layout="orthogonal"`, the second mode of the rework and the intended
  successor to `ux-navigation`. A headless, deterministic `orthogonalLayout()` (also exported)
  places nodes on a cell grid and routes every edge as an axis-parallel polyline over a lattice
  of routing lanes: routes never pass through a node, never share a segment with another route,
  and are returned boundary to boundary, index-aligned with the edges. GraphCanvas renders them
  in place of bezier paths (edges touching a dragged node fall back to a live bezier).
  - Rows come from the structural forest when `isStructuralEdge` is given, otherwise from the
    BFS layering with the fewest crossings; rows are crossing-minimized.
  - Honors the ux-navigation hooks: with `isPageNode`, a page's views fan out to its right in
    the same row; `isNavigationRoute` edges are routed last, around everything else.
  - Re-running on its own output keeps every node's cell; pinned nodes hold their cell.
  - On the harness's Stage 1 exemplar (22 types / 33 relationships): 1 crossing, 0.73 bends
    per edge, every hard check green.
  - Proof of concept: no incremental routing, and trunk sharing for tree edges
    (`busTreeEdges`) is available from `orthogonalLayout()` only, not through GraphCanvas.
- **`GraphCanvas`** — `layout="radial-tree"`: each structural tree (per `isStructuralEdge`) is
  laid out around its root, with each depth on its own ring and rings sized from their own
  population; several trees are packed as separate trunks without overlap. Supports
  `collapsedNodeIds` and draws a boundary per trunk (`showClusterBoundaries`). Headless
  `radialTreeLayout()` exported, with `RadialTreeLayoutOptions` (`ringSpacing`,
  `nodeSeparationGap`, `trunkPadding`) and `RingGeometry`.
- **`GraphCanvas`** — `showHierarchyRings` prop (`layout="radial-tree"` only, default false):
  draws a ring per occupied depth around each trunk. Visual only.
- **`GraphCanvas`** — `layout="ux-navigation"` for app screen maps: page nodes form top-to-bottom
  trees, a page's views fan out beside it, independent trees and orphan views are arranged in
  rows. New props `isPageNode` (page vs. view) and `isNavigationRoute` (route edges, hidden until
  a page or view touching them is hovered; which routes show depends on whether the hovered node
  is a collapsed page, an expanded page or a view). Structural-edge and route labels show only
  when the edge is in focus. Headless `uxNavLayout()` and `visibleNavigationEdgeIds()` exported.
- **`GraphCanvas`** — `structuralEdgeCurvature` prop (default 0.22): curvature for structural
  edges without their own `curvature`; 0 draws them straight.
- **`GraphCanvas`** — `nodePopover` / `edgePopover` render props: interactive content in a
  `role="dialog"` popover anchored to a clicked or focused node or edge, tracking pan and zoom,
  closed on Escape, background click or click outside. Opening moves focus to the popover's
  first focusable element; Escape closes it from anywhere in the canvas, including while focus
  is still on the node or edge (content with nothing focusable, such as a click tooltip).
- **`GraphCanvas`** — `renderNode` receives a fourth argument, `props: { nodeId, tooltipId,
  onSelect, onPopoverOpen }`. A custom renderer must call `onPopoverOpen(element)` on click when
  it is defined, or `nodePopover` and click-triggered tooltips never open; `tooltipId` is the id
  to put in the node's `aria-describedby`.
- **`GraphNode`** — `popoverOpen`, `popoverPanelId`, `tooltipId`, `onFocus` and `onBlur` props,
  used by GraphCanvas to wire popovers and tooltips to the default node.
- **`GraphCanvas`** — `nodeTooltipTrigger` / `edgeTooltipTrigger` (`'hover' | 'click'`, default
  `'hover'`). `'click'` renders the tooltip content in a `Popover` so it can hold buttons and
  links. Node and edge tooltips are now wired to their targets with `aria-describedby`.
- **`Popover`** — new compound component (`Popover`, `Popover.Trigger`, `Popover.Panel`) for
  interactive, accessible content: controlled (`open` + `onOpenChange`) or uncontrolled,
  `placement`, `offset`, `disableOutsideClick`, `panelId`, and `autoFocus` (move focus to the
  panel's first focusable element on open; default `false`).
- **`GraphCollapseControl`** — the collapse/expand button GraphCanvas shows beside a hovered node
  that has structural children, exported for custom overlays.
- **`Tooltip`** — `id` prop, so a trigger elsewhere in the DOM can reference it with
  `aria-describedby`.
- **`GraphNodeData.weight`** — optional size weight for `layout="galaxy"` (ignored by every other
  layout; unrelated to `GraphEdge.weight`). A node without one weighs the sum of its structural
  children; when no node has a weight, each node weighs its subtree leaf count. Weights are
  resolved over the full tree, so collapsing a subtree never resizes its parent.
- **`GraphNode`** — `bodyRadius` prop: renders the node as a round body of that radius.
- **`galaxyLayout`** — `GalaxyLayoutNode.weight` (orbit order) and `.radius` (true radius for a
  round body, used instead of the box half-diagonal).
- **`ChatComposer`** — `enterBehavior` prop (`'send' | 'newline'`, default `'send'`): controls Enter key behavior in the message textarea. When set to `'send'`, bare Enter submits the message and Shift+Enter inserts a newline (default behavior). When set to `'newline'`, bare Enter inserts a newline and Shift+Enter also inserts a newline — Submit only via the Send button. Enables touch-friendly and mobile-optimized input modes without forking or DOM-patching the component. The shortcut hint text automatically hides desktop-specific wording when `enterBehavior='newline'`.

### Changed

- **`GraphCanvasContextValue.layout`** — the union now includes `'organic'`, `'orthogonal'`,
  `'ux-navigation'` and `'radial-tree'`; an exhaustive `switch` over it needs the new cases.
- **`findClearLabelPosition`** — new `isPolyline` parameter samples the points as a polyline
  (orthogonal routes). Without it, only exactly four points are read as a cubic bezier; five or
  more points are now sampled as a quadratic from the first three, where they were previously
  read as a cubic from the first four.
- **`GraphCanvas`** — `layout="galaxy"` rewritten to follow the original galaxy charts it was
  built to recreate (Risacher's D3 galaxy chart, Galaxies of the Guardian):
  - Without a `renderNode`, nodes are drawn as round bodies whose **area grows with weight**
    (with the square root of weight, so items spanning several orders of magnitude stay
    distinguishable), coloured by `domainColor`, instead of label cards. Labels sit inside bodies
    big enough to hold them, wrapping between words; smaller bodies are named on hover. When no
    node has a `weight`, sizes come from subtree leaf counts with a higher floor. Selection,
    keyboard, popover and collapse behave exactly as before.
  - Each parent's children orbit it **heaviest first** in a full, evenly spaced circle. Each
    satellite sits just far enough out for its whole subtree to clear its parent and stay within
    its own slot, so **no two bodies overlap anywhere**, by construction rather than by a settle
    loop. Only children curl like a galaxy arm instead of running off in a line.
  - Independent trees are separate galaxies packed together compactly; lone nodes are packed as
    their own group; a wide container spreads whole galaxies, never a galaxy's own orbits.
  - Boundary discs are **off by default for galaxy** (`showClusterBoundaries` still turns them
    on; they are now the smallest circle around each system). Structural (orbit) edge labels show
    only when the edge or one of its nodes is hovered or selected. Edges meet round bodies at the
    circle rather than the bounding box.
  - Live simulation eases toward the same construction; a dragged node carries its subtree and a
    held drag settles. Static layout is ~1-30 ms for typical graphs (was ~300 ms for 250 nodes).
  - Options: `startAngle` now defaults to π (first satellite at 9 o'clock; was −π/2).
    `nodeSpread` is now the default gap as a multiple of the median body radius (default 0.6;
    was an orbit-distance multiplier, default 3.2). `nodeMargin` replaces that gap when given (0
    means touching). `settleCycles`, `separateGroups`, `resolvedAspectScale` and
    `resolveAspectRatioScale` are deprecated and have no effect.

### Fixed

- **`GraphCanvas`** — `layout="force-clustered"` no longer smears clusters into each other on
  dense graphs. Each Louvain cluster is now laid out on its own (internal edges only), clusters
  are spaced by their real size, and each cluster is rotated to face the clusters it connects
  to. On the college-football benchmark (115 nodes, 613 edges) node overlaps go from 53 to 0
  and overlapping cluster bubbles from 93% to 2%; layout is also 2-10x faster.

## [0.8.0]

### Added

- **`Tooltip`** — new component (`content`, `children`, `placement`, `delay`, `offset`,
  `disabled`, `open`). Positions relative to its trigger with automatic edge-flip, and supports an
  `open` prop for external/controlled visibility (used by `GraphCanvas`'s node/edge tooltip
  overlays, whose hover state lives on the node or edge rather than on whatever wraps the
  tooltip) — when set, the trigger's own pointer/focus tracking and `delay` are bypassed.
- **`GraphCanvas`** — `nodeTooltip` and `edgeTooltip` render-prop options to show a `Tooltip` over
  a hovered node or edge.
- **`GraphCanvas`** — `onEdgeHover` event, mirroring the existing `onNodeHover`.
- **`GraphCanvas`** — `renderEdge` render-prop (paired with the new exported `EdgeGeometry` type
  and `GraphEdgeShape` component) for fully custom edge rendering, mirroring the existing
  `renderNode`.
- **`useMediaQuery`** — new hook: subscribes to a media query string and returns whether it
  currently matches, updating on change. SSR-safe (returns `false` until mounted).
- **`ShellLayout`** — `mobileBreakpoint` prop (default `768`, matching `Topbar`/`Statusbar`; pass
  `false` to disable): below the breakpoint the sidebar collapses into a slide-over overlay opened
  via a mobile menu toggle instead of the persistent rail.
- **`Drawer`** — `keepMounted` prop: keeps the drawer in the DOM (hidden) while closed instead of
  unmounting it, for consumers that need to preserve its internal state across opens.

### Fixed

- **`Tooltip`** — pointer moving from the trigger onto the tooltip's own content no longer hides
  it immediately; hover now persists across that boundary as intended.

## [0.7.0]

### Added

- **`GraphCanvas`** — `centerOnSelect` prop (default `false`): pans to keep `selectedNodeId`
  centered in the viewport whenever it changes, preserving the current zoom (never re-fits or
  re-zooms). Off by default so existing consumers relying on `selectedNodeId` purely for
  highlighting/inspector wiring see no behavior change. Motivating case: an external selection
  origin — a sidebar, a nav tree — can select a node that's currently off-screen, unlike clicking
  a node directly on the canvas (you had to see it to click it); `centerOnSelect` closes that gap.
  Skipped until the initial mount center/fit has run and while pan/zoom is `locked`, and only acts
  on a genuine change to `selectedNodeId` — it never fights a user's own subsequent pan away from
  the selected node on a re-render. Combining `centerOnSelect` with `fitView` and an already-set
  `selectedNodeId` at mount correctly uses the post-fit zoom rather than a stale pre-fit one; a
  `selectedNodeId` that isn't resolvable yet (e.g. inside a currently-collapsed subtree) is
  retried on a later render instead of being silently given up on.
- **`GraphCanvas`** — `fullscreenContainerRef` prop: pass a ref to an ancestor element and the
  built-in toolbar's Fullscreen button (and `toggleFullscreen`/`isFullscreen` from
  `useGraphCanvas()`) request/track fullscreen on that ancestor instead of GraphCanvas's own root.
  Motivating case: GraphCanvas doesn't accept `children` — it fully owns its internal tree — so a
  consumer composing sibling overlay content next to it (a control strip above it, a
  `DetailDrawer` beside it, the same pattern GraphLayoutsShowcase itself uses) previously lost
  that content the instant Fullscreen was used, since the native Fullscreen API only renders the
  fullscreened element's own DOM subtree. GraphCanvas still measures and lays out against its own
  container's size regardless of which ancestor is actually fullscreened, so nothing else about
  its behavior changes; omitting the prop is identical to previous behavior. Entering/exiting
  fullscreen is bounded and failure-safe: a rejected `requestFullscreen()`/`exitFullscreen()` (no
  permissions-policy grant, a detached or mid-unmount target, ...) is caught and logged via
  `console.warn` instead of surfacing as an unhandled rejection, and the fit applied on entering
  fullscreen no longer stays armed indefinitely waiting for a container resize that may never
  come (a target that's already viewport-sized on entry, say) — it's bounded to a short window
  after entry, so it can't fire later against an unrelated resize instead.

## [0.6.0]

### Added

- **`GraphCanvas`** — opt-in nested bubble-packing layout: `layout="force-clustered"`
  groups nodes into clusters (and clusters of clusters) derived purely from
  edge structure via deterministic Louvain modularity clustering, packs
  them with `d3-hierarchy`, then runs the existing spring simulation within
  each bubble. Trades a larger canvas for a less even, more legible node
  distribution. Renders an additional `.graph-cluster-boundary` circle per
  top-level cluster (see the new `showClusterBoundaries` prop below). New exports: `clusteredForceLayout`,
  `ClusteredLayoutOptions`, `ClusteredLayoutResult`, `louvainCluster`,
  `ClusterEdge`, `ClusterTreeNode`, `LouvainOptions`, `packClusters`,
  `PackedCircle`, `PackOptions`. New dependency: `d3-hierarchy`.
- **`GraphCanvas`** — `onBackgroundClick` prop fires the typical "click empty
  space to deselect" gesture: a press-and-release within a few px of each
  other on genuine canvas background (not a node, edge, or opted-out
  element). A real pan drag never fires it, and it works independently of
  `usePanZoom`'s own drag tracking so it still works while pan/zoom is locked.
- **`DetailDrawer`** — an auto-hiding overlay panel: floats over its nearest
  `position: relative` ancestor (a `GraphCanvas`, for instance) instead of
  reserving dedicated layout space, expanding only once `open` and its
  children are truthy. Translucent/blurred background, no border by default,
  and a left-edge resize handle that highlights in the accent color on hover
  so users can tell it's resizable without a visible seam at rest. New
  exports: `DetailDrawer`, `DetailDrawerProps`.
- **`GraphToolbar`** — a built-in zoom/pan/lock control cluster for
  `GraphCanvas`, shown by default (`showToolbar`, default `true`) in any of
  the 4 corners or 4 edge-centers (`toolbarPosition`, default
  `'bottom-right'`): zoom in, zoom out, zoom to fit, and lock pan/zoom (backed
  by `usePanZoom`'s new `locked` option, which gates wheel/drag/keyboard
  input but not imperative `setZoom`/`setPan`/`zoomToFit` calls). New
  exports: `GraphToolbar`, `GraphToolbarProps`, `GraphToolbarPosition`.
- **`galaxyLayout`** — opt-in `nodeMargin` option, and `GraphCanvas`'s
  existing `nodeMargin` prop (previously `layout="force"` only) now applies
  to `layout="galaxy"` and `layout="force-clustered"` too. Padding is applied
  only during galaxy's settle-cycle separation passes, never its final
  cleanup pass, so the "zero literal overlap" guarantee still holds
  regardless of the margin value. Defaults to `0` (unpadded) for `"galaxy"`
  specifically — unlike `"force"`/`"force-clustered"`, which default to each
  node's own rendered width — since galaxy's radial placement already spaces
  most layouts generously and defaulting padding on would shift every
  existing galaxy layout's node positions for what's a narrow, opt-in-worthy
  edge case (verified on a real 57-node/4-level hierarchy with heavy size
  variance: the tightest sibling pairs went from under 1px apart to 8px+
  with `nodeMargin={12}`, zero overlaps either way).
- **`GraphCanvas`** — `showClusterBoundaries` prop (default `true`) and
  boundary circles now also render under `layout="galaxy"`, not just
  `"force-clustered"` — one per independent root subtree. A root with
  children delegates its group-headship down to each of its own children
  rather than drawing one circle around its entire subtree, so a single deep
  hierarchy (e.g. one root with a dozen direct branches) still reads as
  several legible groups instead of one all-encompassing circle; a childless
  root (an orphan, or a node reachable only via a relational edge) keeps its
  own single-node boundary. Both engines share the same underlying helper,
  newly exported as `boundingCirclesByGroup`.
- **`GraphCanvas`** — non-structural edges (per `isStructuralEdge`) are now
  hidden entirely by default instead of dimmed to a low opacity — line,
  arrow marker, and label all disappear, and the edge isn't clickable while
  hidden. Hovering/selecting a touching node, or `showAllRelations`, still
  reveals them at full opacity, same as before. Removes the internal
  `NON_STRUCTURAL_DIM_OPACITY` constant this replaces.
- **`GraphToolbar`** — a fifth button toggles the canvas container in and out
  of the Fullscreen API. Tracks the platform's own fullscreen state (not
  just its own clicks), so Esc or any other exit path updates the icon too.
  Entering fullscreen also zooms/pans to fit the current nodes once the
  container has actually resized to its new (larger) fullscreen dimensions
  — a previously zoomed-in view no longer stays zoomed into a random corner
  when the canvas suddenly has much more room. Skipped while pan/zoom is
  locked, same as every other automatic viewport change in `GraphCanvas`.
- **`galaxyLayout`** — top-level group boundary circles (the same ones
  `showClusterBoundaries` renders) no longer overlap each other, on by
  default. After the existing per-node settle cycles, a macro separation
  pass treats each group's boundary circle as a single pseudo-node, pushes
  apart any that overlap, then rigidly shifts each group's members by the
  resulting delta — preserving each group's already-correct internal
  arrangement. Computed unconditionally, independent of whether boundaries
  are actually rendered. New `GalaxyLayoutOptions.separateGroups` option
  (default `true`) opts back out. New export: `galaxyGroupHeads` (from
  `utils/graphHierarchy`) — the "a root with children delegates
  group-headship to each of its own children" rule, now shared between this
  pass and `GraphCanvas`'s own boundary rendering so the two always agree on
  what a "group" is.
- **`GraphCanvas`** — opt-in live simulation for `layout="galaxy"`: instead
  of a one-shot computed-then-frozen layout, run a continuous elastic
  simulation. Drag any node ("sun") and its descendants follow in real time,
  spring-pulled toward their algorithmic home position with collision
  detection keeping siblings apart throughout; releasing a node leaves it
  exactly where it was dropped, permanently pinned, same as a static-mode
  drag. A sixth `GraphToolbar` button (galaxy layout only) toggles it —
  purely internal state, no controlling prop. The simulation self-idles
  (stops scheduling animation frames) once movement drops below a small
  threshold for about half a second, and wakes on the next drag. New
  exports: `galaxySimulationStep` (from `utils/galaxyLayout`, the
  single-step primitive `galaxyLayout` itself now loops over),
  `useGalaxySimulation` (new hook, `hooks/useGalaxySimulation`), and a new
  `orbit` icon. `GraphCanvasContextValue` gains `layout` (read-only),
  `liveSimulation`, and `setLiveSimulation`.
  New exports on `GraphCanvasContextValue`: `isFullscreen`,
  `toggleFullscreen`. New icons: `fullscreen`, `fullscreenExit`.
- **`galaxyLayout`** — aspect-ratio-aware placement: a new
  `GalaxyLayoutOptions.aspectRatio` option (container width/height) warps
  every orbital ring from a circle into an ellipse so the layout's overall
  shape leans toward the container's own proportions, instead of always
  producing a footprint that a wide-short or tall-narrow container then has
  to letterbox — the established technique radial tree layouts (e.g.
  Perforce's `IlvTree`, the `d3-radial` library) use for the same problem.
  The correction is computed *relative to the tree's own natural, unwarped
  shape* (measured with a first placement pass) rather than relative to a
  hypothetical circle — a tree with a long single-child chain, in
  particular, is often already far from circular on its own, and correcting
  against the wrong baseline can misjudge the needed warp badly enough to
  move the result in the wrong direction entirely. Both the target ratio and
  the resulting correction factor are clamped to `[1/8, 8]`; the correction
  is then bounded, not by a fixed damping constant, but by a binary search
  over how strong a correction the graph can actually take — `separationPass`'s
  collision floor resists *compression* but not *expansion*, so an
  undamped correction doesn't trade width for height the way it looks like
  it should, it mostly just adds width, and how much depends heavily on the
  graph's own structure (a single fixed damping constant measurably
  under-corrected some real graphs while over-inflating others). The search
  finds the strongest correction whose actual rendered area — measured via
  one real settle step per trial, not just the raw elliptical placement,
  which meaningfully overestimates distortion for graphs with several small
  sibling groups — stays within roughly double the natural (unwarped) area.
  New export `resolveAspectRatioScale` performs this resolution and is what
  `galaxyLayout` calls once per invocation (rather than once per settle
  cycle) and what a live-simulation caller driving `galaxySimulationStep`
  directly should call once per structural/target-ratio change (via its own
  new `resolvedAspectScale` option) rather than paying the search's cost on
  every animation frame. Omitted `aspectRatio` (or exactly `1`) reproduces
  prior circular placement bit-for-bit. `GraphCanvas` feeds its own real
  container aspect ratio in automatically for `layout="galaxy"` (rounded to
  the nearest 5% so sub-pixel resize noise doesn't churn it) and pre-resolves
  it the same way for its own live-simulation loop, and redraws the layout —
  respecting a currently-pinned/dropped node's position exactly — whenever
  that ratio changes meaningfully and pan/zoom isn't locked; live-simulation
  mode eases toward a new shape smoothly via its existing spring mechanism
  instead of snapping. No new `GraphCanvas` prop — the existing lock toggle
  is the complete opt-out. Known limitation: even the strongest correction
  the search allows has a practical ceiling — `separationPass` refuses to
  compress nodes past their own rendered size — so a layout dominated by one
  long chain won't ever fully reach an extreme target ratio; the area-growth
  bound means the *drawn* result deliberately stops short of that ceiling
  too, in exchange for not ballooning the layout's absolute size to get
  there.

### Fixed

- **`GraphCanvas`**: the viewport's visual center didn't survive a container
  resize — most noticeably, toggling Fullscreen would leave pan/zoom at the
  same raw values even though the container had just jumped to a completely
  different size, snapping whatever was centered on screen off to one side.
  A resize (Fullscreen, window resize, a host layout change) now re-anchors
  pan so the same point stays centered.
- **`galaxyLayout`/`boundingCirclesByGroup`**: a group's boundary circle
  (`showClusterBoundaries`) was centered on the plain centroid of its
  members' positions, not on the group's own "sun" node — fine for a
  symmetric subtree, but a deep, lopsided one (a long one-directional chain)
  could drift the centroid well away from the sun itself, drawing the circle
  over empty space and letting members spill past its edge. New
  `boundingCirclesByGroup(..., anchorToHead)` parameter (`GraphCanvas`'s
  galaxy branch passes `true`) centers each circle on the group head's own
  position instead; force-clustered's Louvain clusters, which have no single
  natural anchor, keep the centroid.
- **`GraphCanvas`** live-simulation mode: `showClusterBoundaries`'s rendered
  circles were computed once by the static one-shot layout effect and then
  frozen — while live mode ran, dragging a "sun" moved its own boundary
  circle not at all, even though its descendants correctly followed in real
  time. The live tick now recomputes cluster boundaries too (skipped
  entirely when boundaries aren't shown, to avoid the extra per-frame work).
- **`galaxySimulationStep`**: group separation eroded within the first few
  animation frames of live mode, even with zero user interaction — every
  tick's `homeStrength` nudge pulled each unpinned node straight back toward
  a raw, un-separated home position, since only `galaxyLayout`'s one-shot
  final pass applied `separateGroups` as a single rigid shift on top of
  already-settled positions; nothing kept correcting for it tick after tick.
  `galaxySimulationStep` now group-separates its own per-tick home
  positions too (the group-boundary macro pass only — the individual-node
  safety-net cleanup galaxyLayout's own final pass also runs stays a
  one-shot-only cost), so live mode holds the same non-overlapping bubbles
  its seed layout started with instead of drifting back to full overlap
  within about a second of idling.
- **`galaxySimulationStep`**: dragging a "sun" close enough to another
  group's territory left that OTHER group's real nodes sitting exactly
  where they were, while the dragged group's honestly-reaching boundary
  circle simply grew to enclose them — reading as "I dragged a node into
  another group" even though membership never changed (the fix two commits
  ago kept the *algorithmic target* layout separated, but nothing reacted
  to a group's *actual, currently-dragged* footprint growing into a
  neighbor's actual space). Live ticks now push the other group's real
  positions out of the way instead, the same collision-avoidance reaction
  individual nodes already get — whichever group contains a currently
  pinned/dragged node stays exactly where the user put it; every other
  group yields.
- **`usePanZoom`**: wheel-zoom, drag-to-pan, and keyboard pan/zoom shared a
  single `requestAnimationFrame` ref — if two of those gestures' handlers
  both fired before the frame committed (plausible any time a trackpad
  pinch and a stray pointer event land close together), whichever ran last
  would cancel the others' already-scheduled update before it committed,
  silently dropping that gesture's change for the frame. Each now gets its
  own rAF ref so one input source can no longer clobber another's pending
  update.
- **`GraphCanvas`**: mouse-wheel zoom could occasionally jump to an unrelated
  pan/zoom mid-gesture — `usePanZoom`'s wheel listener calls
  `preventDefault()` to fully own zoom/pan, but that only stops the
  browser's own native handling if JS wins the race for that event; under
  any main-thread load the browser can occasionally act on a wheel event
  first, firing its own native page zoom/scroll for that one event. Adds
  `touch-action: none` to `.graph-canvas`, opting it out of the browser's
  native gesture handling entirely instead of just trying to out-race it —
  the standard fix for a custom-zoom surface (same guidance d3-zoom and
  Mapbox GL give for their own interactive elements).
- **`galaxyLayout`**: root-ring placement sized a root's distance from the
  shared hub off only its own (tiny) radius, with no regard for how far its
  own subtree would go on to spread — a lone orphan and the root of a deep,
  many-node chain started at essentially the same tiny distance. In
  practice this read as a large subtree's own root landing in the shared
  hub's crowded middle, visually disconnected from (and often overlapping)
  its own far-flung descendants, and sitting inside whatever unrelated
  neighboring group happened to also be near that hub — the `GALAXY_DEMO_NODES`
  dataset's "organism" (parent of an entire 9-node biology tree) was the
  case that surfaced it. Root-ring seeding now adds each root's own
  subtree reach (the same recursive orbital-distance math `place()` already
  uses, run once bottom-up first) on top of its existing own-radius term —
  a childless root's placement is unchanged; a root with descendants now
  seeds proportionally farther out, landing on the same radial line as the
  rest of its subtree instead of near the hub.

## [0.5.2]

### Added

- **`GraphCanvas`/`GraphEdge`** — weighted, styled edges: a new `weight`
  prop (0-100) maps to a 1-8px stroke width via a square-root curve so
  low-end differences stay visually distinguishable, plus independent
  `opacity` and `strokeDash` (single value or `[dash, gap]` tuple) controls.
  Arrow markers scale proportionally with stroke width. New export
  `EdgeAnchor` type from `utils/graph`.
- **`Icon`** — six new icons: `image`, `code`, `map`, `sparkles`, `share`,
  `ellipsis`.

### Changed

- **`ShellLayout`** canvas panel is now responsive instead of a fixed
  `min-width: 1100px` — padding steps down at the `1024px` and `640px`
  breakpoints and the canvas reflows instead of forcing horizontal scroll
  on narrower viewports.

### Fixed

- **Graph force layout** (`forceLayout`, used by `GraphCanvas`): nodes could
  settle at force equilibrium with their rendered bounding boxes still
  overlapping, since the simulation treated nodes as dimensionless points.
  Adds a post-process `resolveOverlaps()` pass — capped-displacement
  separation interleaved with spring-only relaxation, then a bounded
  early-exit cleanup — that resolves overlaps without perturbing edge
  crossings. Verified against a real 31-node/33-edge reference layer via the
  project's own layout-quality test loop: node overlaps 7 → 1, zero
  edge-crossing regression (exact parity with the unmodified baseline),
  edge-length-deviation and neighborhood-preservation both improved. The
  first of 8 proposed changes to that loop's regression-gated test to
  actually pass it.
- **Playwright visual regression suite**: `loadSelfHostedFonts()` computed
  the fonts directory via a hardcoded relative `file://` path that broke
  when the package moved to the repo root, silently falling back to a
  system font in every test run and blocked outright by Chromium's
  local-resource policy. Fonts are now loaded through the dev server's
  same-origin `/fonts/` URL instead. `assertFontsLoaded()` previously only
  checked that `@font-face` rules were declared, not that they actually
  loaded — it now checks `document.fonts` status directly. Also fixes
  `calendar.spec.ts`'s "accessibility attributes in month view" test, which
  depended on the real wall-clock date falling inside the fixture's
  hardcoded June 2026 month; the clock is now frozen to that month.
  Linux screenshot baselines regenerated against the corrected renderer.

## [0.5.1]

### Fixed

- **`TraceViewer`** detail panel: long attribute names and values no longer
  overlap. Key and value cells now truncate to a single line with an ellipsis
  and reveal the full text on hover (native `title`); the parent link, service,
  and host values truncate the same way.

## [0.5.0]

### Added

- **`TraceViewer`** — an OpenTelemetry distributed-trace waterfall: span tree,
  service-colored waterfall with a parent→child connector bus, and a fly-out
  detail panel (timing/self-time, identity, attributes, status/exception, trace
  minimap), over a header summary strip. Light + dark canvas, keyboard-navigable
  (ARIA tree), row-virtualized, with brush-to-zoom, hover-sync, and error-jump.
- **Native trace ingestion** — `TraceViewer` accepts `trace` (normalized),
  `otlp` (OTLP/JSON), or `xray` (AWS X-Ray segment document) props.
- **`fromOTLP(payload, opts?)`** — adapter from OTLP/JSON trace data to the
  normalized model (hex/base64 id handling, BigInt nanosecond math, enum
  mapping, attribute flattening, exception events).
- **`fromXRay(segments, opts?)`** — adapter from AWS X-Ray segment documents
  (trace-id reformat, epoch-seconds timing, namespace→kind, fault→error,
  `cause.exceptions`→exception, recursive subsegments).
- Exported trace model + helpers: `Trace`, `TraceSpan`, `TraceMeta`,
  `ServiceInfo`, `SpanStatus`, `SpanKind`, `SpanEvent`, `TraceModel`,
  `TraceModelNode`, `buildTraceModel`, `paletteColor`, `DEFAULT_SERVICE_PALETTE`,
  and the OTLP/X-Ray input types.
