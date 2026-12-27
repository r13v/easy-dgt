import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

// Относительный base: сайт живёт в подпапке GitHub Pages
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { chunkSizeWarningLimit: 1500 },
})
