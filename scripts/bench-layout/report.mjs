// The benchmark's table (scripts/bench-layout.mjs). Pure: rows in, text out.

export const fmtMs = ms => (!Number.isFinite(ms) ? 'n/a' : ms >= 999.5 ? `${(ms / 1000).toFixed(2)} s` : ms >= 100 ? `${ms.toFixed(0)} ms` : `${ms.toFixed(1)} ms`)

/**
 * One row per measurement. `lowerBound` marks a time that is "at least": the measurement was stopped at a cap
 * (a galaxy drag frame, or a fixture still running at RUN_CAP_MS), so it is over whatever the budget. `early` marks
 * a measurement that stopped after its first run because that run was past 3x the budget (it is treated as over, as the loop does).
 */
export function formatRow(r) {
  const median = `${r.lowerBound ? '>= ' : ''}${fmtMs(r.medianMs)}`
  const runs = r.frames ? `${r.runsMs.length} frames` : `${r.runsMs.length}${r.early ? ' (> 3x budget)' : ''}`
  const budget = `${r.measure.startsWith('pinned') && !r.measure.includes('frame') ? '<= ' : ''}${fmtMs(r.budgetMs)}`
  return [r.engine, r.fixture, String(r.nodes), String(r.edges), r.measure, median, runs, budget, r.over ? 'OVER' : 'ok']
}

const HEAD = ['Engine', 'Fixture', 'Nodes', 'Edges', 'Measure', 'Median', 'Runs', 'Budget', 'Result']

export function formatTable(rows) {
  const lines = [`| ${HEAD.join(' | ')} |`, `|${HEAD.map(() => '---').join('|')}|`]
  for (const r of rows) lines.push(`| ${formatRow(r).join(' | ')} |`)
  return lines.join('\n')
}

/** A fixture that produced no timing (it did not run, or was stopped before its first measurement). */
export const failureNote = f => `${f.engine} ${f.fixture}: ${f.error}`

/** How many measurements are over their budget, and which fixtures. */
export function summarize(rows) {
  const over = rows.filter(r => r.over)
  return { total: rows.length, over: over.length, overFixtures: [...new Set(over.map(r => `${r.engine} ${r.fixture}`))] }
}
