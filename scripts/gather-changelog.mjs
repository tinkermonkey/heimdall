#!/usr/bin/env node
// Gathers the per-PR changelog fragments in changelog.d/ into CHANGELOG.md (#712).
//
// Why: every PR used to add its entry to CHANGELOG.md, so parallel PRs conflicted on the same
// lines. Now each PR adds changelog.d/<issue>-<slug>.md and never edits CHANGELOG.md; the release
// gathers them.
//
// A fragment holds its entry under Keep a Changelog headings (### Added, ### Changed,
// ### Deprecated, ### Removed, ### Fixed, ### Security). Gathering writes a
// `## [x.y.z] - date` section below `## [Unreleased]`, merges the same heading across fragments
// in that canonical order, keeps each fragment's text as written, orders the entries under a
// heading by issue number (then file name), and deletes the fragments it gathered.
//
// Usage:
//   npm run changelog                  gather for package.json's version, dated today
//   npm run changelog -- 0.27.0        gather for a given version
//   npm run changelog -- --date 2026-12-31
//   npm run changelog -- --dry-run     print the section; write and delete nothing
//   npm run changelog -- --check       validate the fragments only (CI runs this)
//   node scripts/gather-changelog.mjs --expect-none   fail while fragments remain (release.yml)
//   node scripts/gather-changelog.mjs --expect-section 0.27.0
//                                      fail unless CHANGELOG.md has a non-empty `## [0.27.0]` section
//                                      (release.yml, with the tag's version: without one the GitHub
//                                      Release is a stub, #756)
//
// A lead paragraph for the release is written by hand under the new `## [x.y.z]` line after
// gathering (RELEASE.md).

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Headings in the order the gathered section lists them (Keep a Changelog's own order). */
export const HEADINGS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']

const FRAGMENT_NAME = /^(\d+)-[a-z0-9][a-z0-9-]*\.md$/
const NOT_FRAGMENTS = new Set(['README.md'])
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Parses one fragment's text into { heading: body }. Throws, naming `file`, on text outside a
 * heading, an unknown or repeated heading, or an empty one. `### ` lines inside a code fence are
 * text, not headings.
 */
export function parseFragment(text, file) {
  const sections = new Map()
  let current = null
  let lines = []
  let fence = null // the opening fence's character and run length while inside a code block
  const close = () => {
    if (current === null) return
    const body = lines.join('\n').trim()
    if (!body) throw new Error(`${file}: "### ${current}" has no entry under it`)
    sections.set(current, body)
  }
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const fenceMark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fenceMark) {
      const [, run, rest] = fenceMark
      if (fence === null) {
        // A backtick fence's info string cannot hold a backtick (so ```x``` is inline code).
        if (!(run[0] === '`' && rest.includes('`'))) fence = { char: run[0], length: run.length }
      } else if (run[0] === fence.char && run.length >= fence.length && !rest.trim()) {
        fence = null
      }
    }
    const heading = fence === null ? /^###\s+(.*?)\s*$/.exec(line) : null
    if (heading) {
      close()
      current = heading[1]
      if (!HEADINGS.includes(current)) {
        throw new Error(`${file}: unknown heading "### ${current}" (use ${HEADINGS.map((h) => `### ${h}`).join(', ')})`)
      }
      if (sections.has(current)) throw new Error(`${file}: "### ${current}" appears twice`)
      lines = []
    } else if (current === null) {
      if (line.trim()) throw new Error(`${file}: text before the first "### " heading`)
    } else {
      lines.push(line)
    }
  }
  if (fence !== null) throw new Error(`${file}: a code fence is never closed`)
  close()
  if (sections.size === 0) throw new Error(`${file}: no "### " heading with an entry under it`)
  return sections
}

