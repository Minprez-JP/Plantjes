import { describe, expect, it } from 'vitest'
import {
  applyCareSchedule,
  formatCareWindow,
  formatMonthDay,
  formatMonthRangeLabel,
  formatResolvedCareDetail,
  formatResolvedInterval,
  monthRangeDates,
  parseScheduleForm,
} from '../careSchedule'
import { NOW_ISO, makePlant } from './helpers'

function formData(entries: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

describe('parseScheduleForm', () => {
  it('parses watering defaults and month ranges into first and last days', () => {
    const result = parseScheduleForm('watering', formData({
      defaultIntervalDays: '14',
      windowCount: '2',
      'startMonth-0': '9',
      'endMonth-0': '3',
      'intervalDays-0': '28',
      'startMonth-1': '5',
      'endMonth-1': '6',
      'intervalDays-1': '10',
    }))

    expect(result).toEqual({
      ok: true,
      schedule: {
        defaultIntervalDays: 14,
        windows: [
          { startDate: '09-01', endDate: '03-31', intervalDays: 28 },
          { startDate: '05-01', endDate: '06-30', intervalDays: 10 },
        ],
      },
    })
  })

  it('accepts an empty feeding schedule and month-only boundary dates', () => {
    expect(parseScheduleForm('feeding', formData({ windowCount: '0' }))).toEqual({
      ok: true,
      schedule: { windows: [] },
    })
    expect(parseScheduleForm('watering', formData({
      defaultIntervalDays: '7',
      windowCount: '2',
      'startMonth-0': '2',
      'endMonth-0': '2',
      'intervalDays-0': '14',
      'startMonth-1': '11',
      'endMonth-1': '12',
      'intervalDays-1': '30',
    }))).toEqual({
      ok: true,
      schedule: {
        defaultIntervalDays: 7,
        windows: [
          { startDate: '02-01', endDate: '02-29', intervalDays: 14 },
          { startDate: '11-01', endDate: '12-31', intervalDays: 30 },
        ],
      },
    })
  })

  it('rejects a missing, decimal, or out-of-range default watering interval', () => {
    for (const value of ['', '7.5', '0', '366', 'abc']) {
      expect(parseScheduleForm('watering', formData({
        defaultIntervalDays: value,
        windowCount: '0',
      }))).toEqual({
        ok: false,
        error: expect.any(String),
        field: 'defaultIntervalDays',
      })
    }
  })

  it('maps missing or unsupported months to the exact field', () => {
    expect(parseScheduleForm('watering', formData({
      defaultIntervalDays: '7',
      windowCount: '1',
      'startMonth-0': '',
      'endMonth-0': '3',
      'intervalDays-0': '10',
    }))).toEqual({
      ok: false,
      error: 'Choose a start month.',
      field: 'startMonth-0',
    })

    expect(parseScheduleForm('watering', formData({
      defaultIntervalDays: '7',
      windowCount: '1',
      'startMonth-0': '3',
      'endMonth-0': '13',
      'intervalDays-0': '10',
    }))).toMatchObject({ ok: false, field: 'endMonth-0' })

    expect(parseScheduleForm('watering', formData({
      defaultIntervalDays: '7',
      windowCount: '1',
      'startMonth-0': '3',
      'endMonth-0': '',
      'intervalDays-0': '10',
    }))).toEqual({
      ok: false,
      error: 'Choose an end month.',
      field: 'endMonth-0',
    })
  })

  it('rejects non-whole or out-of-range window intervals', () => {
    for (const value of ['', '14.5', '0', '366']) {
      expect(parseScheduleForm('feeding', formData({
        windowCount: '1',
        'startMonth-0': '3',
        'endMonth-0': '8',
        'intervalDays-0': value,
      }))).toMatchObject({ ok: false, field: 'intervalDays-0' })
    }
  })

  it('allows adjacent months and rejects inclusive overlap across New Year', () => {
    expect(parseScheduleForm('feeding', formData({
      windowCount: '2',
      'startMonth-0': '3',
      'endMonth-0': '3',
      'intervalDays-0': '14',
      'startMonth-1': '4',
      'endMonth-1': '4',
      'intervalDays-1': '21',
    }))).toMatchObject({ ok: true })

    expect(parseScheduleForm('watering', formData({
      defaultIntervalDays: '14',
      windowCount: '2',
      'startMonth-0': '9',
      'endMonth-0': '3',
      'intervalDays-0': '28',
      'startMonth-1': '3',
      'endMonth-1': '4',
      'intervalDays-1': '7',
    }))).toMatchObject({ ok: false, field: 'startMonth-1' })
  })
})

describe('month range helpers', () => {
  it('maps month selections to first and last days, including leap February', () => {
    expect(monthRangeDates('05', '09')).toEqual({ startDate: '05-01', endDate: '09-30' })
    expect(monthRangeDates('02', '02')).toEqual({ startDate: '02-01', endDate: '02-29' })
    expect(monthRangeDates('11', '02')).toEqual({ startDate: '11-01', endDate: '02-29' })
    expect(monthRangeDates('', '09')).toBeNull()
  })

  it('formats trigger labels from selected months', () => {
    expect(formatMonthRangeLabel('05', '09')).toBe('May – September')
    expect(formatMonthRangeLabel('', '09')).toBe('Choose months')
  })
})

describe('schedule formatting', () => {
  it('formats window dates and plain-language summaries', () => {
    expect(formatMonthDay('09-01')).toBe('1 September')
    expect(formatMonthDay('02-29')).toBe('29 February')
    expect(formatCareWindow(
      { startDate: '09-01', endDate: '03-31', intervalDays: 28 },
      'watering',
    )).toBe('Water every 28 days from 1 September to 31 March')
    expect(formatCareWindow(
      { startDate: '03-01', endDate: '08-31', intervalDays: 14 },
      'feeding',
    )).toBe('Feed every 14 days from 1 March to 31 August')
    expect(formatCareWindow(
      { startDate: '06-01', endDate: '06-01', intervalDays: 1 },
      'watering',
    )).toBe('Water every 1 day all year')
    expect(formatCareWindow(
      { startDate: '01-01', endDate: '12-31', intervalDays: 30 },
      'feeding',
    )).toBe('Feed every 30 days all year')
  })

  it('formats the short card interval without the active window', () => {
    expect(formatResolvedInterval(null)).toBe('Not scheduled')
    expect(formatResolvedInterval({
      intervalDays: 28,
      window: { startDate: '09-01', endDate: '03-31', intervalDays: 28 },
    })).toBe('Every 28 days')
  })

  it('formats the resolved interval and legacy whole-year windows', () => {
    expect(formatResolvedCareDetail(null)).toBe('Not scheduled')
    expect(formatResolvedCareDetail({
      intervalDays: 30,
      window: { startDate: '01-01', endDate: '12-31', intervalDays: 30 },
    })).toBe('Every 30 days')
    expect(formatResolvedCareDetail({
      intervalDays: 28,
      window: { startDate: '09-01', endDate: '03-31', intervalDays: 28 },
    })).toBe('Every 28 days · 1 September to 31 March')
  })
})

describe('applyCareSchedule', () => {
  it('updates watering defaults and windows without touching feeding state', () => {
    const plant = makePlant({
      waterEveryDays: 14,
      lastWateredAt: '2026-01-05T12:00:00.000Z',
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '05-01', endDate: '05-15', intervalDays: 10 }],
      },
      feedingSchedule: { windows: [] },
    })

    const updates = applyCareSchedule(plant, 'watering', {
      defaultIntervalDays: 21,
      windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
    }, NOW_ISO)

    expect(updates).toEqual({
      waterEveryDays: 21,
      wateringSchedule: {
        defaultIntervalDays: 21,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })
  })

  it('keeps feeding windows as the source of truth and heals a missing timestamp', () => {
    const plant = makePlant({
      fertilizerType: 'Liquid feed',
      fertilizeEveryDays: undefined,
      lastFertilizedAt: undefined,
    })

    const updates = applyCareSchedule(plant, 'feeding', {
      windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 14 }],
    }, NOW_ISO)

    expect(updates).toEqual({
      fertilizeEveryDays: 14,
      lastFertilizedAt: NOW_ISO,
      feedingSchedule: {
        windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 14 }],
      },
      fertilizerType: 'Liquid feed',
    })
  })

  it('clears feeding metadata when all feeding windows are removed', () => {
    const plant = makePlant({
      fertilizerType: 'Liquid feed',
      fertilizeEveryDays: 30,
      lastFertilizedAt: '2026-01-03T12:00:00.000Z',
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }],
      },
    })

    const updates = applyCareSchedule(plant, 'feeding', { windows: [] }, NOW_ISO)

    expect(updates).toEqual({
      fertilizeEveryDays: undefined,
      lastFertilizedAt: undefined,
      feedingSchedule: { windows: [] },
      fertilizerType: undefined,
    })
  })
})
