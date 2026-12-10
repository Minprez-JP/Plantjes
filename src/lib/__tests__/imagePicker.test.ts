// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_IMAGE_BYTES } from '../constants'

const pluginMock = vi.hoisted(() => ({ pick: vi.fn() }))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ pick: pluginMock.pick }),
}))
vi.mock('../platform', () => ({ isNativeMobilePlatform: nativeMock }))

import { pickPlantPhoto } from '../imagePicker'

const HELLO_BASE64 = 'aGVsbG8='

beforeEach(() => {
  pluginMock.pick.mockReset()
  nativeMock.mockReset()
  nativeMock.mockReturnValue(true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('pickPlantPhoto', () => {
  it('does not call the plugin outside a native WebView', async () => {
    nativeMock.mockReturnValue(false)

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'unavailable' })
    expect(pluginMock.pick).not.toHaveBeenCalled()
  })

  it('treats a cancelled chooser as a no-op', async () => {
    pluginMock.pick.mockResolvedValue({ cancelled: true })

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'cancelled' })
  })

  it('returns a validated File for an accepted image', async () => {
    pluginMock.pick.mockResolvedValue({
      cancelled: false,
      data: HELLO_BASE64,
      mimeType: 'image/jpeg',
      fileName: 'plantjes-pick-123.jpg',
    })

    const result = await pickPlantPhoto()

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.file.name).toBe('plantjes-pick-123.jpg')
    expect(result.file.type).toBe('image/jpeg')
    expect(result.file.size).toBe(5)
  })

  it('rejects a format the web build would also reject', async () => {
    pluginMock.pick.mockResolvedValue({
      cancelled: false,
      data: HELLO_BASE64,
      mimeType: 'image/heic',
      fileName: 'plantjes-pick-123.heic',
    })

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'invalid-format' })
  })

  it('rejects corrupt base64 data', async () => {
    pluginMock.pick.mockResolvedValue({
      cancelled: false,
      data: '***not-base64***',
      mimeType: 'image/png',
      fileName: 'plantjes-pick-123.png',
    })

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'invalid-format' })
  })

  it('enforces the same 15 MB cap as gallery uploads', async () => {
    vi.spyOn(globalThis, 'atob').mockReturnValue('x'.repeat(MAX_IMAGE_BYTES + 1))
    pluginMock.pick.mockResolvedValue({
      cancelled: false,
      data: HELLO_BASE64,
      mimeType: 'image/jpeg',
      fileName: 'plantjes-pick-123.jpg',
    })

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'too-large' })
  })

  it('maps a plugin failure to its reason', async () => {
    pluginMock.pick.mockResolvedValue({ cancelled: false, reason: 'error' })

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'error' })
  })

  it('maps an unknown plugin failure to a generic error', async () => {
    pluginMock.pick.mockResolvedValue({ cancelled: false, reason: 'something-new' })

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'error' })
  })

  it('maps a thrown plugin call to a generic error', async () => {
    pluginMock.pick.mockRejectedValue(new Error('bridge unavailable'))

    await expect(pickPlantPhoto()).resolves.toEqual({ ok: false, reason: 'error' })
  })
})
