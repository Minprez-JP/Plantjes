import type { Plant } from '../db'
import type { PlantRow } from '../types'
import {
  nextFeedingWindowDate,
  resolveFeedingInterval,
  resolveWateringInterval,
} from './careSchedule'
import { nextFertilizedAt, nextWateredAt } from './dates'
import { normalizeLocationName } from './locations'
import { toPlantRows } from './plants'

const DAY_MS = 24 * 60 * 60 * 1000
const LOCAL_DAY = /^\d{4}-\d{2}-\d{2}$/

export type CareSource = Plant | PlantRow

export interface CareDayTotals {
  wateringCount: number
  feedingCount: number
}

export interface CareCalendarProjection {
  /** Inclusive local day keys (`YYYY-MM-DD`) from `start` through `end`. */
  days: Map<string, CareDayTotals>
}

export interface CareLocationGroup {
  /** Display name from `plant.location || plant.environment`, normalized. */
  location: string
  normalizedName: string
  watering: PlantRow[]
  feeding: PlantRow[]
  wateringCount: number
  feedingCount: number
  /** Unique rows due on the day, sorted by plant name. */
  rows: PlantRow[]
}

export interface CareDayDetail {
  day: string
  wateringCount: number
  feedingCount: number
  locations: CareLocationGroup[]
}

