import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { Ticket, TicketPage, TicketStatus, TicketSummary } from '../api/schemas'
import {
  changeTicketStatus,
  createTicket,
  deleteTicket,
  getTicket,
  getTicketSummary,
  listTickets,
  updateTicket,
  type NewTicketInput,
  type TicketEdit,
  type TicketListParams,
} from '../api/tickets'

/** Query keys in one place so invalidation is consistent. */
export const ticketKeys = {
  all: ['tickets'] as const,
  lists: () => [...ticketKeys.all, 'list'] as const,
  list: (params: TicketListParams) => [...ticketKeys.lists(), params] as const,
  detail: (id: number) => [...ticketKeys.all, 'detail', id] as const,
  summary: () => [...ticketKeys.all, 'summary'] as const,
}

export function useTicketList(params: TicketListParams) {
  return useQuery({
    queryKey: ticketKeys.list(params),
    queryFn: ({ signal }) => listTickets(params, signal),
    // Keep showing the previous page while the next one loads, so the list doesn't flash empty.
    placeholderData: keepPreviousData,
  })
}

export function useTicket(id: number | null) {
  return useQuery({
    queryKey: ticketKeys.detail(id ?? 0),
    queryFn: ({ signal }) => getTicket(id ?? 0, signal),
    enabled: id !== null,
  })
}

export function useTicketSummary() {
  return useQuery({
    queryKey: ticketKeys.summary(),
    queryFn: ({ signal }) => getTicketSummary(signal),
  })
}

export function useCreateTicket() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: NewTicketInput) => createTicket(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ticketKeys.all }),
  })
}

export function useUpdateTicket() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, edit }: { id: number; edit: TicketEdit }) => updateTicket(id, edit),
    onSuccess: (ticket) => {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket)
      return queryClient.invalidateQueries({ queryKey: ticketKeys.all })
    },
  })
}

interface CacheSnapshot {
  lists: Array<[QueryKey, TicketPage | undefined]>
  summary: TicketSummary | undefined
}

/**
 * Status changes are applied to the cache immediately (optimistic UI) so the row and the queue
 * meter react instantly. If the server rejects the change, the snapshot is restored.
 */
export function useChangeTicketStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ ticket, status }: { ticket: Ticket; status: TicketStatus }) =>
      changeTicketStatus(ticket.id, status, ticket.version),

    onMutate: async ({ ticket, status }): Promise<CacheSnapshot> => {
      await queryClient.cancelQueries({ queryKey: ticketKeys.all })
      const snapshot = takeSnapshot(queryClient)

      for (const [key, page] of snapshot.lists) {
        if (!page) continue
        const params = key[2] as TicketListParams | undefined
        const stillMatches = !params?.status || params.status === status
        queryClient.setQueryData<TicketPage>(key, {
          ...page,
          items: stillMatches
            ? page.items.map((item) => (item.id === ticket.id ? { ...item, status } : item))
            : page.items.filter((item) => item.id !== ticket.id),
          total_count:
            stillMatches || !page.items.some((item) => item.id === ticket.id) ? page.total_count : page.total_count - 1,
        })
      }

      if (snapshot.summary) {
        const byStatus = { ...snapshot.summary.by_status }
        byStatus[ticket.status] = Math.max(0, byStatus[ticket.status] - 1)
        byStatus[status] += 1
        queryClient.setQueryData<TicketSummary>(ticketKeys.summary(), { ...snapshot.summary, by_status: byStatus })
      }

      return snapshot
    },

    onError: (_error, _variables, snapshot) => restoreSnapshot(queryClient, snapshot),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ticketKeys.all }),
  })
}

/** Deletes are optimistic too: the row disappears at once and comes back if the server refuses. */
export function useDeleteTicket() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (ticket: Ticket) => deleteTicket(ticket.id),

    onMutate: async (ticket): Promise<CacheSnapshot> => {
      await queryClient.cancelQueries({ queryKey: ticketKeys.all })
      const snapshot = takeSnapshot(queryClient)

      for (const [key, page] of snapshot.lists) {
        if (!page || !page.items.some((item) => item.id === ticket.id)) continue
        queryClient.setQueryData<TicketPage>(key, {
          ...page,
          items: page.items.filter((item) => item.id !== ticket.id),
          total_count: page.total_count - 1,
        })
      }

      if (snapshot.summary) {
        const { by_status, by_priority } = snapshot.summary
        queryClient.setQueryData<TicketSummary>(ticketKeys.summary(), {
          total: Math.max(0, snapshot.summary.total - 1),
          by_status: { ...by_status, [ticket.status]: Math.max(0, by_status[ticket.status] - 1) },
          by_priority: { ...by_priority, [ticket.priority]: Math.max(0, by_priority[ticket.priority] - 1) },
        })
      }

      return snapshot
    },

    onError: (_error, _ticket, snapshot) => restoreSnapshot(queryClient, snapshot),
    onSuccess: (_data, ticket) => queryClient.removeQueries({ queryKey: ticketKeys.detail(ticket.id) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ticketKeys.all }),
  })
}

function takeSnapshot(queryClient: ReturnType<typeof useQueryClient>): CacheSnapshot {
  return {
    lists: queryClient.getQueriesData<TicketPage>({ queryKey: ticketKeys.lists() }),
    summary: queryClient.getQueryData<TicketSummary>(ticketKeys.summary()),
  }
}

function restoreSnapshot(queryClient: ReturnType<typeof useQueryClient>, snapshot: CacheSnapshot | undefined): void {
  if (!snapshot) return
  for (const [key, page] of snapshot.lists) {
    queryClient.setQueryData(key, page)
  }
  if (snapshot.summary) {
    queryClient.setQueryData(ticketKeys.summary(), snapshot.summary)
  }
}
