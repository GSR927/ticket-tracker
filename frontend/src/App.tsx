import { Plus } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { toast, Toaster } from 'sonner'
import { ApiError } from './api/client'
import type { Ticket, TicketStatus } from './api/schemas'
import { AppHeader } from './components/AppHeader'
import { QueueMeter } from './components/QueueMeter'
import { TicketList } from './components/TicketList'
import { TicketToolbar } from './components/TicketToolbar'
import { useCurrentUser, useSignOut } from './hooks/useAuth'
import { useHotkeys } from './hooks/useHotkeys'
import { useTheme } from './hooks/useTheme'
import { useChangeTicketStatus, useDeleteTicket, useTicketList, useTicketSummary } from './hooks/useTickets'
import { useUrlFilters } from './hooks/useUrlFilters'
import { onSessionExpired } from './lib/authEvents'
import { describeError } from './lib/errors'
import { formatTicketNumber, pluralize } from './lib/format'
import { STATUS_LABEL } from './lib/labels'

const PAGE_SIZE = 10

// Dialogs (and the form libraries they use) load on first use, keeping the initial download small.
const AuthDialog = lazy(() => import('./components/AuthDialog').then((m) => ({ default: m.AuthDialog })))
const CreateTicketDialog = lazy(() =>
  import('./components/CreateTicketDialog').then((m) => ({ default: m.CreateTicketDialog })),
)
const DeleteTicketDialog = lazy(() =>
  import('./components/DeleteTicketDialog').then((m) => ({ default: m.DeleteTicketDialog })),
)
const TicketDrawer = lazy(() => import('./components/TicketDrawer').then((m) => ({ default: m.TicketDrawer })))

