// Times one engine on one fixture in a worker thread, so a layout that runs for minutes can be stopped from outside
// (scripts/bench-layout.mjs). Rows go back as they are measured, so a stop keeps what was already timed. Not run on its own.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { FRAME_BUDGET_MS, PINNED_DRAGS, EXTRA_CARD_PROFILES, budgetFor, pinnedBudgetFor, median, timeRuns, isOver } from './suite.mjs'

/** Starts a worker for one { engine, fixture, budgetMs? }. `code` is the bundled heimdall code (scripts/bench-layout.mjs). */
export function startWorker(job) {
  return new Worker(new URL(import.meta.url), { workerData: job })
}

// The loop's cards: every node 138 x 30, on a circle of radius 120 for the engines that take a starting position.
const CARD = { width: 138, height: 30 }
const circle = ids => ids.map((id, i) => ({ id, x: Math.cos((2 * Math.PI * i) / ids.length) * 120, y: Math.sin((2 * Math.PI * i) / ids.length) * 120, ...CARD }))
const timed = fn => {
  const t0 = performance.now()
  const result = fn()
  return { ms: performance.now() - t0, result }
}

async function measure({ code, engine, fixture, path, budgetMs: ownBudget, runs, cards }, post) {
  const L = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const ids = raw.nodes
  const n = ids.length
  const budgetMs = ownBudget ?? budgetFor(n)
  const row = (measure, t, budget, extra = {}) => post({ engine, fixture, nodes: n, edges: raw.edges.length, measure, medianMs: t.medianMs, runsMs: t.runsMs, early: Boolean(t.early), budgetMs: budget, over: isOver(t.medianMs, budget), ...extra })
  // Says which measurement is running, so a stop (scripts/bench-layout.mjs) names it and its budget.
  const begin = (measure, budget) => post({ type: 'measure-start', measure, budgetMs: budget })
  const plain = () => raw.edges.map(([source, target]) => ({ source, target }))

  if (engine === 'force' || engine === 'force-clustered') {
    const layout = engine === 'force' ? L.forceLayout : L.clusteredForceLayout
    begin('cold', budgetMs)
    row('cold', timeRuns(() => timed(() => layout(circle(ids), plain())), budgetMs, runs), budgetMs)
  } else if (engine === 'organic') {
    begin('cold', budgetMs)
    row('cold', timeRuns(() => timed(() => L.organicLayout(circle(ids), plain(), { minimumNodeDistance: 24 })), budgetMs, runs), budgetMs)
  } else if (engine === 'radial-tree') {
    const edges = raw.edges.map(([source, target]) => ({ source, target, structural: true }))
    const forest = L.buildStructuralForest(ids, edges)
    const nodes = ids.map(id => ({ id, x: 0, y: 0, ...CARD }))
    const dims = new Map(ids.map(id => [id, CARD]))
    begin('cold', budgetMs)
    row('cold', timeRuns(() => timed(() => L.radialTreeLayout(nodes, dims, forest)), budgetMs, runs), budgetMs)
  } else if (engine === 'orthogonal') {
    const scenario = profile => L.scenarioFromFixture(fixture, raw, profile)
    const s = scenario('default')
    begin('cold', budgetMs)
    const cold = timeRuns(() => timed(() => s.layout(s.nodes, s.edges)), budgetMs, runs)
    row('cold', cold, budgetMs)
    // Every node pinned at the first cold run's output with one dragged: what GraphCanvas lays out after the first draw.
    // The budget reads the cold median measured here, so a slow machine moves both.
    const pinnedBudget = pinnedBudgetFor(cold.medianMs)
    for (const kind of PINNED_DRAGS) {
      const drag = kind === 'node-11' ? L.node11Drag(s.ids, cold.first) : L.pinnedDragOf(s.ids, s.edges, kind, cold.first)
      if (!drag) {
        post({ type: 'note', text: `${fixture}: no ${kind} drag (no node fits it), not measured` })
        continue
      }
      const fed = L.pinAt(s.nodes, cold.first.positions, drag)
      begin(`pinned ${kind}`, pinnedBudget)
      row(`pinned ${kind}`, timeRuns(() => timed(() => s.layout(fed, s.edges)), budgetMs, runs), pinnedBudget, { pinnedOf: cold.medianMs })
    }
    for (const profile of cards === 'default' ? [] : EXTRA_CARD_PROFILES) {
      const p = scenario(profile)
      begin(`cold @${profile}`, budgetMs)
      row(`cold @${profile}`, timeRuns(() => timed(() => p.layout(p.nodes, p.edges)), budgetMs, runs), budgetMs)
    }
  } else if (engine === 'galaxy') {
    await galaxy(L, raw, budgetMs, runs, row, post)
  } else throw new Error(`no benchmark for ${engine}`)
}

// galaxy, as GraphCanvas builds it and the loop's galaxy-scaling.mjs measures it: round bodies sized by weight, every
// edge structural, one layout per fresh edges array (galaxyLayout caches on the array's identity, so a repeat call with the
// same one times a cache hit), then the live simulation: the heaviest satellite dragged 150 px in 3 frames.
async function galaxy(L, raw, budgetMs, runs, row, post) {
  const ids = raw.nodes
  const edges = raw.edges.map(([source, target]) => ({ source, target, structural: true }))
  const forest = L.buildStructuralForest(ids, edges)
  const weights = raw.weights ?? {}
  const weightOf = L.galaxyEffectiveWeights(ids, forest.childrenOf, id => weights[id])
  const hasWeights = ids.some(id => Number.isFinite(weights[id]) && weights[id] >= 0)
  const radii = L.galaxyBodyRadii(weightOf, hasWeights ? {} : { minRadius: L.GALAXY_UNWEIGHTED_MIN_RADIUS })
  const nodes = ids.map(id => ({ id, width: 2 * radii.get(id), height: 2 * radii.get(id), radius: radii.get(id), weight: weightOf.get(id) }))
  const opts = { aspectRatio: 1280 / 800 }
  let warm
  let placed
  post({ type: 'measure-start', measure: 'cold', budgetMs })
  const cold = timeRuns(() => {
    warm = edges.map(e => ({ ...e }))
    const t = timed(() => L.galaxyLayout(nodes, warm, opts))
    placed ??= t.result
    return t
  }, budgetMs, runs)
  row('cold', cold, budgetMs)
  const roots = new Set(forest.roots)
  const target = ids.filter(id => !roots.has(id) && placed.has(id)).sort((a, b) => weightOf.get(b) - weightOf.get(a))[0]
  if (!target) return
  const start = placed.get(target)
  let pos = new Map(placed)
  const frames = []
  for (let frame = 1; frame <= 3; frame++) {
    const dragged = nodes.map(nd => (nd.id === target ? { ...nd, x: start.x + 50 * frame, y: start.y, pinned: true } : nd))
    post({ type: 'frame-start', frame })
    const t = timed(() => L.galaxySimulationStep(dragged, warm, pos, opts))
    pos = t.result
    frames.push(t.ms)
    post({ type: 'frame', frame })
  }
  row('pinned drag frame', { medianMs: median(frames), runsMs: frames }, FRAME_BUDGET_MS, { frameOf: target, frames: true })
}

if (!isMainThread && workerData?.engine) {
  const post = msg => parentPort.postMessage(msg)
  try {
    await measure(workerData, msg => post(msg.type ? msg : { type: 'row', row: msg }))
    post({ type: 'done' })
  } catch (err) {
    post({ type: 'error', error: String(err?.stack ?? err) })
  }
}
