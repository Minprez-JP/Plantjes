import { isNativeMobilePlatform } from './platform'
import { SecureSession } from './secureSession'

export const WEB_SESSION_KEY = 'plantjes.cloud.session.v1'

function webStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

/**
 * Remove tokens persisted by the earlier localStorage MVP. The web build must
 * never keep a cloud session in `localStorage`.
 */
export function clearLegacyWebSession(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(WEB_SESSION_KEY)
  } catch {
    // Legacy cleanup is best-effort; an unavailable store must not block sign-in.
  }
}

/**
 * Android keeps the session in an encrypted, app-private store so a cold start
 * stays signed in. The web stays session-scoped on purpose: closing the tab
 * signs the user out.
 */
export function readPersistedSession(): Promise<string | null> {
  if (!isNativeMobilePlatform()) {
    try {
      return Promise.resolve(webStorage()?.getItem(WEB_SESSION_KEY) ?? null)
    } catch {
      return Promise.resolve(null)
    }
  }
  return SecureSession.read()
    .then((result) => result?.value ?? null)
    .catch(() => null)
}

export function writePersistedSession(raw: string): Promise<void> {
  if (!isNativeMobilePlatform()) {
    try {
      webStorage()?.setItem(WEB_SESSION_KEY, raw)
    } catch {
      // Memory-only is still a valid secure fallback when storage is unavailable.
    }
    return Promise.resolve()
  }
  return SecureSession.write({ value: raw }).catch(() => {
    // The in-memory session still works if the native store rejects the write.
  })
}

export function removePersistedSession(): Promise<void> {
  if (!isNativeMobilePlatform()) {
    try {
      webStorage()?.removeItem(WEB_SESSION_KEY)
    } catch {
      // Nothing to clear when the web store is unavailable.
    }
    return Promise.resolve()
  }
  return SecureSession.remove().catch(() =>
    // If removal fails, overwrite the entry so a later cold start cannot restore
    // a session the user already signed out of.
    SecureSession.write({ value: '' }).catch(() => {
      // Memory is already cleared; the next sign-in overwrites the entry.
    }),
  )
}
