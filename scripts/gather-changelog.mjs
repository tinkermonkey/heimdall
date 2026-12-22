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

/**
 * Parses one fragment's text into { heading: body }. Throws, naming `file`, on text outside a
 * heading, an unknown or repeated heading, or an empty one. `### ` lines inside a code fence are
 * text, not headings.
 */
export function parseFragment(text, file) {
  const sections = new Map()
  let current = null
  let lines = []
  let fence = null
  const close = () => {
    if (current === null) return
    const body = lines.join('\n').trim()
    if (!body) throw new Error(`${file}: "### ${current}" has no entry under it`)
    sections.set(current, body)
  }
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const fenceMark = /^\s*(```+|~~~+)/.exec(line)
    if (fenceMark) {
      if (fence === null) fence = fenceMark[1][0]
      else if (fenceMark[1][0] === fence) fence = null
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
    for (const name of files) fs.unlinkSync(path.join(dir, name))
  }
  return { section, files }
}

function main(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const args = { dryRun: false, check: false, version: undefined, date: undefined }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') args.dryRun = true
    else if (arg === '--check') args.check = true
    else if (arg === '--date') args.date = argv[++i]
    else if (arg.startsWith('-')) throw new Error(`unknown option ${arg}`)
    else args.version = arg
  }
  const version = args.version ?? JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error(`"${version}" is not a version like 1.2.3`)
  const date = args.date ?? new Date().toLocaleDateString('en-CA')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`"${date}" is not a date like 2026-12-31`)

  const { section, files } = gather({ root, version, date, dryRun: args.dryRun, check: args.check })
  if (args.check) console.log(`changelog.d: ${files.length} fragment(s) valid`)
  else if (args.dryRun) process.stdout.write(section)
  else console.log(`CHANGELOG.md: added ## [${version}] from ${files.length} fragment(s); deleted ${files.join(', ')}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(`changelog: ${error.message}`)
    process.exit(1)
  }
}
