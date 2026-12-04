import { LogIn, LogOut, Monitor, Moon, Sun, Ticket } from 'lucide-react'
import type { User } from '../api/schemas'
import type { ThemePreference } from '../hooks/useTheme'

interface AppHeaderProps {
  user: User | null | undefined
  themePreference: ThemePreference
  onCycleTheme: () => void
  onSignIn: () => void
  onSignOut: () => void
  signingOut: boolean
}

const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } as const
const THEME_NEXT: Record<ThemePreference, string> = {
  system: 'Use light theme',
  light: 'Use dark theme',
  dark: 'Match system theme',
}

export function AppHeader({ user, themePreference, onCycleTheme, onSignIn, onSignOut, signingOut }: AppHeaderProps) {
  const ThemeIcon = THEME_ICON[themePreference]

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a className="brand" href="/" aria-label="Ticket Tracker home">
          <Ticket className="brand__mark" size={22} aria-hidden="true" />
          <span className="brand__name">Ticket Tracker</span>
        </a>

        <div className="topbar__actions">
          <button
            type="button"
            className="icon-button"
            onClick={onCycleTheme}
            aria-label={THEME_NEXT[themePreference]}
            title={THEME_NEXT[themePreference]}
          >
            <ThemeIcon size={18} aria-hidden="true" />
          </button>

          {user === undefined ? (
            <span className="topbar__placeholder" aria-hidden="true" />
          ) : user ? (
            <div className="session">
              <span className="session__avatar" aria-hidden="true">
                {user.email.charAt(0).toUpperCase()}
              </span>
              <span className="session__email" title={user.email}>
                {user.email}
              </span>
              <button type="button" className="button button--quiet" onClick={onSignOut} disabled={signingOut}>
                <LogOut size={16} aria-hidden="true" />
                <span className="hide-sm">Sign out</span>
              </button>
            </div>
          ) : (
            <button type="button" className="button button--quiet" onClick={onSignIn}>
              <LogIn size={16} aria-hidden="true" />
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
