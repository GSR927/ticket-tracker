import { z } from 'zod'

/**
 * Typed models for every API response.
 *
 * Each TypeScript type is inferred from a zod schema, and responses are validated against the
 * schema at runtime. If the server ever sends something unexpected, we fail loudly in one place
 * instead of letting `undefined` leak into the UI. Field names match the API's snake_case contract.
 */

export const TICKET_STATUSES = ['open', 'in_progress', 'closed'] as const
export const TICKET_PRIORITIES = ['low', 'medium', 'high'] as const

export const TITLE_MAX_LENGTH = 120
export const DESCRIPTION_MAX_LENGTH = 2000

export const ticketStatusSchema = z.enum(TICKET_STATUSES)
export const ticketPrioritySchema = z.enum(TICKET_PRIORITIES)

const isoDateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Expected an ISO date')

export const ticketSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  description: z.string().nullable(),
  status: ticketStatusSchema,
  priority: ticketPrioritySchema,
  created_at: isoDateTime,
  updated_at: isoDateTime,
  version: z.string().min(1),
})

export const ticketPageSchema = z.object({
  items: z.array(ticketSchema),
  page: z.number().int(),
  page_size: z.number().int(),
  total_count: z.number().int().nonnegative(),
  total_pages: z.number().int().nonnegative(),
})

const count = z.number().int().nonnegative()

export const ticketSummarySchema = z.object({
  total: count,
  by_status: z.object({ open: count, in_progress: count, closed: count }),
  by_priority: z.object({ low: count, medium: count, high: count }),
})

export const userSchema = z.object({
  id: z.number().int().positive(),
  email: z.string(),
})

/** RFC 9457 problem details, as returned by the API for every error. */
export const problemDetailsSchema = z.object({
  type: z.string().optional(),
  title: z.string().optional(),
  status: z.number().optional(),
  detail: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
})

export type TicketStatus = z.infer<typeof ticketStatusSchema>
export type TicketPriority = z.infer<typeof ticketPrioritySchema>
export type Ticket = z.infer<typeof ticketSchema>
export type TicketPage = z.infer<typeof ticketPageSchema>
export type TicketSummary = z.infer<typeof ticketSummarySchema>
export type User = z.infer<typeof userSchema>
export type ProblemDetails = z.infer<typeof problemDetailsSchema>
