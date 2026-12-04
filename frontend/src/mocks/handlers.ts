import { delay, http, HttpResponse } from 'msw'
import {
  DESCRIPTION_MAX_LENGTH,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TITLE_MAX_LENGTH,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
} from '../api/schemas'
import { createVersion, type MockDatabase } from './database'

function problem(status: number, title: string, errors?: Record<string, string[]>) {
  return HttpResponse.json(
    { type: 'https://tools.ietf.org/html/rfc9110', title, status, ...(errors ? { errors } : {}) },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

const isStatus = (value: unknown): value is TicketStatus =>
  typeof value === 'string' && (TICKET_STATUSES as readonly string[]).includes(value)
const isPriority = (value: unknown): value is TicketPriority =>
  typeof value === 'string' && (TICKET_PRIORITIES as readonly string[]).includes(value)

function validateTicketFields(body: Record<string, unknown>): Record<string, string[]> {
  const errors: Record<string, string[]> = {}
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title) errors.title = ['Title is required.']
  else if (title.length > TITLE_MAX_LENGTH) errors.title = ['Title must be at most 120 characters.']
  if (typeof body.description === 'string' && body.description.length > DESCRIPTION_MAX_LENGTH) {
    errors.description = ['Description must be at most 2000 characters.']
  }
  return errors
}

interface HandlerOptions {
  /** Artificial latency so loading states are visible in demo mode. */
  latencyMs?: number
}

/** MSW request handlers that implement the Ticket Tracker API on top of a {@link MockDatabase}. */
export function createHandlers(db: MockDatabase, { latencyMs = 0 }: HandlerOptions = {}) {
  const wait = () => (latencyMs > 0 ? delay(latencyMs) : Promise.resolve())
  const findTicket = (id: string | readonly string[] | undefined) => db.tickets.find((t) => String(t.id) === id)

  return [
    http.get('/api/tickets/summary', async () => {
      await wait()
      const byStatus = { open: 0, in_progress: 0, closed: 0 }
      const byPriority = { low: 0, medium: 0, high: 0 }
      for (const ticket of db.tickets) {
        byStatus[ticket.status] += 1
        byPriority[ticket.priority] += 1
      }
      return HttpResponse.json({ total: db.tickets.length, by_status: byStatus, by_priority: byPriority })
    }),

    http.get('/api/tickets', async ({ request }) => {
      await wait()
      const params = new URL(request.url).searchParams
      const status = params.get('status')
      const priority = params.get('priority')
      const search = (params.get('search') ?? '').trim().toLowerCase()
      const page = Number(params.get('page') ?? '1')
      const pageSize = Number(params.get('page_size') ?? '10')

      if (status !== null && !isStatus(status)) {
        return problem(400, 'One or more validation errors occurred.', { status: ['Status must be one of: open, in_progress, closed.'] })
      }
      if (priority !== null && !isPriority(priority)) {
        return problem(400, 'One or more validation errors occurred.', { priority: ['Priority must be one of: low, medium, high.'] })
      }

      const matching = db.tickets
        .filter((t) => (status ? t.status === status : true))
        .filter((t) => (priority ? t.priority === priority : true))
        .filter((t) => (search ? t.title.toLowerCase().includes(search) : true))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)

      return HttpResponse.json({
        items: matching.slice((page - 1) * pageSize, page * pageSize),
        page,
        page_size: pageSize,
        total_count: matching.length,
        total_pages: Math.ceil(matching.length / pageSize),
      })
    }),

    http.get('/api/tickets/:id', async ({ params }) => {
      await wait()
      const ticket = findTicket(params.id)
      return ticket ? HttpResponse.json(ticket) : problem(404, 'Ticket not found.')
    }),

    http.post('/api/tickets', async ({ request }) => {
      await wait()
      if (db.sessionUserId === null) return problem(401, 'Unauthorized')
      const body = (await request.json()) as Record<string, unknown>
      const errors = validateTicketFields(body)
      if (Object.keys(errors).length > 0) return problem(400, 'One or more validation errors occurred.', errors)

      const now = new Date().toISOString()
      const ticket: Ticket = {
        id: db.nextTicketId++,
        title: String(body.title).trim(),
        description: typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null,
        status: isStatus(body.status) ? body.status : 'open',
        priority: isPriority(body.priority) ? body.priority : 'medium',
        created_at: now,
        updated_at: now,
        version: createVersion(db),
      }
      db.tickets.push(ticket)
      return HttpResponse.json(ticket, { status: 201, headers: { Location: `/api/tickets/${ticket.id}` } })
    }),

    http.put('/api/tickets/:id', async ({ params, request }) => {
      await wait()
      if (db.sessionUserId === null) return problem(401, 'Unauthorized')
      const ticket = findTicket(params.id)
      if (!ticket) return problem(404, 'Ticket not found.')
      const body = (await request.json()) as Record<string, unknown>
      const errors = validateTicketFields(body)
      if (Object.keys(errors).length > 0) return problem(400, 'One or more validation errors occurred.', errors)
      if (body.version !== ticket.version) return problem(409, 'The ticket was changed by someone else.')

      Object.assign(ticket, {
        title: String(body.title).trim(),
        description: typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null,
        status: isStatus(body.status) ? body.status : ticket.status,
        priority: isPriority(body.priority) ? body.priority : ticket.priority,
        updated_at: new Date().toISOString(),
        version: createVersion(db),
      })
      return HttpResponse.json(ticket)
    }),

    http.patch('/api/tickets/:id/status', async ({ params, request }) => {
      await wait()
      if (db.sessionUserId === null) return problem(401, 'Unauthorized')
      const ticket = findTicket(params.id)
      if (!ticket) return problem(404, 'Ticket not found.')
      const body = (await request.json()) as Record<string, unknown>
      if (!isStatus(body.status)) return problem(400, 'One or more validation errors occurred.', { status: ['Status is required.'] })
      if (body.version !== ticket.version) return problem(409, 'The ticket was changed by someone else.')

      Object.assign(ticket, { status: body.status, updated_at: new Date().toISOString(), version: createVersion(db) })
      return HttpResponse.json(ticket)
    }),

    http.delete('/api/tickets/:id', async ({ params }) => {
      await wait()
      if (db.sessionUserId === null) return problem(401, 'Unauthorized')
      const index = db.tickets.findIndex((t) => String(t.id) === params.id)
      if (index === -1) return problem(404, 'Ticket not found.')
      db.tickets.splice(index, 1)
      return new HttpResponse(null, { status: 204 })
    }),

    http.get('/api/auth/me', async () => {
      await wait()
      const user = db.users.find((u) => u.id === db.sessionUserId)
      return user ? HttpResponse.json({ id: user.id, email: user.email }) : problem(401, 'Unauthorized')
    }),

    http.post('/api/auth/register', async ({ request }) => {
      await wait()
      const { email, password } = (await request.json()) as { email?: string; password?: string }
      const normalized = (email ?? '').trim().toLowerCase()
      if (!normalized.includes('@') || (password ?? '').length < 8) {
        return problem(400, 'One or more validation errors occurred.')
      }
      if (db.users.some((u) => u.email === normalized)) {
        return problem(409, 'An account with this e-mail already exists.')
      }
      const user = { id: db.nextUserId++, email: normalized, password: password ?? '' }
      db.users.push(user)
      db.sessionUserId = user.id
      return HttpResponse.json({ id: user.id, email: user.email }, { status: 201 })
    }),

    http.post('/api/auth/login', async ({ request }) => {
      await wait()
      const { email, password } = (await request.json()) as { email?: string; password?: string }
      const normalized = (email ?? '').trim().toLowerCase()
      let user = db.users.find((u) => u.email === normalized)
      // Demo convenience: an unknown e-mail with a valid-length password signs straight in.
      if (!user && normalized.includes('@') && (password ?? '').length >= 8) {
        user = { id: db.nextUserId++, email: normalized, password: password ?? '' }
        db.users.push(user)
      }
      if (!user || user.password !== password) return problem(401, 'Invalid e-mail or password.')
      db.sessionUserId = user.id
      return HttpResponse.json({ id: user.id, email: user.email })
    }),

    http.post('/api/auth/logout', async () => {
      await wait()
      db.sessionUserId = null
      return new HttpResponse(null, { status: 204 })
    }),
  ]
}
