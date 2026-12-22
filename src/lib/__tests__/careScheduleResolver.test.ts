import { describe, expect, it } from 'vitest'
import {
  nextFeedingWindowDate,
  resolveFeedingInterval,
  resolveWateringInterval,
} from '../careSchedule'
import { makePlant } from './helpers'

function localDate(month: number, day: number) {
  return new Date(2026, month - 1, day, 12)
}

describe('resolveWateringInterval', () => {
  it('uses an active northern-hemisphere window and the default outside it', () => {
    const plant = makePlant({
      waterEveryDays: 14,
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '03-01', endDate: '10-31', intervalDays: 7 }],
      },
    })

    expect(resolveWateringInterval(plant, localDate(5, 15)).intervalDays).toBe(7)
    expect(resolveWateringInterval(plant, localDate(12, 15)).intervalDays).toBe(14)
  })

  it('supports wraparound windows and inclusive boundaries', () => {
    const plant = makePlant({
      waterEveryDays: 14,
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(resolveWateringInterval(plant, localDate(9, 1)).intervalDays).toBe(28)
    expect(resolveWateringInterval(plant, localDate(3, 31)).intervalDays).toBe(28)
    expect(resolveWateringInterval(plant, localDate(4, 1)).intervalDays).toBe(14)
    expect(resolveWateringInterval(plant, localDate(8, 31)).intervalDays).toBe(14)
  })

  it('treats equal start and end dates as a whole-year window', () => {
    const plant = makePlant({
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '06-01', endDate: '06-01', intervalDays: 10 }],
      },
    })

    expect(resolveWateringInterval(plant, localDate(1, 15)).intervalDays).toBe(10)
    expect(resolveWateringInterval(plant, localDate(12, 31)).intervalDays).toBe(10)
  })

  it('falls back to the default inside a gap between windows', () => {
    const plant = makePlant({
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [
          { startDate: '03-01', endDate: '04-30', intervalDays: 7 },
          { startDate: '06-01', endDate: '07-31', intervalDays: 10 },
        ],
      },
    })

    expect(resolveWateringInterval(plant, localDate(5, 31)).intervalDays).toBe(14)
    expect(resolveWateringInterval(plant, localDate(6, 1)).intervalDays).toBe(10)
  })

  it('fails closed to the default when windows overlap', () => {
    const plant = makePlant({
      wateringSchedule: {
        defaultIntervalDays: 21,
        windows: [
          { startDate: '01-01', endDate: '06-30', intervalDays: 7 },
          { startDate: '04-01', endDate: '08-31', intervalDays: 14 },
        ],
      },
    })

    expect(resolveWateringInterval(plant, localDate(5, 1))).toEqual({
      intervalDays: 21,
      window: null,
    })
  })

  it('ignores invalid intervals and malformed stored windows', () => {
    const plant = makePlant({
      waterEveryDays: 14,
      wateringSchedule: {
        windows: [
          { startDate: '09-01', endDate: '03-31', intervalDays: 0 },
          { startDate: '02-30', endDate: '03-31', intervalDays: 7 },
        ],
      },
    })

    expect(resolveWateringInterval(plant, localDate(10, 1)).intervalDays).toBe(14)
  })

  it('chooses the interval from the evaluated date', () => {
    const plant = makePlant({
      lastWateredAt: localDate(9, 25).toISOString(),
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(resolveWateringInterval(plant, localDate(10, 1)).intervalDays).toBe(28)
    expect(resolveWateringInterval(plant, localDate(7, 1)).intervalDays).toBe(14)
  })
})

describe('resolveFeedingInterval', () => {
  it('uses a southern-hemisphere window and returns null outside it', () => {
    const plant = makePlant({
      feedingSchedule: {
        windows: [{ startDate: '11-01', endDate: '04-30', intervalDays: 14 }],
      },
    })

    expect(resolveFeedingInterval(plant, localDate(1, 15))?.intervalDays).toBe(14)
    expect(resolveFeedingInterval(plant, localDate(7, 1))).toBeNull()
  })

  it('treats equal start and end dates as a whole-year window', () => {
    const plant = makePlant({
      feedingSchedule: {
        windows: [{ startDate: '06-01', endDate: '06-01', intervalDays: 30 }],
      },
    })

    expect(resolveFeedingInterval(plant, localDate(2, 1))?.intervalDays).toBe(30)
  })

  it('returns null for an empty schedule and for overlapping windows', () => {
    const empty = makePlant({ fertilizeEveryDays: 30, feedingSchedule: { windows: [] } })
    const overlapping = makePlant({
      feedingSchedule: {
        windows: [
          { startDate: '01-01', endDate: '06-30', intervalDays: 14 },
          { startDate: '04-01', endDate: '08-31', intervalDays: 21 },
        ],
      },
    })

    expect(resolveFeedingInterval(empty, localDate(5, 1))).toBeNull()
    expect(resolveFeedingInterval(overlapping, localDate(5, 1))).toBeNull()
  })

  it('keeps legacy feeding when stored windows are malformed', () => {
    const plant = makePlant({ fertilizeEveryDays: 30 })
    const malformed = Object.assign(plant, { feedingSchedule: { windows: 'none' } })

    expect(resolveFeedingInterval(malformed, localDate(5, 1))).toEqual({
      intervalDays: 30,
      window: null,
    })
  })

  it('never schedules a plant with no feeding data', () => {
    expect(resolveFeedingInterval(makePlant(), localDate(5, 1))).toBeNull()
  })
})

describe('nextFeedingWindowDate', () => {
  it('returns the same date when it is already inside a window', () => {
    const schedule = {
      windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }],
    }
    const date = new Date(2026, 11, 21, 12)

    expect(nextFeedingWindowDate(schedule, date)).toBe(date)
  })

  it('skips outside a window to the next window start in the following year', () => {
    const schedule = {
      windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }],
    }

    expect(nextFeedingWindowDate(schedule, new Date(2027, 0, 20, 12))?.toISOString())
      .toBe(new Date(2027, 9, 1, 12).toISOString())
  })

  it('skips a gap to the next window in the same year', () => {
    const schedule = {
      windows: [
        { startDate: '03-01', endDate: '05-31', intervalDays: 14 },
        { startDate: '09-01', endDate: '11-30', intervalDays: 26 },
      ],
    }

    expect(nextFeedingWindowDate(schedule, new Date(2026, 5, 8, 12))?.toISOString())
      .toBe(new Date(2026, 8, 1, 12).toISOString())
  })

  it('returns null for empty or overlapping windows', () => {
    expect(nextFeedingWindowDate({ windows: [] }, new Date(2026, 11, 21, 12))).toBeNull()
    expect(nextFeedingWindowDate({
      windows: [
        { startDate: '03-01', endDate: '06-30', intervalDays: 14 },
        { startDate: '05-01', endDate: '08-31', intervalDays: 21 },
      ],
    }, new Date(2026, 11, 21, 12))).toBeNull()
  })
})
