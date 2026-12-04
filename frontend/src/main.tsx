import '@fontsource-variable/atkinson-hyperlegible-next'
import './styles/index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { applyStoredTheme } from './hooks/useTheme'
import { AppProviders } from './providers'

applyStoredTheme()

/** In demo mode a service worker answers /api/* from an in-memory store (see src/mocks). */
async function startDemoApiIfNeeded(): Promise<void> {
  if (import.meta.env.MODE !== 'demo') return
  const { startDemoApi } = await import('./mocks/browser')
  await startDemoApi()
}

const root = document.getElementById('root')
if (!root) {
  throw new Error('Missing #root element in index.html')
}

void startDemoApiIfNeeded().then(() => {
  createRoot(root).render(
    <StrictMode>
      <AppProviders>
        <App />
      </AppProviders>
    </StrictMode>,
  )
})
