// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  loginCloud: vi.fn(),
  completeNewPasswordCloud: vi.fn(),
  changePasswordCloud: vi.fn(),
  getValidCloudSession: vi.fn(),
  logoutCloud: vi.fn(),
  clearCloudSession: vi.fn(),
  clearLocalJournal: vi.fn(),
}))

vi.mock('../../lib/cloudAuth', () => ({
  changePasswordCloud: mocks.changePasswordCloud,
  clearCloudSession: mocks.clearCloudSession,
  completeNewPasswordCloud: mocks.completeNewPasswordCloud,
  getValidCloudSession: mocks.getValidCloudSession,
  isCloudConfigured: () => true,
  isPasswordChallenge: (value: { challenge?: string }) => value.challenge === 'NEW_PASSWORD_REQUIRED',
  loginCloud: mocks.loginCloud,
  logoutCloud: mocks.logoutCloud,
}))

vi.mock('../../lib/localJournal', () => ({
  clearLocalJournal: mocks.clearLocalJournal,
}))

import { useCloudAuth } from '../useCloudAuth'

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getValidCloudSession.mockResolvedValue({ session: null, issue: null })
  mocks.clearLocalJournal.mockResolvedValue(undefined)
})

describe('useCloudAuth password challenge', () => {
  it('keeps the user signed out and stores the challenge', async () => {
    mocks.loginCloud.mockResolvedValue({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    })
    const { result } = renderHook(() => useCloudAuth())

    let ok: boolean | undefined
    await act(async () => { ok = await result.current.login('testuser', 'temporary') })

    expect(ok).toBe(false)
    expect(result.current.session).toBeNull()
    expect(result.current.passwordChallenge).toEqual({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    })
  })

  it('completes the challenge, clears it, and returns to the login form', async () => {
    mocks.loginCloud.mockResolvedValue({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    })
    mocks.completeNewPasswordCloud.mockResolvedValue(undefined)
    const { result } = renderHook(() => useCloudAuth())

    await act(async () => { await result.current.login('testuser', 'temporary') })
    let ok: boolean | undefined
    await act(async () => { ok = await result.current.completeNewPassword('new-password') })

    expect(ok).toBe(true)
    expect(mocks.completeNewPasswordCloud).toHaveBeenCalledWith({
      accountName: 'testuser',
      session: 'cognito-session',
      newPassword: 'new-password',
    })
    expect(result.current.passwordChallenge).toBeNull()
    expect(result.current.session).toBeNull()
    expect(result.current.passwordNotice).toBe('Password updated. Log in with your new password.')
  })

  it('keeps the challenge and reports an error when completion fails', async () => {
    mocks.loginCloud.mockResolvedValue({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    })
    mocks.completeNewPasswordCloud.mockRejectedValue(new Error('Password does not meet the account password policy.'))
    const { result } = renderHook(() => useCloudAuth())

    await act(async () => { await result.current.login('testuser', 'temporary') })
    let ok: boolean | undefined
    await act(async () => { ok = await result.current.completeNewPassword('short') })

    expect(ok).toBe(false)
    expect(result.current.passwordChallenge).not.toBeNull()
    expect(result.current.error).toBe('Password does not meet the account password policy.')
  })

  it('cancels the challenge and restores the login form state', async () => {
    mocks.loginCloud.mockResolvedValue({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    })
    const { result } = renderHook(() => useCloudAuth())

    await act(async () => { await result.current.login('testuser', 'temporary') })
    act(() => { result.current.cancelPasswordChallenge() })

    expect(result.current.passwordChallenge).toBeNull()
    expect(result.current.error).toBe('')
    expect(result.current.passwordNotice).toBe('')
  })

  it('signs in normally when login returns a session', async () => {
    const session = {
      tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
      account: { accountId: '1', accountName: 'testuser' },
      expiresAt: Date.now() + 3_600_000,
    }
    mocks.loginCloud.mockResolvedValue(session)
    const { result } = renderHook(() => useCloudAuth())

    let ok: boolean | undefined
    await act(async () => { ok = await result.current.login('testuser', 'password') })

    expect(ok).toBe(true)
    expect(result.current.session).toEqual(session)
    expect(result.current.passwordChallenge).toBeNull()
    await waitFor(() => expect(result.current.configured).toBe(true))
  })
})