interface CareAssignments {
  watering: Map<string, PlantRow[]>
  feeding: Map<string, PlantRow[]>
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

/**
 * Local calendar day key. Never use `toISOString().slice(0, 10)`: UTC shifts
 * the date for users outside UTC, and interval timestamps are elapsed 24-hour
 * periods that can cross a DST boundary and land on a different local day.
 */
export function toLocalDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function utcDayStart(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function dayKeyFromUtcDay(utcDay: number) {
  const date = new Date(utcDay)
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

function appendRow(map: Map<string, PlantRow[]>, day: string, row: PlantRow) {
  const existing = map.get(day)
  if (existing) existing.push(row)
  else map.set(day, [row])
}

function normalizeSource(entry: CareSource, now: number): PlantRow {
  return 'plant' in entry ? entry : toPlantRows([entry], now)[0]
}

/**
 * Watering intervals are elapsed 24-hour periods from `lastWateredAt`. The
 * resulting instant is attributed to its local calendar day. Overdue plants
 * are attributed to today instead of retroactively to past days, so they stay
 * visible in the weekly overview and today's totals. An invalid timestamp is
 * not due in the Care tab and is skipped rather than invented a due day.
 */
function resolveWateringDay(row: PlantRow, evaluatedAt: number, todayKey: string): string | null {
  if (Number.isNaN(Date.parse(row.plant.lastWateredAt ?? ''))) return null
  if (row.daysLeft <= 0) return todayKey
  const { intervalDays } = resolveWateringInterval(row.plant, new Date(evaluatedAt))
  if (!Number.isInteger(intervalDays) || intervalDays < 1) return null
  const next = nextWateredAt(row.plant, evaluatedAt)
  return Number.isNaN(next.getTime()) ? null : toLocalDayKey(next)
}

/**
 * Feeding only appears when a schedule covers the projection instant. When
 * the next interval lands outside every feeding window (#163), the task moves
 * to the start of the next window. Untracked plants and invalid timestamps
 * never produce a feeding task.
 */
function resolveFeedingDay(row: PlantRow, evaluatedAt: number, todayKey: string): string | null {
  if (row.fertilizerDaysLeft === null) return null
  if (row.fertilizerDaysLeft <= 0) return todayKey

  const evaluatedDate = new Date(evaluatedAt)
  if (!resolveFeedingInterval(row.plant, evaluatedDate)) {
    const nextWindow = nextFeedingWindowDate(row.plant.feedingSchedule, evaluatedDate)
    return nextWindow ? toLocalDayKey(nextWindow) : null
  }
  if (Number.isNaN(Date.parse(row.plant.lastFertilizedAt ?? ''))) return null

  const next = nextFertilizedAt(row.plant, evaluatedAt)
  return next && !Number.isNaN(next.getTime()) ? toLocalDayKey(next) : null
}

function buildAssignments(rows: readonly CareSource[], now: number): CareAssignments {
  const watering = new Map<string, PlantRow[]>()
  const feeding = new Map<string, PlantRow[]>()

  for (const entry of rows) {
    const row = normalizeSource(entry, now)
    const evaluatedAt = row.now ?? now
    if (!Number.isFinite(evaluatedAt)) continue
    const todayKey = toLocalDayKey(new Date(evaluatedAt))

    const wateringDay = resolveWateringDay(row, evaluatedAt, todayKey)
    if (wateringDay) appendRow(watering, wateringDay, row)

    const feedingDay = resolveFeedingDay(row, evaluatedAt, todayKey)
    if (feedingDay) appendRow(feeding, feedingDay, row)
  }

  return { watering, feeding }
}

function groupByLocation(waterRows: readonly PlantRow[], feedRows: readonly PlantRow[]) {
  const groups = new Map<string, CareLocationGroup>()

  const add = (row: PlantRow, type: 'watering' | 'feeding') => {
    const raw = row.plant.location?.trim() ? row.plant.location : row.plant.environment
    const { name, normalizedName } = normalizeLocationName(raw)
    const group = groups.get(normalizedName) ?? {
      location: name,
      normalizedName,
      watering: [],
      feeding: [],
      wateringCount: 0,
      feedingCount: 0,
      rows: [],
    }

    if (type === 'watering') {
      group.watering.push(row)
      group.wateringCount += 1
    } else {
      group.feeding.push(row)
      group.feedingCount += 1
    }
    if (!group.rows.some((existing) => (
      existing.plant === row.plant
      || existing.plant.id !== undefined && existing.plant.id === row.plant.id
    ))) {
      group.rows.push(row)
    }
    groups.set(normalizedName, group)
  }

  for (const row of waterRows) add(row, 'watering')
  for (const row of feedRows) add(row, 'feeding')

  return [...groups.values()]
    .map((group) => ({
      ...group,
      rows: group.rows.sort((a, b) => (
        a.plant.name.localeCompare(b.plant.name, 'en', { sensitivity: 'base', numeric: true })
        || a.plant.name.localeCompare(b.plant.name, 'en')
      )),
    }))
    .sort((a, b) => (
      a.location.localeCompare(b.location, 'en', { sensitivity: 'base', numeric: true })
      || a.location.localeCompare(b.location, 'en')
    ))
}

/**
 * Projects each plant's next watering and feeding task onto local calendar
 * days inside the inclusive `start`–`end` range. The range is enumerated by
 * local calendar date so month grids stay correct across DST transitions.
 */
export function projectCareCalendar(
  rows: readonly CareSource[],
  range: { start: Date; end: Date },
  now = Date.now(),
): CareCalendarProjection {
  const days = new Map<string, CareDayTotals>()
  const startDay = utcDayStart(range.start)
  const endDay = utcDayStart(range.end)
  if (Number.isNaN(startDay) || Number.isNaN(endDay) || endDay < startDay) return { days }

  for (let utcDay = startDay; utcDay <= endDay; utcDay += DAY_MS) {
    days.set(dayKeyFromUtcDay(utcDay), { wateringCount: 0, feedingCount: 0 })
  }

  const { watering, feeding } = buildAssignments(rows, now)
  for (const [day, waterRows] of watering) {
    const totals = days.get(day)
    if (totals) totals.wateringCount += waterRows.length
  }
  for (const [day, feedRows] of feeding) {
    const totals = days.get(day)
    if (totals) totals.feedingCount += feedRows.length
  }

  return { days }
}

/**
 * Resolved next local calendar day for one plant's watering or feeding, using
 * the same projection as the Care and Calendar tabs. Returns `null` when the
 * plant has no due day (for example feeding outside every window).
 */
export function nextCareDayKey(
  row: CareSource,
  type: 'watering' | 'feeding',
  now = Date.now(),
): string | null {
  const assignments = buildAssignments([row], now)
  const days = type === 'watering' ? assignments.watering : assignments.feeding
  return [...days.keys()][0] ?? null
}

/** Full click-through list for one local day, grouped by normalized location. */
export function selectCareDayDetail(
  rows: readonly CareSource[],
  day: string | Date,
  now = Date.now(),
): CareDayDetail {
  const key = typeof day === 'string' ? day : toLocalDayKey(day)
  if (!LOCAL_DAY.test(key)) {
    return { day: key, wateringCount: 0, feedingCount: 0, locations: [] }
  }

  const { watering, feeding } = buildAssignments(rows, now)
  const waterRows = watering.get(key) ?? []
  const feedRows = feeding.get(key) ?? []

  return {
    day: key,
    wateringCount: waterRows.length,
    feedingCount: feedRows.length,
    locations: groupByLocation(waterRows, feedRows),
  }
}
