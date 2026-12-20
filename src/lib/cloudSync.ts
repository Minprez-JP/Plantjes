import { plantDatabase, type CloudOutboxChange, type CloudSyncSnapshot, type Plant, type PlantLocation } from '../db'
import { downloadPlantjesBackup } from './backup'
import { normalizePlantSchedules, readCareScheduleField } from './careSchedule'
import {
  DEFAULT_WATERING_DAYS,
  MAX_FEEDING_DAYS,
  MAX_WATERING_DAYS,
} from './constants'
import { normalizeLocationName, sortLocations } from './locations'
import { apiRequest, type CloudSession } from './cloudAuth'
import { downloadPlantPhoto, isCloudPhotoConfigured, uploadPlantPhoto } from './cloudPhotos'

const SYNC_FIELDS = [
  'name', 'species', 'environment', 'location', 'light', 'waterEveryDays', 'lastWateredAt',
  'wateringSchedule', 'fertilizerType', 'fertilizeEveryDays', 'lastFertilizedAt',
  'feedingSchedule', 'minTemperature', 'maxTemperature',
  'winterHardy', 'draftSensitive', 'minHumidity', 'maxHumidity', 'notes', 'createdAt',
  'edibility', 'toxicity', 'origin', 'soilDrainage', 'soilComposition', 'soilPh',
  'pruningTime', 'expectedHeightCm', 'heightAfterPruningCm', 'pruningNotes', 'photoKeys',
] as const

interface RemoteChange {
  entityType?: unknown
  syncId?: unknown
  body?: unknown
  fieldRevisions?: unknown
  serverRevision?: unknown
  deletedAt?: unknown
}

interface SyncResult {
  syncedAt: number
  conflicts: number
  rejected: number
}

function uuid(): string {
  return globalThis.crypto.randomUUID()
}

function accountKey(session: CloudSession): string {
  return session.account.accountId ?? session.account.accountName
}

