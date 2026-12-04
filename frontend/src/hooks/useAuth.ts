import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getCurrentUser, register, signIn, signOut, type Credentials } from '../api/auth'
import type { User } from '../api/schemas'

export const authKeys = {
  me: ['auth', 'me'] as const,
}

/** The signed-in user (`null` when signed out). */
export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: ({ signal }) => getCurrentUser(signal),
    staleTime: 5 * 60 * 1000,
  })
}

export function useSignIn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (credentials: Credentials) => signIn(credentials),
    meta: { skipSessionHandling: true },
    onSuccess: (user) => queryClient.setQueryData<User | null>(authKeys.me, user),
  })
}

export function useRegister() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (credentials: Credentials) => register(credentials),
    meta: { skipSessionHandling: true },
    onSuccess: (user) => queryClient.setQueryData<User | null>(authKeys.me, user),
  })
}

export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => signOut(),
    onSuccess: () => queryClient.setQueryData<User | null>(authKeys.me, null),
  })
}
