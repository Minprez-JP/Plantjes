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

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** The resolved interval plus the window that supplied it, if any. */
export interface ResolvedCareInterval {
  intervalDays: number
  window: CareScheduleWindow | null
}

function monthDayNumber(value: string) {
  const [month, day] = value.split('-').map(Number)
  return month * 100 + day
}

function monthDayParts(value: string) {
  const [month, day] = value.split('-').map(Number)
  return { month, day }
}

/**
 * Equal start and end dates mean the whole year. Otherwise the range is
 * inclusive and a smaller end date wraps over New Year.
 */
function windowCoversDay(window: CareScheduleWindow, date: Date) {
  const start = monthDayNumber(window.startDate)
  const end = monthDayNumber(window.endDate)
  const day = (date.getMonth() + 1) * 100 + date.getDate()
  if (start === end) return true
  return start <= end
    ? day >= start && day <= end
    : day >= start || day <= end
}

/** Expands a window into leap-year day keys so wraparound overlap is exact. */
function windowDayKeys(window: CareScheduleWindow) {
  const keys = new Set<number>()
  const start = monthDayParts(window.startDate)
  const end = monthDayParts(window.endDate)
  const leapYear = 2000
  const yearStart = Date.UTC(leapYear, 0, 1)
  const dayCount = 366

  if (window.startDate === window.endDate) {
    for (let index = 0; index < dayCount; index += 1) keys.add(yearStart + index * MS_PER_DAY)
    return keys
  }

  const startsAt = Date.UTC(leapYear, start.month - 1, start.day)
  const endsAt = Date.UTC(
    monthDayNumber(window.endDate) < monthDayNumber(window.startDate)
      ? leapYear + 1
      : leapYear,
    end.month - 1,
    end.day,
  )
  for (let time = startsAt; time <= endsAt; time += MS_PER_DAY) keys.add(time)
  return keys
}

/** Overlapping stored windows are treated as malformed and ignored by callers. */
function hasOverlappingWindows(windows: readonly CareScheduleWindow[]) {
  for (let first = 0; first < windows.length; first += 1) {
    const firstKeys = windowDayKeys(windows[first])
    for (let second = first + 1; second < windows.length; second += 1) {
      for (const key of windowDayKeys(windows[second])) {
        if (firstKeys.has(key)) return true
      }
    }
  }
  return false
}

/**
 * Finds the inclusive annual window covering `date`.
 *
 * A whole-year window uses equal start and end dates. Overlapping windows fail
 * closed: the resolver returns `null` so watering falls back to its default and
 * feeding stays untracked rather than silently choosing an arbitrary override.
 */
function resolveActiveWindow(
  schedule: unknown,
  date: Date,
  maxDays: number,
): ResolvedCareInterval | null {
  if (!isCareSchedule(schedule)) return null
  const windows = readWindows(schedule.windows, maxDays) ?? []
  if (hasOverlappingWindows(windows)) return null

  const active = windows.find((window) => windowCoversDay(window, date))
  return active ? { intervalDays: active.intervalDays, window: active } : null
}

/** Watering always resolves: an override wins, otherwise the default applies. */
export function resolveWateringInterval(
  plant: Pick<Plant, 'waterEveryDays' | 'wateringSchedule'>,
  date: Date,
): ResolvedCareInterval {
  const active = resolveActiveWindow(plant.wateringSchedule, date, MAX_WATERING_DAYS)
  if (active) return active

  const schedule = isCareSchedule(plant.wateringSchedule) ? plant.wateringSchedule : undefined
  const defaultIntervalDays = isWholeDayInterval(schedule?.defaultIntervalDays, MAX_WATERING_DAYS)
    ? schedule.defaultIntervalDays
    : isWholeDayInterval(plant.waterEveryDays, MAX_WATERING_DAYS)
      ? plant.waterEveryDays
      : DEFAULT_WATERING_DAYS
  return { intervalDays: defaultIntervalDays, window: null }
}

/**
 * Feeding resolves only inside a window. An explicitly empty schedule stays
 * untracked; a malformed schedule falls back to the legacy interval so old
 * records do not silently lose feeding.
 */
export function resolveFeedingInterval(
  plant: Pick<Plant, 'fertilizeEveryDays' | 'feedingSchedule'>,
  date: Date,
): ResolvedCareInterval | null {
  if (isCareSchedule(plant.feedingSchedule)) {
    const active = resolveActiveWindow(plant.feedingSchedule, date, MAX_FEEDING_DAYS)
    if (active) return active
    if (Array.isArray(plant.feedingSchedule.windows)) return null
  }

  const legacyIntervalDays = isWholeDayInterval(plant.fertilizeEveryDays, MAX_FEEDING_DAYS)
    ? plant.fertilizeEveryDays
    : undefined
  return legacyIntervalDays === undefined
    ? null
    : { intervalDays: legacyIntervalDays, window: null }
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
