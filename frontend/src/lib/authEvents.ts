/**
 * A tiny app-wide signal for "the session is missing or expired", raised by the data layer when the
 * API answers 401 and handled by the App, which opens the sign-in dialog.
 */
const target = new EventTarget()
const SESSION_EXPIRED = 'session-expired'

export function notifySessionExpired(): void {
  target.dispatchEvent(new Event(SESSION_EXPIRED))
}

export function onSessionExpired(listener: () => void): () => void {
  target.addEventListener(SESSION_EXPIRED, listener)
  return () => target.removeEventListener(SESSION_EXPIRED, listener)
}
