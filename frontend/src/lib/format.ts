/** Ticket numbers are shown zero-padded (#0042) so they line up in lists. */
export function formatTicketNumber(id: number): string {
  return `#${String(id).padStart(4, '0')}`
}

const relativeFormatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const absoluteFormatter = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
]

/** "5 minutes ago", "yesterday", "just now". */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000)
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) {
      return relativeFormatter.format(Math.round(seconds / size), unit)
    }
  }
  return 'just now'
}

/** "Jan 5, 2026, 9:00 AM" in the viewer's time zone. */
export function formatAbsolute(iso: string): string {
  return absoluteFormatter.format(new Date(iso))
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}
