import { describe, expect, it } from 'vitest'
import { MAX_CARE_SCHEDULE_WINDOWS } from '../constants'
import {
  normalizePlantSchedules,
  scheduleFieldsDiffer,
  WHOLE_YEAR_END,
  WHOLE_YEAR_START,
} from '../careSchedule'
import { NOW_ISO, makePlant } from './helpers'

const LAST_WATERED = '2026-01-02T09:00:00.000Z'
const LAST_FED = '2026-01-03T09:00:00.000Z'

describe('normalizePlantSchedules', () => {
  it('migrates a legacy watering interval without changing its timestamp', () => {
    const plant = makePlant({ waterEveryDays: 14, lastWateredAt: LAST_WATERED })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.wateringSchedule).toEqual({
      defaultIntervalDays: 14,
      windows: [],
    })
    expect(normalized.lastWateredAt).toBe(LAST_WATERED)
    expect(normalized.waterEveryDays).toBe(14)
  })

  it('migrates a legacy feeding interval to a whole-year window', () => {
    const plant = makePlant({
      fertilizeEveryDays: 30,
      lastFertilizedAt: LAST_FED,
    })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.feedingSchedule).toEqual({
      windows: [{
        startDate: WHOLE_YEAR_START,
        endDate: WHOLE_YEAR_END,
        intervalDays: 30,
      }],
    })
    expect(normalized.lastFertilizedAt).toBe(LAST_FED)
    expect(normalized.fertilizeEveryDays).toBe(30)
  })

  it('heals a missing feeding timestamp when a window is active', () => {
    const plant = makePlant({ fertilizeEveryDays: 30, lastFertilizedAt: undefined })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.lastFertilizedAt).toBe(NOW_ISO)
  })

  it('keeps an explicitly empty feeding schedule untracked', () => {
    const plant = makePlant({
      fertilizeEveryDays: 30,
      lastFertilizedAt: LAST_FED,
      feedingSchedule: { windows: [] },
    })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.feedingSchedule).toEqual({ windows: [] })
    expect(normalized.fertilizeEveryDays).toBeUndefined()
    expect(normalized.lastFertilizedAt).toBeUndefined()
  })

  it('preserves multiple windows and wraparound dates', () => {
    const wateringWindows = [
      { startDate: '09-01', endDate: '03-31', intervalDays: 28 },
      { startDate: '05-01', endDate: '05-15', intervalDays: 10 },
    ]
    const feedingWindow = { startDate: '03-01', endDate: '08-31', intervalDays: 14 }
    const plant = makePlant({
      wateringSchedule: { defaultIntervalDays: 14, windows: wateringWindows },
      feedingSchedule: { windows: [feedingWindow] },
    })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.wateringSchedule).toEqual({
      defaultIntervalDays: 14,
      windows: wateringWindows,
    })
    expect(normalized.feedingSchedule).toEqual({ windows: [feedingWindow] })
  })

  it('drops malformed windows without throwing', () => {
    const plant = makePlant()
    const malformed = Object.assign(plant, {
      wateringSchedule: {
        defaultIntervalDays: 'every few days',
        windows: [
          { startDate: '09-01', endDate: '03-31', intervalDays: 28 },
          { startDate: '13-01', endDate: '03-31', intervalDays: 7 },
          { startDate: '02-30', endDate: '03-31', intervalDays: 7 },
          { startDate: '01-01', endDate: '12-31', intervalDays: 0 },
          null,
        ],
      },
      feedingSchedule: { windows: 'none' },
      fertilizeEveryDays: 30,
    })

    const normalized = normalizePlantSchedules(malformed, NOW_ISO)

    expect(normalized.wateringSchedule).toEqual({
      defaultIntervalDays: 7,
      windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
    })
    expect(normalized.feedingSchedule).toEqual({
      windows: [{ startDate: WHOLE_YEAR_START, endDate: WHOLE_YEAR_END, intervalDays: 30 }],
    })
  })

  it('caps an oversized window list', () => {
    const windows = Array.from({ length: MAX_CARE_SCHEDULE_WINDOWS + 3 }, (_, index) => ({
      startDate: '01-01',
      endDate: '12-31',
      intervalDays: index + 1,
    }))
    const plant = makePlant({ wateringSchedule: { defaultIntervalDays: 7, windows } })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.wateringSchedule?.windows).toHaveLength(MAX_CARE_SCHEDULE_WINDOWS)
    expect(normalized.wateringSchedule?.windows[0]?.intervalDays).toBe(1)
  })

  it('heals a missing watering timestamp', () => {
    const plant = makePlant({ lastWateredAt: '' })

    const normalized = normalizePlantSchedules(plant, NOW_ISO)

    expect(normalized.lastWateredAt).toBe(NOW_ISO)
  })
})

describe('scheduleFieldsDiffer', () => {
  it('detects a legacy record and stops reporting after normalization', () => {
    const stored = makePlant({ fertilizeEveryDays: 30 })

    expect(scheduleFieldsDiffer(stored, normalizePlantSchedules(stored, NOW_ISO))).toBe(true)

    const normalized = normalizePlantSchedules(stored, NOW_ISO)
    expect(scheduleFieldsDiffer(normalized, normalizePlantSchedules(normalized, NOW_ISO))).toBe(false)
  })
})
