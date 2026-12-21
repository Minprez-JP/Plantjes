import { describe, expect, it } from 'vitest'
import {
  daysUntilFertilized,
  daysUntilWatered,
  formatLastWatered,
  nextFertilizedAt,
  nextWateredAt,
} from '../dates'
import { NOW, NOW_ISO, makePlant } from './helpers'

describe('daysUntilWatered', () => {
  it('counts the days left before the next watering', () => {
    const plant = makePlant({ waterEveryDays: 7, lastWateredAt: '2026-01-08T12:00:00.000Z' })
    expect(daysUntilWatered(plant, NOW)).toBe(4)
  })

  it('returns zero or less when watering is due', () => {
    const plant = makePlant({ waterEveryDays: 3, lastWateredAt: '2026-01-01T12:00:00.000Z' })
    expect(daysUntilWatered(plant, NOW)).toBeLessThanOrEqual(0)
  })

  it('uses the active schedule interval for the evaluated date', () => {
    const lastWatered = new Date(2026, 8, 25, 12).getTime()
    const now = new Date(2026, 9, 1, 12).getTime()
    const plant = makePlant({
      lastWateredAt: new Date(lastWatered).toISOString(),
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(daysUntilWatered(plant, now)).toBe(22)
  })
})

describe('nextWateredAt', () => {
  it('adds the active schedule interval to the last watering', () => {
    const lastWatered = new Date(2026, 8, 25, 12)
    const plant = makePlant({
      lastWateredAt: lastWatered.toISOString(),
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(nextWateredAt(plant, new Date(2026, 9, 1, 12).getTime()).toISOString()).toBe(
      new Date(2026, 9, 23, 12).toISOString(),
    )
  })

  it('treats a missing timestamp as due now', () => {
    const plant = makePlant({ lastWateredAt: '' })

    expect(nextWateredAt(plant, NOW).toISOString()).toBe(NOW_ISO)
  })
})

describe('daysUntilFertilized', () => {
  it('returns null when feeding is not tracked', () => {
    expect(daysUntilFertilized(makePlant(), NOW)).toBeNull()
  })

  it('treats a tracked plant without a timestamp as due now', () => {
    expect(daysUntilFertilized(makePlant({ fertilizeEveryDays: 30 }), NOW)).toBe(0)
  })

  it('counts whole days since the last feeding', () => {
    const plant = makePlant({
      fertilizeEveryDays: 30,
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
    })
    expect(daysUntilFertilized(plant, NOW)).toBe(20)
  })

  it('returns zero or less when the feeding interval has elapsed', () => {
    const plant = makePlant({
      fertilizeEveryDays: 5,
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
    })
    expect(daysUntilFertilized(plant, NOW)).toBeLessThanOrEqual(0)
  })

  it('counts down to the next feeding window when currently outside every window', () => {
    const plant = makePlant({
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }],
      },
    })

    expect(daysUntilFertilized(plant, new Date(2026, 8, 1, 12).getTime())).toBe(181)
  })

  it('returns null when the feeding schedule has no valid windows', () => {
    const empty = makePlant({ feedingSchedule: { windows: [] } })
    const overlapping = makePlant({
      feedingSchedule: {
        windows: [
          { startDate: '03-01', endDate: '06-30', intervalDays: 14 },
          { startDate: '05-01', endDate: '08-31', intervalDays: 21 },
        ],
      },
    })

    expect(daysUntilFertilized(empty, NOW)).toBeNull()
    expect(daysUntilFertilized(overlapping, NOW)).toBeNull()
  })

  it('skips a candidate outside the feeding window to the next available window', () => {
    const now = new Date(2026, 11, 21, 12).getTime()
    const plant = makePlant({
      lastFertilizedAt: new Date(now).toISOString(),
      feedingSchedule: {
        windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }],
      },
    })

    expect(daysUntilFertilized(plant, now)).toBe(284)
    expect(nextFertilizedAt(plant, now)?.toISOString())
      .toBe(new Date(2027, 9, 1, 12).toISOString())
  })

  it('skips a gap to the next non-overlapping feeding window', () => {
    const lastFed = new Date(2026, 4, 25, 12)
    const now = new Date(2026, 4, 26, 12).getTime()
    const plant = makePlant({
      lastFertilizedAt: lastFed.toISOString(),
      feedingSchedule: {
        windows: [
          { startDate: '03-01', endDate: '05-31', intervalDays: 14 },
          { startDate: '09-01', endDate: '11-30', intervalDays: 26 },
        ],
      },
    })

    expect(nextFertilizedAt(plant, now)?.toISOString())
      .toBe(new Date(2026, 8, 1, 12).toISOString())
  })
})

describe('nextFertilizedAt', () => {
  it('returns null when feeding is not tracked', () => {
    expect(nextFertilizedAt(makePlant(), NOW)).toBeNull()
  })

  it('treats a missing timestamp as due now', () => {
    const next = nextFertilizedAt(makePlant({ fertilizeEveryDays: 30 }), NOW)
    expect(next?.toISOString()).toBe(NOW_ISO)
  })

  it('adds the interval to the last feeding timestamp', () => {
    const next = nextFertilizedAt(
      makePlant({ fertilizeEveryDays: 30, lastFertilizedAt: '2026-01-01T12:00:00.000Z' }),
      NOW,
    )
    expect(next?.toISOString()).toBe('2026-01-31T12:00:00.000Z')
  })

  it('adds the active window interval to the last feeding timestamp', () => {
    const lastFed = new Date(2026, 4, 20, 12)
    const plant = makePlant({
      lastFertilizedAt: lastFed.toISOString(),
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }],
      },
    })

    const next = nextFertilizedAt(plant, new Date(2026, 4, 25, 12).getTime())
    expect(next?.toISOString()).toBe(new Date(2026, 5, 3, 12).toISOString())
  })

  it('returns the next feeding window start while outside every window', () => {
    const plant = makePlant({
      lastFertilizedAt: new Date(2026, 11, 21, 12).toISOString(),
      feedingSchedule: {
        windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }],
      },
    })

    expect(nextFertilizedAt(plant, new Date(2027, 0, 15, 12).getTime())?.toISOString())
      .toBe(new Date(2027, 9, 1, 12).toISOString())
  })
})

describe('formatLastWatered', () => {
  it('uses friendly day labels without repeating the water label', () => {
    expect(formatLastWatered(NOW_ISO, NOW)).toBe('today')
    expect(formatLastWatered('2026-01-10T12:00:00.000Z', NOW)).toBe('yesterday')
    expect(formatLastWatered('2026-01-01T12:00:00.000Z', NOW)).toBe('10 days ago')
  })
})
