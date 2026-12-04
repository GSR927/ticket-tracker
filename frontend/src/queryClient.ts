import { MutationCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './api/client'
import type { User } from './api/schemas'
import { authKeys } from './hooks/useAuth'
import { notifySessionExpired } from './lib/authEvents'

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      /** Sign-in/register handle their own 401s ("wrong password"), which are not an expired session. */
      skipSessionHandling?: boolean
    }
  }
}

export function createQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        // Retry network/server hiccups, but never 4xx answers: those won't change on retry.
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 2,
      },
    },
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (error instanceof ApiError && error.isUnauthorized && !mutation.meta?.skipSessionHandling) {
          queryClient.setQueryData<User | null>(authKeys.me, null)
          notifySessionExpired()
        }
      },
    }),
  })
  return queryClient
}
