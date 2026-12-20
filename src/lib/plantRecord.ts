import type { Plant, FertilizerType } from '../db'
import type { PlantFormValues } from '../types'
import { normalizeCareScheduleFields } from './careSchedule'
import { isWinterHardy } from './plants'

type FeedingSource = Pick<PlantFormValues, 'fertilizeEveryDays' | 'fertilizerType'>

/**
 * Applies the four save rules for feeding:
 * - a blank interval disables tracking and clears the type and timestamp;
 * - a new schedule starts from now;
 * - an active schedule keeps its existing timestamp;
 * - an active schedule with a missing timestamp is healed to now.
 */
export function resolveFeedingFields(
  values: FeedingSource,
  previous: Pick<Plant, 'fertilizeEveryDays' | 'lastFertilizedAt'> | undefined,
  now: string,
): {
  fertilizerType: FertilizerType | undefined
  fertilizeEveryDays: number | undefined
  lastFertilizedAt: string | undefined
} {
  if (values.fertilizeEveryDays === undefined) {
    return {
      fertilizerType: undefined,
      fertilizeEveryDays: undefined,
      lastFertilizedAt: undefined,
    }
  }

  const scheduleWasActive = previous?.fertilizeEveryDays !== undefined
  return {
    fertilizerType: values.fertilizerType,
    fertilizeEveryDays: values.fertilizeEveryDays,
    lastFertilizedAt: scheduleWasActive && previous?.lastFertilizedAt
      ? previous.lastFertilizedAt
      : now,
  }
}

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
  const feedingFields = resolveFeedingFields(values, previous, now)
  const previousFeedingWindows = previous?.feedingSchedule
    && Array.isArray(previous.feedingSchedule.windows)
    ? previous.feedingSchedule.windows
    : []
  const hasFeedingWindows = previousFeedingWindows.length > 0
  const scheduleFields = normalizeCareScheduleFields({
    waterEveryDays: values.waterEveryDays,
    lastWateredAt: previous?.lastWateredAt ?? now,
    wateringSchedule: {
      // The form still owns the default interval; the schedule editor owns the
      // windows, so a form save keeps whatever windows are already stored.
      defaultIntervalDays: values.waterEveryDays,
      windows: previous?.wateringSchedule?.windows ?? [],
    },
    fertilizeEveryDays: hasFeedingWindows ? undefined : values.fertilizeEveryDays,
    lastFertilizedAt: feedingFields.lastFertilizedAt,
    // The form keeps working with one interval when a plant has no custom
    // windows. Once windows exist, the schedule editor is their source of
    // truth and a form save must not replace them with a whole-year window.
    feedingSchedule: values.fertilizeEveryDays === undefined
      ? { windows: [] }
      : hasFeedingWindows ? { windows: previousFeedingWindows } : undefined,
  }, now)

  return {
    ...values,
    // Notes live in their own dialog, so the plant form no longer carries them.
    notes: previous?.notes ?? '',
    ...feedingFields,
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
