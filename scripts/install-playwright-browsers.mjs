#!/usr/bin/env node
// Installs the Playwright browsers and fails, naming the browser, when one can't launch.
//
// Used by the setup step of ci.yml, release.yml and update-snapshots.yml and by Dockerfile.agent, so
// they cannot drift apart (tinkermonkey/heimdall#724).
//
// `playwright install --with-deps` also installs the browsers' system libraries with apt, which
// fails on an unreachable or slow Ubuntu mirror (the 900 s timeout is for WebKit's ~140 MB of
// libraries, #717). Installing the browsers alone then works, but a browser whose system libraries
// are missing can't launch (WebKit failed that way in #724's demos; Chromium and Firefox launched)
// and the failure used to surface later as launch errors inside the tests. So after the install,
// whichever way it went, this starts each browser headless and closes it, and exits 1 with the name
// of every browser that didn't start and the reason. On GitHub Actions each line is an error
// annotation (`::error::webkit cannot launch: ...`); elsewhere it starts `error:`.
//
// Run it from the directory whose node_modules holds @playwright/test (the repo root in CI,
// /opt/deps in the agent image): both `npx playwright` and the launch check resolve from there.

import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'

const BROWSERS = ['chromium', 'firefox', 'webkit']
const INSTALL_TIMEOUT_MS = 900_000
const LAUNCH_TIMEOUT_MS = 60_000

const inActions = process.env.GITHUB_ACTIONS === 'true'
const note = (level, message) => console.error(inActions ? `::${level}::${message}` : `${level}: ${message}`)

function install(withDeps) {
  const args = ['playwright', 'install', ...(withDeps ? ['--with-deps'] : []), ...BROWSERS]
  const result = spawnSync('npx', args, { stdio: 'inherit', timeout: INSTALL_TIMEOUT_MS })
  if (result.status === 0) return true
  const why = result.error ? result.error.message : result.signal ? `killed by ${result.signal}` : `exit ${result.status}`
  note('warning', `npx ${args.join(' ')} failed (${why})`)
  return false
}

// The browsers-alone install can itself exit non-zero when libraries are missing (Playwright's host
// validation), so its status is not checked: the launch check below is what decides.
if (!install(true)) {
  console.error('Installing the system libraries failed; installing the browsers alone, then checking each launches.')
  install(false)
}

// Resolve playwright from the working directory, not from this script's own location.
const require = createRequire(path.join(process.cwd(), 'noop.js'))
const playwright = require('@playwright/test')

const failures = []
for (const name of BROWSERS) {
  try {
    const browser = await playwright[name].launch({ headless: true, timeout: LAUNCH_TIMEOUT_MS })
    await browser.close()
    console.log(`ok: ${name} launches`)
  } catch (error) {
    // Playwright's launch errors start with a bare "browserType.launch:" and a box; lead with its sentence.
    const lines = String(error?.message ?? error).split('\n').map((line) => line.trim()).filter(Boolean)
    const headline = lines.map((line) => line.replace(/^browserType\.launch:\s*/, '').replace(/[║╔╗╚╝═]/g, '').trim()).find(Boolean)
    failures.push(name)
    note('error', `${name} cannot launch: ${headline}`)
    console.error(lines.map((line) => `    ${line}`).join('\n'))
  }
}

if (failures.length > 0) {
  note('error', `Playwright setup failed: ${failures.join(', ')} cannot launch. If the system libraries or a browser download failed above, re-run once the mirrors and download hosts answer.`)
  process.exit(1)
}
