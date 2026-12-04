import { useEffect, useRef } from 'react'

type HotkeyMap = Partial<Record<string, () => void>>

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/**
 * Single-key shortcuts ("/" to search, "n" for a new ticket). They are ignored while the user is
 * typing in a field, when a modifier key is held, or while a dialog is open.
 */
export function useHotkeys(map: HotkeyMap): void {
  const mapRef = useRef(map)

  useEffect(() => {
    mapRef.current = map
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return

      const handler = mapRef.current[event.key]
      if (handler) {
        event.preventDefault()
        handler()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
