import type { CareSchedule, CareScheduleWindow, Plant } from '../db'
import type { CareType } from '../types'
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

/** Shared by the editor preview so it never labels an impossible date as valid. */
export function isValidMonthDay(value: string) {
  return isMonthDay(value)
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
 * Validates an untrusted schedule field from a backup or cloud payload.
 * Invalid windows are dropped and the list is capped by `readWindows`. A
 * non-object value or a non-array window list is rejected so callers keep the
 * other plant fields. Overlapping windows stay intact because the resolver
 * fails closed rather than choosing an arbitrary override.
 */
export function readCareScheduleField(value: unknown, type: CareType): CareSchedule | undefined {
  if (!isCareSchedule(value)) return undefined

  const maxDays = type === 'watering' ? MAX_WATERING_DAYS : MAX_FEEDING_DAYS
  const windows = readWindows(value.windows, maxDays)
  if (windows === undefined) return undefined

  if (type === 'feeding') return { windows }

  const defaultIntervalDays = isWholeDayInterval(value.defaultIntervalDays, MAX_WATERING_DAYS)
    ? value.defaultIntervalDays
    : undefined
  return defaultIntervalDays === undefined ? { windows } : { defaultIntervalDays, windows }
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

function dateAtMonthDay(year: number, value: string, template: Date) {
  const [month, day] = value.split('-').map(Number)
  return new Date(
    year,
    month - 1,
    day,
    template.getHours(),
    template.getMinutes(),
    template.getSeconds(),
    template.getMilliseconds(),
  )
}

function leapYearDayKey(value: string) {
  const [month, day] = value.split('-').map(Number)
  return Math.floor((Date.UTC(2000, month - 1, day) - Date.UTC(2000, 0, 1)) / MS_PER_DAY)
}

const DAYS_IN_LEAP_YEAR = 366

/**
 * Expands a window into leap-year day-of-year keys so annual overlap is exact
 * even when one of the windows wraps over New Year.
 */
function windowDayKeys(window: CareScheduleWindow) {
  const keys = new Set<number>()
  const start = leapYearDayKey(window.startDate)
  const end = leapYearDayKey(window.endDate)

  if (window.startDate === window.endDate) {
    for (let day = 0; day < DAYS_IN_LEAP_YEAR; day += 1) keys.add(day)
    return keys
  }

  if (start <= end) {
    for (let day = start; day <= end; day += 1) keys.add(day)
    return keys
  }

  for (let day = start; day < DAYS_IN_LEAP_YEAR; day += 1) keys.add(day)
  for (let day = 0; day <= end; day += 1) keys.add(day)
  return keys
}

/** Index of the first window that overlaps an earlier one, or `-1`. */
export function findOverlappingWindowIndex(windows: readonly CareScheduleWindow[]) {
  for (let first = 0; first < windows.length; first += 1) {
    const firstKeys = windowDayKeys(windows[first])
    for (let second = first + 1; second < windows.length; second += 1) {
      for (const key of windowDayKeys(windows[second])) {
        if (firstKeys.has(key)) return second
      }
    }
  }
  return -1
}

/** Overlapping stored windows are treated as malformed and ignored by callers. */
function hasOverlappingWindows(windows: readonly CareScheduleWindow[]) {
  return findOverlappingWindowIndex(windows) !== -1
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
 * Earliest date at or after `date` that is covered by a valid feeding schedule.
 * Returns `null` when the schedule has no windows or is malformed. This lets
 * due-date projection skip the closed season instead of inventing a date
 * outside every feeding window.
 */
export function nextFeedingWindowDate(schedule: unknown, date: Date): Date | null {
  if (Number.isNaN(date.getTime()) || !isCareSchedule(schedule)) return null

  const windows = readWindows(schedule.windows, MAX_FEEDING_DAYS) ?? []
  if (!windows.length || hasOverlappingWindows(windows)) return null
  if (windows.some((window) => windowCoversDay(window, date))) return date

  const year = date.getFullYear()
  let next: Date | null = null
  for (const window of windows) {
    for (const offset of [0, 1]) {
      const start = dateAtMonthDay(year + offset, window.startDate, date)
      if (start.getTime() < date.getTime()) continue
      if (next === null || start.getTime() < next.getTime()) next = start
    }
  }
  return next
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

export type ParsedCareSchedule =
  | { ok: true; schedule: CareSchedule }
  | { ok: false; error: string; field: string }

type ParsedNumber =
  | { ok: true; value: number }
  | { ok: false; error: string }

type ParsedMonth =
  | { ok: true; value: string }
  | { ok: false; error: string; field: string }

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export const MONTH_OPTIONS = MONTH_LABELS.map((label, index) => ({
  value: String(index + 1).padStart(2, '0'),
  label,
  shortLabel: label.slice(0, 3),
}))

export function formatMonthName(month: string) {
  if (!/^(0[1-9]|1[0-2])$/.test(month)) return month
  return MONTH_LABELS[Number(month) - 1]
}

/** Trigger label for the month-only picker, such as `May – September`. */
export function formatMonthRangeLabel(startMonth: string, endMonth: string) {
  if (!/^(0[1-9]|1[0-2])$/.test(startMonth) || !/^(0[1-9]|1[0-2])$/.test(endMonth)) {
    return 'Choose months'
  }
  return `${formatMonthName(startMonth)} – ${formatMonthName(endMonth)}`
}

/** The first day of the start month through the last day of the end month. */
export function monthRangeDates(startMonth: string, endMonth: string) {
  if (!/^(0[1-9]|1[0-2])$/.test(startMonth) || !/^(0[1-9]|1[0-2])$/.test(endMonth)) return null
  const lastDay = new Date(Date.UTC(2000, Number(endMonth), 0)).getUTCDate()
  return {
    startDate: `${startMonth}-01`,
    endDate: `${endMonth}-${String(lastDay).padStart(2, '0')}`,
  }
}

function parseWholeNumber(
  value: FormDataEntryValue | null,
  min: number,
  max: number,
  label: string,
): ParsedNumber {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!/^\d+$/.test(raw)) {
    return { ok: false, error: `${label} must be a whole number.` }
  }
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return { ok: false, error: `${label} must be from ${min} to ${max}.` }
  }
  return { ok: true, value: parsed }
}

function readMonth(
  data: FormData,
  prefix: 'start' | 'end',
  index: number,
  label: 'Start month' | 'End month',
): ParsedMonth {
  const field = `${prefix}Month-${index}`
  const raw = data.get(field)
  if (typeof raw !== 'string' || raw.trim() === '') {
    return {
      ok: false,
      error: label === 'Start month' ? 'Choose a start month.' : 'Choose an end month.',
      field,
    }
  }
  const month = parseWholeNumber(raw, 1, 12, label)
  if (!month.ok) return { ok: false, error: month.error, field }
  return { ok: true, value: String(month.value).padStart(2, '0') }
}

/**
 * Validates an editor submission at the form boundary. Errors name the exact
 * control so the dialog can focus and mark it. Empty feeding windows are a
 * valid way to stop tracking feeding.
 */
export function parseScheduleForm(type: CareType, data: FormData): ParsedCareSchedule {
  const count = parseWholeNumber(
    data.get('windowCount'),
    0,
    MAX_CARE_SCHEDULE_WINDOWS,
    'Window count',
  )
  if (!count.ok) return { ok: false, error: count.error ?? '', field: 'windowCount' }

  let defaultIntervalDays: number | undefined
  if (type === 'watering') {
    const parsed = parseWholeNumber(
      data.get('defaultIntervalDays'),
      1,
      MAX_WATERING_DAYS,
      'Default watering interval',
    )
    if (!parsed.ok) {
      return { ok: false, error: parsed.error ?? '', field: 'defaultIntervalDays' }
    }
    defaultIntervalDays = parsed.value
  }

  const maxDays = type === 'watering' ? MAX_WATERING_DAYS : MAX_FEEDING_DAYS
  const windows: CareScheduleWindow[] = []
  for (let index = 0; index < (count.value ?? 0); index += 1) {
    const startMonth = readMonth(data, 'start', index, 'Start month')
    if (!startMonth.ok) {
      return { ok: false, error: startMonth.error, field: startMonth.field }
    }
    const endMonth = readMonth(data, 'end', index, 'End month')
    if (!endMonth.ok) {
      return { ok: false, error: endMonth.error, field: endMonth.field }
    }
    const interval = parseWholeNumber(
      data.get(`intervalDays-${index}`),
      1,
      maxDays,
      'Window interval',
    )
    if (!interval.ok) {
      return { ok: false, error: interval.error, field: `intervalDays-${index}` }
    }
    const dates = monthRangeDates(startMonth.value, endMonth.value)
    if (!dates) {
      return { ok: false, error: 'Choose valid start and end months.', field: `startMonth-${index}` }
    }

    windows.push({
      startDate: dates.startDate,
      endDate: dates.endDate,
      intervalDays: interval.value,
    })
  }

  const overlap = findOverlappingWindowIndex(windows)
  if (overlap !== -1) {
    return {
      ok: false,
      error: 'Windows cannot overlap. Change the dates before saving.',
      field: `startMonth-${overlap}`,
    }
  }

  return {
    ok: true,
    schedule: defaultIntervalDays === undefined
      ? { windows }
      : { defaultIntervalDays, windows },
  }
}

/** Formats an `MM-DD` window date without a year, accepting 29 February. */
export function formatMonthDay(value: string) {
  if (!isMonthDay(value)) return value
  const [month, day] = value.split('-').map(Number)
  return `${day} ${formatMonthName(String(month).padStart(2, '0'))}`
}

/** Example: `Water every 28 days from 1 September to 31 March`. */
export function formatCareWindow(window: CareScheduleWindow, type: CareType) {
  const verb = type === 'watering' ? 'Water' : 'Feed'
  const day = window.intervalDays === 1 ? 'day' : 'days'
  const wholeYear = window.startDate === window.endDate
    || (window.startDate === WHOLE_YEAR_START && window.endDate === WHOLE_YEAR_END)
  const period = wholeYear
    ? 'all year'
    : `from ${formatMonthDay(window.startDate)} to ${formatMonthDay(window.endDate)}`
  return `${verb} every ${window.intervalDays} ${day} ${period}`
}

/** Short card-facing label: just the interval resolved at the evaluated date. */
export function formatResolvedInterval(resolved: ResolvedCareInterval | null) {
  if (!resolved) return 'Not scheduled'
  return `Every ${resolved.intervalDays} ${resolved.intervalDays === 1 ? 'day' : 'days'}`
}

/** Longer detail used outside the card, including the active window. */
export function formatResolvedCareDetail(resolved: ResolvedCareInterval | null) {
  const interval = formatResolvedInterval(resolved)
  if (!resolved || !resolved.window) return interval
  const window = resolved.window
  const wholeYear = window.startDate === window.endDate
    || (window.startDate === WHOLE_YEAR_START && window.endDate === WHOLE_YEAR_END)
  if (wholeYear) return interval
  return `${interval} · ${formatMonthDay(window.startDate)} to ${formatMonthDay(window.endDate)}`
}

/**
 * Applies an editor result to the persisted plant. Legacy interval fields are
 * mirrored so the existing due helpers stay consistent until #142 switches
 * every consumer to the resolver; feeding windows remain the source of truth.
 */
export function applyCareSchedule(
  plant: Plant,
  type: CareType,
  schedule: CareSchedule,
  now: string,
): Partial<Plant> {
  if (type === 'watering') {
    const normalized = normalizeCareScheduleFields({
      waterEveryDays: schedule.defaultIntervalDays ?? plant.waterEveryDays,
      lastWateredAt: plant.lastWateredAt,
      wateringSchedule: schedule,
      fertilizeEveryDays: plant.fertilizeEveryDays,
      lastFertilizedAt: plant.lastFertilizedAt,
      feedingSchedule: plant.feedingSchedule,
    }, now)
    return {
      waterEveryDays: normalized.waterEveryDays,
      wateringSchedule: normalized.wateringSchedule,
    }
  }

  const hasWindows = schedule.windows.length > 0
  const active = resolveFeedingInterval({
    fertilizeEveryDays: undefined,
    feedingSchedule: schedule,
  }, new Date(now))
  const legacyIntervalDays = hasWindows
    ? active?.intervalDays ?? schedule.windows[0]?.intervalDays
    : undefined
  const normalized = normalizeCareScheduleFields({
    ...plant,
    fertilizeEveryDays: legacyIntervalDays,
    lastFertilizedAt: hasWindows ? plant.lastFertilizedAt : undefined,
    feedingSchedule: schedule,
  }, now)
  return {
    fertilizeEveryDays: normalized.fertilizeEveryDays,
    lastFertilizedAt: normalized.lastFertilizedAt,
    feedingSchedule: normalized.feedingSchedule,
    fertilizerType: hasWindows ? plant.fertilizerType : undefined,
  }
}
