import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_RESET_MS = 6000

/**
 * Two-step confirmation for the destructive "log out and delete this device's
 * journal" action.
 *
 * The state is component-local on purpose: closing the dialog, leaving the
 * mobile account screen or reloading the page drops it. It also reverts after a
 * short idle period and whenever the browser tab is hidden, so an armed
 * destructive button is never left behind for the next person.
 */
export function useLogoutConfirm(resetMs = DEFAULT_RESET_MS) {
  const [confirming, setConfirming] = useState(false)
  const confirmRef = useRef<HTMLButtonElement>(null)

  const request = useCallback(() => setConfirming(true), [])
  const cancel = useCallback(() => setConfirming(false), [])

  useEffect(() => {
    if (!confirming) return
    confirmRef.current?.focus()

    const timer = window.setTimeout(() => setConfirming(false), resetMs)
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') setConfirming(false)
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [confirming, resetMs])

  return { confirming, confirmRef, request, cancel }
}
