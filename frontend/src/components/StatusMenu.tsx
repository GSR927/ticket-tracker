import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check, ChevronDown } from 'lucide-react'
import { TICKET_STATUSES, type TicketStatus } from '../api/schemas'
import { STATUS_LABEL } from '../lib/labels'

interface StatusMenuProps {
  status: TicketStatus
  ticketLabel: string
  onChange: (status: TicketStatus) => void
}

function isStatus(value: string): value is TicketStatus {
  return (TICKET_STATUSES as readonly string[]).includes(value)
}

/** The status pill doubles as the control to change status (keyboard and screen-reader friendly via Radix). */
export function StatusMenu({ status, ticketLabel, onChange }: StatusMenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="status-badge status-badge--button"
          data-status={status}
          aria-label={`${ticketLabel} status: ${STATUS_LABEL[status]}. Change status`}
        >
          <span className="status-badge__dot" aria-hidden="true" />
          {STATUS_LABEL[status]}
          <ChevronDown size={14} aria-hidden="true" className="status-badge__chevron" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="start" sideOffset={6} collisionPadding={12}>
          <DropdownMenu.Label className="menu__label">Change status</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={status}
            onValueChange={(value) => {
              if (isStatus(value) && value !== status) onChange(value)
            }}
          >
            {TICKET_STATUSES.map((option) => (
              <DropdownMenu.RadioItem key={option} value={option} className="menu__item" data-status={option}>
                <span className="status-badge__dot" aria-hidden="true" />
                {STATUS_LABEL[option]}
                <DropdownMenu.ItemIndicator className="menu__check">
                  <Check size={14} aria-hidden="true" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
