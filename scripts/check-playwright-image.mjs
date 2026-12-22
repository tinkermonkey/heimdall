#!/usr/bin/env node
// Checks that the Playwright container image the workflows run in matches the installed @playwright/test.
//
// Every job that launches a browser runs in `mcr.microsoft.com/playwright:v<version>-<distro>`, whose
// Chromium, Firefox and WebKit builds and system libraries are the ones that exact @playwright/test
// version drives (#769). A different version finds no browser at the path it expects. The image tag
// is written in each workflow, so this reads them all, and fails naming both versions when any tag
// differs from the installed @playwright/test, or when package.json doesn't pin that version exactly
// (a `^` range would let `npm install` move the library away from the tag).
//
// It also fails on a floating tag (`:noble`, `:latest`), which would move without anyone changing the
// pin, and on a workflow that runs the Playwright suite or the launch check but names no Playwright
// image at all (a job that lost its `container:`). It reads the workflow text with comments dropped,
// so it can't see which job a reference belongs to; a workflow with several jobs that launch browsers
// needs each one's `container:` read by whoever edits it.
//
// Run from anywhere: as an early step in each of those jobs (ci.yml's Visual regression,
// update-snapshots.yml, release.yml's test) and in ci.yml's Checks job. To move to a new version,
// see "Bumping Playwright" in RELEASE.md.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const IMAGE = /mcr\.microsoft\.com\/playwright(?::([^\s'"]+))?/g
const PINNED_TAG = /^v(\d+\.\d+\.\d+)(?:-[a-z]+)?$/
const EXACT = /^\d+\.\d+\.\d+$/
// What makes a workflow a browser workflow: it runs the suite or the launch check.
const RUNS_BROWSERS = /playwright test|npm test\b|install-playwright-browsers\.mjs/

/** The text of a workflow without its comment lines and trailing comments. */
export function withoutComments(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n')
}

/** Every Playwright image reference in a workflow's text: [{ image, tag, version }] (version is null for a floating tag). */
export function imageReferences(text) {
  return [...text.matchAll(IMAGE)].map((match) => {
    const tag = match[1] ?? ''
    const pinned = PINNED_TAG.exec(tag)
    return { image: match[0], tag, version: pinned ? pinned[1] : null }
  })
}

/**
 * The problems with a set of workflows against the installed version and the version package.json
 * declares, as sentences naming both versions. `workflows` is [{ file, text }].
 */
export function findProblems({ installed, declared, workflows }) {
  const problems = []
  if (declared === undefined) {
    problems.push(`package.json does not list @playwright/test (installed ${installed}): pin it exactly so it can't drift from the image tag.`)
  } else if (!EXACT.test(declared)) {
    problems.push(`package.json declares @playwright/test "${declared}", a range: pin the exact version (installed ${installed}) so it can't drift from the image tag.`)
  } else if (declared !== installed) {
    problems.push(`package.json pins @playwright/test ${declared}, but ${installed} is installed: run npm install.`)
  }
  let found = 0
  for (const { file, text } of workflows) {
    const code = withoutComments(text)
    const references = imageReferences(code)
    found += references.length
    for (const { image, version } of references) {
      if (version === null) {
        problems.push(`${file} runs in ${image}, which is not an exact version tag (v<major.minor.patch>-<distro>): use mcr.microsoft.com/playwright:v${installed}-noble.`)
      } else if (version !== installed) {
        problems.push(`${file} runs in ${image} (Playwright ${version}), but @playwright/test ${installed} is installed: change the image tag, or the pin, so the two match.`)
      }
    }
    if (references.length === 0 && RUNS_BROWSERS.test(code)) {
      problems.push(`${file} runs Playwright browsers but names no mcr.microsoft.com/playwright image: its browser job must run in v${installed}-noble (#769).`)
    }
  }
  if (found === 0) problems.push('No workflow runs in a mcr.microsoft.com/playwright image: the browser jobs must (#769).')
  return problems
}

export function readInputs(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const installedPath = path.join(root, 'node_modules', '@playwright', 'test', 'package.json')
  if (!fs.existsSync(installedPath)) throw new Error('@playwright/test is not installed: run npm ci first.')
  const installed = JSON.parse(fs.readFileSync(installedPath, 'utf8')).version
  const dir = path.join(root, '.github', 'workflows')
  const workflows = fs
    .readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => ({ file: `.github/workflows/${name}`, text: fs.readFileSync(path.join(dir, name), 'utf8') }))
  return { installed, declared: pkg.devDependencies?.['@playwright/test'] ?? pkg.dependencies?.['@playwright/test'], workflows }
}

// The repo root: this file is in scripts/.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function main(root = REPO_ROOT) {
  const inputs = readInputs(root)
  const problems = findProblems(inputs)
  const inActions = process.env.GITHUB_ACTIONS === 'true'
  if (problems.length > 0) {
    for (const problem of problems) console.error(inActions ? `::error::${problem}` : `error: ${problem}`)
    console.error('To move to a new Playwright version, change the pin and every image tag together (RELEASE.md, "Bumping Playwright").')
    return 1
  }
  console.log(`ok: @playwright/test ${inputs.installed} is pinned and every workflow image is v${inputs.installed}`)
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`error: ${error.message}`)
    process.exit(1)
  }
}
