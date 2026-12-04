import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from './test/renderApp'

const ticketRows = () => within(screen.getByRole('list', { name: 'Tickets' })).getAllByRole('listitem')

describe('App', () => {
  it('shows a loading state, then the tickets and the summary from the API', async () => {
    renderApp()

    expect(screen.getByText('Loading tickets…')).toBeInTheDocument()

    expect(await screen.findByRole('button', { name: 'VPN disconnects every hour for the Berlin office' })).toBeInTheDocument()
    expect(ticketRows()).toHaveLength(10) // first page of 12 seeded tickets
    expect(screen.getByText('1–10 of 12')).toBeInTheDocument()
    expect(await screen.findByText('6 tickets waiting, 3 being worked on.')).toBeInTheDocument()
  })

  it('filters by status and keeps the filter in the URL', async () => {
    const { user } = renderApp()
    await screen.findByText('1–10 of 12')

    await user.click(screen.getByRole('button', { name: 'Closed' }))

    await waitFor(() => expect(ticketRows()).toHaveLength(3))
    expect(window.location.search).toBe('?status=closed')
    for (const row of ticketRows()) {
      expect(within(row).getByText('Closed')).toBeInTheDocument()
    }
  })

  it('searches titles (debounced) and offers to clear filters when nothing matches', async () => {
    const { user } = renderApp()
    await screen.findByText('1–10 of 12')

    await user.type(screen.getByRole('searchbox', { name: 'Search ticket titles' }), 'printer')
    await waitFor(() => expect(ticketRows()).toHaveLength(1))
    expect(window.location.search).toBe('?q=printer')

    await user.type(screen.getByRole('searchbox', { name: 'Search ticket titles' }), ' nothing')
    expect(await screen.findByText('No tickets match these filters.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(ticketRows()).toHaveLength(10))
  })

  it('shows a clear error with a retry button when the API fails', async () => {
    let fail = true
    const failingList = http.get('/api/tickets', () =>
      fail
        ? HttpResponse.json(
            { title: 'Database unavailable.', status: 500 },
            { status: 500, headers: { 'Content-Type': 'application/problem+json' } },
          )
        : undefined, // fall through to the normal mock API
    )
    const { user } = renderApp({ overrides: [failingList] })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Database unavailable.')

    fail = false
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('1–10 of 12')).toBeInTheDocument()
  })

  it('asks signed-out visitors to sign in before creating a ticket', async () => {
    const { user } = renderApp()
    await screen.findByText('1–10 of 12')

    await user.click(screen.getByRole('button', { name: /New ticket/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Sign in' })
    expect(within(dialog).getByText('Sign in to create tickets.')).toBeInTheDocument()
  })

  it('lets a signed-in agent create a ticket, which then appears in the list and summary', async () => {
    const { user, db } = renderApp({ signedIn: true })
    await screen.findByText('1–10 of 12')

    await user.click(await screen.findByRole('button', { name: /New ticket/ }))
    const dialog = await screen.findByRole('dialog', { name: 'New ticket' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Keyboard missing the Q key')
    await user.click(within(dialog).getByRole('radio', { name: /High/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Create ticket' }))

    expect(await screen.findByRole('button', { name: 'Keyboard missing the Q key' })).toBeInTheDocument()
    expect(db.tickets.at(-1)).toMatchObject({ title: 'Keyboard missing the Q key', priority: 'high', status: 'open' })
    expect(await screen.findByText('7 tickets waiting, 3 being worked on.')).toBeInTheDocument()
  })
})
