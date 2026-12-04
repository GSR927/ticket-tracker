import * as Dialog from '@radix-ui/react-dialog'
import { LogIn, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '../api/client'
import type { Ticket } from '../api/schemas'
import { useTicket, useUpdateTicket } from '../hooks/useTickets'
import { formatAbsolute, formatTicketNumber } from '../lib/format'
import { PriorityMark, StatusBadge } from './Badges'
import { ErrorBanner } from './ErrorBanner'
import { TicketForm } from './TicketForm'

interface TicketDrawerProps {
  ticketId: number | null
  canEdit: boolean
  onClose: () => void
  onRequestSignIn: () => void
  onDelete: (ticket: Ticket) => void
}

/** Side sheet with the full ticket. Signed-in users edit everything here (PUT /api/tickets/{id}). */
export function TicketDrawer({ ticketId, canEdit, onClose, onRequestSignIn, onDelete }: TicketDrawerProps) {
  const ticketQuery = useTicket(ticketId)
  const updateTicket = useUpdateTicket()
  const [conflict, setConflict] = useState(false)
  const ticket = ticketQuery.data

  const close = () => {
    setConflict(false)
    onClose()
  }

  return (
    <Dialog.Root open={ticketId !== null} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="drawer">
          <div className="drawer__header">
            <div className="drawer__heading">
              <Dialog.Title className="drawer__number">
                {ticketId !== null ? `Ticket ${formatTicketNumber(ticketId)}` : 'Ticket'}
              </Dialog.Title>
              {ticket && <StatusBadge status={ticket.status} />}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-button" aria-label="Close">
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Description className="visually-hidden">
            {canEdit ? 'View and edit this ticket.' : 'Ticket details.'}
          </Dialog.Description>

          <div className="drawer__body">
            {ticketQuery.isPending && (
              <div className="drawer__loading">
                <span className="skeleton skeleton--title" />
                <span className="skeleton skeleton--block" />
                <output className="visually-hidden">Loading ticket…</output>
              </div>
            )}

            {ticketQuery.isError && !ticket && (
              <ErrorBanner error={ticketQuery.error} onRetry={() => ticketQuery.refetch()} retrying={ticketQuery.isFetching} />
            )}

            {ticket && (
              <>
                <dl className="drawer__meta">
                  <div>
                    <dt>Created</dt>
                    <dd>
                      <time dateTime={ticket.created_at}>{formatAbsolute(ticket.created_at)}</time>
                    </dd>
                  </div>
                  <div>
                    <dt>Last updated</dt>
                    <dd>
                      <time dateTime={ticket.updated_at}>{formatAbsolute(ticket.updated_at)}</time>
                    </dd>
                  </div>
                </dl>

                {conflict && (
                  <div className="notice" role="alert">
                    <TriangleAlert size={18} aria-hidden="true" />
                    <p>Someone else updated this ticket while you were editing. Load their version, then reapply your change.</p>
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={async () => {
                        await ticketQuery.refetch()
                        setConflict(false)
                      }}
                    >
                      <RefreshCw size={16} aria-hidden="true" />
                      Load latest
                    </button>
                  </div>
                )}

                {canEdit ? (
                  <TicketForm
                    // Re-mount the form whenever a newer version arrives, so it shows the saved values.
                    key={`${ticket.id}:${ticket.version}`}
                    mode="edit"
                    defaultValues={{
                      title: ticket.title,
                      description: ticket.description ?? '',
                      priority: ticket.priority,
                      status: ticket.status,
                    }}
                    submitLabel="Save changes"
                    pendingLabel="Saving…"
                    onSubmit={async (values) => {
                      try {
                        await updateTicket.mutateAsync({
                          id: ticket.id,
                          edit: {
                            title: values.title,
                            description: values.description || null,
                            status: values.status,
                            priority: values.priority,
                            version: ticket.version,
                          },
                        })
                        toast.success(`Saved ${formatTicketNumber(ticket.id)}`)
                      } catch (error) {
                        if (error instanceof ApiError && error.isConflict) {
                          setConflict(true)
                          return
                        }
                        throw error
                      }
                    }}
                  />
                ) : (
                  <article className="readonly">
                    <h3 className="readonly__title">{ticket.title}</h3>
                    <PriorityMark priority={ticket.priority} />
                    {ticket.description ? (
                      <p className="readonly__description">{ticket.description}</p>
                    ) : (
                      <p className="readonly__empty">No description.</p>
                    )}
                    <button type="button" className="button button--primary" onClick={onRequestSignIn}>
                      <LogIn size={16} aria-hidden="true" />
                      Sign in to edit
                    </button>
                  </article>
                )}
              </>
            )}
          </div>

          {ticket && canEdit && (
            <div className="drawer__footer">
              <button type="button" className="button button--danger-quiet" onClick={() => onDelete(ticket)}>
                <Trash2 size={16} aria-hidden="true" />
                Delete ticket
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