/** Reads the fragments in `dir`, validated and ordered by issue number, then file name. */
export function readFragments(dir) {
  if (!fs.existsSync(dir)) return []
  const fragments = []
  for (const name of fs.readdirSync(dir).sort()) {
    if (NOT_FRAGMENTS.has(name) || name.startsWith('.')) continue
    const match = FRAGMENT_NAME.exec(name)
    if (!match) {
      throw new Error(`${name}: a fragment is named <issue>-<slug>.md (digits, then a lowercase kebab-case slug)`)
    }
    fragments.push({
      name,
      issue: Number(match[1]),
      sections: parseFragment(fs.readFileSync(path.join(dir, name), 'utf8'), name),
    })
  }
  return fragments.sort((a, b) => a.issue - b.issue || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

/** The `## [version] - date` section for `fragments`, ending in a newline. */
export function buildSection(fragments, version, date) {
  const out = [date ? `## [${version}] - ${date}` : `## [${version}]`]
  for (const heading of HEADINGS) {
    const bodies = fragments.filter((f) => f.sections.has(heading)).map((f) => f.sections.get(heading))
    if (bodies.length) out.push(`### ${heading}`, bodies.join('\n\n'))
  }
  return out.join('\n\n') + '\n'
}

/** `changelog` with `section` inserted below an empty `## [Unreleased]`. */
export function insertSection(changelog, section) {
  const match = /^## \[Unreleased\][^\S\n]*\n/m.exec(changelog)
  if (!match) throw new Error('CHANGELOG.md has no "## [Unreleased]" heading to insert below')
  const at = match.index + match[0].length
  const rest = changelog.slice(at)
  const next = /^## \[/m.exec(rest)
  const unreleased = next ? rest.slice(0, next.index) : rest
  if (unreleased.trim()) {
    throw new Error('CHANGELOG.md has text under "## [Unreleased]": move it into a changelog.d fragment first')
  }
  return `${changelog.slice(0, at)}\n${section}\n${rest.replace(/^\n+/, '')}`
}

const versionHeading = (version) =>
  new RegExp(`^## \\[${version.replace(/[.+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'm')

/**
 * The text under `## [version]` up to the next `## [` heading, which is what release.yml takes
 * for the GitHub Release body; null when the changelog has no such heading.
 */
export function sectionBody(changelog, version) {
  const heading = versionHeading(version).exec(changelog)
  if (!heading) return null
  const rest = changelog.slice(heading.index + heading[0].length).replace(/^[^\n]*\n?/, '')
  const next = /^## \[/m.exec(rest)
  return next ? rest.slice(0, next.index) : rest
}

/**
 * What to do when one of release.yml's guards fails. They fire on the tag push, so the tag is
 * already on origin, but they run before the release job: nothing has published, and the tag can
 * still be replaced. `tag` is the pushed tag's name, or a placeholder where the check was not
 * told which tag it is (never package.json's version: before the release job compares the two, it
 * can be the previous release's, whose tag must not be deleted).
 */
const recovery = (tag) =>
  `If the tag is already pushed, nothing has published, so: fix it, commit, delete the tag ` +
  `(\`git tag -d ${tag} && git push origin :refs/tags/${tag}\`), tag the new commit and push the tag.`

/**
 * Throws unless CHANGELOG.md in `root` has a `## [version]` section with something under it.
 * release.yml builds the GitHub Release body from that section and falls back to a stub without it.
 */
export function expectSection({ root, version }) {
  const body = sectionBody(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), version)
  if (body === null) {
    throw new Error(
      `CHANGELOG.md has no "## [${version}]" section, so the GitHub Release for v${version} would be a stub. ` +
        `Either the tag names the wrong version (tag the version CHANGELOG.md has, with package.json at that ` +
        `version), or the section has another heading (correct it by hand). Do not gather again for this: ` +
        `fragments merged since would be released under ${version}. ${recovery(`v${version}`)}`,
    )
  }
  if (!body.trim()) {
    throw new Error(
      `CHANGELOG.md has a "## [${version}]" heading with nothing under it, so the GitHub Release would be empty. ` +
        `Write the section's entries. ${recovery(`v${version}`)}`,
    )
  }
}

/**
 * Gathers the fragments into CHANGELOG.md and deletes them. Returns { section, files }.
 * `dryRun` and `check` write and delete nothing; `check` also skips the CHANGELOG checks.
 */
export function gather({ root, version, date, dryRun = false, check = false }) {
  const dir = path.join(root, 'changelog.d')
  const changelogPath = path.join(root, 'CHANGELOG.md')
  const fragments = readFragments(dir)
  const files = fragments.map((f) => f.name)
  if (check) return { section: '', files }
  if (fragments.length === 0) throw new Error('no fragments in changelog.d/: nothing to gather')
  const changelog = fs.readFileSync(changelogPath, 'utf8')
  if (versionHeading(version).test(changelog)) throw new Error(`CHANGELOG.md already has a section for ${version}`)
  const section = buildSection(fragments, version, date)
  if (!dryRun) {
    fs.writeFileSync(changelogPath, insertSection(changelog, section))
    try {
      for (const name of files) fs.unlinkSync(path.join(dir, name))
    } catch (error) {
      throw new Error(
        `CHANGELOG.md has the new section but a fragment could not be deleted (${error.message}): ` +
          'run `git checkout CHANGELOG.md`, fix the permissions and run it again',
      )
    }
  }
  return { section, files }
}

const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/
const packageVersion = (root) => JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version

/**
 * The command line. `root` is the repository root and `print` writes to stdout; both are only
 * given by the tests. Throws on any failure: the entry point turns that into exit status 1.
 */
export function main(argv, { root = ROOT, print = (text) => process.stdout.write(text) } = {}) {
  const args = { dryRun: false, check: false, expectNone: false, expectSection: undefined, version: undefined, date: undefined }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') args.dryRun = true
    else if (arg === '--check') args.check = true
    else if (arg === '--expect-none') args.expectNone = true
    else if (arg === '--expect-section') {
      args.expectSection = argv[++i]
      if (args.expectSection === undefined) throw new Error('--expect-section needs a version like 0.27.0')
    } else if (arg === '--date') {
      args.date = argv[++i]
      if (args.date === undefined) throw new Error('--date needs a value like 2026-12-31')
    } else if (arg.startsWith('-')) throw new Error(`unknown option ${arg}`)
    else args.version = arg
  }
  if (args.expectNone || args.expectSection !== undefined) {
    if (args.version !== undefined || args.date !== undefined || args.dryRun || args.check) {
      throw new Error('--expect-none and --expect-section take no version, --date, --dry-run or --check')
    }
    if (args.expectNone) {
      const left = readFragments(path.join(root, 'changelog.d')).map((f) => f.name)
      if (left.length) {
        throw new Error(
          `${left.join(', ')} not gathered: run npm run changelog before the release commit. ` +
            `${recovery('vX.Y.Z')} (vX.Y.Z is the tag you pushed.)`,
        )
      }
      print('changelog.d: no fragments left\n')
    }
    if (args.expectSection !== undefined) {
      if (!VERSION.test(args.expectSection)) throw new Error(`"${args.expectSection}" is not a version like 1.2.3`)
      expectSection({ root, version: args.expectSection })
      print(`CHANGELOG.md: has a section for ${args.expectSection}\n`)
    }
    return
  }
  const version = args.version ?? packageVersion(root)
  if (!VERSION.test(version)) throw new Error(`"${version}" is not a version like 1.2.3`)
  const date = args.date ?? new Date().toLocaleDateString('en-CA')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`"${date}" is not a date like 2026-12-31`)

  const { section, files } = gather({ root, version, date, dryRun: args.dryRun, check: args.check })
  if (args.check) print(`changelog.d: ${files.length} fragment(s) valid\n`)
  else if (args.dryRun) print(section)
  else print(`CHANGELOG.md: added ## [${version}] from ${files.length} fragment(s); deleted ${files.join(', ')}\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(`changelog: ${error.message}`)
    process.exit(1)
  }
}
