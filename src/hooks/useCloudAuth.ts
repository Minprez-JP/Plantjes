import { useCallback, useEffect, useState } from 'react'
import {
  changePasswordCloud,
  clearCloudSession,
  completeNewPasswordCloud,
  getValidCloudSession,
  isCloudConfigured,
  isPasswordChallenge,
  loginCloud,
  logoutCloud,
  type CloudAuthIssue,
  type CloudPasswordChallenge,
  type CloudSession,
} from '../lib/cloudAuth'
import { clearCloudSyncData } from '../lib/cloudSync'

export interface CloudAuthState {
  session: CloudSession | null
  configured: boolean
  busy: boolean
  error: string
  issue: CloudAuthIssue
  passwordChallenge: CloudPasswordChallenge | null
  passwordNotice: string
  ensureSession: () => Promise<CloudSession | null>
  login: (accountName: string, password: string) => Promise<boolean>
  completeNewPassword: (newPassword: string) => Promise<boolean>
  cancelPasswordChallenge: () => void
  changePassword: (newPassword: string) => Promise<boolean>
  logout: () => Promise<void>
  clearError: () => void
}

function friendlyError(err: unknown): string {
  const status = (err as { status?: number }).status
  if (status === 429 || status === 503) return 'Too many attempts. Please wait a moment and try again.'
  if ((err as { code?: string }).code === 'TIMEOUT') return 'The cloud service did not respond. Please try again.'
  return err instanceof Error ? err.message : 'Cloud sign-in failed.'
}

export function useCloudAuth(enabled = true): CloudAuthState {
  const [session, setSession] = useState<CloudSession | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [issue, setIssue] = useState<CloudAuthIssue>(null)
  const [passwordChallenge, setPasswordChallenge] = useState<CloudPasswordChallenge | null>(null)
  const [passwordNotice, setPasswordNotice] = useState('')

  useEffect(() => {
    let active = true
    if (!enabled) {
      setSession(null)
      setError('Cloud sign-in is available in the web app, not in the Android app.')
      return () => { active = false }
    }

    void getValidCloudSession().then((result) => {
      if (!active) return
      setSession(result.session)
      setIssue(result.issue)
      if (result.issue === 'revoked') setError('Your cloud session was revoked. Please sign in again.')
      if (result.issue === 'offline') setError('Cloud sign-in could not be refreshed while offline. Local mode is still available.')
    })
    return () => { active = false }
  }, [enabled])

  const clearError = useCallback(() => {
    setError('')
    setIssue(null)
  }, [])

  const ensureSession = useCallback(async () => {
    if (!enabled) return null
    const result = await getValidCloudSession()
    setSession(result.session)
    setIssue(result.issue)
    if (result.issue === 'revoked') setError('Your cloud session was revoked. Please sign in again.')
    if (result.issue === 'offline') setError('Cloud sign-in could not be refreshed while offline. Local mode is still available.')
    return result.session
  }, [enabled])

  const login = useCallback(async (accountName: string, password: string) => {
    if (!enabled) {
      setError('Cloud sign-in is available in the web app, not in the Android app.')
      return false
    }
    setBusy(true)
    setError('')
    setIssue(null)
    setPasswordNotice('')
    try {
      const next = await loginCloud(accountName.trim(), password)
      if (isPasswordChallenge(next)) {
        // The account has a temporary/first password. No app session exists
        // until the challenge is answered and the user logs in again.
        setPasswordChallenge(next)
        setSession(null)
        return false
      }
      setPasswordChallenge(null)
      setSession(next)
      return true
    } catch (err) {
      setError(friendlyError(err))
      return false
    } finally {
      setBusy(false)
    }
  }, [enabled])

  const completeNewPassword = useCallback(async (newPassword: string) => {
    const challenge = passwordChallenge
    if (!enabled || !challenge) return false
    setBusy(true)
    setError('')
    setIssue(null)
    try {
      await completeNewPasswordCloud({
        accountName: challenge.accountName,
        session: challenge.session,
        newPassword,
      })
      // The server deliberately discards the resulting tokens. Clear local
      // state and send the user back to the login form.
      setPasswordChallenge(null)
      setSession(null)
      setPasswordNotice('Password updated. Log in with your new password.')
      return true
    } catch (err) {
      setError(friendlyError(err))
      return false
    } finally {
      setBusy(false)
    }
  }, [enabled, passwordChallenge])

  const cancelPasswordChallenge = useCallback(() => {
    setPasswordChallenge(null)
    setError('')
    setPasswordNotice('')
  }, [])

  const logout = useCallback(async () => {
    setBusy(true)
    setError('')
    setIssue(null)
    setPasswordChallenge(null)
    setPasswordNotice('')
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

  const changePassword = useCallback(async (newPassword: string) => {
    if (!enabled || !session) return false
    setBusy(true)
    setError('')
    setIssue(null)
    try {
      await changePasswordCloud(session.tokens.idToken, newPassword)

      // Revoke the current refresh token and clear local/sync state. The
      // backend also revoked Cognito sessions best-effort. Local sign-out must
      // still complete even if revocation fails.
      const refreshToken = session.tokens.refreshToken
      const accountId = session.account.accountId ?? session.account.accountName
      try {
        if (refreshToken) await logoutCloud(refreshToken)
        else clearCloudSession()
      } catch {
        clearCloudSession()
      }
      if (accountId) await clearCloudSyncData(accountId).catch(() => { /* local sign-out still succeeds */ })

      setSession(null)
      setPasswordChallenge(null)
      setPasswordNotice('Password updated. Log in with your new password.')
      return true
    } catch (err) {
      setError(friendlyError(err))
      return false
    } finally {
      setBusy(false)
    }
  }, [enabled, session])

  return {
    session,
    configured: enabled && isCloudConfigured(),
    busy,
    error,
    issue,
    passwordChallenge,
    passwordNotice,
    ensureSession,
    login,
    completeNewPassword,
    cancelPasswordChallenge,
    changePassword,
    logout,
    clearError,
  }
}
