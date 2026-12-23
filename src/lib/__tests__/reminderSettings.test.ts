// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const pluginMock = vi.hoisted(() => ({
  getStatus: vi.fn(),
  requestPermission: vi.fn(),
  setEnabled: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  consumeReminderTap: vi.fn(),
}))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => pluginMock,
}))
vi.mock('../platform', () => ({ isNativeMobilePlatform: nativeMock }))

import { projectCareCalendar } from '../careCalendar'
import { toPlantRows } from '../plants'
import {
  REMINDER_HORIZON_DAYS,
  readReminderStatus,
  reminderBlockedMessage,
  requestReminderPermission,
  setDailyReminderEnabled,
  syncReminderSchedule,
  takeReminderOpenRequest,
  wateringReminderSchedule,
} from '../reminderSettings'
import { makePlant } from './helpers'

beforeEach(() => {
  pluginMock.getStatus.mockReset()
  pluginMock.requestPermission.mockReset()
  pluginMock.setEnabled.mockReset()
  pluginMock.schedule.mockReset()
  pluginMock.cancel.mockReset()
  pluginMock.consumeReminderTap.mockReset()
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
    await expect(takeReminderOpenRequest()).resolves.toBe(false)
    expect(pluginMock.consumeReminderTap).not.toHaveBeenCalled()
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

  it('consumes the native reminder tap destination once', async () => {
    pluginMock.consumeReminderTap.mockResolvedValue({ openCareWater: true })

    await expect(takeReminderOpenRequest()).resolves.toBe(true)
    expect(pluginMock.consumeReminderTap).toHaveBeenCalledTimes(1)

    pluginMock.consumeReminderTap.mockResolvedValue({ openCareWater: false })
    await expect(takeReminderOpenRequest()).resolves.toBe(false)
  })

  it('treats a failed tap lookup as no pending navigation', async () => {
    pluginMock.consumeReminderTap.mockRejectedValue(new Error('bridge unavailable'))
    await expect(takeReminderOpenRequest()).resolves.toBe(false)
  })
})

