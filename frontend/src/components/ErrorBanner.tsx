import { CircleAlert, RefreshCw } from 'lucide-react'
import { describeError } from '../lib/errors'

interface ErrorBannerProps {
  error: unknown
  onRetry?: () => void
  retrying?: boolean
}

export function ErrorBanner({ error, onRetry, retrying = false }: ErrorBannerProps) {
  const { title, detail } = describeError(error)
  return (
    <div className="error-banner" role="alert">
      <CircleAlert className="error-banner__icon" aria-hidden="true" size={20} />
      <div className="error-banner__text">
        <p className="error-banner__title">{title}</p>
        {detail && <p className="error-banner__detail">{detail}</p>}
      </div>
      {onRetry && (
        <button type="button" className="button button--quiet" onClick={onRetry} disabled={retrying}>
          <RefreshCw size={16} aria-hidden="true" className={retrying ? 'spin' : undefined} />
          Try again
        </button>
      )}
    </div>
  )
}
