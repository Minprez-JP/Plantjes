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
    expect(session.account.accountName).toBe('testuser')
    expect(window.sessionStorage.getItem(SESSION_KEY)).not.toBeNull()
    expect(window.localStorage.getItem(SESSION_KEY)).toBeNull()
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
