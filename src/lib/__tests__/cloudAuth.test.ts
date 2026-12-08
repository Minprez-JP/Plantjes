// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SESSION_KEY = 'plantjes.cloud.session.v1'

async function importCloudAuth() {
  vi.resetModules()
  const auth = await import('../cloudAuth')
  auth.setCloudApiBaseForTests('https://api.example.test')
  return auth
}

describe('cloudAuth', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('stores a login session in sessionStorage instead of localStorage', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
      account: { accountId: 'account-1', accountName: 'testuser' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()

    const session = await auth.loginCloud('testuser', 'password')
    if (auth.isPasswordChallenge(session)) throw new Error('unexpected challenge')
    expect(session.account.accountName).toBe('testuser')
    expect(window.sessionStorage.getItem(SESSION_KEY)).not.toBeNull()
    expect(window.localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('surfaces a NEW_PASSWORD_REQUIRED challenge without storing a session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()

    const result = await auth.loginCloud('testuser', 'temporary')
    expect(result).toEqual({
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: 'cognito-session',
      accountName: 'testuser',
    })
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('completes the challenge and leaves the app signed out', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()
    auth.saveCloudSession({
      tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
      account: { accountId: '1', accountName: 'testuser' },
      expiresAt: Date.now() + 3_600_000,
    })

    await auth.completeNewPasswordCloud({
      accountName: 'testuser',
      session: 'cognito-session',
      newPassword: 'new-password',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/v1/auth/complete-new-password',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(auth.loadCloudSession()).toBeNull()
  })

  it('changes the signed-in password with the ID token and keeps the session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()
    auth.saveCloudSession({
      tokens: { idToken: 'id-token', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
      account: { accountId: '1', accountName: 'testuser' },
      expiresAt: Date.now() + 3_600_000,
    })

    await auth.changePasswordCloud('id-token', 'new-password')

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/v1/auth/change-password',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer id-token' }),
        body: JSON.stringify({ newPassword: 'new-password' }),
      }),
    )
    // The hook owns sign-out after a successful change; the lib call must not.
    expect(auth.loadCloudSession()).not.toBeNull()
  })

  it('clears legacy localStorage tokens on load', async () => {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ legacy: true }))
    const auth = await importCloudAuth()

    expect(auth.loadCloudSession()).toBeNull()
    expect(window.localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('retries 429 responses and honors retry-after', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'slow down' } }), { status: 429, headers: { 'Retry-After': '1' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 }, account: { accountId: '1', accountName: 'testuser' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()

    const promise = auth.loginCloud('testuser', 'password')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(promise).resolves.toMatchObject({ account: { accountName: 'testuser' } })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('keeps an expired session available as offline during refresh failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network unavailable')))
    const auth = await importCloudAuth()
    const expired = {
      tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
      account: { accountId: '1', accountName: 'testuser' },
      expiresAt: 1,
    }
    auth.saveCloudSession(expired)

    vi.useFakeTimers()
    const resultPromise = auth.getValidCloudSession()
    await vi.runAllTimersAsync()
    await expect(resultPromise).resolves.toMatchObject({ session: expired, issue: 'offline' })
    vi.useRealTimers()
  })
})
