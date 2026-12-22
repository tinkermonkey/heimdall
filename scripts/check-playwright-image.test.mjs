import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findProblems, imageReferences, main, readInputs } from './check-playwright-image.mjs'

const wf = (version, extra = '') => ({
  file: '.github/workflows/ci.yml',
  text: `jobs:\n  a:\n    container:\n      image: mcr.microsoft.com/playwright:v${version}-noble\n${extra}`,
})

describe('imageReferences', () => {
  it('finds each image and its version', () => {
    const text = 'image: mcr.microsoft.com/playwright:v1.63.0-noble\nimage: mcr.microsoft.com/playwright:v1.62.1-jammy\nimage: node:22'
    expect(imageReferences(text)).toEqual([
      { image: 'mcr.microsoft.com/playwright:v1.63.0-noble', version: '1.63.0' },
      { image: 'mcr.microsoft.com/playwright:v1.62.1-jammy', version: '1.62.1' },
    ])
  })
  it('finds a tag with no distro', () => {
    expect(imageReferences('mcr.microsoft.com/playwright:v1.63.0')[0].version).toBe('1.63.0')
  })
  it('finds nothing in a workflow without one', () => {
    expect(imageReferences('runs-on: ubuntu-latest')).toEqual([])
  })
})

describe('findProblems', () => {
  it('passes when the pin, the install and every tag agree', () => {
    expect(findProblems({ installed: '1.63.0', declared: '1.63.0', workflows: [wf('1.63.0')] })).toEqual([])
  })
  it('names both versions and the file when a tag differs', () => {
    const [problem, ...rest] = findProblems({ installed: '1.63.0', declared: '1.63.0', workflows: [wf('1.62.1')] })
    expect(rest).toEqual([])
    expect(problem).toContain('.github/workflows/ci.yml')
    expect(problem).toContain('1.62.1')
    expect(problem).toContain('1.63.0')
  })
  it('reports every workflow that differs', () => {
    const problems = findProblems({ installed: '1.63.0', declared: '1.63.0', workflows: [wf('1.62.1'), { ...wf('1.64.0'), file: '.github/workflows/release.yml' }] })
    expect(problems).toHaveLength(2)
    expect(problems[1]).toContain('release.yml')
  })
  it('fails a range in package.json, naming the installed version', () => {
    const [problem] = findProblems({ installed: '1.63.0', declared: '^1.63.0', workflows: [wf('1.63.0')] })
    expect(problem).toContain('^1.63.0')
    expect(problem).toContain('1.63.0')
  })
  it('fails a pin that is not what is installed', () => {
    const [problem] = findProblems({ installed: '1.63.0', declared: '1.64.0', workflows: [wf('1.64.0')] })
    expect(problem).toContain('1.64.0')
    expect(problem).toContain('1.63.0 is installed')
  })
  it('fails when no workflow uses the image', () => {
    const [problem] = findProblems({ installed: '1.63.0', declared: '1.63.0', workflows: [{ file: 'a.yml', text: 'runs-on: ubuntu-latest' }] })
    expect(problem).toContain('No workflow runs in')
  })
})

describe('main', () => {
  let root
  const write = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), content)
  }
  const project = ({ declared = '1.63.0', installed = '1.63.0', tag = '1.63.0' } = {}) => {
    write('package.json', JSON.stringify({ devDependencies: { '@playwright/test': declared } }))
    write('node_modules/@playwright/test/package.json', JSON.stringify({ version: installed }))
    write('.github/workflows/ci.yml', `image: mcr.microsoft.com/playwright:v${tag}-noble\n`)
    write('.github/workflows/notes.txt', 'mcr.microsoft.com/playwright:v0.0.1')
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-image-'))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('returns 0 and says so when everything matches (and ignores non-yaml files)', () => {
    project()
    expect(main(root)).toBe(0)
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('1.63.0'))
  })
  it('returns 1, naming both versions, on a mismatch', () => {
    project({ tag: '1.62.1' })
    expect(main(root)).toBe(1)
    const output = console.error.mock.calls.map((call) => call[0]).join('\n')
    expect(output).toContain('1.62.1')
    expect(output).toContain('1.63.0')
    expect(output).toContain('Bumping Playwright')
  })
  it('throws a clear error when @playwright/test is not installed', () => {
    project()
    fs.rmSync(path.join(root, 'node_modules'), { recursive: true })
    expect(() => readInputs(root)).toThrow(/not installed/)
  })
})
