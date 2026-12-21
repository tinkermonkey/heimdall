// Screenshots a built prototype page, serving its folder (and /fonts from public/) through
// Playwright routing at http://proto.local, so module scripts load. Not part of the library.
// usage: node prototypes/shoot.mjs <built dir> <page.html> <out.png> [width] [height]
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'fs'
import { resolve, basename, extname } from 'path'
const [, , dir, page, out, w = '1200', h = '900'] = process.argv
const root = resolve(import.meta.dirname, '..')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 })
await ctx.route('http://proto.local/**', (route) => {
  const path = new URL(route.request().url()).pathname
  const f = path.startsWith('/fonts/') ? resolve(root, 'public/fonts', basename(path)) : resolve(dir, '.' + path)
  if (!existsSync(f)) return route.fulfill({ status: 404, body: '' })
  route.fulfill({ body: readFileSync(f), contentType: types[extname(f)] ?? 'application/octet-stream' })
})
const p = await ctx.newPage()
p.on('pageerror', (e) => console.error('pageerror', e.message))
await p.goto('http://proto.local/' + page)
await p.waitForTimeout(1500)
await p.screenshot({ path: out, fullPage: true })
await browser.close()
