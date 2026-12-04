import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { server } from '../test/server'
import { ApiError, apiRequest } from './client'

describe('apiRequest', () => {
  it('returns data that matches the schema', async () => {
    server.use(http.get('/api/thing', () => HttpResponse.json({ id: 1, name: 'ok' })))

    const data = await apiRequest('/api/thing', { schema: z.object({ id: z.number(), name: z.string() }) })

    expect(data).toEqual({ id: 1, name: 'ok' })
  })

  it('turns ProblemDetails into an ApiError with field errors', async () => {
    server.use(
      http.post('/api/thing', () =>
        HttpResponse.json(
          { title: 'One or more validation errors occurred.', status: 400, errors: { title: ['Title is required.'] } },
          { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )

    const error = await apiRequest('/api/thing', { method: 'POST', body: {} }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    const apiError = error as ApiError
    expect(apiError.status).toBe(400)
    expect(apiError.fieldError('title')).toBe('Title is required.')
  })

  it('rejects a response that does not match the typed model', async () => {
    server.use(http.get('/api/thing', () => HttpResponse.json({ id: 'not-a-number' })))
    const consoleError = console.error
    console.error = () => {}

    try {
      await expect(apiRequest('/api/thing', { schema: z.object({ id: z.number() }) })).rejects.toThrow(
        'The server sent an unexpected response.',
      )
    } finally {
      console.error = consoleError
    }
  })

  it('reports network failures as status 0', async () => {
    server.use(http.get('/api/thing', () => HttpResponse.error()))

    const error = (await apiRequest('/api/thing').catch((e: unknown) => e)) as ApiError

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
  })

  it('flags 401 and 409 answers', async () => {
    server.use(
      http.get('/api/unauthorized', () => new HttpResponse(null, { status: 401 })),
      http.get('/api/conflict', () => new HttpResponse(null, { status: 409 })),
    )

    const unauthorized = (await apiRequest('/api/unauthorized').catch((e: unknown) => e)) as ApiError
    const conflict = (await apiRequest('/api/conflict').catch((e: unknown) => e)) as ApiError

    expect(unauthorized.isUnauthorized).toBe(true)
    expect(conflict.isConflict).toBe(true)
  })
})
