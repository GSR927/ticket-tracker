import type { Ticket, TicketPriority, TicketStatus, User } from '../api/schemas'

/**
 * An in-memory stand-in for the real API's database, used by the frontend tests and by demo mode.
 * It follows the same rules as the backend (validation, newest-first order, optimistic concurrency)
 * so the UI behaves the same against either.
 */
export interface MockDatabase {
  tickets: Ticket[]
  users: Array<User & { password: string }>
  sessionUserId: number | null
  nextTicketId: number
  nextUserId: number
  versionCounter: number
}

const SEED: Array<[string, string | null, TicketStatus, TicketPriority, number]> = [
  ['VPN disconnects every hour for the Berlin office', 'Started after Monday’s firewall update. Affects roughly 20 people.', 'in_progress', 'high', 18],
  ['Invoice PDF shows the wrong VAT rate', 'Customer #88213 was charged 19% instead of 7% on reduced-rate items.', 'open', 'high', 40],
  ['Password reset e-mail lands in spam', 'Outlook.com and Hotmail addresses only.', 'open', 'medium', 95],
  ['Add dark mode to the customer portal', null, 'open', 'low', 180],
  ['Printer on floor 3 jams on duplex jobs', 'Paper tray 2. Error code J-204.', 'in_progress', 'medium', 260],
  ['CSV export cuts off at 10,000 rows', 'Reports > Orders > Export. No error message shown.', 'open', 'medium', 420],
  ['New starter needs Salesforce licence', 'Starts on the 12th, sales team.', 'closed', 'low', 900],
  ['Mobile app crashes when uploading a receipt photo', 'Android 15, app version 4.2.1. Reproducible every time.', 'open', 'high', 1300],
  ['Meeting room screen won’t mirror from Macs', null, 'closed', 'medium', 2100],
  ['Typo on the pricing page (“anual” plan)', null, 'closed', 'low', 3000],
  ['Two-factor codes arrive late by SMS', 'Delays of 2–5 minutes reported in India and Brazil.', 'in_progress', 'high', 4200],
  ['Shared drive shows files as read-only', 'Finance folder only, since the permissions clean-up.', 'open', 'medium', 6000],
]

export function createVersion(db: MockDatabase): string {
  db.versionCounter += 1
  return btoa(`v${String(db.versionCounter).padStart(7, '0')}`)
}

/** A fresh database. Pass `seed: false` for an empty queue. */
export function createMockDatabase({ seed = true, now = new Date() }: { seed?: boolean; now?: Date } = {}): MockDatabase {
  const db: MockDatabase = {
    tickets: [],
    users: [],
    sessionUserId: null,
    nextTicketId: 1,
    nextUserId: 1,
    versionCounter: 0,
  }

  if (seed) {
    // Oldest first, so ids grow with creation time just like the real identity column.
    for (const [title, description, status, priority, minutesAgo] of [...SEED].reverse()) {
      const created = new Date(now.getTime() - minutesAgo * 60_000).toISOString()
      db.tickets.push({
        id: db.nextTicketId++,
        title,
        description,
        status,
        priority,
        created_at: created,
        updated_at: created,
        version: createVersion(db),
      })
    }
  }

  return db
}
