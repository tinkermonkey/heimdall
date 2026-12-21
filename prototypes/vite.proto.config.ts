// Builds the design prototypes to static files for screenshots. Not part of the library.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync } from 'fs'
import { resolve } from 'path'
const name = process.env.PROTO ?? 'confirm-dialog'
const dir = resolve(__dirname, name)
const input = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => [f.replace('.html', ''), resolve(dir, f)]))
export default defineConfig({
  root: dir,
  base: './',
  plugins: [react()],
  css: { postcss: resolve(__dirname, '..') },
  build: { outDir: resolve(__dirname, '../.scratch/proto', name), emptyOutDir: true, rollupOptions: { input } },
})
