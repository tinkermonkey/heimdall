### Fixed

- **`ToastProvider` keeps its toasts clear of the device's safe area (#740, PR #741).** The stack sat 12px (24px on wider screens) from the screen's edges without the safe-area insets, so on a notched phone the lowest toast could sit under the home indicator. The bottom, left and right offsets now add `env(safe-area-inset-*)` to the same gap. The insets are 0 unless the page sets `viewport-fit=cover` in its viewport meta tag, so an app without it sees no change; an app that has it needs no other change.