export default function App() {
  const { preference, cycleTheme } = useTheme()
  const { filters, updateFilters, clearFilters } = useUrlFilters()
  const currentUser = useCurrentUser()
  const signOut = useSignOut()
  const user = currentUser.data
  const canEdit = Boolean(user)

  const tickets = useTicketList({ ...filters, pageSize: PAGE_SIZE })
  const summary = useTicketSummary()
  const changeStatus = useChangeTicketStatus()
  const deleteTicket = useDeleteTicket()

  const [createOpen, setCreateOpen] = useState(false)
  const [openTicketId, setOpenTicketId] = useState<number | null>(null)
  const [ticketToDelete, setTicketToDelete] = useState<Ticket | null>(null)
  const [highlightedId, setHighlightedId] = useState<number | null>(null)
  const [auth, setAuth] = useState<{ open: boolean; reason: string | null }>({ open: false, reason: null })
  const searchRef = useRef<HTMLInputElement>(null)

  const requestSignIn = useCallback((reason: string | null = null) => setAuth({ open: true, reason }), [])

  // Editing actions ask signed-out visitors to sign in first.
  const startCreate = useCallback(() => {
    if (canEdit) setCreateOpen(true)
    else requestSignIn('Sign in to create tickets.')
  }, [canEdit, requestSignIn])

  useHotkeys({
    '/': () => searchRef.current?.focus(),
    n: startCreate,
  })

  // The data layer raises this when the API answers 401 to an edit (expired or missing session).
  useEffect(
    () =>
      onSessionExpired(() => {
        toast.error('Your session has ended.')
        requestSignIn('Your session has ended. Sign in again to keep working.')
      }),
    [requestSignIn],
  )

  // Briefly mark a newly created ticket so the eye finds it.
  useEffect(() => {
    if (highlightedId === null) return
    const timer = window.setTimeout(() => setHighlightedId(null), 2400)
    return () => window.clearTimeout(timer)
  }, [highlightedId])

  // If the current page became empty (e.g. after deletes), step back to the last page that exists.
  const listData = tickets.data
  useEffect(() => {
    if (listData && listData.items.length === 0 && listData.total_count > 0 && filters.page > 1) {
      updateFilters({ page: Math.max(1, listData.total_pages) }, 'replace')
    }
  }, [listData, filters.page, updateFilters])

  const handleChangeStatus = (ticket: Ticket, status: TicketStatus) => {
    changeStatus.mutate(
      { ticket, status },
      {
        onSuccess: (updated) =>
          toast.success(`${formatTicketNumber(updated.id)} moved to ${STATUS_LABEL[updated.status].toLowerCase()}`),
        onError: (error) => {
          if (error instanceof ApiError && error.isUnauthorized) return // handled by the session-expired flow
          toast.error(
            error instanceof ApiError && error.isConflict
              ? 'Someone else changed this ticket first. The list now shows their version.'
              : describeError(error).title,
          )
        },
      },
    )
  }

  const handleConfirmDelete = (ticket: Ticket) => {
    setTicketToDelete(null)
    setOpenTicketId((current) => (current === ticket.id ? null : current))
    deleteTicket.mutate(ticket, {
      onSuccess: () => toast.success(`Deleted ${formatTicketNumber(ticket.id)}`),
      onError: (error) => {
        if (error instanceof ApiError && error.isUnauthorized) return
        toast.error(describeError(error).title)
      },
    })
  }

  const filtersActive = filters.status !== null || filters.priority !== null || filters.search !== ''
  const counts = summary.data?.by_status

  return (
    <div className="app">
      <a className="skip-link" href="#tickets">
        Skip to tickets
      </a>

      {import.meta.env.MODE === 'demo' && (
        <p className="demo-banner">Demo mode: data lives in this browser tab and resets when you reload.</p>
      )}

      <AppHeader
        user={user}
        themePreference={preference}
        onCycleTheme={cycleTheme}
        onSignIn={() => requestSignIn()}
        onSignOut={() =>
          signOut.mutate(undefined, {
            onSuccess: () => toast.success('Signed out'),
            onError: (error) => toast.error(describeError(error).title),
          })
        }
        signingOut={signOut.isPending}
      />

      <main className="page" id="tickets" tabIndex={-1}>
        <div className="page__head">
          <div>
            <h1 className="page__title">Support queue</h1>
            <p className="page__subtitle" aria-live="polite">
              {counts
                ? `${pluralize(counts.open, 'ticket')} waiting, ${counts.in_progress} being worked on.`
                : 'Loading the queue…'}
            </p>
          </div>
          <button type="button" className="button button--primary" onClick={startCreate}>
            <Plus size={18} aria-hidden="true" />
            New ticket
            <kbd className="button__kbd" aria-hidden="true">
              N
            </kbd>
          </button>
        </div>

        <QueueMeter
          summary={summary.data}
          isLoading={summary.isPending}
          activeStatus={filters.status}
          activePriority={filters.priority}
          onStatusChange={(status) => updateFilters({ status })}
          onPriorityChange={(priority) => updateFilters({ priority })}
        />

        <TicketToolbar
          searchRef={searchRef}
          status={filters.status}
          search={filters.search}
          onStatusChange={(status) => updateFilters({ status })}
          onSearchChange={(search) => updateFilters({ search }, 'replace')}
        />

        <TicketList
          page={tickets.data}
          isPending={tickets.isPending}
          isFetching={tickets.isFetching}
          error={tickets.error}
          onRetry={() => void tickets.refetch()}
          canEdit={canEdit}
          filtersActive={filtersActive}
          highlightedId={highlightedId}
          onOpen={(ticket) => setOpenTicketId(ticket.id)}
          onChangeStatus={handleChangeStatus}
          onDelete={setTicketToDelete}
          onClearFilters={clearFilters}
          onCreate={startCreate}
          onPageChange={(page) => updateFilters({ page })}
        />
      </main>

      <Suspense fallback={null}>
        {createOpen && (
          <CreateTicketDialog
            open={createOpen}
            onOpenChange={setCreateOpen}
            onCreated={(ticket) => {
              setHighlightedId(ticket.id)
              toast.success(`Created ${formatTicketNumber(ticket.id)}`, {
                action: { label: 'Open', onClick: () => setOpenTicketId(ticket.id) },
              })
            }}
          />
        )}

        {openTicketId !== null && (
          <TicketDrawer
            ticketId={openTicketId}
            canEdit={canEdit}
            onClose={() => setOpenTicketId(null)}
            onRequestSignIn={() => requestSignIn('Sign in to edit tickets.')}
            onDelete={setTicketToDelete}
          />
        )}

        {ticketToDelete !== null && (
          <DeleteTicketDialog
            ticket={ticketToDelete}
            onCancel={() => setTicketToDelete(null)}
            onConfirm={handleConfirmDelete}
          />
        )}

        {auth.open && (
          <AuthDialog
            open={auth.open}
            reason={auth.reason}
            onOpenChange={(open) => setAuth((current) => ({ open, reason: open ? current.reason : null }))}
          />
        )}
      </Suspense>

      <Toaster position="bottom-right" theme={preference} closeButton toastOptions={{ className: 'toast' }} />
    </div>
  )
}
