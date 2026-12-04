import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type Ref } from 'react'
import { TICKET_STATUSES, type TicketStatus } from '../api/schemas'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { STATUS_LABEL } from '../lib/labels'

interface TicketToolbarProps {
  status: TicketStatus | null
  search: string
  onStatusChange: (status: TicketStatus | null) => void
  onSearchChange: (search: string) => void
  searchRef?: Ref<HTMLInputElement>
}

/** Search box (debounced) and status tabs. Both drive the list through the URL filters. */
export function TicketToolbar({ status, search, onStatusChange, onSearchChange, searchRef }: TicketToolbarProps) {
  const [draft, setDraft] = useState(search)
  const debounced = useDebouncedValue(draft, 300)

  // Latest props in a ref, so the effect below runs only when the debounced text changes.
  const latest = useRef({ search, onSearchChange })
  useEffect(() => {
    latest.current = { search, onSearchChange }
  })

  // Push the debounced text up once it settles.
  useEffect(() => {
    if (debounced !== latest.current.search) {
      latest.current.onSearchChange(debounced)
    }
  }, [debounced])

  // Keep the box in sync when filters change elsewhere (back button, "Clear filters"). Adjusting
  // state during render is React's recommended pattern for "reset state when a prop changes".
  const [syncedSearch, setSyncedSearch] = useState(search)
  if (search !== syncedSearch) {
    setSyncedSearch(search)
    setDraft(search)
  }

  const tabs: Array<{ value: TicketStatus | null; label: string }> = [
    { value: null, label: 'All' },
    ...TICKET_STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] })),
  ]

  return (
    <div className="toolbar">
      <div className="search">
        <Search className="search__icon" size={18} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          className="search__input"
          placeholder="Search titles"
          aria-label="Search ticket titles"
          maxLength={100}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && draft) {
              event.preventDefault()
              setDraft('')
            }
          }}
        />
        {draft ? (
          <button type="button" className="search__clear" onClick={() => setDraft('')} aria-label="Clear search">
            <X size={16} aria-hidden="true" />
          </button>
        ) : (
          <kbd className="search__hint" aria-hidden="true">
            /
          </kbd>
        )}
      </div>

      <fieldset className="tabs">
        <legend className="visually-hidden">Show tickets by status</legend>
        {tabs.map((tab) => (
          <button
            key={tab.label}
            type="button"
            className="tabs__tab"
            aria-pressed={status === tab.value}
            onClick={() => onStatusChange(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </fieldset>
    </div>
  )
}
