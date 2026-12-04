import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Ellipsis, PanelRightOpen, Trash2 } from 'lucide-react'
import { m, useReducedMotion } from 'motion/react'
import type { Ticket, TicketStatus } from '../api/schemas'
import { formatAbsolute, formatRelative, formatTicketNumber } from '../lib/format'
import { PriorityMark, StatusBadge } from './Badges'
import { StatusMenu } from './StatusMenu'

interface TicketRowProps {
  ticket: Ticket
  canEdit: boolean
  highlighted: boolean
  onOpen: (ticket: Ticket) => void
  onChangeStatus: (ticket: Ticket, status: TicketStatus) => void
  onDelete: (ticket: Ticket) => void
}

export function TicketRow({ ticket, canEdit, highlighted, onOpen, onChangeStatus, onDelete }: TicketRowProps) {
  const reduceMotion = useReducedMotion()
  const number = formatTicketNumber(ticket.id)

  return (
    <m.li
      layout={reduceMotion ? false : 'position'}
      initial={reduceMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 520, damping: 42 }}
      className="ticket"
      data-highlighted={highlighted}
      data-status={ticket.status}
    >
      <div className="ticket__stub">
        <span className="ticket__number">{number}</span>
        <PriorityMark priority={ticket.priority} />
      </div>

      <div className="ticket__body">
        <button type="button" className="ticket__title" onClick={() => onOpen(ticket)}>
          {ticket.title}
        </button>
        {ticket.description && <p className="ticket__excerpt">{ticket.description}</p>}
      </div>

      <div className="ticket__status">
        {canEdit ? (
          <StatusMenu status={ticket.status} ticketLabel={number} onChange={(status) => onChangeStatus(ticket, status)} />
        ) : (
          <StatusBadge status={ticket.status} />
        )}
      </div>

      <time className="ticket__time" dateTime={ticket.updated_at} title={`Updated ${formatAbsolute(ticket.updated_at)}`}>
        {formatRelative(ticket.updated_at)}
      </time>

      <div className="ticket__actions">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" className="icon-button" aria-label={`More actions for ${number}`}>
              <Ellipsis size={18} aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu" align="end" sideOffset={6} collisionPadding={12}>
              <DropdownMenu.Item className="menu__item" onSelect={() => onOpen(ticket)}>
                <PanelRightOpen size={16} aria-hidden="true" />
                {canEdit ? 'Open and edit' : 'Open details'}
              </DropdownMenu.Item>
              {canEdit && (
                <>
                  <DropdownMenu.Separator className="menu__separator" />
                  <DropdownMenu.Item className="menu__item menu__item--danger" onSelect={() => onDelete(ticket)}>
                    <Trash2 size={16} aria-hidden="true" />
                    Delete ticket…
                  </DropdownMenu.Item>
                </>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </m.li>
  )
}
