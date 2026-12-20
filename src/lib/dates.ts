import type { Plant } from '../db'
import { resolveFeedingInterval, resolveWateringInterval } from './careSchedule'

const DAY_MS = 24 * 60 * 60 * 1000

type FeedingDueSource = Pick<
  Plant,
  'fertilizeEveryDays' | 'lastFertilizedAt' | 'feedingSchedule'
>

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})

const overviewDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
})

export function formatToday(date = new Date()) {
  return dateFormatter.format(date)
}

/** Positive values mean the next action is still ahead; zero or less means due. */
function daysUntil(lastDoneAt: string | undefined, intervalDays: number, now: number) {
  const last = lastDoneAt === undefined ? Number.NaN : Date.parse(lastDoneAt)
  if (Number.isNaN(last)) return intervalDays
  const daysSince = Math.floor((now - last) / DAY_MS)
  return intervalDays - daysSince
}

function nextDoneAt(lastDoneAt: string | undefined, intervalDays: number, now: number) {
  const last = lastDoneAt === undefined ? Number.NaN : Date.parse(lastDoneAt)
  if (Number.isNaN(last)) return new Date(now)
  return new Date(last + intervalDays * DAY_MS)
}

/**
 * Positive values mean the next watering is still ahead; zero or less means
 * due. The interval comes from the schedule covering `now`, not from a second
 * calculation in any consumer.
 */
export function daysUntilWatered(plant: Plant, now = Date.now()) {
  const { intervalDays } = resolveWateringInterval(plant, new Date(now))
  return daysUntil(plant.lastWateredAt, intervalDays, now)
}

/**
 * `null` means feeding is not tracked at `now`. A tracked plant with no
 * timestamp is treated as due now, so imported or hand-edited records cannot
 * stay scheduled but never due.
 */
export function daysUntilFertilized(plant: FeedingDueSource, now = Date.now()): number | null {
  const resolved = resolveFeedingInterval(plant, new Date(now))
  if (!resolved) return null
  if (plant.lastFertilizedAt === undefined) return 0
  return daysUntil(plant.lastFertilizedAt, resolved.intervalDays, now)
}

/** The next watering date; a missing timestamp is treated as due now. */
export function nextWateredAt(plant: Plant, now = Date.now()) {
  const { intervalDays } = resolveWateringInterval(plant, new Date(now))
  return nextDoneAt(plant.lastWateredAt, intervalDays, now)
}

/** The next feed date, or `null` when feeding is not tracked. */
export function nextFertilizedAt(plant: FeedingDueSource, now = Date.now()): Date | null {
  const resolved = resolveFeedingInterval(plant, new Date(now))
  if (!resolved) return null
  if (plant.lastFertilizedAt === undefined) return new Date(now)
  return nextDoneAt(plant.lastFertilizedAt, resolved.intervalDays, now)
}

export function formatDue(days: number) {
  if (days <= 0) return 'Water today'
  if (days === 1) return 'Water tomorrow'
  return `In ${days} days`
}

export function formatLastWatered(date: string, now = Date.now()) {
  const days = Math.floor((now - new Date(date).getTime()) / DAY_MS)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

export function formatOverviewDate(date: Date) {
  return overviewDateFormatter.format(date)
}