describe('useCloudAuth signed-in password change', () => {
  const session = {
    tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
    account: { accountId: '1', accountName: 'testuser' },
    expiresAt: Date.now() + 3_600_000,
  }

  async function signedInHook() {
    // Restore an existing session rather than logging in, so the mount effect
    // and the login call cannot race over session state.
    mocks.getValidCloudSession.mockResolvedValue({ session, issue: null })
    const hook = renderHook(() => useCloudAuth())
    await waitFor(() => expect(hook.result.current.session).toEqual(session))
    return hook
  }

  it('changes the password, revokes the session, and returns to the login form', async () => {
    mocks.changePasswordCloud.mockResolvedValue(undefined)
    mocks.logoutCloud.mockResolvedValue(undefined)
    const { result } = await signedInHook()

    let ok: boolean | undefined
    await act(async () => { ok = await result.current.changePassword('new-password') })

    expect(ok).toBe(true)
    expect(mocks.changePasswordCloud).toHaveBeenCalledWith('id', 'new-password')
    expect(mocks.logoutCloud).toHaveBeenCalledWith('refresh')
    expect(mocks.clearLocalJournal).toHaveBeenCalledTimes(1)
    expect(result.current.session).toBeNull()
    expect(result.current.passwordNotice).toBe('Password updated. Log in with your new password.')
  })

  it('keeps the session and reports the error when the change fails', async () => {
    mocks.changePasswordCloud.mockRejectedValue(new Error('Password does not meet the account password policy.'))
    const { result } = await signedInHook()

    let ok: boolean | undefined
    await act(async () => { ok = await result.current.changePassword('short') })

    expect(ok).toBe(false)
    expect(result.current.session).toEqual(session)
    expect(result.current.error).toBe('Password does not meet the account password policy.')
    expect(mocks.logoutCloud).not.toHaveBeenCalled()
  })

  it('still signs out locally when refresh-token revocation fails', async () => {
    mocks.changePasswordCloud.mockResolvedValue(undefined)
    mocks.logoutCloud.mockRejectedValue(new Error('offline'))
    const { result } = await signedInHook()

    let ok: boolean | undefined
    await act(async () => { ok = await result.current.changePassword('new-password') })

    expect(ok).toBe(true)
    expect(mocks.clearCloudSession).toHaveBeenCalled()
    expect(mocks.clearLocalJournal).toHaveBeenCalledTimes(1)
    expect(result.current.session).toBeNull()
  })
})

describe('useCloudAuth sign-out', () => {
  const session = {
    tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
    account: { accountId: '1', accountName: 'testuser' },
    expiresAt: Date.now() + 3_600_000,
  }

  async function signedInHook(onCleared?: () => void) {
    mocks.getValidCloudSession.mockResolvedValue({ session, issue: null })
    const hook = renderHook(() => useCloudAuth(true, onCleared))
    await waitFor(() => expect(hook.result.current.session).toEqual(session))
    return hook
  }

  it('revokes the token and wipes the journal on this device', async () => {
    mocks.logoutCloud.mockResolvedValue(undefined)
    const { result } = await signedInHook()

    await act(async () => { await result.current.logout() })

    expect(mocks.logoutCloud).toHaveBeenCalledWith('refresh')
    expect(mocks.clearLocalJournal).toHaveBeenCalledTimes(1)
    expect(result.current.session).toBeNull()
    expect(result.current.busy).toBe(false)
  })

  it('still wipes local data and signs out when revocation fails', async () => {
    mocks.logoutCloud.mockRejectedValue(new Error('offline'))
    const { result } = await signedInHook()

    await act(async () => { await result.current.logout() })

    expect(mocks.clearCloudSession).toHaveBeenCalled()
    expect(mocks.clearLocalJournal).toHaveBeenCalledTimes(1)
    expect(result.current.session).toBeNull()
    expect(result.current.issue).toBe('offline')
  })

  it('notifies the journal owner so in-memory rows are dropped', async () => {
    mocks.logoutCloud.mockResolvedValue(undefined)
    const onCleared = vi.fn()
    const { result } = await signedInHook(onCleared)

    await act(async () => { await result.current.logout() })

    expect(onCleared).toHaveBeenCalledTimes(1)
  })

  it('reports restoring until the persisted session has been read', async () => {
    let resolveSession: (value: { session: null; issue: null }) => void = () => {}
    mocks.getValidCloudSession.mockReturnValue(new Promise((resolve) => { resolveSession = resolve }))
    const { result } = renderHook(() => useCloudAuth())

    expect(result.current.restoring).toBe(true)

    await act(async () => { resolveSession({ session: null, issue: null }) })

    expect(result.current.restoring).toBe(false)
  })
})
