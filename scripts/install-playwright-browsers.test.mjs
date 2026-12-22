import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'install-playwright-browsers.mjs')

// Runs the script in a scratch project whose @playwright/test launches the browsers named in
// `failing` with an error, and whose `npx` records its arguments instead of installing anything.
describe('install-playwright-browsers.mjs', () => {
  let dir
  const run = (args, failing = [], failDeps = false) => {
    const fake = `const fail = ${JSON.stringify(failing)}
const type = (name) => ({ launch: async () => { if (fail.includes(name)) throw new Error('browserType.launch: Executable doesn\\'t exist for ' + name); return { close: async () => {} } } })
module.exports = { chromium: type('chromium'), firefox: type('firefox'), webkit: type('webkit') }`
    fs.mkdirSync(path.join(dir, 'node_modules/@playwright/test'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'node_modules/@playwright/test/index.js'), fake)
    fs.mkdirSync(path.join(dir, 'bin'))
    fs.writeFileSync(path.join(dir, 'bin/npx'), `#!/bin/sh\necho "$@" >> "${dir}/npx.log"\n${failDeps ? 'case "$*" in *--with-deps*) exit 1;; esac\n' : ''}`, { mode: 0o755 })
    return spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_ACTIONS: '', PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` },
    })
  }
  const npxCalls = () => (fs.existsSync(path.join(dir, 'npx.log')) ? fs.readFileSync(path.join(dir, 'npx.log'), 'utf8') : '')

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-install-'))
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('--check-only installs nothing and passes when every browser launches', () => {
    const result = run(['--check-only'])
    expect(result.status).toBe(0)
    expect(npxCalls()).toBe('')
    expect(result.stdout).toContain('ok: chromium launches')
    expect(result.stdout).toContain('ok: webkit launches')
  })

  it('--check-only fails naming each browser that cannot launch', () => {
    const result = run(['--check-only'], ['webkit', 'firefox'])
    expect(result.status).toBe(1)
    expect(npxCalls()).toBe('')
    expect(result.stderr).toContain('error: webkit cannot launch')
    expect(result.stderr).toContain('error: firefox cannot launch')
    expect(result.stderr).not.toContain('chromium cannot launch')
    expect(result.stderr).toContain('firefox, webkit cannot launch')
  })

  it('without the flag, falls back to the browsers alone when the install with libraries fails, then checks', () => {
    const result = run([], [], true)
    expect(result.status).toBe(0)
    expect(npxCalls().trim().split('\n')).toEqual(['playwright install --with-deps chromium firefox webkit', 'playwright install chromium firefox webkit'])
    expect(result.stderr).toContain('installing the browsers alone')
  })

  it('without the flag it installs with the libraries first, then checks', () => {
    const result = run([])
    expect(result.status).toBe(0)
    expect(npxCalls().trim()).toBe('playwright install --with-deps chromium firefox webkit')
  })
})
