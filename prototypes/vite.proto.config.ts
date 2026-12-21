// Builds the design prototypes to static files for screenshots. Not part of the library.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
const name = process.env.PROTO ?? 'confirm-dialog'
export default defineConfig({
  root: resolve(__dirname, name),
  base: './',
  plugins: [react()],
  css: { postcss: resolve(__dirname, '..') },
  build: {
    outDir: resolve(__dirname, '../.scratch/proto', name),
    emptyOutDir: true,
    rollupOptions: { input: { index: resolve(__dirname, name, 'index.html'), grid: resolve(__dirname, name, 'grid.html') } },
  },
})
