import { useCallback, useEffect, useState } from 'react'
import {
  clearCloudSession,
  getValidCloudSession,
  isCloudConfigured,
  loginCloud,
  logoutCloud,
  type CloudAuthIssue,
  type CloudSession,
} from '../lib/cloudAuth'
import { clearCloudSyncData } from '../lib/cloudSync'

export interface CloudAuthState {
  session: CloudSession | null
  configured: boolean
  busy: boolean
  error: string
  issue: CloudAuthIssue
  login: (accountName: string, password: string) => Promise<boolean>
  logout: () => Promise<void>
  clearError: () => void
}

function friendlyError(err: unknown): string {
  const status = (err as { status?: number }).status
  if (status === 429 || status === 503) return 'Too many attempts. Please wait a moment and try again.'
  if ((err as { code?: string }).code === 'TIMEOUT') return 'The cloud service did not respond. Please try again.'
  return err instanceof Error ? err.message : 'Cloud sign-in failed.'
}

export function useCloudAuth(): CloudAuthState {
  const [session, setSession] = useState<CloudSession | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [issue, setIssue] = useState<CloudAuthIssue>(null)

  useEffect(() => {
    let active = true
    void getValidCloudSession().then((result) => {
      if (!active) return
      setSession(result.session)
      setIssue(result.issue)
      if (result.issue === 'revoked') setError('Your cloud session was revoked. Please sign in again.')
      if (result.issue === 'offline') setError('Cloud sign-in could not be refreshed while offline. Local mode is still available.')
    })
    return () => { active = false }
  }, [])

  const clearError = useCallback(() => {
    setError('')
    setIssue(null)
  }, [])

  const login = useCallback(async (accountName: string, password: string) => {
    setBusy(true)
    setError('')
    setIssue(null)
    try {
      const next = await loginCloud(accountName.trim(), password)
      setSession(next)
      return true
    } catch (err) {
      setError(friendlyError(err))
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  const logout = useCallback(async () => {
    setBusy(true)
    setError('')
    setIssue(null)
    const refreshToken = session?.tokens.refreshToken
    const accountId = session?.account.accountId ?? session?.account.accountName
    try {
      if (refreshToken) await logoutCloud(refreshToken)
      else clearCloudSession()
      if (accountId) await clearCloudSyncData(accountId)
    } catch {
      // Local sign-out must always succeed even when the cloud is unreachable.
      clearCloudSession()
      if (accountId) await clearCloudSyncData(accountId).catch(() => { /* local sign-out still succeeds */ })
      setIssue('offline')
    } finally {
      setSession(null)
      setBusy(false)
    }
  }, [session])

  return {
    session,
    configured: isCloudConfigured(),
    busy,
    error,
    issue,
    login,
    logout,
    clearError,
  }
}
