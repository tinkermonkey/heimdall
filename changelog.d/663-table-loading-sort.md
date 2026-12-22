### Added

- **`Table` has a loading state, takes the table's HTML attributes, has `rowProps`, a controllable sort and a select-all that is safe for paged data (#663, PR #730).**
  - `loading` draws skeleton rows in place of the rows (5 by default, `loadingRows` changes it) and sets `aria-busy`. A screen reader is told "Loading" by a visually hidden `role="status"` element rendered after the `<table>` while `loading` is set (outside the table, since `aria-busy` holds back announcements from inside it); nothing more is drawn, though the table's container holds one extra child after the `<table>` while loading. The header stays, select-all is disabled, and `emptyState` is not shown while loading. A skeleton row is as tall as a one-line row, so the table does not jump when the data arrives. Pass `loading={isFetching}` instead of building a skeleton table by hand.
  - `TableProps` extends the `<table>`'s attributes: `data-testid`, `aria-label`, `id`, `style` and the rest go on the `<table>`, so a wrapper element for them is no longer needed.
  - `rowProps(row, index)` returns a `className` (added to the row's own classes), `data-*`, `aria-*` and the like for a row (type `TableRowAttributes`). `onClick`, `onKeyDown`, `tabIndex` and `data-row-key` stay the table's: use `onRowClick`.
  - `sort`, `defaultSort` and `onSortChange(sort: TableSort | null)` make the sort controllable, with `TableSort` (`{ key, direction }`) exported. Pass `sort` to start a list sorted (from the URL, say) and to reset it (`sort={null}`); the table shows it and reports clicks, and still never reorders `data`. Without `sort` the table behaves as before.

### Changed

- **`Table` select-all works on the rows it renders (#663, PR #730).** It adds their keys to `selectedRows`, or removes only theirs, and leaves other selected keys alone, so a paged table keeps the selection from other pages and no longer needs a patch in `onSelectRows`. The header checkbox is checked when every rendered row is selected and indeterminate when only some are; keys of rows that are not in `data` are not counted. Before, select-all replaced the whole selection and compared its length with `data`. A table whose `selectedRows` only ever holds rows of `data` behaves as before.

### Deprecated

- **`Table`'s `onSort` (#663, PR #730).** Use `onSortChange`, which gets `{ key, direction }` or `null` in place of `(key, direction)`. `onSort` still works and is called as before.
