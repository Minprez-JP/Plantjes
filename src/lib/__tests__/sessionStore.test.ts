// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

import {
  WEB_SESSION_KEY,
  clearLegacyWebSession,
  readPersistedSession,
  removePersistedSession,
  writePersistedSession,
} from '../sessionStore'

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  vi.clearAllMocks()
  mocks.isNativeMobilePlatform.mockReturnValue(false)
  mocks.read.mockResolvedValue({ value: null })
  mocks.write.mockResolvedValue(undefined)
  mocks.remove.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('sessionStore on the web', () => {
  it('round-trips the session through sessionStorage and never touches the native store', async () => {
    await writePersistedSession('{"account":"testuser"}')

    expect(window.sessionStorage.getItem(WEB_SESSION_KEY)).toBe('{"account":"testuser"}')
    await expect(readPersistedSession()).resolves.toBe('{"account":"testuser"}')

    await removePersistedSession()
    expect(window.sessionStorage.getItem(WEB_SESSION_KEY)).toBeNull()
    expect(mocks.read).not.toHaveBeenCalled()
    expect(mocks.write).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('keeps working when web storage rejects a write', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota exceeded') })

    await expect(writePersistedSession('x')).resolves.toBeUndefined()
  })

  it('removes legacy localStorage tokens', () => {
    window.localStorage.setItem(WEB_SESSION_KEY, 'legacy-token')

    clearLegacyWebSession()

    expect(window.localStorage.getItem(WEB_SESSION_KEY)).toBeNull()
  })
})

describe('sessionStore on Android', () => {
  beforeEach(() => {
    mocks.isNativeMobilePlatform.mockReturnValue(true)
  })

  it('uses the encrypted native store and leaves web storage untouched', async () => {
    mocks.read.mockResolvedValue({ value: 'encrypted-session' })

    await writePersistedSession('encrypted-session')
    expect(mocks.write).toHaveBeenCalledWith({ value: 'encrypted-session' })

    await expect(readPersistedSession()).resolves.toBe('encrypted-session')

    await removePersistedSession()
    expect(mocks.remove).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem(WEB_SESSION_KEY)).toBeNull()
    expect(window.localStorage.getItem(WEB_SESSION_KEY)).toBeNull()
  })

  it('treats a native read failure as signed out', async () => {
    mocks.read.mockRejectedValue(new Error('keystore unavailable'))

    await expect(readPersistedSession()).resolves.toBeNull()
  })

  it('overwrites the entry when native removal fails', async () => {
    mocks.remove.mockRejectedValue(new Error('keystore unavailable'))

    await removePersistedSession()

    expect(mocks.write).toHaveBeenCalledWith({ value: '' })
  })
})
