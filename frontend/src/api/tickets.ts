import { apiRequest } from './client'
import {
  ticketPageSchema,
  ticketSchema,
  ticketSummarySchema,
  type Ticket,
  type TicketPage,
  type TicketPriority,
  type TicketStatus,
  type TicketSummary,
} from './schemas'

export interface TicketListParams {
  status: TicketStatus | null
  priority: TicketPriority | null
  search: string
  page: number
  pageSize: number
}

export interface NewTicketInput {
  title: string
  description: string | null
  priority: TicketPriority
}

export interface TicketEdit {
  title: string
  description: string | null
  status: TicketStatus
  priority: TicketPriority
  /** The version the user was looking at; the API answers 409 if the ticket changed since. */
  version: string
}

export function listTickets(params: TicketListParams, signal?: AbortSignal): Promise<TicketPage> {
  // URLSearchParams encodes every value, so user-typed search text can't break the URL.
  const query = new URLSearchParams({ page: String(params.page), page_size: String(params.pageSize) })
  if (params.status) query.set('status', params.status)
  if (params.priority) query.set('priority', params.priority)
  if (params.search.trim()) query.set('search', params.search.trim())

  return apiRequest(`/api/tickets?${query.toString()}`, { schema: ticketPageSchema, signal })
}

export function getTicket(id: number, signal?: AbortSignal): Promise<Ticket> {
  return apiRequest(`/api/tickets/${id}`, { schema: ticketSchema, signal })
}

export function getTicketSummary(signal?: AbortSignal): Promise<TicketSummary> {
  return apiRequest('/api/tickets/summary', { schema: ticketSummarySchema, signal })
}

export function createTicket(input: NewTicketInput): Promise<Ticket> {
  return apiRequest('/api/tickets', { method: 'POST', body: input, schema: ticketSchema })
}

export function updateTicket(id: number, edit: TicketEdit): Promise<Ticket> {
  return apiRequest(`/api/tickets/${id}`, { method: 'PUT', body: edit, schema: ticketSchema })
}

export function changeTicketStatus(id: number, status: TicketStatus, version: string): Promise<Ticket> {
  return apiRequest(`/api/tickets/${id}/status`, { method: 'PATCH', body: { status, version }, schema: ticketSchema })
}

export function deleteTicket(id: number): Promise<void> {
  return apiRequest(`/api/tickets/${id}`, { method: 'DELETE' })
}
