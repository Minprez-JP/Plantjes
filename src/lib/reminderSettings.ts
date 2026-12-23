import { registerPlugin } from '@capacitor/core'
import type { PlantRow } from '../types'
import { projectCareCalendar } from './careCalendar'
import { isNativeMobilePlatform } from './platform'

export type ReminderPermission = 'granted' | 'prompt' | 'denied'

export interface ReminderStatus {
  enabled: boolean
  permission: ReminderPermission
}

interface PlantjesReminderPlugin {
  getStatus(): Promise<ReminderStatus>
  requestPermission(): Promise<{ permission: ReminderPermission }>
  setEnabled(options: { enabled: boolean }): Promise<{ enabled: boolean }>
  schedule(options: { days: Record<string, number> }): Promise<{ scheduled: boolean }>
  cancel(): Promise<void>
  consumeReminderTap(): Promise<{ openCareWater: boolean }>
}

const PlantjesReminder = registerPlugin<PlantjesReminderPlugin>('PlantjesReminder')

export const REMINDER_OFF: ReminderStatus = { enabled: false, permission: 'prompt' }

export function reminderBlockedMessage(permission: ReminderPermission) {
  return permission === 'denied'
    ? 'Notifications are blocked for Plantjes. Allow them in Android Settings > Apps > Plantjes > Notifications to turn on daily reminders.'
    : 'Notifications were not allowed, so daily reminders stay off. Turn them on when you are ready.'
}

/**
 * Reads the device-local reminder preference and notification permission.
 * A revoked permission always leaves the feature off; the stored preference is
 * cleared so the reminder cannot silently resume after permission returns.
 */
export async function readReminderStatus(): Promise<ReminderStatus> {
  if (!isNativeMobilePlatform()) return REMINDER_OFF
  try {
    const status = await PlantjesReminder.getStatus()
    const permission: ReminderPermission = status.permission ?? 'prompt'
    if (status.enabled && permission !== 'granted') {
      void PlantjesReminder.setEnabled({ enabled: false }).catch(() => undefined)
      return { enabled: false, permission }
    }
    return { enabled: status.enabled === true && permission === 'granted', permission }
  } catch {
    return REMINDER_OFF
  }
}

/** Must only run after an explicit user action such as turning the switch on. */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!isNativeMobilePlatform()) return 'prompt'
  try {
    const { permission } = await PlantjesReminder.requestPermission()
    return permission
  } catch {
    return 'denied'
  }
}

export async function setDailyReminderEnabled(enabled: boolean) {
  if (!isNativeMobilePlatform()) return false
  try {
    const result = await PlantjesReminder.setEnabled({ enabled })
    return result.enabled === true
  } catch {
    return false
  }
}

/** Number of local days, including today, sent to the native alarm chain. */
export const REMINDER_HORIZON_DAYS = 30

/**
 * Maps each upcoming local calendar day with at least one due or overdue
 * watering task to its watering count. Uses `projectCareCalendar` so overdue
 * plants count today and future tasks land on the same day as the Care tab's
 * Water list and the Calendar tab.
 */
export function wateringReminderSchedule(rows: readonly PlantRow[], now = Date.now()) {
  const today = new Date(now)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + REMINDER_HORIZON_DAYS - 1)
  const { days } = projectCareCalendar(rows, { start, end }, now)
  const schedule: Record<string, number> = {}
  for (const [day, totals] of days) {
    if (totals.wateringCount > 0) schedule[day] = totals.wateringCount
  }
  return schedule
}

/**
 * Recalculates the device-local watering reminder schedule for the native
 * alarm chain. Runs on app open, plant changes, watering actions and settings
 * changes; failures are swallowed so journal use never depends on reminders.
 */
export async function syncReminderSchedule(rows: readonly PlantRow[], now = Date.now()) {
  if (!isNativeMobilePlatform()) return
  try {
    const status = await PlantjesReminder.getStatus()
    const permission: ReminderPermission = status.permission ?? 'prompt'
    if (!status.enabled || permission !== 'granted') {
      await PlantjesReminder.cancel()
      return
    }
    await PlantjesReminder.schedule({ days: wateringReminderSchedule(rows, now) })
  } catch {
    // Reminders are optional; never block journal actions on a native failure.
  }
}

/**
 * Reads and clears the native reminder tap destination. Called once the web
 * shell is ready and again on `plantjes:reminder-open`, so the flag is consumed
 * on cold start and on a backgrounded tap without depending on WebView timing.
 */
export async function takeReminderOpenRequest(): Promise<boolean> {
  if (!isNativeMobilePlatform()) return false
  try {
    const result = await PlantjesReminder.consumeReminderTap()
    return result.openCareWater === true
  } catch {
    return false
  }
}
