import { registerPlugin } from '@capacitor/core'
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
