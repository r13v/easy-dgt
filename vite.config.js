import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

/** Собирает dist/sw.js: вписывает в него список всех файлов сайта */
const serviceWorker = {
  name: 'service-worker',
  apply: 'build',
  closeBundle() {
    const files = {}
    for (const entry of readdirSync('dist', { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const file = `${entry.parentPath}/${entry.name}`
      files[file.slice('dist/'.length)] = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)
    }
    writeFileSync('dist/sw.js', readFileSync('sw.js', 'utf8').replace('__FILES__', JSON.stringify(files)))
  },
}

// Относительный base: сайт живёт в подпапке GitHub Pages
export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker],
  build: { chunkSizeWarningLimit: 1500 },
})