function snapshotKey(accountId: string): string {
  return `${accountId}:plants:v1`
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function pickFields(plant: Plant): Record<string, unknown> {
  const source = plant as unknown as Record<string, unknown>
  const fields: Record<string, unknown> = {}
  for (const field of SYNC_FIELDS) {
    if (source[field] !== undefined) fields[field] = source[field]
  }
  return fields
}

function maxRevision(revisions: Record<string, number>): number {
  return Object.values(revisions).reduce((max, value) => Math.max(max, value), 0)
}

function loadSnapshot(accountId: string): Promise<CloudSyncSnapshot | undefined> {
  return plantDatabase.syncState.get(snapshotKey(accountId))
}

function buildChange(
  accountId: string,
  syncId: string,
  op: 'upsert' | 'delete',
  fields: Record<string, unknown>,
  fieldRevisions: Record<string, number>,
): CloudOutboxChange {
  const changeId = uuid()
  return {
    changeId,
    accountId,
    createdAt: Date.now(),
    payload: {
      changeId,
      entityType: 'plant',
      syncId,
      op,
      fields,
      fieldRevisions,
      originDeviceId: accountId,
      clientTime: Date.now(),
    },
  }
}

async function ensureOutbox(accountId: string): Promise<CloudOutboxChange[]> {
  const existing = await plantDatabase.outbox.where('accountId').equals(accountId).toArray()
  if (existing.length) return existing

  const snapshot = await loadSnapshot(accountId)
  const plants = await plantDatabase.plants.toArray()
  const currentSyncIds = new Set<string>()
  const assignments: Array<{ id: number, cloudSyncId: string }> = []
  const changes: CloudOutboxChange[] = []

  for (const plant of plants) {
    if (plant.id === undefined) continue
    const syncId = plant.cloudSyncId ?? uuid()
    currentSyncIds.add(syncId)
    if (!plant.cloudSyncId) assignments.push({ id: plant.id, cloudSyncId: syncId })

    const fields = pickFields(plant)
    const previous = snapshot?.items[syncId]
    const changedFields: Record<string, unknown> = {}
    const changedRevisions: Record<string, number> = {}

    for (const field of SYNC_FIELDS) {
      // An absent photoKeys means "no photos", which must update the server
      // after the last photo is removed. Other absent optional fields stay
      // absent so clearing them remains a local-only change.
      const removedPhotoKeys = previous?.fields.photoKeys !== undefined
      const value = field === 'photoKeys'
        ? (Array.isArray(fields[field]) ? (fields[field] as string[]) : (removedPhotoKeys ? [] : undefined))
        : fields[field]
      if (value === undefined) continue
      const currentRevision = previous?.revisions[field] ?? 0
      if (!previous || !sameValue(previous.fields[field], value)) {
        changedFields[field] = value
        changedRevisions[field] = currentRevision + 1
      }
    }

    if (Object.keys(changedRevisions).length) {
      changes.push(buildChange(accountId, syncId, 'upsert', changedFields, changedRevisions))
    }
  }

  for (const [syncId, item] of Object.entries(snapshot?.items ?? {})) {
    if (currentSyncIds.has(syncId) || item.deletedAt !== null) continue
    const revision = (item.revisions.deletedAt ?? maxRevision(item.revisions)) + 1
    changes.push(buildChange(accountId, syncId, 'delete', {}, { deletedAt: revision }))
  }

  const batch = changes.slice(0, 500)
  for (const change of batch) {
    await plantDatabase.outbox.add(change)
  }

  for (const assignment of assignments) {
    await plantDatabase.plants.update(assignment.id, { cloudSyncId: assignment.cloudSyncId })
  }
  if (!snapshot) {
    await plantDatabase.syncState.put({
      key: snapshotKey(accountId),
      accountId,
      cursor: '',
      updatedAt: Date.now(),
      items: {},
    })
  }

  return plantDatabase.outbox.where('accountId').equals(accountId).toArray()
}

function readPhotoKeys(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.filter((key): key is string => typeof key === 'string' && key.length > 0)
}

function isAllowedInterval(value: unknown, maxDays: number): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value >= 1
    && value <= maxDays
}

/** Validates a remote field without discarding the rest of the plant change. */
function readRemoteSyncField(field: string, value: unknown): unknown {
  if (field === 'wateringSchedule') return readCareScheduleField(value, 'watering')
  if (field === 'feedingSchedule') return readCareScheduleField(value, 'feeding')
  if (field === 'waterEveryDays') {
    return isAllowedInterval(value, MAX_WATERING_DAYS) ? value : undefined
  }
  if (field === 'fertilizeEveryDays') {
    if (value === undefined || value === null) return undefined
    return isAllowedInterval(value, MAX_FEEDING_DAYS) ? value : undefined
  }
  return value
}

function defaultPlant(remote: Record<string, unknown>): Plant {
  const text = (key: string, fallback = '') => typeof remote[key] === 'string' ? remote[key] as string : fallback
  const now = new Date().toISOString()
  const waterEveryDays = isAllowedInterval(remote.waterEveryDays, MAX_WATERING_DAYS)
    ? remote.waterEveryDays
    : DEFAULT_WATERING_DAYS
  const fertilizeEveryDays = isAllowedInterval(remote.fertilizeEveryDays, MAX_FEEDING_DAYS)
    ? remote.fertilizeEveryDays
    : undefined

  return normalizePlantSchedules({
    photoKeys: readPhotoKeys(remote.photoKeys),
    name: text('name', 'Imported plant'),
    species: text('species'),
    environment: text('environment', 'Indoor') as Plant['environment'],
    location: text('location'),
    light: text('light'),
    waterEveryDays,
    lastWateredAt: text('lastWateredAt', now),
    wateringSchedule: readCareScheduleField(remote.wateringSchedule, 'watering'),
    fertilizeEveryDays,
    lastFertilizedAt: fertilizeEveryDays === undefined ? undefined : text('lastFertilizedAt', now),
    feedingSchedule: readCareScheduleField(remote.feedingSchedule, 'feeding'),
    winterHardy: remote.winterHardy === true,
    draftSensitive: remote.draftSensitive === true,
    notes: text('notes'),
    createdAt: text('createdAt', now),
    edibility: text('edibility'),
    toxicity: text('toxicity'),
    origin: text('origin'),
  }, now)
}

