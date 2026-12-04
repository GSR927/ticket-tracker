import { useEffect, useState } from 'react'
import { TICKET_STATUSES, type TicketPriority, type TicketStatus, type TicketSummary } from '../api/schemas'
import { PRIORITIES_BY_URGENCY, PRIORITY_LABEL, STATUS_LABEL } from '../lib/labels'
import { pluralize } from '../lib/format'
import { PriorityMark } from './Badges'

interface QueueMeterProps {
  summary: TicketSummary | undefined
  isLoading: boolean
  activeStatus: TicketStatus | null
  activePriority: TicketPriority | null
  onStatusChange: (status: TicketStatus | null) => void
  onPriorityChange: (priority: TicketPriority | null) => void
}

/**
 * The summary panel (fed by GET /api/tickets/summary). A stacked bar shows how the queue splits by
 * status; every segment and legend entry is also a filter toggle for the list below.
 */
export function QueueMeter({
  summary,
  isLoading,
  activeStatus,
  activePriority,
  onStatusChange,
  onPriorityChange,
}: QueueMeterProps) {
  // Segments start at zero width and grow to their share once data arrives — the page's one
  // orchestrated entrance. Later changes (e.g. closing a ticket) animate the same way.
  const [grown, setGrown] = useState(false)
  useEffect(() => {
    if (!summary || grown) return
    const frame = window.requestAnimationFrame(() => setGrown(true))
    return () => window.cancelAnimationFrame(frame)
  }, [summary, grown])

  const total = summary?.total ?? 0
  const toggleStatus = (status: TicketStatus) => onStatusChange(activeStatus === status ? null : status)
  const togglePriority = (priority: TicketPriority) => onPriorityChange(activePriority === priority ? null : priority)
  const maxPriorityCount = summary ? Math.max(1, ...Object.values(summary.by_priority)) : 1

  return (
    <section className="meter" aria-labelledby="meter-heading" aria-busy={isLoading}>
      <h2 id="meter-heading" className="visually-hidden">
        Queue summary
      </h2>

      <div className="meter__bar" data-empty={summary !== undefined && total === 0} data-loading={isLoading}>
        {summary &&
          total > 0 &&
          TICKET_STATUSES.map((status) => {
            const count = summary.by_status[status]
            return (
              <button
                key={status}
                type="button"
                className="meter__segment"
                data-status={status}
                data-dimmed={activeStatus !== null && activeStatus !== status}
                style={{ flexGrow: grown ? count : 0 }}
                tabIndex={-1} /* the legend below is the keyboard path to the same filters */
                aria-hidden="true"
                onClick={() => toggleStatus(status)}
                title={`${STATUS_LABEL[status]}: ${count}`}
              />
            )
          })}
        {summary && total === 0 && <span className="meter__empty-label">No tickets in the queue</span>}
      </div>

      <fieldset className="meter__legend">
        <legend className="visually-hidden">Filter by status</legend>
        {TICKET_STATUSES.map((status) => {
          const count = summary?.by_status[status] ?? 0
          const share = total > 0 ? Math.round((count / total) * 100) : 0
          return (
            <button
              key={status}
              type="button"
              className="meter__key"
              data-status={status}
              aria-pressed={activeStatus === status}
              onClick={() => toggleStatus(status)}
            >
              <span className="meter__swatch" aria-hidden="true" />
              <span className="meter__key-label">{STATUS_LABEL[status]}</span>
              <span className="meter__count">{summary ? count : '–'}</span>
              {summary && total > 0 && <span className="meter__share">{share}%</span>}
            </button>
          )
        })}
      </fieldset>

      <fieldset className="meter__priorities">
        <legend className="visually-hidden">Filter by priority</legend>
        {PRIORITIES_BY_URGENCY.map((priority) => {
          const count = summary?.by_priority[priority] ?? 0
          return (
            <button
              key={priority}
              type="button"
              className="meter__priority"
              data-priority={priority}
              aria-pressed={activePriority === priority}
              aria-label={`${PRIORITY_LABEL[priority]} priority: ${pluralize(count, 'ticket')}`}
              onClick={() => togglePriority(priority)}
            >
              <PriorityMark priority={priority} />
              <span className="meter__priority-track" aria-hidden="true">
                <span
                  className="meter__priority-fill"
                  style={{ transform: `scaleX(${grown && summary ? count / maxPriorityCount : 0})` }}
                />
              </span>
              <span className="meter__count">{summary ? count : '–'}</span>
            </button>
          )
        })}
      </fieldset>
    </section>
  )
}
