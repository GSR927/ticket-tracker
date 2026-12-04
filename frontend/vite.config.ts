/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { msw } from 'msw/vite'
import { defineConfig } from 'vite'

// The API runs on http://localhost:5080 during development. Proxying /api through the Vite dev
// server keeps the browser on a single origin, so the session cookie works and no CORS is needed.
const apiTarget = process.env.API_URL ?? 'http://localhost:5080'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    // Demo mode (`npm run dev:demo`) serves an in-memory fake API from a service worker, so the UI
    // can be explored without .NET or SQL Server. It is never part of a production build.
    mode === 'demo' && msw({ mode: 'worker-only' }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/swagger': { target: apiTarget, changeOrigin: true },
      '/openapi': { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    sourcemap: false,
    // Budget for the main chunk (≈170 kB gzipped: React DOM, zod, TanStack Query). Dialogs, forms
    // and the animation engine are split out and loaded on demand.
    chunkSizeWarningLimit: 600,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    restoreMocks: true,
  },
}))