async function pullRemote(session: CloudSession, snapshot: CloudSyncSnapshot): Promise<void> {
  const plants = await plantDatabase.plants.toArray()
  const bySyncId = new Map(plants.filter((plant) => plant.cloudSyncId).map((plant) => [plant.cloudSyncId as string, plant]))
  let cursor = snapshot.cursor
  const items = { ...snapshot.items }

  for (let page = 0; page < 10; page += 1) {
    const result = await apiRequest<{
      changes: RemoteChange[]
      nextCursor: string
      hasMore: boolean
    }>('/v1/sync', { method: 'GET', token: session.tokens.idToken, query: { cursor, limit: 500 } })

    for (const change of result.changes) {
      if (change.entityType !== 'plant' || typeof change.syncId !== 'string') continue
      const syncId = change.syncId
      const current = items[syncId] ?? { fields: {}, revisions: {}, deletedAt: null }
      const body = asObject(change.body)
      const revisions = asObject(change.fieldRevisions)

      if (change.deletedAt) {
        const local = bySyncId.get(syncId)
        if (local?.id !== undefined) await plantDatabase.plants.delete(local.id)
        items[syncId] = { ...current, deletedAt: Date.now() }
        continue
      }

      let local = bySyncId.get(syncId)
      if (!local) {
        const id = await plantDatabase.plants.add({ ...defaultPlant(body), cloudSyncId: syncId })
        local = { ...defaultPlant(body), cloudSyncId: syncId, id }
        bySyncId.set(syncId, local)
      }

      const update: Partial<Plant> = {}
      for (const [field, value] of Object.entries(body)) {
        const remoteRevision = revisions[field]
        const localRevision = current.revisions[field] ?? 0
        if (typeof remoteRevision !== 'number' || remoteRevision < localRevision) continue
        if (remoteRevision === localRevision && sameValue(current.fields[field], value)) continue
        if (!(SYNC_FIELDS as readonly string[]).includes(field)) continue
        const safeValue = readRemoteSyncField(field, value)
        if (safeValue === undefined) continue
        Object.assign(update, { [field]: safeValue })
        current.fields[field] = safeValue
        current.revisions[field] = remoteRevision
      }
      if (Object.keys(update).length && local.id !== undefined) {
        const photoRemoved = Array.isArray(update.photoKeys) && update.photoKeys.length === 0
        if (photoRemoved) {
          await plantDatabase.plants.update(local.id, (stored) => {
            // A local replacement that has not uploaded yet wins over a remote
            // removal; its own sync will publish the new key.
            if (stored.imageCloudDirty) return
            Object.assign(stored, update)
            delete stored.imageBlob
            delete stored.imageOptimized
            delete stored.imageCloudKey
            delete stored.photoUpload
          })
        } else {
          await plantDatabase.plants.update(local.id, update)
        }
      }
      current.deletedAt = null
      items[syncId] = current
    }

    cursor = result.nextCursor
    if (!result.hasMore) break
  }

  await plantDatabase.syncState.put({ ...snapshot, cursor, updatedAt: Date.now(), items })
}

