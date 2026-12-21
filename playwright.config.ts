import { defineConfig, devices } from '@playwright/test'

const isCI = !!process.env.CI
const useDocker = !!process.env.PLAYWRIGHT_DOCKER

// The test server gets its own port (not Vite's default 5173) so a local run never reuses another
// app that happens to hold 5173 and screenshots the wrong thing (#456).
//
// Several worktrees build in parallel on one machine, so a fixed port would also let a run in one
// worktree reuse another worktree's server and screenshot its code (#694). Resolution order:
//   1. PLAYWRIGHT_PORT, when set (any environment);
//   2. 5199 in CI, which has one checkout per runner;
//   3. locally, a stable port in 5200-5999 hashed from the checkout path, so each worktree keeps
//      its own port from run to run.
const CI_PORT = 5199
const LOCAL_PORT_BASE = 5200
const LOCAL_PORT_SPAN = 800

function worktreePort(dir: string): number {
  let hash = 2166136261 // FNV-1a
  for (let i = 0; i < dir.length; i++) {
    hash ^= dir.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return LOCAL_PORT_BASE + ((hash >>> 0) % LOCAL_PORT_SPAN)
}

function resolvePort(): number {
  const fromEnv = process.env.PLAYWRIGHT_PORT
  if (fromEnv) {
    const port = Number(fromEnv)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`PLAYWRIGHT_PORT must be an integer between 1 and 65535, got "${fromEnv}"`)
    }
    return port
  }
  return isCI ? CI_PORT : worktreePort(process.cwd())
}

const PORT = resolvePort()
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './tests',
  outputDir: isCI ? '/tmp/test-results' : './test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI ? [['line'], ['html', { outputFolder: '/tmp/playwright-report' }]] : 'html',
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
    },
  },
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  webServer: {
    command: isCI ? `bash scripts/ci-dev-server.sh --port ${PORT} --strictPort` : `npm run dev -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !isCI,
    timeout: 60000,
    stdout: 'pipe',
    stderr: 'pipe',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        deviceScaleFactor: 1,
      },
    },
    // Browsers scroll for focus in their own ways: these specs run in all three.
    { name: 'firefox', testMatch: /shell-focus-chrome\.spec\.ts/, use: { ...devices['Desktop Firefox'], deviceScaleFactor: 1 } },
    { name: 'webkit', testMatch: /shell-focus-chrome\.spec\.ts/, use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 } },
  ],

  // Docker/Container configuration for OS-level rendering consistency (ADR-005)
  // Enable with: PLAYWRIGHT_DOCKER=1 npm test
  // When enabled, runs the dev server in Docker for consistent asset serving; the browser runs on the host
  ...(useDocker && {
    webServer: {
      command: `docker run --rm -p ${PORT}:${PORT} -v $(pwd):/workspace -w /workspace node:18 bash -c "npm install && npm run dev -- --port ${PORT} --strictPort"`,
      url: BASE_URL,
      reuseExistingServer: false,
      timeout: 120000,
      env: { SHELL: '/bin/bash' },
    },
  }),
})
