### Added

- **`Chip` has a pressable form (#617, PR #797).** Give it `onClick` and it renders a `<button type="button">` instead of a `<span>`, with a hover (the fill lifts one neutral step; every variant keeps its hue), a focus ring (`--focus-ring`) on `:focus-visible` and a `disabled` state (faded, no click). New `accent` prop draws an amber border on either element, to mark one chip among several (a best guess). Without `onClick` a chip is the `<span>` it was, with the same classes and look. There is no `as` prop. `ChipProps` now extends `HTMLAttributes<HTMLElement>` and the ref is a `Ref<HTMLElement>` (the span or the button). The button is always `type="button"`; ARIA and other global attributes go on it as on any element. A consumer that already passes `onClick` to a `Chip` gets a button now (see Changed). Documented in the Chip showcase and `agent-skills/heimdall-primitives`.

### Changed

- **A `Chip` given `onClick` renders a `<button>`, not a `<span>` (#617, PR #797).** Such a chip is now focusable, takes hover and focus styles, and can be disabled. A chip that holds its own link or button (as `FilterBar`'s does) must not be given `onClick`: a button cannot hold a button. Remove `onClick` from it, or make the inner control the pressable one. `LineageRail` nodes with `onClick` stay span chips.