async function saveAcceptedChanges(accountId: string, changes: CloudOutboxChange[]): Promise<void> {
  const snapshot = await loadSnapshot(accountId)
  if (!snapshot) return
  const items = { ...snapshot.items }

  for (const change of changes) {
    const payload = change.payload
    const syncId = typeof payload.syncId === 'string' ? payload.syncId : null
    if (!syncId) continue
    const current = items[syncId] ?? { fields: {}, revisions: {}, deletedAt: null }
    if (payload.op === 'delete') {
      const revisions = asObject(payload.fieldRevisions)
      items[syncId] = {
        ...current,
        deletedAt: Date.now(),
        revisions: {
          ...current.revisions,
          deletedAt: typeof revisions.deletedAt === 'number' ? revisions.deletedAt : maxRevision(current.revisions) + 1,
        },
      }
      continue
    }

    const fields = asObject(payload.fields)
    const revisions = asObject(payload.fieldRevisions)
    const nextFields = { ...current.fields }
    const nextRevisions = { ...current.revisions }
    for (const [field, value] of Object.entries(fields)) {
      nextFields[field] = value
      if (typeof revisions[field] === 'number') nextRevisions[field] = revisions[field] as number
    }
    items[syncId] = { fields: nextFields, revisions: nextRevisions, deletedAt: null }
  }

  await plantDatabase.syncState.put({ ...snapshot, items, updatedAt: Date.now() })
}

interface PushResult {
  conflicts: number
  rejected: number
  stopped: boolean
}

async function pushQueued(session: CloudSession, accountId: string): Promise<PushResult> {
  let queued = await ensureOutbox(accountId)
  let rejected = 0
  let conflicts = 0

  while (queued.length) {
    // Keep requests comfortably below the API's 1 MB body limit, including
    // large-but-valid journal notes.
    const batch = queued.slice(0, 100)
    const response = await apiRequest<{
      accepted?: unknown[]
      rejected?: unknown[]
      conflicts?: unknown[]
    }>('/v1/sync/changes', {
      method: 'POST',
      token: session.tokens.idToken,
      body: { changes: batch.map((item) => ({ ...item.payload, changeId: item.changeId })) },
    })

    const batchRejected = response.rejected ?? []
    rejected += batchRejected.length
    conflicts += response.conflicts?.length ?? 0
    const acceptedIds = new Set(response.accepted?.flatMap((entry) => {
      const changeId = asObject(entry).changeId
      return typeof changeId === 'string' ? [changeId] : []
    }) ?? [])
    const rejectedIds = new Set(batchRejected.flatMap((entry) => {
      const changeId = asObject(entry).changeId
      return typeof changeId === 'string' ? [changeId] : []
    }))
    const completedIds = new Set([...acceptedIds, ...rejectedIds])
    const completedRows = batch.filter((item) => completedIds.has(item.changeId))
    if (completedRows.length !== batch.length) {
      throw new Error('The cloud service did not acknowledge every submitted change. The outbox was retained for retry.')
    }

    await plantDatabase.outbox.bulkDelete(completedRows.flatMap((item) => item.id === undefined ? [] : [item.id]))
    await saveAcceptedChanges(accountId, batch.filter((item) => acceptedIds.has(item.changeId)))

    // Do not pull while a rejected local change remains unresolved; remote data
    // could otherwise overwrite a local edit that the server did not accept.
    if (batchRejected.length) return { conflicts, rejected, stopped: true }

    queued = await plantDatabase.outbox.where('accountId').equals(accountId).toArray()
    if (!queued.length) queued = await ensureOutbox(accountId)
  }

  return { conflicts, rejected, stopped: false }
}

/**
 * The presign endpoint requires the plant row to exist. Callers push plants
 * first, so the plant and its cloudSyncId are guaranteed before this runs.
 */
async function uploadPendingPhotos(session: CloudSession): Promise<number> {
  if (!isCloudPhotoConfigured()) return 0
  const plants = await plantDatabase.plants.toArray()
  let uploaded = 0

  for (const plant of plants) {
    // Photos saved before this feature have no cloud key and were never marked
    // dirty, so treat an unkeyed local photo as pending when the plant has no
    // remote photo. A remote key means another device is authoritative.
    const needsUpload = plant.imageCloudDirty
      || (!!plant.imageBlob && !plant.imageCloudKey && !plant.photoKeys?.length)
    if (!needsUpload || !plant.imageBlob || plant.id === undefined || !plant.cloudSyncId) continue
    try {
      const upload = await uploadPlantPhoto(session, plant)
      if (upload) {
        uploaded += 1
        await refreshQueuedPlantPhotoFields(accountKey(session), plant.cloudSyncId, upload.key)
      }
    } catch {
      // Keep the dirty marker so the next sync retries. A failed photo must not
      // block the plant fields, which have already been pushed.
    }
  }

  return uploaded
}

