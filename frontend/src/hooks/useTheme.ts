import { useCallback, useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'ticket-tracker:theme'
const ORDER: readonly ThemePreference[] = ['system', 'light', 'dark']

/** Browser storage can be unavailable (privacy modes, sandboxed frames), so every access is guarded. */
function readPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  } catch {
    return 'system'
  }
}

function savePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') {
      window.localStorage.removeItem(STORAGE_KEY)
    } else {
      window.localStorage.setItem(STORAGE_KEY, preference)
    }
  } catch {
    // Not being able to remember the choice is fine; the theme still applies for this visit.
  }
}

/** Applies the theme before React renders, to avoid a flash of the wrong colours. */
export function applyStoredTheme(): void {
  applyTheme(readPreference())
}

function applyTheme(preference: ThemePreference): void {
  const root = document.documentElement
  if (preference === 'system') {
    delete root.dataset.theme
  } else {
    root.dataset.theme = preference
  }
}

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(readPreference)

  useEffect(() => {
    applyTheme(preference)
    savePreference(preference)
  }, [preference])

  const cycleTheme = useCallback(() => {
    setPreference((current) => ORDER[(ORDER.indexOf(current) + 1) % ORDER.length] ?? 'system')
  }, [])

  return { preference, cycleTheme }
}
