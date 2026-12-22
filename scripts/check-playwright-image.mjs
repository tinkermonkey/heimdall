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
// Run from the repo root: as an early step in each of those jobs (ci.yml's Visual regression,
// update-snapshots.yml, release.yml's test) and in ci.yml's Checks job. To move to a new version,
// see "Bumping Playwright" in RELEASE.md.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const IMAGE = /mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)(?:-([a-z]+))?/g
const EXACT = /^\d+\.\d+\.\d+$/

/** Every Playwright image reference in a workflow's text: [{ image, version }]. */
export function imageReferences(text) {
  return [...text.matchAll(IMAGE)].map((match) => ({ image: match[0], version: match[1] }))
}

/**
 * The problems with a set of workflows against the installed version and the version package.json
 * declares, as sentences naming both versions. `workflows` is [{ file, text }].
 */
export function findProblems({ installed, declared, workflows }) {
  const problems = []
  if (!EXACT.test(declared)) {
    problems.push(`package.json declares @playwright/test "${declared}", a range: pin the exact version (installed ${installed}) so it can't drift from the image tag.`)
  } else if (declared !== installed) {
    problems.push(`package.json pins @playwright/test ${declared}, but ${installed} is installed: run npm install.`)
  }
  let found = 0
  for (const { file, text } of workflows) {
    for (const { image, version } of imageReferences(text)) {
      found += 1
      if (version !== installed) {
        problems.push(`${file} runs in ${image} (Playwright ${version}), but @playwright/test ${installed} is installed: change the image tag, or the pin, so the two match.`)
      }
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
  return { installed, declared: pkg.devDependencies?.['@playwright/test'] ?? pkg.dependencies?.['@playwright/test'] ?? '(none)', workflows }
}

export function main(root = process.cwd()) {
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
