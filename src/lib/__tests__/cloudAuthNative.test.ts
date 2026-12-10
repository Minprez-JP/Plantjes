// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SESSION_KEY = 'plantjes.cloud.session.v1'

const mocks = vi.hoisted(() => ({
  isNativeMobilePlatform: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('../platform', () => ({ isNativeMobilePlatform: mocks.isNativeMobilePlatform }))
vi.mock('../secureSession', () => ({
  SecureSession: { read: mocks.read, write: mocks.write, remove: mocks.remove },
}))

async function importCloudAuth() {
  vi.resetModules()
  const auth = await import('../cloudAuth')
  auth.setCloudApiBaseForTests('https://api.example.test')
  return auth
}

const validSession = {
  tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
  account: { accountId: 'account-1', accountName: 'testuser' },
  expiresAt: Date.now() + 3_600_000,
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  vi.clearAllMocks()
  mocks.isNativeMobilePlatform.mockReturnValue(true)
  mocks.read.mockResolvedValue({ value: null })
  mocks.write.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('cloudAuth on Android', () => {
  it('restores a persisted session on a cold start without hitting the network', async () => {
    mocks.read.mockResolvedValue({ value: JSON.stringify(validSession) })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()

    await expect(auth.getValidCloudSession()).resolves.toEqual({ session: validSession, issue: null })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('writes a login to the encrypted native store', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      tokens: validSession.tokens,
      account: validSession.account,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = await importCloudAuth()

    await auth.loginCloud('testuser', 'password')

    await vi.waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(1))
    expect(JSON.parse(mocks.write.mock.calls[0][0].value)).toMatchObject({
      account: { accountName: 'testuser' },
    })
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('clears the encrypted store when the refresh token is revoked', async () => {
    const expired = { ...validSession, expiresAt: 1 }
    mocks.read.mockResolvedValue({ value: JSON.stringify(expired) })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'UNAUTHORIZED', message: 'revoked' },
    }), { status: 401, headers: { 'Content-Type': 'application/json' } })))
    const auth = await importCloudAuth()

    await expect(auth.getValidCloudSession()).resolves.toEqual({ session: null, issue: 'revoked' })
    await vi.waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(auth.loadCloudSession()).toBeNull()
  })

  it('ignores a corrupt persisted payload', async () => {
    mocks.read.mockResolvedValue({ value: 'not-json' })
    const auth = await importCloudAuth()

    await expect(auth.getValidCloudSession()).resolves.toEqual({ session: null, issue: null })
  })

  it('clears the encrypted store on logout', async () => {
    mocks.read.mockResolvedValue({ value: JSON.stringify(validSession) })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 })))
    const auth = await importCloudAuth()

    await auth.logoutCloud(validSession.tokens.refreshToken)

    await vi.waitFor(() => expect(mocks.remove).toHaveBeenCalled())
    expect(auth.loadCloudSession()).toBeNull()
  })
})
