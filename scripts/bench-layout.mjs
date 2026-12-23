#!/usr/bin/env node
// Layout benchmark (tinkermonkey/heimdall#787): lays out each layout engine's scaling fixtures cold and pinned,
// prints the median times against the budgets of the layout loop's Stage 3 with an ok / OVER mark, and says
// how many runs each median is of. Run on demand, never in CI: the times depend on the machine.
//
//   npm run bench:layout -- [--engine <name>[,<name>]] [--fixture <part of a name>[,...]] [--runs 3] [--cards default]
//
// Engines: force, force-clustered, organic, orthogonal, galaxy, radial-tree (scripts/bench-layout/suite.mjs says what
// each runs and why). --engine and --fixture narrow the run. --runs is the most timed runs of a measurement: three, the
// median of them, fewer when the first is past 3x its budget. --cards default leaves out orthogonal's narrow and wide
// cold runs. A full run takes several minutes; the fixtures and where they came from are in
// scripts/bench-layout/fixtures/README.md.
//
// The exit code is 0 however many measurements are OVER (read the table); it is 1 only for a bad argument or a fixture that
// did not run. A measurement's first run is the first call in a fresh worker, so it includes JIT warm-up: --runs 1 reads
// higher than the median of three.
//
// The engines are the TypeScript in src/utils, bundled by esbuild into the workers, so it times the code in this checkout.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { FIXTURES, FRAME_BUDGET_MS, FRAME_CAP_MS, RUN_CAP_MS, TIMED_RUNS, budgetFor, selectSuite } from './bench-layout/suite.mjs'
import { startWorker } from './bench-layout/worker.mjs'
import { failureNote, formatTable, summarize } from './bench-layout/report.mjs'

const root = path.resolve(import.meta.dirname, '..')
const USAGE = 'usage: bench-layout.mjs [--engine <name>[,<name>]] [--fixture <part of a name>[,...]] [--runs <n>] [--cards default]'

export function parseArgs(argv) {
  const opt = { engine: [], fixture: [], runs: [String(TIMED_RUNS)], cards: ['all'] }
  const seen = new Set()
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null
    if (!name || !(name in opt)) throw new Error(`unknown argument ${JSON.stringify(argv[i])}`)
    const v = argv[i + 1]
    if (v === undefined || v.startsWith('--')) throw new Error(`--${name} needs a value`)
    if (!seen.has(name)) opt[name] = []
    seen.add(name)
    opt[name].push(...v.split(','))
  }
  const runs = Number(opt.runs[0])
  if (opt.runs.length !== 1 || !Number.isInteger(runs) || runs < 1) throw new Error('--runs takes one whole number, 1 or more')
  if (opt.cards.length !== 1 || !['all', 'default'].includes(opt.cards[0])) throw new Error('--cards is default or all')
  return { engines: opt.engine, fixtures: opt.fixture, runs, cards: opt.cards[0] }
}

// The engines as the benchmark calls them: heimdall's layouts, and #786's pinned-drag helpers for orthogonal.
const BUNDLE_ENTRY = `
export { forceLayout, clusteredForceLayout } from './src/utils/graphLayout'
export { organicLayout } from './src/utils/organicLayout'
export { radialTreeLayout } from './src/utils/radialTreeLayout'
export { buildStructuralForest } from './src/utils/graphHierarchy'
export { galaxyLayout, galaxySimulationStep, galaxyEffectiveWeights, galaxyBodyRadii, GALAXY_UNWEIGHTED_MIN_RADIUS } from './src/utils/galaxyLayout'
export { scenarioFromFixture } from './src/utils/__tests__/helpers/pinnedScenarios'
export { pinAt, pinnedDragOf, node11Drag } from './src/utils/__tests__/helpers/pinnedMeasures'
`

async function bundle() {
  const out = await build({
    stdin: { contents: BUNDLE_ENTRY, resolveDir: root, loader: 'ts' },
    bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error', nodePaths: [path.join(root, 'node_modules')],
  })
  return out.outputFiles[0].text
}

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

/**
 * Runs one job in a worker and resolves { rows, error }. A silence longer than RUN_CAP_MS stops it, and a galaxy drag frame
 * still running at FRAME_CAP_MS does too (a frame that slow is already far past one 60 fps frame; the loop does the same):
 * the stopped measurement is a row of its own, "at least" the time it ran.
 */
