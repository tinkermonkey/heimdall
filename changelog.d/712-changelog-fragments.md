### Added

- **Changelog entries are per-PR fragments (#712).** A PR adds `changelog.d/<issue>-<slug>.md` instead of editing `CHANGELOG.md`, so parallel PRs no longer conflict on it. `npm run changelog` gathers the fragments into the release's section and deletes them; `npm run check:changelog` validates them in CI. Repo tooling only: nothing in the published package changes.
