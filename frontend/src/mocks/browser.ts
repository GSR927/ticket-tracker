import { setupWorker } from 'msw/browser'
import { createMockDatabase } from './database'
import { createHandlers } from './handlers'

/** Starts the in-browser fake API used by `npm run dev:demo`. */
export async function startDemoApi(): Promise<void> {
  const worker = setupWorker(...createHandlers(createMockDatabase(), { latencyMs: 350 }))
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true })
}
