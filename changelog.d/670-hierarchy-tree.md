### Added

- **`HierarchyRow` takes any `kind`, a `tone`, a chevron and a "more" variant, and `HierarchyTree` is a keyboard-operable tree (#670, PR #736).**
  `kind` accepts any string: `taxonomy`, `scheme`, `class` and a new `individual` keep their own look, and any other kind is drawn neutral. `tone` (`amber`, `cyan`, `emerald`, `rose`, `violet`, `neutral`) sets the swatch and kind colour from the status tokens. `expanded` / `onExpandedChange` / `defaultExpanded` draw a chevron that opens and closes the row while a click on the row only selects; the app still renders the children and keeps any lazy loading. `variant="more"` is the dashed "+ N more" action row. `kind` and `domain` are now optional.

  `HierarchyTree` now has `role="tree"`, and its rows are `treeitem`s with `aria-level` (from `depth`), `aria-expanded` and `aria-selected`. Up and Down move between rows, Right opens a row or steps into its first child, Left closes it or goes to its parent, Home and End jump, and Enter and Space select. Focus is a roving tabindex, so the tree is one tab stop. When the row that has focus leaves the tree (Enter on a "+ N more" row swaps it for the loaded rows, or its parent closes) and the tree re-renders for it, which it does when the state is held above it, the tab stop and focus move to the row that took its place (the first loaded row), else the row above it, else the selected row, else the first; focus that was outside the tree is not taken, and the tab stop then goes to the selected row, else the first. Space on a row with no `onSelect` does not scroll the page.

  The chevron is mouse-only (`aria-hidden`, no tab stop). Inside a `HierarchyTree` the Right and Left keys open and close a row; a standalone `HierarchyRow` with `expanded` has no keyboard way to toggle, so the app gives one.

### Changed

- **A `HierarchyRow` inside a `HierarchyTree` is a `treeitem`, not a `button` (#670, PR #736).** It carries `aria-selected` instead of `aria-pressed`, and rows are no longer each a tab stop: Tab reaches the tree once and the arrow keys move within it. A row used outside a tree is unchanged. Add an `aria-label` to the tree.
