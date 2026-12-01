import { plantDatabase, type CloudOutboxChange, type CloudSyncSnapshot, type Plant } from '../db'
import { apiRequest, type CloudSession } from './cloudAuth'

const SYNC_FIELDS = [
  'name', 'species', 'environment', 'location', 'light', 'waterEveryDays', 'lastWateredAt',
  'fertilizerType', 'fertilizeEveryDays', 'lastFertilizedAt', 'minTemperature', 'maxTemperature',
  'winterHardy', 'draftSensitive', 'minHumidity', 'maxHumidity', 'notes', 'createdAt',
  'edibility', 'toxicity', 'origin', 'soilDrainage', 'soilComposition', 'soilPh',
  'pruningTime', 'expectedHeightCm', 'heightAfterPruningCm', 'pruningNotes',
] as const

type SyncItem = CloudSyncSnapshot['items'][string]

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
  const nextItems: Record<string, SyncItem> = {}
  const changes: CloudOutboxChange[] = []

  for (const plant of plants) {
    if (plant.id === undefined) continue
    const syncId = plant.cloudSyncId ?? uuid()
    currentSyncIds.add(syncId)
    if (!plant.cloudSyncId) assignments.push({ id: plant.id, cloudSyncId: syncId })

    const fields = pickFields(plant)
    const previous = snapshot?.items[syncId]
    const revisions: Record<string, number> = {}
    const changedFields: Record<string, unknown> = {}
    const changedRevisions: Record<string, number> = {}

    for (const field of SYNC_FIELDS) {
      const value = fields[field]
      if (value === undefined) continue
      const currentRevision = previous?.revisions[field] ?? 0
      if (!previous || !sameValue(previous.fields[field], value)) {
        const revision = currentRevision + 1
        changedFields[field] = value
        changedRevisions[field] = revision
        revisions[field] = revision
      } else {
        revisions[field] = currentRevision
      }
    }

    nextItems[syncId] = { fields, revisions, deletedAt: null }
    if (Object.keys(changedRevisions).length) {
      changes.push(buildChange(accountId, syncId, 'upsert', changedFields, changedRevisions))
    }
  }

  for (const [syncId, item] of Object.entries(snapshot?.items ?? {})) {
    if (currentSyncIds.has(syncId) || item.deletedAt !== null) continue
    const revision = (item.revisions.deletedAt ?? maxRevision(item.revisions)) + 1
    changes.push(buildChange(accountId, syncId, 'delete', {}, { deletedAt: revision }))
    nextItems[syncId] = {
      ...item,
      deletedAt: Date.now(),
      revisions: { ...item.revisions, deletedAt: revision },
    }
  }

  const batch = changes.slice(0, 500)
  for (const change of batch) {
    await plantDatabase.outbox.add(change)
  }

  for (const assignment of assignments) {
    await plantDatabase.plants.update(assignment.id, { cloudSyncId: assignment.cloudSyncId })
  }
  const mergedItems = { ...(snapshot?.items ?? {}) }
  for (const change of batch) {
    const syncId = change.payload.syncId as string
    mergedItems[syncId] = nextItems[syncId]
  }
  await plantDatabase.syncState.put({
    key: snapshotKey(accountId),
    accountId,
    cursor: snapshot?.cursor ?? '',
    updatedAt: Date.now(),
    items: mergedItems,
  })

  return plantDatabase.outbox.where('accountId').equals(accountId).toArray()
}

function defaultPlant(remote: Record<string, unknown>): Plant {
  const text = (key: string, fallback = '') => typeof remote[key] === 'string' ? remote[key] as string : fallback
  return {
    name: text('name', 'Imported plant'),
    species: text('species'),
    environment: text('environment', 'Indoor') as Plant['environment'],
    location: text('location'),
    light: text('light'),
    waterEveryDays: typeof remote.waterEveryDays === 'number' ? remote.waterEveryDays : 7,
    lastWateredAt: text('lastWateredAt'),
    winterHardy: remote.winterHardy === true,
    draftSensitive: remote.draftSensitive === true,
    notes: text('notes'),
    createdAt: text('createdAt', new Date().toISOString()),
    edibility: text('edibility'),
    toxicity: text('toxicity'),
    origin: text('origin'),
  }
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

      const update: Record<string, unknown> = {}
      for (const [field, value] of Object.entries(body)) {
        const remoteRevision = revisions[field]
        if (typeof remoteRevision !== 'number' || remoteRevision <= (current.revisions[field] ?? 0)) continue
        if (!(SYNC_FIELDS as readonly string[]).includes(field)) continue
        update[field] = value
        current.fields[field] = value
        current.revisions[field] = remoteRevision
      }
      if (Object.keys(update).length && local.id !== undefined) {
        await plantDatabase.plants.update(local.id, update)
      }
      current.deletedAt = null
      items[syncId] = current
    }

    cursor = result.nextCursor
    if (!result.hasMore) break
  }

  await plantDatabase.syncState.put({ ...snapshot, cursor, updatedAt: Date.now(), items })
}

export async function syncCloud(session: CloudSession): Promise<SyncResult> {
  const accountId = accountKey(session)
  const queued = await ensureOutbox(accountId)
  let rejected = 0
  let conflicts = 0
  let pushCursor = (await loadSnapshot(accountId))?.cursor ?? ''

  if (queued.length) {
    const response = await apiRequest<{
      accepted?: unknown[]
      rejected?: unknown[]
      conflicts?: unknown[]
      cursor?: string
    }>('/v1/sync/changes', {
      method: 'POST',
      token: session.tokens.idToken,
      body: { changes: queued.map((item) => ({ ...item.payload, changeId: item.changeId })) },
    })
    rejected = response.rejected?.length ?? 0
    conflicts = response.conflicts?.length ?? 0
    pushCursor = response.cursor ?? pushCursor
    await plantDatabase.outbox.bulkDelete(queued.flatMap((item) => item.id === undefined ? [] : [item.id]))

    const snapshot = await loadSnapshot(accountId)
    if (snapshot && pushCursor) await plantDatabase.syncState.put({ ...snapshot, cursor: pushCursor, updatedAt: Date.now() })
  }

  const snapshot = await loadSnapshot(accountId)
  if (snapshot) await pullRemote(session, snapshot)
  return { syncedAt: Date.now(), conflicts, rejected }
}

export async function clearCloudSyncData(accountId: string): Promise<void> {
  await plantDatabase.outbox.where('accountId').equals(accountId).delete()
  await plantDatabase.syncState.where('accountId').equals(accountId).delete()
}
