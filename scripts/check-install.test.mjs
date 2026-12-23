import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectedVersions, findProblems, main, readInputs } from './check-install.mjs'

describe('expectedVersions', () => {
  it('takes dependencies and devDependencies at the version the lockfile pins', () => {
    const pkg = { dependencies: { a: '^1.0.0' }, devDependencies: { jsdom: '^27.4.0' }, peerDependencies: { react: '^18' } }
    const lock = { packages: { '': {}, 'node_modules/a': { version: '1.2.3' }, 'node_modules/jsdom': { version: '27.4.0' }, 'node_modules/react': { version: '18.2.0' } } }
    expect(expectedVersions(pkg, lock)).toEqual({ a: '1.2.3', jsdom: '27.4.0' })
  })
  it('skips a package the lockfile has no entry for', () => {
    expect(expectedVersions({ devDependencies: { a: '^1' } }, { packages: {} })).toEqual({})
  })
})

describe('findProblems', () => {
  const expected = { a: '1.0.0', jsdom: '27.4.0' }
  const at = (versions) => (name) => versions[name] ?? null

  it('passes when every package is installed at the pinned version', () => {
    expect(findProblems({ hasNodeModules: true, expected, installed: at({ a: '1.0.0', jsdom: '27.4.0' }) })).toEqual([])
  })
  it('fails when there is no node_modules of its own', () => {
    const problems = findProblems({ hasNodeModules: false, expected, installed: at({}) })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('no node_modules of its own')
  })
  it('names a package that is not installed', () => {
    expect(findProblems({ hasNodeModules: true, expected, installed: at({ a: '1.0.0' }) })).toEqual(['not installed here: jsdom.'])
  })
  it('names a package at another version, with the pinned one', () => {
    const problems = findProblems({ hasNodeModules: true, expected, installed: at({ a: '0.9.0', jsdom: '27.4.0' }) })
    expect(problems).toEqual(['installed at another version than package-lock.json pins: a 0.9.0 (package-lock.json pins 1.0.0).'])
  })
  it('shortens a long list', () => {
    const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, '1.0.0']))
    const [problem] = findProblems({ hasNodeModules: true, expected: many, installed: at({}) })
    expect(problem).toBe('not installed here: p0, p1, p2, p3, p4, p5 and 3 more.')
  })
})

describe('main', () => {
  let root
  let errors
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), JSON.stringify(value))
  }
  const output = () => errors.mock.calls.map((call) => call[0]).join('\n')

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-install-'))
    write('package.json', { devDependencies: { jsdom: '^27.4.0' } })
    write('package-lock.json', { packages: { 'node_modules/jsdom': { version: '27.4.0' } } })
    errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    errors.mockRestore()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('fails with the npm ci message in a checkout with no node_modules', () => {
    expect(main(root)).toBe(1)
    expect(output()).toContain('no node_modules of its own')
    expect(output()).toContain(`Run \`npm ci\` in ${root} first`)
  })
  it('reads only the checkout own node_modules, not one above it', () => {
    expect(readInputs(root).installed('jsdom')).toBeNull()
    write('node_modules/jsdom/package.json', { version: '27.4.0' })
    expect(readInputs(root).installed('jsdom')).toBe('27.4.0')
  })
  it('fails when a devDependency is missing from the checkout own node_modules', () => {
    fs.mkdirSync(path.join(root, 'node_modules'))
    expect(main(root)).toBe(1)
    expect(output()).toContain('not installed here: jsdom')
  })
  it('passes when the install matches the lockfile', () => {
    write('node_modules/jsdom/package.json', { version: '27.4.0' })
    expect(main(root)).toBe(0)
    expect(errors).not.toHaveBeenCalled()
  })
})
