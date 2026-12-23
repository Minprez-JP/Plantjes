import { registerPlugin } from '@capacitor/core'
import type { PlantRow } from '../types'
import { nextCareDayKey } from './careCalendar'
import { isNativeMobilePlatform } from './platform'

export type DeviceCareType = 'watering' | 'feeding'

interface DeviceCareEvent {
  title: string
  description: string
  /** UTC midnight of the resolved local due day. */
  startUtcMillis: number
  /** Exclusive UTC midnight of the following day (all-day event). */
  endUtcMillis: number
}

interface PlantjesCalendarPlugin {
  addCareEvent(options: DeviceCareEvent): Promise<{ opened: boolean }>
}

const PlantjesCalendar = registerPlugin<PlantjesCalendarPlugin>('PlantjesCalendar')

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Builds an all-day calendar draft for the next due watering or feeding.
 * The due day comes from the shared care calendar projection so seasonal
 * windows and overdue plants match the Care tab exactly. Android all-day
 * events use UTC midnight start and exclusive next-day end.
 */
export function deviceCareEvent(
  row: PlantRow,
  type: DeviceCareType,
  now = row.now ?? Date.now(),
): DeviceCareEvent | null {
  const day = nextCareDayKey(row, type, now)
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const [year, month, date] = day.split('-').map(Number)
  const startUtcMillis = Date.UTC(year, month - 1, date)
  if (Number.isNaN(startUtcMillis)) return null
  const verb = type === 'watering' ? 'Water' : 'Feed'
  return {
    title: `${verb} ${row.plant.name}`,
    description: `Plantjes care event for ${row.plant.name}.`,
    startUtcMillis,
    endUtcMillis: startUtcMillis + DAY_MS,
  }
}

/**
 * Opens a new event draft in the device's calendar app. Repeated taps open a
 * fresh draft; Plantjes never reads, updates or deletes calendar events.
 * Returns `unavailable` on the web, without a due day, or when no calendar app
 * accepts the intent, so the care workflow can continue with a notice.
 */
export async function openDeviceCareEvent(
  row: PlantRow,
  type: DeviceCareType,
  now = row.now ?? Date.now(),
): Promise<'opened' | 'unavailable'> {
  if (!isNativeMobilePlatform()) return 'unavailable'
  const event = deviceCareEvent(row, type, now)
  if (!event) return 'unavailable'
  try {
    const { opened } = await PlantjesCalendar.addCareEvent(event)
    return opened === true ? 'opened' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}
