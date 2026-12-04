import type { z } from 'zod'
import { problemDetailsSchema } from './schemas'

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** An error returned by (or while talking to) the API, carrying the parsed ProblemDetails. */
export class ApiError extends Error {
  readonly status: number
  readonly title: string
  readonly detail: string | undefined
  /** Field-level validation messages keyed by JSON field name, e.g. `{ title: ['Title is required.'] }`. */
  readonly fieldErrors: Readonly<Record<string, readonly string[]>>

  constructor(
    status: number,
    title: string,
    detail?: string,
    fieldErrors: Record<string, readonly string[]> = {},
  ) {
    super(detail ? `${title} ${detail}` : title)
    this.name = 'ApiError'
    this.status = status
    this.title = title
    this.detail = detail
    this.fieldErrors = fieldErrors
  }

  get isUnauthorized(): boolean {
    return this.status === 401
  }

  get isConflict(): boolean {
    return this.status === 409
  }

  /** First message for a field, if the server reported one. */
  fieldError(field: string): string | undefined {
    return this.fieldErrors[field]?.[0]
  }
}

interface RequestOptions {
  method?: HttpMethod
  body?: unknown
  signal?: AbortSignal
}

/** Calls the API and validates the JSON response against `schema`. */
export async function apiRequest<T>(path: string, options: RequestOptions & { schema: z.ZodType<T> }): Promise<T>
/** Calls the API for an endpoint without a response body (e.g. 204 No Content). */
export async function apiRequest(path: string, options?: RequestOptions): Promise<void>
export async function apiRequest<T>(
  path: string,
  { method = 'GET', body, signal, schema }: RequestOptions & { schema?: z.ZodType<T> } = {},
): Promise<T | void> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // Same-origin only: the HttpOnly session cookie is sent to our own API and nowhere else.
      credentials: 'same-origin',
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiError(0, 'Can’t reach the server.', 'Check your connection and try again.')
  }

  if (!response.ok) {
    throw await toApiError(response)
  }

  if (!schema || response.status === 204) {
    return
  }

  const json: unknown = await response.json()
  const parsed = schema.safeParse(json)
  if (!parsed.success) {
    console.error(`Unexpected response shape from ${method} ${path}`, parsed.error.issues)
    throw new ApiError(response.status, 'The server sent an unexpected response.')
  }
  return parsed.data
}

async function toApiError(response: Response): Promise<ApiError> {
  const fallbackTitle = defaultTitleFor(response.status)
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!contentType.includes('json')) {
    return new ApiError(response.status, fallbackTitle)
  }

  const parsed = problemDetailsSchema.safeParse(await response.json().catch(() => null))
  if (!parsed.success) {
    return new ApiError(response.status, fallbackTitle)
  }

  const problem = parsed.data
  return new ApiError(response.status, problem.title ?? fallbackTitle, problem.detail, problem.errors ?? {})
}

function defaultTitleFor(status: number): string {
  switch (status) {
    case 400:
      return 'Some details need fixing.'
    case 401:
      return 'Sign in to continue.'
    case 403:
      return 'You don’t have permission to do that.'
    case 404:
      return 'That item no longer exists.'
    case 409:
      return 'Someone else changed this item.'
    case 429:
      return 'Too many attempts. Wait a minute and try again.'
    default:
      return status >= 500 ? 'The server hit a problem. Try again in a moment.' : 'The request failed.'
  }
}
