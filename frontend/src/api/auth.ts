import { ApiError, apiRequest } from './client'
import { userSchema, type User } from './schemas'

export interface Credentials {
  email: string
  password: string
}

/** The signed-in user, or `null` when there is no valid session. */
export async function getCurrentUser(signal?: AbortSignal): Promise<User | null> {
  try {
    return await apiRequest('/api/auth/me', { schema: userSchema, signal })
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      return null
    }
    throw error
  }
}

export function signIn(credentials: Credentials): Promise<User> {
  return apiRequest('/api/auth/login', { method: 'POST', body: credentials, schema: userSchema })
}

export function register(credentials: Credentials): Promise<User> {
  return apiRequest('/api/auth/register', { method: 'POST', body: credentials, schema: userSchema })
}

export function signOut(): Promise<void> {
  return apiRequest('/api/auth/logout', { method: 'POST' })
}
