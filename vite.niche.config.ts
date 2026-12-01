import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Site autonome NICHE HUNTER AI (séparé de l'app achat-revente) : npm run build:niche → dist-niche/
export default defineConfig({
  root: resolve(__dirname, 'niche-site'),
  base: './',
  publicDir: false,
  plugins: [react()],
  build: { outDir: resolve(__dirname, 'dist-niche'), emptyOutDir: true },
})
