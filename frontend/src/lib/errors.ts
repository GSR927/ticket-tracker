import { ApiError } from '../api/client'

/** A short, user-facing explanation of any error thrown by the data layer. */
export function describeError(error: unknown): { title: string; detail?: string } {
  if (error instanceof ApiError) {
    return { title: error.title, detail: error.detail }
  }
  return { title: 'Something went wrong.', detail: 'Reload the page and try again.' }
}
