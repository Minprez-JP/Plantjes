// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pluginMock = vi.hoisted(() => ({
  getStatus: vi.fn(),
  requestPermission: vi.fn(),
  setEnabled: vi.fn(),
}))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => pluginMock,
}))
vi.mock('../platform', () => ({ isNativeMobilePlatform: nativeMock }))

import {
  readReminderStatus,
  reminderBlockedMessage,
  requestReminderPermission,
  setDailyReminderEnabled,
} from '../reminderSettings'

beforeEach(() => {
  pluginMock.getStatus.mockReset()
  pluginMock.requestPermission.mockReset()
  pluginMock.setEnabled.mockReset()
  nativeMock.mockReset()
  nativeMock.mockReturnValue(true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reminderSettings', () => {
  it('stays off on the web without touching the native plugin', async () => {
    nativeMock.mockReturnValue(false)

    await expect(readReminderStatus()).resolves.toEqual({ enabled: false, permission: 'prompt' })
    await expect(requestReminderPermission()).resolves.toBe('prompt')
    await expect(setDailyReminderEnabled(true)).resolves.toBe(false)
    expect(pluginMock.getStatus).not.toHaveBeenCalled()
    expect(pluginMock.requestPermission).not.toHaveBeenCalled()
    expect(pluginMock.setEnabled).not.toHaveBeenCalled()
  })

  it('reads the stored preference when permission is granted', async () => {
    pluginMock.getStatus.mockResolvedValue({ enabled: true, permission: 'granted' })

    await expect(readReminderStatus()).resolves.toEqual({ enabled: true, permission: 'granted' })
    expect(pluginMock.setEnabled).not.toHaveBeenCalled()
  })

  it('turns a revoked permission into an off preference and clears the stored flag', async () => {
    pluginMock.getStatus.mockResolvedValue({ enabled: true, permission: 'denied' })
    pluginMock.setEnabled.mockResolvedValue({ enabled: false })

    await expect(readReminderStatus()).resolves.toEqual({ enabled: false, permission: 'denied' })
    expect(pluginMock.setEnabled).toHaveBeenCalledWith({ enabled: false })
  })

  it('falls back to off when the native status call fails', async () => {
    pluginMock.getStatus.mockRejectedValue(new Error('bridge unavailable'))

    await expect(readReminderStatus()).resolves.toEqual({ enabled: false, permission: 'prompt' })
  })

  it('requests permission only when called and reports the native result', async () => {
    pluginMock.requestPermission.mockResolvedValue({ permission: 'prompt' })
    await expect(requestReminderPermission()).resolves.toBe('prompt')

    pluginMock.requestPermission.mockResolvedValue({ permission: 'granted' })
    await expect(requestReminderPermission()).resolves.toBe('granted')

    pluginMock.requestPermission.mockRejectedValue(new Error('bridge unavailable'))
    await expect(requestReminderPermission()).resolves.toBe('denied')
  })

  it('persists the enabled flag and reports failures as off', async () => {
    pluginMock.setEnabled.mockResolvedValue({ enabled: true })
    await expect(setDailyReminderEnabled(true)).resolves.toBe(true)
    expect(pluginMock.setEnabled).toHaveBeenCalledWith({ enabled: true })

    pluginMock.setEnabled.mockResolvedValue({ enabled: false })
    await expect(setDailyReminderEnabled(true)).resolves.toBe(false)

    pluginMock.setEnabled.mockRejectedValue(new Error('bridge unavailable'))
    await expect(setDailyReminderEnabled(false)).resolves.toBe(false)
  })

  it('explains blocked notifications with the Android settings path', () => {
    expect(reminderBlockedMessage('denied')).toMatch(/Android Settings > Apps > Plantjes > Notifications/)
    expect(reminderBlockedMessage('prompt')).not.toMatch(/Android Settings/)
  })
})
