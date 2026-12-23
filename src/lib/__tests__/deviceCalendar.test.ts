// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const pluginMock = vi.hoisted(() => ({ addCareEvent: vi.fn() }))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', () => ({ registerPlugin: () => pluginMock }))
vi.mock('../platform', () => ({ isNativeMobilePlatform: nativeMock }))

import { deviceCareEvent, openDeviceCareEvent } from '../deviceCalendar'
import { toPlantRows } from '../plants'
import { makePlant } from './helpers'

const DAY_MS = 24 * 60 * 60 * 1000
const localNoon = (year: number, month: number, day: number) =>
  new Date(year, month - 1, day, 12, 0, 0).getTime()

beforeEach(() => {
  pluginMock.addCareEvent.mockReset()
  nativeMock.mockReset()
  nativeMock.mockReturnValue(true)
})

describe('device calendar care events', () => {
  const now = localNoon(2026, 6, 10)

  it('uses the resolved local due day as an all-day UTC midnight event', () => {
    const rows = toPlantRows([
      makePlant({
        name: 'Basil',
        waterEveryDays: 14,
        lastWateredAt: new Date(localNoon(2026, 5, 27)).toISOString(),
      }),
    ], now)
    const event = deviceCareEvent(rows[0], 'watering', now)

    expect(event).toEqual({
      title: 'Water Basil',
      description: 'Plantjes care event for Basil.',
      startUtcMillis: Date.UTC(2026, 5, 10),
      endUtcMillis: Date.UTC(2026, 5, 10) + DAY_MS,
    })
  })

  it('places overdue watering and feeding due today', () => {
    const rows = toPlantRows([
      makePlant({
        name: 'Monstera',
        waterEveryDays: 7,
        lastWateredAt: new Date(localNoon(2026, 5, 1)).toISOString(),
        fertilizeEveryDays: 30,
        lastFertilizedAt: new Date(localNoon(2026, 4, 1)).toISOString(),
        feedingSchedule: { windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 30 }] },
      }),
    ], now)

    expect(deviceCareEvent(rows[0], 'watering', now)?.startUtcMillis).toBe(Date.UTC(2026, 5, 10))
    expect(deviceCareEvent(rows[0], 'feeding', now)).toMatchObject({ title: 'Feed Monstera' })
    expect(deviceCareEvent(rows[0], 'feeding', now)?.startUtcMillis).toBe(Date.UTC(2026, 5, 10))
  })

  it('uses the active watering window inside and outside the season', () => {
    const wateringSchedule = {
      defaultIntervalDays: 14,
      windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
    }
    const summerNow = localNoon(2026, 7, 15)
    const summerRows = toPlantRows([
      makePlant({
        name: 'Cactus',
        waterEveryDays: 14,
        lastWateredAt: new Date(summerNow - 14 * DAY_MS).toISOString(),
        wateringSchedule,
      }),
    ], summerNow)
    expect(deviceCareEvent(summerRows[0], 'watering', summerNow)?.startUtcMillis)
      .toBe(Date.UTC(2026, 6, 15))

    const winterNow = localNoon(2026, 12, 15)
    const winterRows = toPlantRows([
      makePlant({
        name: 'Cactus',
        waterEveryDays: 14,
        lastWateredAt: new Date(winterNow - 28 * DAY_MS).toISOString(),
        wateringSchedule,
      }),
    ], winterNow)
    expect(deviceCareEvent(winterRows[0], 'watering', winterNow)?.startUtcMillis)
      .toBe(Date.UTC(2026, 11, 15))
  })

  it('projects feeding outside every window to the next window start', () => {
    const winterNow = localNoon(2026, 12, 25)
    const rows = toPlantRows([
      makePlant({
        name: 'Poinsettia',
        waterEveryDays: 7,
        lastWateredAt: new Date(winterNow).toISOString(),
        fertilizeEveryDays: 30,
        lastFertilizedAt: new Date(localNoon(2026, 12, 21)).toISOString(),
        feedingSchedule: { windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }] },
      }),
    ], winterNow)

    expect(deviceCareEvent(rows[0], 'feeding', winterNow)?.startUtcMillis).toBe(Date.UTC(2027, 9, 1))
  })

  it('returns no event when feeding is untracked', () => {
    const rows = toPlantRows([makePlant({ fertilizeEveryDays: undefined, feedingSchedule: { windows: [] } })], now)
    expect(deviceCareEvent(rows[0], 'feeding', now)).toBeNull()
  })

  it('opens a calendar draft on native Android and reports an unavailable fallback', async () => {
    const rows = toPlantRows([makePlant({ name: 'Fern' })], now)
    pluginMock.addCareEvent.mockResolvedValue({ opened: true })

    await expect(openDeviceCareEvent(rows[0], 'watering', now)).resolves.toBe('opened')
    expect(pluginMock.addCareEvent).toHaveBeenCalledWith(deviceCareEvent(rows[0], 'watering', now))

    pluginMock.addCareEvent.mockResolvedValue({ opened: false })
    await expect(openDeviceCareEvent(rows[0], 'watering', now)).resolves.toBe('unavailable')

    pluginMock.addCareEvent.mockRejectedValue(new Error('bridge unavailable'))
    await expect(openDeviceCareEvent(rows[0], 'watering', now)).resolves.toBe('unavailable')
  })

  it('does not touch the native calendar plugin on the web or without a due day', async () => {
    nativeMock.mockReturnValue(false)
    const rows = toPlantRows([makePlant()], now)
    await expect(openDeviceCareEvent(rows[0], 'watering', now)).resolves.toBe('unavailable')
    expect(pluginMock.addCareEvent).not.toHaveBeenCalled()

    nativeMock.mockReturnValue(true)
    await expect(openDeviceCareEvent(rows[0], 'feeding', now)).resolves.toBe('unavailable')
    expect(pluginMock.addCareEvent).not.toHaveBeenCalled()
  })
})
