import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CareScheduleWindow } from '../../db'
import { projectCareCalendar, selectCareDayDetail, toLocalDayKey } from '../careCalendar'
import { toPlantRows } from '../plants'
import { makePlant, NOW } from './helpers'

afterEach(() => {
  vi.unstubAllEnvs()
})

function localNoon(year: number, month: number, day: number) {
  return new Date(year, month - 1, day, 12, 0, 0).getTime()
}

function isoAt(year: number, month: number, day: number, hour = 12) {
  return new Date(year, month - 1, day, hour, 0, 0).toISOString()
}

function totalDays(watering: number, feeding: number) {
  return { wateringCount: watering, feedingCount: feeding }
}

describe('care calendar local day keys and ranges', () => {
  it('formats local calendar days without a UTC shift', () => {
    expect(toLocalDayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
    expect(toLocalDayKey(new Date(2026, 0, 5, 0, 15))).toBe('2026-01-05')
  })

  it('enumerates inclusive local days across month and year boundaries', () => {
    const projection = projectCareCalendar(
      [],
      { start: new Date(2026, 11, 30, 23, 30), end: new Date(2027, 0, 2, 0, 30) },
      NOW,
    )

    expect([...projection.days.keys()]).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
    expect([...projection.days.values()]).toEqual([
      totalDays(0, 0),
      totalDays(0, 0),
      totalDays(0, 0),
      totalDays(0, 0),
    ])
  })

  it('returns no days for an inverted range', () => {
    const projection = projectCareCalendar(
      [makePlant()],
      { start: new Date(2026, 1, 2), end: new Date(2026, 1, 1) },
      NOW,
    )
    expect(projection.days.size).toBe(0)
  })
})

describe('care calendar watering and feeding windows', () => {
  const seasonalWatering = {
    defaultIntervalDays: 7,
    windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
  }

  it('uses the default interval outside a seasonal watering window', () => {
    const now = localNoon(2026, 7, 1)
    const plant = makePlant({
      lastWateredAt: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
      wateringSchedule: seasonalWatering,
    })
    const projection = projectCareCalendar(
      [plant],
      { start: new Date(2026, 6, 1), end: new Date(2026, 6, 20) },
      now,
    )

    expect(projection.days.get('2026-07-07')).toEqual(totalDays(1, 0))
    expect([...projection.days.values()].reduce((sum, day) => sum + day.wateringCount, 0)).toBe(1)
  })

  it('uses the active window interval inside a seasonal watering window', () => {
    const now = localNoon(2026, 11, 1)
    const plant = makePlant({
      lastWateredAt: new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString(),
      wateringSchedule: seasonalWatering,
    })
    const projection = projectCareCalendar(
      [plant],
      { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30) },
      now,
    )

    expect(projection.days.get('2026-11-19')).toEqual(totalDays(1, 0))
  })

  it('projects the #163 October–December feeding window onto its next start', () => {
    const now = localNoon(2026, 12, 22)
    const plant = makePlant({
      lastFertilizedAt: isoAt(2026, 12, 21),
      feedingSchedule: {
        windows: [{ startDate: '10-01', endDate: '12-31', intervalDays: 30 }],
      },
    })
    const projection = projectCareCalendar(
      [plant],
      { start: new Date(2026, 11, 1), end: new Date(2027, 9, 31) },
      now,
    )

    expect(projection.days.get('2027-10-01')).toEqual(totalDays(0, 1))
    expect([...projection.days.values()].reduce((sum, day) => sum + day.feedingCount, 0)).toBe(1)
    expect(projection.days.get('2027-01-20')).toEqual(totalDays(0, 0))

    const detail = selectCareDayDetail([plant], '2027-10-01', now)
    expect(detail.feedingCount).toBe(1)
    expect(detail.locations[0].feeding).toHaveLength(1)
  })

  it('excludes untracked, explicitly empty and overlapping feeding schedules', () => {
    const now = localNoon(2026, 6, 1)
    const untracked = makePlant({ fertilizeEveryDays: undefined, feedingSchedule: undefined })
    const emptySchedule = makePlant({ feedingSchedule: { windows: [] } })
    const overlapping: CareScheduleWindow[] = [
      { startDate: '06-01', endDate: '08-31', intervalDays: 30 },
      { startDate: '07-01', endDate: '09-30', intervalDays: 20 },
    ]
    const overlappingPlant = makePlant({ feedingSchedule: { windows: overlapping } })
    const rows = [untracked, emptySchedule, overlappingPlant]

    const projection = projectCareCalendar(rows, {
      start: new Date(2026, 5, 1),
      end: new Date(2026, 9, 30),
    }, now)
    expect([...projection.days.values()].every((day) => day.feedingCount === 0)).toBe(true)

    const detail = selectCareDayDetail(rows, '2026-07-01', now)
    expect(detail.feedingCount).toBe(0)
    expect(detail.locations).toHaveLength(0)
  })
})

