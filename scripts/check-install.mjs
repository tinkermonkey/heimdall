#!/usr/bin/env node
// Fails at once, before Vitest starts, when this checkout's own node_modules is missing or doesn't
// match package-lock.json (#784).
//
// A git worktree (`.claude/worktrees/<name>`) has no node_modules of its own, and Node resolves
// packages by walking up to the main checkout's, which may be an older install without a devDependency
// the tests need (`jsdom`, since #668). `npm run test:unit` then fails with an error about a missing
// module that never says why. This reads only the checkout's own node_modules (it does not walk up):
// for each package in package.json's `dependencies` and `devDependencies` it compares the installed
// version with the one package-lock.json pins, and fails naming what is missing or different and
// saying to run `npm ci` in this directory. It runs as `pretest:unit`, so `npm run test:unit` calls it
// first. CI runs `npm ci` before the tests, so it passes there; this script never installs anything.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LIST_LIMIT = 6

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

/**
 * The problems with an install, as sentences. `expected` is { name: version } from package-lock.json,
 * `installed(name)` the version in this checkout's own node_modules, or null when it holds none.
 */
export function findProblems({ hasNodeModules, expected, installed }) {
  if (!hasNodeModules) return ['this checkout has no node_modules of its own (a worktree resolves packages from the main checkout, which may be older).']
  const missing = []
  const different = []
  for (const [name, version] of Object.entries(expected)) {
    const found = installed(name)
    if (found === null) missing.push(name)
    else if (found !== version) different.push(`${name} ${found} (package-lock.json pins ${version})`)
  }
  const list = (items) => (items.length > LIST_LIMIT ? `${items.slice(0, LIST_LIMIT).join(', ')} and ${items.length - LIST_LIMIT} more` : items.join(', '))
  const problems = []
  if (missing.length > 0) problems.push(`not installed here: ${list(missing)}.`)
  if (different.length > 0) problems.push(`installed at another version than package-lock.json pins: ${list(different)}.`)
  return problems
}

/** The version of each package in package.json's dependencies and devDependencies, as package-lock.json pins it. */
export function expectedVersions(pkg, lock) {
  const expected = {}
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    const version = lock.packages?.[`node_modules/${name}`]?.version
    if (version) expected[name] = version
  }
  return expected
}

export function readInputs(root) {
  const modules = path.join(root, 'node_modules')
  const installed = (name) => {
    const file = path.join(modules, name, 'package.json')
    return fs.existsSync(file) ? readJson(file).version : null
  }
  return {
    hasNodeModules: fs.existsSync(modules),
    expected: expectedVersions(readJson(path.join(root, 'package.json')), readJson(path.join(root, 'package-lock.json'))),
    installed,
  }
}

// The repo root: this file is in scripts/.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function main(root = REPO_ROOT) {
  const problems = findProblems(readInputs(root))
  if (problems.length > 0) {
    const inActions = process.env.GITHUB_ACTIONS === 'true'
    for (const problem of problems) console.error(inActions ? `::error::${problem}` : `error: ${problem}`)
    console.error(`Run \`npm ci\` in ${root} first: the unit tests need this checkout's own install.`)
    return 1
  }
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
