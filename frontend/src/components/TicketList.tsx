import { Inbox, Plus, SearchX } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type { Ticket, TicketPage, TicketStatus } from '../api/schemas'
import { ErrorBanner } from './ErrorBanner'
import { Pagination } from './Pagination'
import { TicketRow } from './TicketRow'

interface TicketListProps {
  page: TicketPage | undefined
  isPending: boolean
  isFetching: boolean
  error: unknown
  onRetry: () => void
  canEdit: boolean
  filtersActive: boolean
  highlightedId: number | null
  onOpen: (ticket: Ticket) => void
  onChangeStatus: (ticket: Ticket, status: TicketStatus) => void
  onDelete: (ticket: Ticket) => void
  onClearFilters: () => void
  onCreate: () => void
  onPageChange: (page: number) => void
}

export function TicketList(props: TicketListProps) {
  const { page, isPending, isFetching, error, onRetry, filtersActive } = props

  // First load: skeleton rows in the same shape as real ones, so nothing jumps when data arrives.
  if (isPending && !page) {
    return (
      <div className="list" aria-busy="true">
        <output className="visually-hidden">Loading tickets…</output>
        <ul className="tickets" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <li key={index} className="ticket ticket--skeleton">
              <span className="skeleton skeleton--stub" />
              <span className="skeleton skeleton--title" />
              <span className="skeleton skeleton--pill" />
              <span className="skeleton skeleton--time" />
            </li>
          ))}
        </ul>
      </div>
    )
  }

  if (!page) {
    return <ErrorBanner error={error} onRetry={onRetry} retrying={isFetching} />
  }

  return (
    <div className="list" aria-busy={isFetching}>
      {/* A thin bar while a refetch is running in the background (new page, filter, or refresh). */}
      <div className="list__progress" data-active={isFetching} aria-hidden="true" />

      {error !== null && error !== undefined && <ErrorBanner error={error} onRetry={onRetry} retrying={isFetching} />}

      {page.items.length === 0 ? (
        <EmptyState filtersActive={filtersActive} canEdit={props.canEdit} onClearFilters={props.onClearFilters} onCreate={props.onCreate} />
      ) : (
        <>
          <div className="tickets__header" aria-hidden="true">
            <span>Ticket</span>
            <span>Title</span>
            <span>Status</span>
            <span>Updated</span>
            <span />
          </div>
          <ul className="tickets" aria-label="Tickets">
            <AnimatePresence initial={false}>
              {page.items.map((ticket) => (
                <TicketRow
                  key={ticket.id}
                  ticket={ticket}
                  canEdit={props.canEdit}
                  highlighted={ticket.id === props.highlightedId}
                  onOpen={props.onOpen}
                  onChangeStatus={props.onChangeStatus}
                  onDelete={props.onDelete}
                />
              ))}
            </AnimatePresence>
          </ul>
          <Pagination
            page={page.page}
            pageSize={page.page_size}
            totalCount={page.total_count}
            totalPages={page.total_pages}
            onPageChange={props.onPageChange}
          />
        </>
      )}
    </div>
  )
}

interface EmptyStateProps {
  filtersActive: boolean
  canEdit: boolean
  onClearFilters: () => void
  onCreate: () => void
}

function EmptyState({ filtersActive, canEdit, onClearFilters, onCreate }: EmptyStateProps) {
  if (filtersActive) {
    return (
      <div className="empty">
        <SearchX className="empty__icon" size={28} aria-hidden="true" />
        <p className="empty__title">No tickets match these filters.</p>
        <p className="empty__text">Try a different word, or show every ticket.</p>
        <button type="button" className="button button--quiet" onClick={onClearFilters}>
          Clear filters
        </button>
      </div>
    )
  }

  return (
    <div className="empty">
      <Inbox className="empty__icon" size={28} aria-hidden="true" />
      <p className="empty__title">The queue is empty.</p>
      <p className="empty__text">
        {canEdit ? 'Log the first issue and it will show up here.' : 'Sign in to log the first issue.'}
      </p>
      <button type="button" className="button button--primary" onClick={onCreate}>
        <Plus size={16} aria-hidden="true" />
        {canEdit ? 'New ticket' : 'Sign in to add tickets'}
      </button>
    </div>
  )
}
