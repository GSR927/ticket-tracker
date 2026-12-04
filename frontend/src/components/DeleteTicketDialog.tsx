import * as AlertDialog from '@radix-ui/react-alert-dialog'
import type { Ticket } from '../api/schemas'
import { formatTicketNumber } from '../lib/format'

interface DeleteTicketDialogProps {
  ticket: Ticket | null
  onCancel: () => void
  onConfirm: (ticket: Ticket) => void
}

/** Deleting can't be undone, so it always asks first (and the safe choice has focus). */
export function DeleteTicketDialog({ ticket, onCancel, onConfirm }: DeleteTicketDialogProps) {
  return (
    <AlertDialog.Root open={ticket !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay" />
        <AlertDialog.Content className="dialog dialog--narrow">
          {ticket && (
            <>
              <AlertDialog.Title className="dialog__title">Delete ticket {formatTicketNumber(ticket.id)}?</AlertDialog.Title>
              <AlertDialog.Description className="dialog__description">
                “{ticket.title}” will be removed for everyone. This can’t be undone.
              </AlertDialog.Description>
              <div className="form__actions">
                <AlertDialog.Cancel asChild>
                  <button type="button" className="button button--quiet">
                    Keep ticket
                  </button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <button type="button" className="button button--danger" onClick={() => onConfirm(ticket)}>
                    Delete ticket
                  </button>
                </AlertDialog.Action>
              </div>
            </>
          )}
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
