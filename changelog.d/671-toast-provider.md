### Added

- **`ToastProvider` and `useToast()` stack an app's toasts (#671, PR #735).** Wrap the app once in `<ToastProvider>`; any component under it calls `const { toast, dismiss } = useToast()`. `toast({ variant, title, subtitle, duration, action })` shows a toast and returns its id; `dismiss(id)` removes it. Toasts stack bottom-right, newest at the bottom, in a `role="region"` named "Notifications", and run the width of the screen at 640px and narrower. A toast lasts 4 s, an `error` stays until dismissed, a toast with an `action` lasts 8 s and pauses on hover or focus (#637), and an explicit `duration` always wins. Each toast is announced politely, and assertively for `error` only. Each one is a `Toast`, so the plain `Toast` keeps working on its own. There is no maximum stack, de-duplication, promise helper or other corner. The stack keeps its offsets above the device's safe area: each adds `env(safe-area-inset-*)`, which is 0 unless the page sets `viewport-fit=cover` (#740, PR #741). `useToast()` throws outside a provider.

### Changed

- **`Toast` stops its slide-in under `prefers-reduced-motion` (#671, PR #735).** No change is needed.
