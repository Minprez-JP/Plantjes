import { useCallback, useState } from 'react'
import {
  clearCloudSession,
  isCloudConfigured,
  loadCloudSession,
  loginCloud,
  logoutCloud,
  type CloudSession,
} from '../lib/cloudAuth'

export interface CloudAuthState {
  session: CloudSession | null
  configured: boolean
  busy: boolean
  error: string
  login: (accountName: string, password: string) => Promise<boolean>
  logout: () => Promise<void>
  clearError: () => void
}

export function useCloudAuth(): CloudAuthState {
  const [session, setSession] = useState<CloudSession | null>(() => loadCloudSession())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const clearError = useCallback(() => setError(''), [])

  const login = useCallback(async (accountName: string, password: string) => {
    setBusy(true)
    setError('')
    try {
      const next = await loginCloud(accountName.trim(), password)
      setSession(next)
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed.'
      setError(message)
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  const logout = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const refreshToken = session?.tokens.refreshToken
      if (refreshToken) await logoutCloud(refreshToken)
      else clearCloudSession()
      setSession(null)
    } catch {
      clearCloudSession()
      setSession(null)
    } finally {
      setBusy(false)
    }
  }, [session])

  return {
    session,
    configured: isCloudConfigured(),
    busy,
    error,
    login,
    logout,
    clearError,
  }
}
