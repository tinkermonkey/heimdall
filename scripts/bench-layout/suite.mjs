// What the layout benchmark measures and what it measures against (tinkermonkey/heimdall#787).
//
// The suite, the budgets and the way a pinned drag is set up are the layout loop's Stage 3
// (tinkermonkey/heimdall-layout-loop `main` at 0c5e48c, 2026-12-22): scripts/lib/layout-stages.mjs for
// each engine's fixtures, headless-scaling.mjs for the budgets, headless-scaling-run.mjs for the timing,
// galaxy-scaling.mjs for galaxy. Where this file departs from the loop it says so beside the entry.
// The fixtures are scripts/bench-layout/fixtures/README.md's. Pure data and arithmetic: no layout runs here.
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const here = path.join(root, 'scripts/bench-layout/fixtures')
// #786's trimmed copies of four loop fixtures, shared with the pinned-measure tests (no second copy).
const pinned = path.join(root, 'src/utils/__tests__/fixtures/pinned-measures')

/** The loop's budget: 1 s up to 250 nodes (the drawing is expected at once), 3 s above (GraphCanvas shows "Laying out..." first). */
export const SMALL_GRAPH_NODES = 250
export const SMALL_BUDGET_MS = 1000
export const LARGE_BUDGET_MS = 3000
export const budgetFor = nodeCount => (nodeCount <= SMALL_GRAPH_NODES ? SMALL_BUDGET_MS : LARGE_BUDGET_MS)

/** A pinned re-layout may cost 1.25 x the cold layout measured in the same run, plus 25 ms of timer noise (loop #577). */
export const PINNED_TIME_FACTOR = 1.25
export const PINNED_TIME_FLOOR_MS = 25
export const pinnedBudgetFor = coldMs => Number((PINNED_TIME_FACTOR * coldMs + PINNED_TIME_FLOOR_MS).toFixed(1))

/** Galaxy's live simulation runs one step per animation frame: a drag frame has one 60 fps frame (loop galaxy-scaling.mjs). */
export const FRAME_BUDGET_MS = 1000 / 60
/** A galaxy drag frame still running at this is stopped and reported as a lower bound (the loop's DEFAULT_FRAME_CAP_MS). */
export const FRAME_CAP_MS = 2000
/** Nothing measured may run silently past this (the loop's RUN_CAP_MS): the fixture is stopped and what it had measured stands. */
export const RUN_CAP_MS = 180_000
/** Timed runs per measurement (the loop's TIMED_RUNS). */
export const TIMED_RUNS = 3

/** The orthogonal engine's pinned drags (the loop's PINNED_DRAGS): the 11th node by (140, 60), the hub dropped into the bottom row, a leaf dropped beside its hub. */
export const PINNED_DRAGS = ['node-11', 'hub-drop', 'leaf-drop']
/** Orthogonal sizes its cells from the cards, so it is also laid out at these (the loop's labelled profile is not here: it needs the labels the trimmed fixtures drop). */
export const EXTRA_CARD_PROFILES = ['narrow', 'wide']

const f = (dir, file) => path.join(dir, file)
/** Every fixture by the name the loop gives it (its path under fixtures/, without .json). */
export const FIXTURES = {
  'spec/all': f(pinned, 'spec-all.json'),
  'spec/structural/all': f(pinned, 'spec-structural-all.json'),
  'pathological/star/star': f(pinned, 'star.json'),
  'page-map-scaling/sitemap-500': f(pinned, 'sitemap-500.json'),
  'page-map-scaling/sitemap-150': f(here, 'sitemap-150.json'),
  'large/mixed-random': f(here, 'mixed-random.json'),
  'large/multi-community': f(here, 'multi-community.json'),
  'large/multi-community-capture': f(here, 'multi-community-capture.json'),
  'pathological/dense-cluster': f(here, 'dense-cluster.json'),
  'pathological/long-chain': f(here, 'long-chain.json'),
  'pathological/disconnected': f(here, 'disconnected.json'),
  'pathological/mixed-size-hub': f(here, 'mixed-size-hub.json'),
  'galaxy-scaling/gbif-rodentia': f(here, 'gbif-rodentia.json'),
  'galaxy-scaling/gbif-chiroptera': f(here, 'gbif-chiroptera.json'),
  'galaxy-scaling/long-chain-3000': f(here, 'long-chain-3000.json'),
  'galaxy-scaling/wide-star-2000': f(here, 'wide-star-2000.json'),
  'galaxy-scaling/forest-149': f(here, 'forest-149.json'),
  'galaxy-scaling/forest-400': f(here, 'forest-400.json'),
}

