import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseArgs } from '../bench-layout.mjs'

describe('parseArgs', () => {
  it('defaults to every engine, three runs and every card profile', () => {
    expect(parseArgs([])).toEqual({ engines: [], fixtures: [], runs: 3, cards: 'all' })
  })
  it('takes comma-separated or repeated values', () => {
    expect(parseArgs(['--engine', 'galaxy,organic', '--fixture', 'a', '--fixture', 'b', '--runs', '1', '--cards', 'default']))
      .toEqual({ engines: ['galaxy', 'organic'], fixtures: ['a', 'b'], runs: 1, cards: 'default' })
  })
  it('refuses an unknown flag, a missing value and a bad count', () => {
    expect(() => parseArgs(['--bogus', '1'])).toThrow(/unknown argument/)
    expect(() => parseArgs(['--engine'])).toThrow(/needs a value/)
    expect(() => parseArgs(['--runs', '0'])).toThrow(/whole number/)
    expect(() => parseArgs(['--cards', 'some'])).toThrow(/default or all/)
  })
})

describe('npm run bench:layout (the script)', () => {
  const script = path.resolve(import.meta.dirname, '../bench-layout.mjs')
  const run = args => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

  it('times one fixture in a worker and prints its row, exiting 0', () => {
    const out = run(['--engine', 'radial-tree', '--fixture', 'gbif-chiroptera', '--runs', '1'])
    expect(out).toMatch(/\| radial-tree \| galaxy-scaling\/gbif-chiroptera \| 2130 \| 2129 \| cold \| .* \| 1 \| 3\.00 s \| ok \|/)
    expect(out).toMatch(/1 measurements, 1 within budget, 0 OVER\./)
  }, 120_000)

  it('exits 1 with the usage on a bad argument', () => {
    expect(() => run(['--bogus', '1'])).toThrow(/usage: bench-layout\.mjs/)
  })
})
