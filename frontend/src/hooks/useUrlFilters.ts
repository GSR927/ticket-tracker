import { useCallback, useEffect, useState } from 'react'
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from '../api/schemas'

export interface TicketFilters {
  status: TicketStatus | null
  priority: TicketPriority | null
  search: string
  page: number
}

function isOneOf<T extends string>(values: readonly T[], value: string | null): value is T {
  return value !== null && (values as readonly string[]).includes(value)
}

/** Reads filters from the address bar, ignoring anything invalid (the URL is user input too). */
function readFilters(): TicketFilters {
  const params = new URLSearchParams(window.location.search)
  const status = params.get('status')
  const priority = params.get('priority')
  const page = Number.parseInt(params.get('page') ?? '1', 10)
  return {
    status: isOneOf(TICKET_STATUSES, status) ? status : null,
    priority: isOneOf(TICKET_PRIORITIES, priority) ? priority : null,
    search: (params.get('q') ?? '').slice(0, 100),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  }
}

function writeFilters(filters: TicketFilters, mode: 'push' | 'replace'): void {
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.priority) params.set('priority', filters.priority)
  if (filters.search) params.set('q', filters.search)
  if (filters.page > 1) params.set('page', String(filters.page))
  const query = params.toString()
  const url = `${window.location.pathname}${query ? `?${query}` : ''}`
  if (mode === 'push') {
    window.history.pushState(null, '', url)
  } else {
    window.history.replaceState(null, '', url)
  }
}

/**
 * Keeps the list filters in the URL, so a filtered view can be bookmarked or shared and the
 * browser's back button steps through filter changes.
 */
export function useUrlFilters() {
  const [filters, setFilters] = useState<TicketFilters>(readFilters)

  useEffect(() => {
    const onPopState = () => setFilters(readFilters())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const updateFilters = useCallback(
    (patch: Partial<TicketFilters>, mode: 'push' | 'replace' = 'push') => {
      // Any change other than paging starts again from page 1.
      const next: TicketFilters = { ...filters, ...patch, page: patch.page ?? 1 }
      writeFilters(next, mode)
      setFilters(next)
    },
    [filters],
  )

  const clearFilters = useCallback(() => updateFilters({ status: null, priority: null, search: '' }), [updateFilters])

  return { filters, updateFilters, clearFilters }
}
