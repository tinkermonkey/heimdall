# Changelog fragments

A PR never edits `CHANGELOG.md`: parallel PRs would conflict on it. Each PR that changes
what the package does adds one file here instead, and `npm run changelog` gathers them at
release (see [RELEASE.md](../RELEASE.md)). This file is not a fragment.

## Format

Name the file `<issue>-<slug>.md`: the issue number, then a lowercase kebab-case slug
(`712-changelog-fragments.md`). Inside, put the entry under Keep a Changelog headings,
`### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed` or `### Security`, as
many as the PR needs and each at most once. Text outside a heading is an error. A PR with no issue of its own
uses the number of the issue that tracks its milestone work: open one first, as every PR has one.
A code fence in an entry is closed as in CommonMark (a bare run of the same character, at least as long).

```md
### Added

- **`Widget` takes `size` (#123, PR #456).** What was added, what it takes, and what a
  consumer needs to do.

### Fixed

- **`Widget` no longer jumps on focus (#124).** What was wrong, and what is true now.
```

Write each entry as the existing ones in `CHANGELOG.md` are written: a bold lead with the
issue and PR numbers, then what changed for someone using the package and what they must do.
Several bullets under one heading are fine; a bullet may run to several paragraphs.

## What gathering does

`npm run changelog` writes a `## [x.y.z] - date` section below `## [Unreleased]`: the same
heading from every fragment merged under one heading, headings in the order above, each
fragment's text exactly as written, entries under a heading ordered by issue number. It then
deletes the fragments. A release's lead paragraph is written by hand afterwards.
`npm run changelog -- --dry-run` prints the section without writing; `npm run check:changelog`
validates the fragments and runs in CI.

Nothing here is published: the package's `files` list holds only `dist`, `agent-skills` and `CHANGELOG.md`.
