import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { Ticket } from '../api/schemas'
import { useCreateTicket } from '../hooks/useTickets'
import { TicketForm } from './TicketForm'

interface CreateTicketDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (ticket: Ticket) => void
}

export function CreateTicketDialog({ open, onOpenChange, onCreated }: CreateTicketDialogProps) {
  const createTicket = useCreateTicket()

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog">
          <div className="dialog__header">
            <div>
              <Dialog.Title className="dialog__title">New ticket</Dialog.Title>
              <Dialog.Description className="dialog__description">
                Describe the issue so whoever picks it up can start right away.
              </Dialog.Description>
            </div>
          </div>

          <TicketForm
            mode="create"
            defaultValues={{ title: '', description: '', priority: 'medium', status: 'open' }}
            submitLabel="Create ticket"
            pendingLabel="Creating…"
            onCancel={() => onOpenChange(false)}
            onSubmit={async (values) => {
              const ticket = await createTicket.mutateAsync({
                title: values.title,
                description: values.description || null,
                priority: values.priority,
              })
              onOpenChange(false)
              onCreated(ticket)
            }}
          />

          {/* Placed last so Radix moves focus to the first form field when the dialog opens. */}
          <Dialog.Close asChild>
            <button type="button" className="icon-button dialog__close" aria-label="Close">
              <X size={18} aria-hidden="true" />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
