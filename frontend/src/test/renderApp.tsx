import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RequestHandler } from 'msw'
import App from '../App'
import { createMockDatabase, type MockDatabase } from '../mocks/database'
import { createHandlers } from '../mocks/handlers'
import { AppProviders } from '../providers'
import { createQueryClient } from '../queryClient'
import { server } from './server'

/** Renders the whole app against the in-memory mock API and returns the database for assertions. */
interface RenderAppOptions {
  db?: MockDatabase
  signedIn?: boolean
  /** Handlers that take priority over the mock API (e.g. to simulate a failure). */
  overrides?: RequestHandler[]
}

export function renderApp({ db = createMockDatabase(), signedIn = false, overrides = [] }: RenderAppOptions = {}) {
  if (signedIn) {
    db.users.push({ id: 99, email: 'agent@example.com', password: 'correct horse battery' })
    db.sessionUserId = 99
  }
  server.use(...createHandlers(db))
  // server.use() prepends, so overrides added last are matched first.
  if (overrides.length > 0) server.use(...overrides)

  const client = createQueryClient()
  client.setDefaultOptions({ queries: { retry: false, staleTime: 0 } })

  const user = userEvent.setup()
  const utils = render(
    <AppProviders client={client}>
      <App />
    </AppProviders>,
  )
  return { ...utils, user, db }
}
