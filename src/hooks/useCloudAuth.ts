import { useCallback, useEffect, useState } from 'react'
import {
  clearCloudSession,
  getValidCloudSession,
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

  useEffect(() => {
    void getValidCloudSession().then((next) => {
      setSession(next)
      if (!next && loadCloudSession() === null) {
        // stale session was cleared during refresh attempt
      }
    })
  }, [])

  const clearError = useCallback(() => setError(''), [])

  const login = useCallback(async (accountName: string, password: string) => {
    setBusy(true)
    setError('')
    try {
      const next = await loginCloud(accountName.trim(), password)
      setSession(next)
      return true
    } catch (err) {
      const status = (err as { status?: number }).status
      if (status === 429) setError('Too many attempts. Please wait a moment and try again.')
      else setError(err instanceof Error ? err.message : 'Login failed.')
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