describe('care calendar overdue and invalid timestamps', () => {
  it('attributes overdue watering and feeding to today, not to past days', () => {
    const now = localNoon(2026, 6, 10)
    const plant = makePlant({
      lastWateredAt: isoAt(2026, 6, 1),
      lastFertilizedAt: isoAt(2026, 5, 1),
      fertilizeEveryDays: 30,
      feedingSchedule: { windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 30 }] },
    })
    const projection = projectCareCalendar([plant], {
      start: new Date(2026, 4, 25),
      end: new Date(2026, 5, 12),
    }, now)

    expect(projection.days.get('2026-06-10')).toEqual(totalDays(1, 1))
    for (const [day, totals] of projection.days) {
      if (day !== '2026-06-10') expect(totals).toEqual(totalDays(0, 0))
    }
    expect(selectCareDayDetail([plant], '2026-06-10', now).feedingCount).toBe(1)
  })

  it('skips invalid timestamps and treats a missing feeding timestamp as due today', () => {
    const now = localNoon(2026, 6, 10)
    const scheduled = { windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 30 }] }
    const missingWatered = makePlant({
      lastWateredAt: '',
      lastFertilizedAt: undefined,
      feedingSchedule: scheduled,
    })
    const invalidTimestamps = makePlant({
      lastWateredAt: 'not-a-date',
      lastFertilizedAt: 'not-a-date',
      feedingSchedule: scheduled,
    })
    const rows = toPlantRows([missingWatered, invalidTimestamps], now)

    const projection = projectCareCalendar(rows, {
      start: new Date(2026, 5, 10),
      end: new Date(2026, 5, 20),
    }, now)

    expect(projection.days.get('2026-06-10')).toEqual(totalDays(0, 1))
    expect([...projection.days.values()].reduce((sum, day) => sum + day.wateringCount, 0)).toBe(0)
    expect([...projection.days.values()].reduce((sum, day) => sum + day.feedingCount, 0)).toBe(1)
  })
})

describe('care calendar DST boundaries', () => {
  it('attributes elapsed 24-hour intervals to their local calendar day across spring forward', () => {
    vi.stubEnv('TZ', 'America/New_York')
    const now = new Date(2026, 2, 8, 12, 0, 0).getTime()
    // 7 × 24h from 23:30 EST lands on 00:30 EDT the following day.
    const plant = makePlant({
      lastWateredAt: new Date(2026, 2, 7, 23, 30, 0).toISOString(),
    })
    const projection = projectCareCalendar([plant], {
      start: new Date(2026, 2, 8),
      end: new Date(2026, 2, 16),
    }, now)

    expect(projection.days.get('2026-03-14')).toEqual(totalDays(0, 0))
    expect(projection.days.get('2026-03-15')).toEqual(totalDays(1, 0))
    expect(selectCareDayDetail([plant], '2026-03-15', now).wateringCount).toBe(1)
  })

  it('keeps the range intact across fall back', () => {
    vi.stubEnv('TZ', 'America/New_York')
    const now = new Date(2026, 10, 1, 12, 0, 0).getTime()
    const plant = makePlant({
      lastWateredAt: new Date(2026, 9, 25, 12, 0, 0).toISOString(),
    })
    const projection = projectCareCalendar([plant], {
      start: new Date(2026, 10, 1),
      end: new Date(2026, 10, 3),
    }, now)

    expect([...projection.days.keys()]).toEqual(['2026-11-01', '2026-11-02', '2026-11-03'])
    expect(projection.days.get('2026-11-01')).toEqual(totalDays(1, 0))
  })
})

describe('care calendar day detail grouped by location', () => {
  it('groups normalized locations, reports per-location counts and matches day totals', () => {
    const now = localNoon(2026, 6, 10)
    const feeding = { windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 30 }] }
    const plants = [
      makePlant({
        id: 1,
        name: 'Aloe',
        location: 'Kitchen',
        lastWateredAt: isoAt(2026, 6, 3),
        lastFertilizedAt: isoAt(2026, 5, 11),
        feedingSchedule: feeding,
      }),
      makePlant({
        id: 2,
        name: 'Basil',
        location: ' kitchen ',
        lastWateredAt: isoAt(2026, 6, 3),
        fertilizeEveryDays: undefined,
        feedingSchedule: { windows: [] },
      }),
      makePlant({
        id: 3,
        name: 'Fern',
        location: '',
        environment: 'Outdoor',
        lastWateredAt: isoAt(2026, 6, 3),
        fertilizeEveryDays: undefined,
        feedingSchedule: undefined,
      }),
    ]
    const rows = toPlantRows(plants, now)
    const day = '2026-06-10'
    const projection = projectCareCalendar(rows, {
      start: new Date(2026, 5, 10),
      end: new Date(2026, 5, 11),
    }, now)
    const detail = selectCareDayDetail(rows, day, now)

    expect(detail.wateringCount).toBe(3)
    expect(detail.feedingCount).toBe(1)
    expect(projection.days.get(day)).toEqual(totalDays(3, 1))
    expect(detail.locations.map(({ location }) => location)).toEqual(['Kitchen', 'Outdoor'])

    const kitchen = detail.locations[0]
    expect(kitchen.normalizedName).toBe('kitchen')
    expect(kitchen.wateringCount).toBe(2)
    expect(kitchen.feedingCount).toBe(1)
    expect(kitchen.rows.map(({ plant }) => plant.name)).toEqual(['Aloe', 'Basil'])

    const outdoor = detail.locations[1]
    expect(outdoor.location).toBe('Outdoor')
    expect(outdoor.wateringCount).toBe(1)
    expect(outdoor.feedingCount).toBe(0)
    expect(outdoor.rows.map(({ plant }) => plant.name)).toEqual(['Fern'])

    expect(detail.locations.reduce((sum, group) => sum + group.wateringCount, 0))
      .toBe(detail.wateringCount)
    expect(detail.locations.reduce((sum, group) => sum + group.feedingCount, 0))
      .toBe(detail.feedingCount)
    expect(selectCareDayDetail(rows, 'not-a-day', now).locations).toHaveLength(0)
  })
})
