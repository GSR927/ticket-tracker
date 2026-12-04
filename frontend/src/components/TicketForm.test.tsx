import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { TicketForm } from './TicketForm'

function renderForm(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  render(
    <TicketForm
      mode="create"
      defaultValues={{ title: '', description: '', priority: 'medium', status: 'open' }}
      submitLabel="Create ticket"
      pendingLabel="Creating…"
      onSubmit={onSubmit}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

const titleInput = () => screen.getByRole('textbox', { name: 'Title' })

describe('TicketForm (client-side validation)', () => {
  it('requires a title and does not submit without one', async () => {
    const { onSubmit, user } = renderForm()

    await user.click(screen.getByRole('button', { name: 'Create ticket' }))

    expect(await screen.findByText('Add a title so the team knows what this is about.')).toBeInTheDocument()
    expect(titleInput()).toHaveAttribute('aria-invalid', 'true')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('treats a whitespace-only title as empty', async () => {
    const { onSubmit, user } = renderForm()

    await user.type(titleInput(), '    ')
    await user.click(screen.getByRole('button', { name: 'Create ticket' }))

    expect(await screen.findByText('Add a title so the team knows what this is about.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects titles longer than 120 characters and shows the counter', async () => {
    const { onSubmit, user } = renderForm()

    await user.click(titleInput())
    await user.paste('x'.repeat(121))
    await user.click(screen.getByRole('button', { name: 'Create ticket' }))

    expect(await screen.findByText('Keep the title to 120 characters or fewer.')).toBeInTheDocument()
    expect(screen.getByText('121/120')).toHaveAttribute('data-over-limit', 'true')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits trimmed values with the chosen priority', async () => {
    const { onSubmit, user } = renderForm()

    await user.type(titleInput(), '  Printer jammed  ')
    await user.type(screen.getByRole('textbox', { name: /Description/ }), '  Tray 2  ')
    await user.click(screen.getByRole('radio', { name: /High/ }))
    await user.click(screen.getByRole('button', { name: 'Create ticket' }))

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Printer jammed',
      description: 'Tray 2',
      priority: 'high',
      status: 'open',
    })
  })

  it('shows field errors returned by the server next to the field', async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError(400, 'One or more validation errors occurred.', undefined, { title: ['Title is already used.'] }),
    )
    const { user } = renderForm(onSubmit)

    await user.type(titleInput(), 'Duplicate')
    await user.click(screen.getByRole('button', { name: 'Create ticket' }))

    expect(await screen.findByText('Title is already used.')).toBeInTheDocument()
  })
})
