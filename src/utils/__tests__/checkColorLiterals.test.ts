// @vitest-environment node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// Runs scripts/check-color-literals.mjs (`npm run check:colors`) on a scratch directory that stands
// in for src/, so the font-family rule (#427) is tested the way CI uses it.
const SCRIPT = path.resolve(__dirname, '../../../scripts/check-color-literals.mjs')
const roots: string[] = []

function check(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-colors-'))
  roots.push(root)
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(root, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, body)
  }
  const r = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' })
  return { ok: r.status === 0, out: r.stdout }
}

afterAll(() => roots.forEach((r) => fs.rmSync(r, { recursive: true, force: true })))

describe('check:colors font-family rule', () => {
  it.each([
    ['an SVG attribute naming a font', { 'A.tsx': `export const A = () => <text fontFamily="JetBrains Mono, monospace" />` }],
    ['an SVG attribute with a generic family', { 'A.tsx': `export const A = () => <text fontFamily="monospace" />` }],
    ['a style object', { 'A.tsx': `export const s = { fontFamily: 'Inter, sans-serif' }` }],
    ['a braced template literal', { 'A.tsx': 'export const A = () => <text fontFamily={`Inter`} />' }],
    ['a CSS declaration', { 'A.css': `.a { font-family: 'Inter', sans-serif; }` }],
    ['a CSS declaration that is !important', { 'A.css': `.a { font-family: monospace !important }` }],
    ['a token fallback that names a font', { 'A.css': `.a { font-family: var(--font-mono, 'JetBrains Mono'); }` }],
    ['a font token followed by more families', { 'A.css': `.a { font-family: var(--font-mono), monospace; }` }],
  ])('fails on %s', (_name, files) => {
    const r = check(files)
    expect(r.ok).toBe(false)
    expect(r.out).toMatch(/font-family literal/)
  })

  it.each([
    ['var(--font-mono) in an SVG attribute', { 'A.tsx': `export const A = () => <text fontFamily="var(--font-mono)" />` }],
    ['var(--font-sans) in a style object', { 'A.tsx': `export const s = { fontFamily: 'var(--font-sans)' }` }],
    ['inherit in an SVG attribute', { 'A.tsx': `export const A = () => <text fontFamily="inherit" />` }],
    ['an expression it cannot judge', { 'A.tsx': `export const A = ({ f }) => <text fontFamily={f} />` }],
    ['var(--font-mono) and inherit in CSS', { 'A.css': `.a { font-family: var(--font-mono); } .b { font-family: inherit }` }],
    ['a token with a generic fallback', { 'A.css': `.a { font-family: var(--font-mono, monospace); }` }],
    ['a comment that mentions a font', { 'A.tsx': `// JetBrains Mono advance width\n/* font-family: Inter */\nexport const w = 0.6` }],
    ['a CSS comment that mentions a font', { 'A.css': `/* font-family: 'Inter' */ .a { color: rgb(var(--canvas-fg)); }` }],
    ['font-family in src/tokens/', { 'tokens/tokens.css': `:root { --font-sans: 'Inter', sans-serif; } body { font-family: 'Inter'; }` }],
    ['font-family in src/index.css (@font-face)', { 'index.css': `@font-face { font-family: 'Inter'; src: url(inter.woff2); }` }],
    ['font-family in src/test-pages/', { 'test-pages/P.tsx': `export const s = { fontFamily: 'monospace' }` }],
    ['font-family in a test file', { 'A.test.tsx': `export const s = { fontFamily: 'monospace' }` }],
  ])('passes on %s', (_name, files) => {
    const r = check(files)
    expect(r.out).toMatch(/no color or font-family literals/)
    expect(r.ok).toBe(true)
  })

  it('still checks colors in src/index.css, which is exempt from the font rule only', () => {
    const r = check({ 'index.css': `@font-face { font-family: 'Inter'; } .a { color: #f59e0b; }` })
    expect(r.ok).toBe(false)
    expect(r.out).toMatch(/#f59e0b/)
    expect(r.out).not.toMatch(/font-family literal/)
  })

  it('reports colors and fonts together', () => {
    const r = check({ 'A.css': `.a { color: #f59e0b; font-family: Inter; }` })
    expect(r.ok).toBe(false)
    expect(r.out).toMatch(/1 color literal/)
    expect(r.out).toMatch(/1 font-family literal/)
  })
})