describe('watering reminder schedule', () => {
  const now = new Date(2026, 5, 10, 12, 0, 0).getTime()
  const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString()
  const rows = toPlantRows([
    makePlant({ id: 1, name: 'Aloe', lastWateredAt: daysAgo(7), waterEveryDays: 7 }),
    makePlant({ id: 2, name: 'Basil', lastWateredAt: daysAgo(6), waterEveryDays: 7 }),
    makePlant({ id: 3, name: 'Fern', lastWateredAt: daysAgo(10), waterEveryDays: 7 }),
    makePlant({ id: 4, name: 'Cactus', lastWateredAt: daysAgo(20), waterEveryDays: 60 }),
  ], now)

  it('maps due and overdue watering tasks to local calendar days within the horizon', () => {
    const schedule = wateringReminderSchedule(rows, now)

    expect(schedule['2026-06-10']).toBe(2)
    expect(schedule['2026-06-11']).toBe(1)
    expect(Object.keys(schedule)).toHaveLength(2)
    expect(schedule['2026-06-12']).toBeUndefined()
    expect(REMINDER_HORIZON_DAYS).toBe(30)
  })

  it('omits plants that fall outside the reminder horizon', () => {
    const farRows = toPlantRows([
      makePlant({ id: 9, lastWateredAt: daysAgo(1), waterEveryDays: 60 }),
    ], now)

    expect(wateringReminderSchedule(farRows, now)).toEqual({})
  })

  it('matches the Care Water sub-tab inside and outside a seasonal watering window', () => {
    const dayMs = 24 * 60 * 60 * 1000
    const window = [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }]
    const schedule = { defaultIntervalDays: 14, windows: window }
    const feedingSchedule = { windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }] }

    const summerNow = new Date(2026, 6, 15, 12, 0, 0).getTime()
    const summerRows = toPlantRows([
      makePlant({
        id: 5,
        name: 'Cactus',
        waterEveryDays: 14,
        lastWateredAt: new Date(summerNow - 14 * dayMs).toISOString(),
        wateringSchedule: schedule,
        fertilizeEveryDays: 30,
        lastFertilizedAt: new Date(summerNow - 40 * dayMs).toISOString(),
        feedingSchedule,
      }),
    ], summerNow)
    const summerReminder = wateringReminderSchedule(summerRows, summerNow)
    const { days: summerCareDays } = projectCareCalendar(
      summerRows,
      { start: new Date(2026, 6, 15), end: new Date(2026, 7, 14) },
      summerNow,
    )
    expect(summerReminder).toEqual({ '2026-07-15': 1 })
    expect([...summerCareDays].filter(([, totals]) => totals.wateringCount > 0))
      .toEqual([['2026-07-15', { wateringCount: 1, feedingCount: 0 }]])

    const winterNow = new Date(2026, 11, 15, 12, 0, 0).getTime()
    const winterRows = toPlantRows([
      makePlant({
        id: 5,
        name: 'Cactus',
        waterEveryDays: 14,
        lastWateredAt: new Date(winterNow - 28 * dayMs).toISOString(),
        wateringSchedule: schedule,
        fertilizeEveryDays: 30,
        lastFertilizedAt: new Date(winterNow - 60 * dayMs).toISOString(),
        feedingSchedule,
      }),
    ], winterNow)
    expect(wateringReminderSchedule(winterRows, winterNow)).toEqual({ '2026-12-15': 1 })
  })

  it('sends no watering reminder when no plant is due inside its active schedule', () => {
    const winterNow = new Date(2026, 11, 25, 12, 0, 0).getTime()
    const dayMs = 24 * 60 * 60 * 1000
    const rows = toPlantRows([
      makePlant({
        id: 6,
        name: 'Poinsettia',
        waterEveryDays: 45,
        lastWateredAt: new Date(winterNow - 7 * dayMs).toISOString(),
        fertilizeEveryDays: 30,
        lastFertilizedAt: new Date(winterNow - 4 * dayMs).toISOString(),
        feedingSchedule: { windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }] },
      }),
    ], winterNow)

    // Feeding falls outside the window (next window start in October 2027),
    // and watering is 38 days away, beyond the 30-day reminder horizon.
    expect(wateringReminderSchedule(rows, winterNow)).toEqual({})
  })

  it('schedules the native alarm chain only when enabled and permitted', async () => {
    pluginMock.getStatus.mockResolvedValue({ enabled: true, permission: 'granted' })
    pluginMock.schedule.mockResolvedValue({ scheduled: true })

    await syncReminderSchedule(rows, now)

    expect(pluginMock.schedule).toHaveBeenCalledWith({
      days: { '2026-06-10': 2, '2026-06-11': 1 },
    })
    expect(pluginMock.cancel).not.toHaveBeenCalled()
  })

  it('cancels the native alarm when disabled, denied, or on the web', async () => {
    pluginMock.getStatus.mockResolvedValue({ enabled: false, permission: 'granted' })
    await syncReminderSchedule(rows, now)
    expect(pluginMock.cancel).toHaveBeenCalledTimes(1)
    expect(pluginMock.schedule).not.toHaveBeenCalled()

    pluginMock.getStatus.mockResolvedValue({ enabled: true, permission: 'denied' })
    await syncReminderSchedule(rows, now)
    expect(pluginMock.cancel).toHaveBeenCalledTimes(2)

    nativeMock.mockReturnValue(false)
    await syncReminderSchedule(rows, now)
    expect(pluginMock.getStatus).toHaveBeenCalledTimes(2)
    expect(pluginMock.cancel).toHaveBeenCalledTimes(2)
  })

  it('swallows native failures so journal actions are never blocked', async () => {
    pluginMock.getStatus.mockRejectedValue(new Error('bridge unavailable'))
    await expect(syncReminderSchedule(rows, now)).resolves.toBeUndefined()

    pluginMock.getStatus.mockResolvedValue({ enabled: true, permission: 'granted' })
    pluginMock.schedule.mockRejectedValue(new Error('alarm unavailable'))
    await expect(syncReminderSchedule(rows, now)).resolves.toBeUndefined()
  })
})