/**
 * Each engine's scaling fixtures, in the loop's order (scripts/lib/layout-stages.mjs `scaling`). A string is a fixture
 * that takes the general budget; galaxy's carry their own (the loop's `budgetMs`: about 3x what e664359 measured on
 * its Mac, at least 50 ms).
 *
 * The loop gates organic, orthogonal and galaxy; it only reports force and force-clustered ("reported, not gated": no
 * scorer), and has no scaling fixtures for radial-tree ("numeric: false": its radius rule was under investigation) nor
 * any for compound. #575 puts force and force-clustered under the general budget on the loop's fixtures, so they are
 * measured against it. #578 times radial-tree on "the loop's chain and GBIF fixtures", so radial-tree runs the three
 * galaxy-scaling trees against the general budget. compound has no fixture here: #576's 300-node graph is not in the loop.
 */
export const ENGINES = {
  force: {
    what: 'forceLayout, 138 x 30 cards on a circle',
    fixtures: ['large/mixed-random', 'large/multi-community', 'large/multi-community-capture', 'pathological/star/star', 'pathological/dense-cluster', 'pathological/long-chain', 'pathological/disconnected'],
  },
  'force-clustered': {
    what: 'clusteredForceLayout, 138 x 30 cards on a circle',
    fixtures: ['large/mixed-random', 'large/multi-community', 'large/multi-community-capture', 'pathological/dense-cluster', 'pathological/disconnected'],
  },
  organic: {
    what: 'organicLayout, 138 x 30 cards on a circle, minimumNodeDistance 24',
    fixtures: ['spec/structural/all', 'spec/all', 'large/multi-community-capture', 'large/mixed-random', 'pathological/long-chain', 'pathological/dense-cluster'],
  },
  orthogonal: {
    what: 'OrthogonalLayout (the page-map subclass for sitemaps), cold at three card sizes and pinned at the default',
    fixtures: ['spec/structural/all', 'spec/all', 'large/multi-community-capture', 'pathological/long-chain', 'pathological/star/star', 'pathological/mixed-size-hub', 'page-map-scaling/sitemap-150', 'page-map-scaling/sitemap-500'],
  },
  galaxy: {
    what: 'galaxyLayout with GraphCanvas\'s round bodies; pinned is a live-simulation drag frame',
    fixtures: [
      { fixture: 'galaxy-scaling/gbif-rodentia', budgetMs: 100 },
      { fixture: 'galaxy-scaling/gbif-chiroptera', budgetMs: 50 },
      { fixture: 'galaxy-scaling/long-chain-3000', budgetMs: 2000 },
      { fixture: 'galaxy-scaling/wide-star-2000', budgetMs: 50 },
      { fixture: 'galaxy-scaling/forest-149', budgetMs: 650 },
      { fixture: 'galaxy-scaling/forest-400', budgetMs: 50 },
    ],
  },
  'radial-tree': {
    what: 'radialTreeLayout, 138 x 30 cards (the structural forest is built outside the timing)',
    fixtures: ['galaxy-scaling/gbif-rodentia', 'galaxy-scaling/gbif-chiroptera', 'galaxy-scaling/long-chain-3000'],
  },
}

/** { fixture, budgetMs? } for an ENGINES entry. */
export const entryOf = e => (typeof e === 'string' ? { fixture: e } : e)

/** The suite after `--engine` and `--fixture` (a fixture filter matches any part of its name). Throws on an unknown engine. */
export function selectSuite({ engines = [], fixtures = [] } = {}) {
  for (const e of engines) if (!(e in ENGINES)) throw new Error(`unknown engine ${JSON.stringify(e)}; one of ${Object.keys(ENGINES).join(', ')}`)
  const out = []
  for (const [engine, def] of Object.entries(ENGINES)) {
    if (engines.length && !engines.includes(engine)) continue
    for (const raw of def.fixtures) {
      const entry = entryOf(raw)
      if (fixtures.length && !fixtures.some(x => entry.fixture.includes(x))) continue
      out.push({ engine, ...entry })
    }
  }
  if (!out.length) throw new Error(`no fixture matches --engine ${engines.join(',') || '(any)'} --fixture ${fixtures.join(',') || '(any)'}`)
  return out
}

/** The lower median of 1..n runs (the loop's: `sorted[floor((n - 1) / 2)]`). */
export function median(values) {
  if (!values.length) return NaN
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)]
}

/**
 * Times `run()` up to `runs` times and returns the median. More runs only matter near the budget: when the first run is
 * past 3x `budgetMs` the verdict cannot change, so it stands alone (the loop's medianRuns). `run` returns its own ms
 * and may return a `result` the caller keeps from the first run.
 */
export function timeRuns(run, budgetMs, runs = TIMED_RUNS) {
  const first = run()
  const runsMs = [first.ms]
  while (runsMs.length < runs && runsMs[0] < 3 * budgetMs) runsMs.push(run().ms)
  return { medianMs: median(runsMs), runsMs, first: first.result, early: runsMs.length < runs }
}

/** A measurement against its budget: over is a median past it. A median that is not a number is over. */
export const isOver = (medianMs, budgetMs) => !(Number.isFinite(medianMs) && medianMs <= budgetMs)