export function runJob(job, code, runs, cards, { nodes, edges }) {
  return new Promise(resolve => {
    const rows = []
    const worker = startWorker({ ...job, code, runs, cards, path: FIXTURES[job.fixture] })
    let timer
    let inFrame = false
    let current = { measure: 'cold', budgetMs: job.budgetMs ?? budgetFor(nodes) }
    let startedAt = performance.now()
    const finish = result => {
      clearTimeout(timer)
      worker.terminate()
      resolve({ rows, ...result })
    }
    const arm = (ms, onFire) => {
      clearTimeout(timer)
      startedAt = performance.now()
      timer = setTimeout(onFire, ms)
    }
    const stopped = () => {
      const ms = Math.max(performance.now() - startedAt, inFrame ? FRAME_CAP_MS : RUN_CAP_MS)
      const base = { engine: job.engine, fixture: job.fixture, nodes, edges, runsMs: [ms], lowerBound: true, over: true }
      rows.push(inFrame
        ? { ...base, measure: 'pinned drag frame', medianMs: ms, budgetMs: FRAME_BUDGET_MS }
        : { ...base, ...current, medianMs: ms })
      finish({})
    }
    const rearm = () => arm(RUN_CAP_MS, stopped)
    rearm()
    worker.on('message', msg => {
      if (msg.type === 'row') {
        rows.push(msg.row)
        rearm()
      } else if (msg.type === 'measure-start') {
        current = { measure: msg.measure, budgetMs: msg.budgetMs }
      } else if (msg.type === 'note') {
        process.stderr.write(`\n[bench] ${msg.text}\n[bench] ... `)
      } else if (msg.type === 'frame-start') {
        inFrame = true
        arm(FRAME_CAP_MS, stopped)
      } else if (msg.type === 'frame') {
        inFrame = false
        rearm()
      } else if (msg.type === 'done') finish({})
      else if (msg.type === 'error') finish({ error: msg.error.split('\n')[0] })
    })
    worker.on('error', err => finish({ error: String(err?.message ?? err) }))
    worker.on('exit', code => finish({ error: `worker exited (code ${code}) before reporting` }))
  })
}

async function main() {
  let args
  let suite
  try {
    args = parseArgs(process.argv.slice(2))
    suite = selectSuite({ engines: args.engines, fixtures: args.fixtures })
  } catch (err) {
    console.error(`bench-layout.mjs: ${err.message}\n${USAGE}`)
    process.exit(1)
  }
  const commit = git('rev-parse', '--short', 'HEAD')
  const dirty = git('status', '--porcelain', '--untracked-files=no') !== ''
  const cpus = os.cpus()
  console.log(`layout benchmark — heimdall ${commit || '(no git)'}${dirty ? ' (uncommitted changes)' : ''}`)
  console.log(`${new Date().toISOString()} · node ${process.version} · ${os.platform()} ${os.arch()} · ${cpus[0]?.model ?? 'cpu'} x ${cpus.length} · load ${os.loadavg()[0].toFixed(2)}`)
  console.log(`Medians of up to ${args.runs} runs (one run when the first is past 3x its budget). Budgets: loop Stage 3 (scripts/bench-layout/suite.mjs).\n`)

  const code = await bundle()
  const rows = []
  const failures = []
  for (const job of suite) {
    process.stderr.write(`[bench] ${job.engine} ${job.fixture}... `)
    const raw = JSON.parse(readFileSync(FIXTURES[job.fixture], 'utf8'))
    const result = await runJob(job, code, args.runs, args.cards, { nodes: raw.nodes.length, edges: raw.edges.length })
    rows.push(...result.rows)
    const over = result.rows.filter(r => r.over).length
    if (result.error) failures.push({ engine: job.engine, fixture: job.fixture, error: result.error })
    process.stderr.write(result.error ? `FAILED (${result.error})\n` : `${result.rows.length} measurements${over ? `, ${over} over` : ''}\n`)
  }

  console.log(formatTable(rows))
  const { total, over, overFixtures } = summarize(rows)
  console.log(`\n${total} measurements, ${total - over} within budget, ${over} OVER.`)
  if (overFixtures.length) console.log(`Over budget on: ${overFixtures.join('; ')}.`)
  if (failures.length) {
    console.error(`\nbench-layout.mjs: ${failures.length} fixture(s) did not finish:`)
    for (const f of failures) console.error(`  ${failureNote(f)}`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main()