async function refreshQueuedPlantPhotoFields(accountId: string, syncId: string, key: string): Promise<void> {
  const queued = await plantDatabase.outbox.where('accountId').equals(accountId).toArray()
  const record = queued.find((item) => {
    const payload = item.payload as Record<string, unknown>
    return payload.entityType === 'plant' && payload.syncId === syncId && payload.op === 'upsert'
  })

  const fields = { ...((record?.payload as Record<string, unknown> | undefined)?.fields as Record<string, unknown> | undefined) }
  if (Array.isArray(fields.photoKeys) && (fields.photoKeys as string[])[0] === key) return

  if (record && record.id !== undefined) {
    const payload = { ...(record.payload as Record<string, unknown>) }
    const payloadFields = { ...((payload.fields as Record<string, unknown> | undefined) ?? {}), photoKeys: [key] }
    const payloadFieldRevisions = { ...((payload.fieldRevisions as Record<string, number> | undefined) ?? {}) }
    if (payloadFieldRevisions.photoKeys === undefined) {
      const snapshot = await loadSnapshot(accountId)
      const previous = snapshot?.items[syncId]
      payloadFieldRevisions.photoKeys = (previous?.revisions.photoKeys ?? 0) + 1
    }
    await plantDatabase.outbox.update(record.id, {
      payload: { ...payload, fields: payloadFields, fieldRevisions: payloadFieldRevisions },
    })
    return
  }

  // No queued plant change exists (e.g. only photo changed, or outbox was empty).
  // Queue a minimal upsert so the uploaded key is published to the cloud.
  const snapshot = await loadSnapshot(accountId)
  const previous = snapshot?.items[syncId]
  const fieldRevisions: Record<string, number> = {}
  fieldRevisions.photoKeys = (previous?.revisions.photoKeys ?? 0) + 1
  const changeId = uuid()
  await plantDatabase.outbox.add({
    changeId,
    accountId,
    payload: {
      changeId,
      entityType: 'plant',
      syncId,
      op: 'upsert',
      fields: { photoKeys: [key] },
      fieldRevisions,
      originDeviceId: accountId,
      clientTime: Date.now(),
    },
    createdAt: Date.now(),
  })
}

async function hydrateRemotePhotos(session: CloudSession): Promise<void> {
  if (!isCloudPhotoConfigured()) return
  const plants = await plantDatabase.plants.toArray()

  for (const plant of plants) {
    const key = plant.photoKeys?.[0]
    if (!key || plant.id === undefined || plant.imageCloudDirty) continue
    if (plant.imageCloudKey === key && plant.imageBlob) continue

    try {
      const blob = await downloadPlantPhoto(session, key)
      if (!blob) continue
      // Do not overwrite a photo the user changed while the download was in
      // flight. The next sync will upload that local image instead.
      const current = await plantDatabase.plants.get(plant.id)
      if (!current || current.imageCloudDirty || current.photoKeys?.[0] !== key) continue
      await plantDatabase.plants.update(plant.id, {
        imageBlob: blob,
        imageOptimized: true,
        imageCloudKey: key,
      })
    } catch {
      // Retry on the next sync; the synced metadata remains intact.
    }
  }
}

function backupFileName(date: Date): string {
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `plantjes-backup-before-cloud-login-${stamp}.plantjes`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}



function locationsFromPlants(plants: readonly Plant[]): PlantLocation[] {
  const names = new Map<string, string>()
  for (const plant of plants) {
    const { name, normalizedName } = normalizeLocationName(plant.location)
    if (normalizedName && !names.has(normalizedName)) names.set(normalizedName, name)
  }
  return sortLocations([...names].map(([normalizedName, name]) => ({ name, normalizedName })))
}

