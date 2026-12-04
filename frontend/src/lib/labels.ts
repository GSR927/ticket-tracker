import type { TicketPriority, TicketStatus } from '../api/schemas'

export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  closed: 'Closed',
}

export const PRIORITY_LABEL: Record<TicketPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
}

/** Display order for priority (most urgent first). */
export const PRIORITIES_BY_URGENCY: readonly TicketPriority[] = ['high', 'medium', 'low']
