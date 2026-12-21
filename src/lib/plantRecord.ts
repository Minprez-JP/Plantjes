import type { Plant } from '../db'
import type { PlantFormValues } from '../types'
import { normalizeCareScheduleFields } from './careSchedule'
import { isWinterHardy } from './plants'

export interface BuildPlantRecordInput {
  values: PlantFormValues
  previous?: Plant
  now: string
  imageBlob?: Blob
  imageOptimized?: boolean
}

/** Builds the persisted record from form values plus preserved metadata. */
export function buildPlantRecord({
  values,
  previous,
  now,
  imageBlob,
  imageOptimized,
}: BuildPlantRecordInput): Plant {
  const imageUnchanged = imageBlob !== undefined && imageBlob === previous?.imageBlob
  const imageRemoved = imageBlob === undefined
  const imageReplaced = !imageUnchanged && !imageRemoved
  const previousFeedingWindows = previous?.feedingSchedule?.windows
  const hasFeedingWindows = Array.isArray(previousFeedingWindows) && previousFeedingWindows.length > 0
  const scheduleFields = normalizeCareScheduleFields({
    waterEveryDays: values.waterEveryDays,
    lastWateredAt: previous?.lastWateredAt ?? now,
    wateringSchedule: {
      // The form still owns the default interval; the schedule editor owns the
      // windows, so a form save keeps whatever windows are already stored.
      defaultIntervalDays: values.waterEveryDays,
      windows: previous?.wateringSchedule?.windows ?? [],
    },
    // Feeding windows and timestamps belong to the schedule editor. The plant
    // form only owns the fertilizer type, which stays valid without a schedule.
    fertilizeEveryDays: hasFeedingWindows ? undefined : previous?.fertilizeEveryDays,
    lastFertilizedAt: previous?.lastFertilizedAt,
    feedingSchedule: previous?.feedingSchedule,
  }, now)

  return {
    ...values,
    // Notes live in their own dialog, so the plant form no longer carries them.
    notes: previous?.notes ?? '',
    ...scheduleFields,
    imageBlob,
    imageOptimized: imageBlob ? imageOptimized : false,
    // Keep the old cloud key while a replacement uploads so other devices keep
    // showing a photo. A removed photo drops the reference immediately.
    photoKeys: imageRemoved ? undefined : previous?.photoKeys,
    imageCloudKey: imageRemoved ? undefined : previous?.imageCloudKey,
    imageCloudDirty: imageRemoved ? undefined : imageReplaced ? true : previous?.imageCloudDirty,
    photoUpload: imageUnchanged ? previous?.photoUpload : undefined,
    cloudSyncId: previous?.cloudSyncId,
    winterHardy: isWinterHardy(values.minTemperature),
    id: previous?.id,
    lastWateredAt: previous?.lastWateredAt ?? now,
    createdAt: previous?.createdAt ?? now,
  }
}