/**
 * First login for an account on this device: the cloud is authoritative.
 * Before replacing local data, export the current local journal as a safety
 * backup. Then replace local plants/locations/outbox/sync state with a full
 * cloud snapshot for this account.
 */
export async function adoptCloudSnapshot(session: CloudSession): Promise<void> {
  const accountId = accountKey(session)
  const existing = await loadSnapshot(accountId)
  if (existing) return

  const [localPlants, localLocations] = await Promise.all([
    plantDatabase.plants.toArray(),
    plantDatabase.locations.toArray(),
  ])
  const hadLocalData = localPlants.length > 0 || localLocations.length > 0
  if (hadLocalData) {
    // Export before any destructive change. A cancelled Save-as or a failed
    // write must abort the adoption, not just log it.
    const result = await downloadPlantjesBackup(localPlants, localLocations, backupFileName(new Date()))
    if (result !== 'saved') {
      throw new Error('The local journal could not be backed up, so it was not replaced.')
    }
  }

  await plantDatabase.outbox.where('accountId').equals(accountId).delete()
  await plantDatabase.syncState.where('accountId').equals(accountId).delete()
  await plantDatabase.transaction('rw', plantDatabase.plants, plantDatabase.locations, async () => {
    await plantDatabase.plants.clear()
    await plantDatabase.locations.clear()
  })

  const snapshot: CloudSyncSnapshot = {
    key: snapshotKey(accountId),
    accountId,
    cursor: '',
    updatedAt: Date.now(),
    items: {},
  }
  await plantDatabase.syncState.put(snapshot)

  try {
    await pullRemote(session, snapshot)
    await hydrateRemotePhotos(session)
  } catch (err) {
    // Restore local data if the cloud pull fails after the destructive replace.
    // The safety backup was already downloaded when local data existed.
    await plantDatabase.transaction('rw', plantDatabase.plants, plantDatabase.locations, async () => {
      await plantDatabase.plants.clear()
      await plantDatabase.locations.clear()
      if (localLocations.length) {
        await plantDatabase.locations.bulkAdd(localLocations.map(({ id: _id, ...rest }) => rest))
      }
      if (localPlants.length) {
        await plantDatabase.plants.bulkAdd(localPlants.map(({ id: _id, ...rest }) => rest))
      }
    })
    await plantDatabase.syncState.where('accountId').equals(accountId).delete().catch(() => { /* restore local data first */ })
    throw err
  }

  const plants = await plantDatabase.plants.toArray()
  const locations = locationsFromPlants(plants)
  if (locations.length) {
    await plantDatabase.locations.clear()
    await plantDatabase.locations.bulkAdd(locations)
  }
}

export async function syncCloud(session: CloudSession): Promise<SyncResult> {
  const accountId = accountKey(session)
  const first = await pushQueued(session, accountId)
  let conflicts = first.conflicts
  let rejected = first.rejected
  if (first.stopped) return { syncedAt: Date.now(), conflicts, rejected }

  // A photo key is plant metadata, so upload after the plant exists and then
  // run one more push to publish the new key.
  if (isCloudPhotoConfigured()) {
    const uploaded = await uploadPendingPhotos(session)
    if (uploaded > 0) {
      const second = await pushQueued(session, accountId)
      conflicts += second.conflicts
      rejected += second.rejected
      if (second.stopped) return { syncedAt: Date.now(), conflicts, rejected }
    }
  }

  // The pull cursor is advanced only by GET /v1/sync. A push cursor represents
  // the server's newest revision and would skip changes from other devices.
  const snapshot = await loadSnapshot(accountId)
  if (snapshot) {
    await pullRemote(session, snapshot)
    await hydrateRemotePhotos(session)
  }
  return { syncedAt: Date.now(), conflicts, rejected }
}
