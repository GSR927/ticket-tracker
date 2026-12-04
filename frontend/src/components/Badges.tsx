import type { TicketPriority, TicketStatus } from '../api/schemas'
import { PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels'

const PRIORITY_LEVEL: Record<TicketPriority, number> = { low: 1, medium: 2, high: 3 }

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span className="status-badge" data-status={status}>
      <span className="status-badge__dot" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  )
}

/** Priority shown as 1–3 rising bars plus the word, so it never relies on colour alone. */
export function PriorityMark({ priority, showLabel = true }: { priority: TicketPriority; showLabel?: boolean }) {
  const level = PRIORITY_LEVEL[priority]
  return (
    <span className="priority" data-priority={priority} title={`${PRIORITY_LABEL[priority]} priority`}>
      <span className="priority__bars" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <span key={bar} className="priority__bar" data-on={bar <= level} />
        ))}
      </span>
      {showLabel ? <span>{PRIORITY_LABEL[priority]}</span> : <span className="visually-hidden">{PRIORITY_LABEL[priority]} priority</span>}
    </span>
  )
}
