import type { CareSchedule, CareScheduleWindow, Plant } from '../db'
import {
  DEFAULT_WATERING_DAYS,
  MAX_CARE_SCHEDULE_WINDOWS,
  MAX_FEEDING_DAYS,
  MAX_WATERING_DAYS,
} from './constants'

const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const ISO_UTC_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** Whole-year window used to preserve legacy interval-only feeding records. */
export const WHOLE_YEAR_START = '01-01'
export const WHOLE_YEAR_END = '12-31'

/**
 * Only the fields needed to build schedules. Keeping this narrow lets the
 * add/edit form pass its current values while preserving stored windows.
 */
export interface CareScheduleSource {
  waterEveryDays: number
  lastWateredAt: string
  wateringSchedule?: CareSchedule
  fertilizeEveryDays?: number
  lastFertilizedAt?: string
  feedingSchedule?: CareSchedule
}

/** The fields normalized on load, import, and save. */
export interface CareScheduleFields {
  waterEveryDays: number
  lastWateredAt: string
  wateringSchedule: CareSchedule
  fertilizeEveryDays?: number
  lastFertilizedAt?: string
  feedingSchedule: CareSchedule
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isMonthDay(value: unknown): value is string {
  if (typeof value !== 'string' || !MONTH_DAY.test(value)) return false
  const [month, day] = value.split('-').map(Number)
  // Year 2000 is a leap year, so 02-29 is accepted for recurring windows.
  const daysInMonth = new Date(Date.UTC(2000, month, 0)).getUTCDate()
  return day <= daysInMonth
}

function isWholeDayInterval(value: unknown, maxDays: number): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1
    && value <= maxDays
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && ISO_UTC_DATE.test(value) && !Number.isNaN(Date.parse(value))
}

function readWindow(value: unknown, maxDays: number): CareScheduleWindow | undefined {
  if (!isRecord(value)) return undefined
  const { startDate, endDate, intervalDays } = value
  if (
    !isMonthDay(startDate)
    || !isMonthDay(endDate)
    || !isWholeDayInterval(intervalDays, maxDays)
  ) {
    return undefined
  }
  return { startDate, endDate, intervalDays }
}

/**
 * Drops malformed windows and caps the list. A missing or non-array list is
 * reported as `undefined` so the caller can tell "not migrated" from "empty".
 */
function readWindows(value: unknown, maxDays: number): CareScheduleWindow[] | undefined {
  if (!Array.isArray(value)) return undefined

  const windows: CareScheduleWindow[] = []
  for (const entry of value) {
    if (windows.length >= MAX_CARE_SCHEDULE_WINDOWS) break
    const window = readWindow(entry, maxDays)
    if (window) windows.push(window)
  }
  return windows
}

function wholeYearWindow(intervalDays: number): CareScheduleWindow {
  return { startDate: WHOLE_YEAR_START, endDate: WHOLE_YEAR_END, intervalDays }
}

function isCareSchedule(value: unknown): value is CareSchedule {
  return isRecord(value)
}

/**
 * Reconciles stored schedules with legacy interval fields.
 *
 * A valid stored schedule wins. A legacy interval fills a missing watering
 * default or creates the whole-year feeding window. Invalid windows are
 * dropped, and an explicitly empty feeding schedule stays untracked. The
 * legacy fields are retained so current due calculations and older backups
 * keep working until later issues switch consumers to the resolver.
 */
export function normalizeCareScheduleFields(
  source: CareScheduleSource,
  now: string,
): CareScheduleFields {
  const storedWatering = isCareSchedule(source.wateringSchedule)
    ? source.wateringSchedule
    : undefined
  const legacyWatering = isWholeDayInterval(source.waterEveryDays, MAX_WATERING_DAYS)
    ? source.waterEveryDays
    : undefined
  const storedWateringDefault = storedWatering?.defaultIntervalDays
  const defaultIntervalDays = isWholeDayInterval(storedWateringDefault, MAX_WATERING_DAYS)
    ? storedWateringDefault
    : legacyWatering ?? DEFAULT_WATERING_DAYS

  const storedFeeding = isCareSchedule(source.feedingSchedule)
    ? source.feedingSchedule
    : undefined
  const storedFeedingWindows = readWindows(storedFeeding?.windows, MAX_FEEDING_DAYS)
  const legacyFeeding = isWholeDayInterval(source.fertilizeEveryDays, MAX_FEEDING_DAYS)
    ? source.fertilizeEveryDays
    : undefined
  const hasStoredFeeding = storedFeedingWindows !== undefined
  const feedingWindows = hasStoredFeeding
    ? storedFeedingWindows
    : legacyFeeding === undefined ? [] : [wholeYearWindow(legacyFeeding)]
  const feedingDisabled = hasStoredFeeding && feedingWindows.length === 0

  const storedFertilizedAt = isIsoTimestamp(source.lastFertilizedAt)
    ? source.lastFertilizedAt
    : undefined
  const lastFertilizedAt = feedingDisabled
    ? undefined
    : feedingWindows.length > 0 ? storedFertilizedAt ?? now : storedFertilizedAt

  return {
    waterEveryDays: legacyWatering ?? defaultIntervalDays,
    lastWateredAt: isIsoTimestamp(source.lastWateredAt) ? source.lastWateredAt : now,
    wateringSchedule: {
      defaultIntervalDays,
      windows: readWindows(storedWatering?.windows, MAX_WATERING_DAYS) ?? [],
    },
    fertilizeEveryDays: feedingDisabled
      ? undefined
      : legacyFeeding ?? feedingWindows[0]?.intervalDays,
    lastFertilizedAt,
    feedingSchedule: { windows: feedingWindows },
  }
}

/** Returns a full plant record with normalized schedule fields. */
export function normalizePlantSchedules(plant: Plant, now: string): Plant {
  return { ...plant, ...normalizeCareScheduleFields(plant, now) }
}

/** True when a stored record still needs the migration written back to Dexie. */
export function scheduleFieldsDiffer(stored: Plant, normalized: Plant): boolean {
  const compare = (value: unknown) => JSON.stringify(value ?? null)
  return compare(stored.wateringSchedule) !== compare(normalized.wateringSchedule)
    || compare(stored.feedingSchedule) !== compare(normalized.feedingSchedule)
    || stored.waterEveryDays !== normalized.waterEveryDays
    || stored.fertilizeEveryDays !== normalized.fertilizeEveryDays
    || stored.lastWateredAt !== normalized.lastWateredAt
    || stored.lastFertilizedAt !== normalized.lastFertilizedAt
}
