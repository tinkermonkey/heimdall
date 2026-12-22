# Release process

`@tinkermonkey/heimdall-ui` publishes to npm via a tag-triggered GitHub Actions
workflow (`.github/workflows/release.yml`).

## Cutting a release

1. Make sure `main` is green and up to date locally.
2. Bump the version in `package.json` (`npm version patch|minor|major
   --no-git-tag-version`, or edit by hand). Follow [semver](https://semver.org/).
3. Gather the changelog: `npm run changelog` (or `npm run changelog -- x.y.z`
   for a version other than `package.json`'s). Each PR adds its entry as a
   fragment, `changelog.d/<issue>-<slug>.md` (format in
   [`changelog.d/README.md`](changelog.d/README.md)), and never edits
   `CHANGELOG.md`, so parallel PRs do not conflict on it. The script writes a
   `## [x.y.z] - date` section below `## [Unreleased]` (the same headings from
   every fragment merged, in Keep a Changelog order, entries by issue number)
   and deletes the fragments. `--dry-run` prints the section without writing
   anything. Then write the release's lead paragraph by hand, if it has one
   (what the release is about, the behaviour changes to check before
   upgrading), directly under the new `## [x.y.z]` line, and read the section
   through: it becomes the GitHub Release body verbatim.
4. Commit: `git commit -am "Release vX.Y.Z"` (this commit holds the gathered
   `CHANGELOG.md` and the deleted fragments).
5. Tag and push:
   ```bash
   git tag vX.Y.Z
   git push origin main --tags
   ```
6. The `Release` workflow runs automatically on the tag push:
   - `test` — `npm ci`, two checks on the changelog (`changelog.d/` holds no
     fragment, and `CHANGELOG.md` has a `## [x.y.z]` section with entries for
     the tag's version: a forgotten `npm run changelog`, or a tag for a version
     that was never gathered, fails the release before anything is published,
     instead of publishing with a stub GitHub Release), `check:skills`,
     `build` + `check:package`, checks the
     Playwright image tag matches `@playwright/test` and that Chromium, Firefox
     and WebKit launch (the job runs in the Playwright image, so none is
     installed; see Operational notes), then `npm test`
     (visual regression against the committed linux baselines).
   - `release` (needs `test`) — verifies the tag matches `package.json`'s
     version, `npm ci`, builds, upgrades to the latest npm CLI, runs
     `npm publish --provenance --access public`, then creates a GitHub
     Release with notes pulled from the matching `CHANGELOG.md` section.
7. Watch it in the Actions tab or `gh run watch`. If the tag's version
   doesn't match `package.json`, the release job fails before publishing. A
   successful publish logs `+ @tinkermonkey/heimdall-ui@x.y.z`.

If one of the changelog checks fails, the tag is already on origin, but the
`release` job needs `test`, so nothing has published and the tag can be
replaced. Fix the cause (fragments left: `npm run changelog`; no section for
the tag's version: tag the version `CHANGELOG.md` has, or correct its heading by
hand, since gathering again would release whatever merged since under that
version), commit it to `main`, then delete the tag locally and on origin and
tag the new commit:

```bash
git tag -d vX.Y.Z
git push origin :refs/tags/vX.Y.Z
git tag vX.Y.Z
git push origin main --tags
```

The same recovery applies to any failure in the `test` job that a commit fixes
(see the baseline drift note below). It does not apply once `npm publish` has
run: a published version is never replaced, so release the next one.

If the `test` job fails on `-linux.png` screenshot mismatches rather than a
real regression, that's baseline drift between your local machine and the
Playwright image the job runs in — see [Playwright snapshot baselines are per-OS in
CLAUDE.md](CLAUDE.md#playwright-snapshot-baselines-are-per-os) for how to
regenerate them correctly using the `Update Visual Snapshots` workflow, then
commit the fix and retag (delete + recreate the tag, or bump to the next
version and re-tag).

## npm auth

Publishing runs through npm [Trusted Publishing](https://docs.npmjs.com/trusted-publishers)
(OIDC). No npm token is stored in the repo. The Trusted Publisher on
npmjs.com is keyed to org `tinkermonkey`, repo `heimdall`, workflow
`release.yml`; the `release` job requests `permissions: id-token: write`, and
the npm CLI exchanges the GitHub Actions OIDC token for a short-lived publish
token. `--provenance` attaches a signed provenance attestation to every
published version.

Trusted Publishing needs npm CLI 11.5.1 or later, so the job runs
`npm install -g npm@latest` before publishing. 2FA stays enabled on the npm
account; it does not apply to OIDC publishes.

Renaming `release.yml`, moving the repo, or publishing from a different
workflow breaks the match, and npm rejects the publish. Update the Trusted
Publisher settings at `npmjs.com/package/@tinkermonkey/heimdall-ui/access`
first.

## Operational notes

- **Registry lag.** `npm view @tinkermonkey/heimdall-ui version` can trail
  the workflow's `+ @tinkermonkey/heimdall-ui@x.y.z` log line by a couple of
  minutes. The log line is authoritative; wait before treating an old
  `npm view` result as a failed publish.
- **Run stuck "queued".** A CI run can sit "queued" with no jobs, and both
  cancel and rerun are refused. Close and reopen the PR, or push an empty
  commit (`git commit --allow-empty -m "ci: retrigger"`), to start a fresh
  run.
- **Playwright browsers and their system libraries.** Every job that launches
  browsers (`ci.yml`'s Visual regression, `update-snapshots.yml` and
  `release.yml`'s `test`) runs in Playwright's official container image,
  `mcr.microsoft.com/playwright:v<version>-noble`, so nothing is installed or
  downloaded at test time (#769). Before that, `playwright install --with-deps`
  apt-installed about 140 MB of WebKit libraries from the Ubuntu mirror on
  every shard, and a slow mirror (60 KB/s on 2026-12-22) outlasted its 900 s
  timeout (#364, #717). Each of those jobs starts with two checks:
  `scripts/check-playwright-image.mjs` fails naming both versions when an image
  tag in `.github/workflows/` and the installed `@playwright/test` differ (or
  `package.json` holds a range instead of an exact pin), and
  `node scripts/install-playwright-browsers.mjs --check-only` launches each
  browser headless and fails naming any that can't (#724). On Actions each is an
  error annotation, `webkit cannot launch: ...`; run elsewhere, the line starts
  `error:`. `ci.yml`'s `Checks` job runs the version check too (`npm run
  check:playwright-image`). `Dockerfile.agent` is not the official image: it
  still runs `install-playwright-browsers.mjs` without the flag, which installs
  with the libraries, falls back to the browsers alone if apt fails, then runs
  the same launch check. The jobs set `HOME=/root` (Actions points it at
  `/github/home`, which Firefox can't use) and `--ipc=host` (Chromium's shared
  memory).
- **Bumping Playwright.** The pin and the image tags move together, in one
  commit:
  1. `npm install --save-exact --save-dev @playwright/test@<version>` (exact: no
     `^`), which updates `package.json` and `package-lock.json`.
  2. Replace the tag `v<old>-noble` with `v<version>-noble` in every
     `mcr.microsoft.com/playwright:` reference under `.github/workflows/`
     (`grep -rn mcr.microsoft.com/playwright .github/workflows`). Check the tag
     exists first: `docker manifest inspect mcr.microsoft.com/playwright:v<version>-noble`.
  3. `npm run check:playwright-image` passes locally.
  4. A new image can move fonts and libraries, so the new version's `-linux.png`
     baselines may too: run the `Update Visual Snapshots` workflow on the branch
     (it runs in the same image) and commit what it changes, as in
     [CLAUDE.md](CLAUDE.md#playwright-snapshot-baselines-are-per-os).
  The image is `-noble` (Ubuntu 24.04), the same release as the `ubuntu-latest` runner it runs on.

## History

- **v0.5.1** was published by hand from a logged-in local session, because a
  Trusted Publisher can't be attached to a package that doesn't exist on the
  registry yet (`npm login`, `npm run build`, `npm publish --access public`,
  no `--provenance`: provenance needs a CI/OIDC context).
- **v0.5.2** was the first workflow publish. The `NPM_TOKEN` secret it used
  failed with `EOTP` (npm retired 2FA-bypass automation tokens), so
  `release.yml` moved to Trusted Publishing. The secret has since been
  deleted.
- Every release from v0.5.2 on has published through `release.yml`.
