import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    plants: [] as Array<Record<string, unknown>>,
    locations: [] as Array<Record<string, unknown>>,
    snapshots: new Map<string, Record<string, unknown>>(),
    outbox: [] as Array<Record<string, unknown>>,
    nextId: 1,
  }
  const apiRequest = vi.fn()
  const photos = {
    isCloudPhotoConfigured: vi.fn(() => false),
    uploadPlantPhoto: vi.fn(),
    downloadPlantPhoto: vi.fn(),
  }
  const downloadPlantjesBackup = vi.fn(async () => 'saved')
  const plantDatabase = {
    plants: {
      toArray: vi.fn(async () => state.plants.map((plant) => ({ ...plant }))),
      get: vi.fn(async (id: number) => {
        const plant = state.plants.find((row) => row.id === id)
        return plant ? { ...plant } : undefined
      }),
      count: vi.fn(async () => state.plants.length),
      update: vi.fn(async (id: number, patch: Record<string, unknown> | ((plant: Record<string, unknown>) => void)) => {
        const plant = state.plants.find((row) => row.id === id)
        if (plant) {
          if (typeof patch === 'function') patch(plant)
          else Object.assign(plant, patch)
        }
        return 1
      }),
      add: vi.fn(async (plant: Record<string, unknown>) => {
        const id = state.nextId++
        state.plants.push({ ...plant, id })
        return id
      }),
      clear: vi.fn(async () => { state.plants = [] }),
      bulkAdd: vi.fn(async (items: Array<Record<string, unknown>>) => {
        for (const item of items) { const id = state.nextId++; state.plants.push({ ...item, id }) }
      }),
      delete: vi.fn(async (id: number) => {
        state.plants = state.plants.filter((plant) => plant.id !== id)
      }),
    },
    locations: {
      toArray: vi.fn(async () => state.locations.map((location) => ({ ...location }))),
      count: vi.fn(async () => state.locations.length),
      clear: vi.fn(async () => { state.locations = [] }),
      bulkAdd: vi.fn(async (items: Array<Record<string, unknown>>) => {
        for (const item of items) { const id = state.nextId++; state.locations.push({ ...item, id }) }
      }),
    },
    syncState: {
      get: vi.fn(async (key: string) => state.snapshots.get(key)),
      put: vi.fn(async (snapshot: Record<string, unknown>) => {
        state.snapshots.set(String(snapshot.key), snapshot)
      }),
      where: vi.fn((index: string) => ({
        equals: (value: string) => ({
          delete: async () => {
            for (const [key, snapshot] of state.snapshots.entries()) {
              if (snapshot[index] === value) state.snapshots.delete(key)
            }
          },
        }),
      })),
    },
    outbox: {
      where: vi.fn((index: string) => ({
        equals: (value: string) => ({
          toArray: async () => state.outbox.filter((change) => change[index] === value).map((change) => ({ ...change })),
          delete: async () => {
            state.outbox = state.outbox.filter((change) => change[index] !== value)
          },
        }),
      })),
      add: vi.fn(async (change: Record<string, unknown>) => {
        const id = state.nextId++
        state.outbox.push({ ...change, id })
        return id
      }),
      bulkDelete: vi.fn(async (ids: number[]) => {
        state.outbox = state.outbox.filter((change) => !ids.includes(Number(change.id)))
      }),
    },
    transaction: vi.fn(async (_mode: string, ...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<unknown>
      return fn()
    }),
  }
  return { state, apiRequest, photos, plantDatabase, downloadPlantjesBackup }
})

vi.mock('../../db', () => ({ plantDatabase: mocks.plantDatabase }))
vi.mock('../cloudAuth', () => ({ apiRequest: mocks.apiRequest }))
vi.mock('../cloudPhotos', () => mocks.photos)
vi.mock('../backup', () => ({ downloadPlantjesBackup: mocks.downloadPlantjesBackup, defaultBackupName: () => 'backup.plantjes' }))
vi.mock('../locations', () => ({ normalizeLocationName: (raw: string) => { const name = String(raw ?? '').trim(); return { name, normalizedName: name.toLowerCase() } }, sortLocations: (items: unknown[]) => items }))

import { adoptCloudSnapshot, syncCloud } from '../cloudSync'
import type { CloudSession } from '../cloudAuth'

const session: CloudSession = {
  tokens: { idToken: 'id-token', accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 3600 },
  account: { accountId: 'account-1', accountName: 'gardener' },
  expiresAt: Date.now() + 60_000,
}

const localPlant = {
  id: 1,
  name: 'Monstera',
  species: 'Monstera deliciosa',
  environment: 'Indoor',
  location: 'Living room',
  light: 'Bright indirect',
  waterEveryDays: 7,
  lastWateredAt: '2026-11-01T00:00:00.000Z',
  wateringSchedule: {
    defaultIntervalDays: 7,
    windows: [{ startDate: '05-01', endDate: '09-30', intervalDays: 3 }],
  },
  feedingSchedule: {
    windows: [{ startDate: '04-01', endDate: '08-31', intervalDays: 14 }],
  },
  winterHardy: false,
  draftSensitive: false,
  notes: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  edibility: 'No',
  toxicity: 'No',
  origin: 'Mexico',
}

function seedSnapshot(cursor: string) {
  mocks.state.snapshots.set('account-1:plants:v1', {
    key: 'account-1:plants:v1',
    accountId: 'account-1',
    cursor,
    updatedAt: 1,
    items: {},
  })
}

function reset() {
  mocks.state.plants = []
  mocks.state.locations = []
  mocks.state.snapshots.clear()
  mocks.state.outbox = []
  mocks.state.nextId = 1
  mocks.apiRequest.mockReset()
  mocks.photos.isCloudPhotoConfigured.mockReset().mockReturnValue(false)
  mocks.photos.uploadPlantPhoto.mockReset()
  mocks.photos.downloadPlantPhoto.mockReset()
  mocks.downloadPlantjesBackup.mockReset().mockResolvedValue('saved')
}

afterEach(reset)

describe('cloud sync', () => {
  it('uses the previous pull cursor after push so other-device changes are not skipped', async () => {
    mocks.state.plants.push({ ...localPlant })
    seedSnapshot('prior-pull-cursor')
    let pullCursor = ''
    mocks.apiRequest.mockImplementation(async (path: string, options: { body?: { changes?: Array<{ changeId: string }> }, query?: { cursor?: string } }) => {
      if (path === '/v1/sync/changes') {
        return {
          accepted: (options.body?.changes ?? []).map(({ changeId }) => ({ changeId })),
          rejected: [],
          conflicts: [],
          cursor: 'push-cursor-that-must-not-be-used-for-pull',
        }
      }
      pullCursor = options.query?.cursor ?? ''
      return { changes: [], nextCursor: 'new-pull-cursor', hasMore: false }
    })

    const result = await syncCloud(session)

    expect(result.rejected).toBe(0)
    expect(pullCursor).toBe('prior-pull-cursor')
    expect(mocks.state.snapshots.get('account-1:plants:v1')?.cursor).toBe('new-pull-cursor')
    expect(mocks.state.plants[0].cloudSyncId).toEqual(expect.any(String))
  })

  it('pushes schedule fields with their own field revisions', async () => {
    mocks.state.plants.push({ ...localPlant })
    seedSnapshot('prior-pull-cursor')
    const pushed: Array<{
      fields: Record<string, unknown>
      fieldRevisions: Record<string, number>
    }> = []
    mocks.apiRequest.mockImplementation(async (path: string, options: {
      body?: { changes?: Array<{ fields: Record<string, unknown>; fieldRevisions: Record<string, number>; changeId: string }> }
    }) => {
      if (path === '/v1/sync/changes') {
        pushed.push(...(options.body?.changes ?? []))
        return {
          accepted: (options.body?.changes ?? []).map(({ changeId }) => ({ changeId })),
          rejected: [],
          conflicts: [],
        }
      }
      return { changes: [], nextCursor: 'new-pull-cursor', hasMore: false }
    })

    await syncCloud(session)

    expect(pushed).toHaveLength(1)
    expect(pushed[0].fields.wateringSchedule).toEqual(localPlant.wateringSchedule)
    expect(pushed[0].fields.feedingSchedule).toEqual(localPlant.feedingSchedule)
    expect(pushed[0].fieldRevisions.wateringSchedule).toBe(1)
    expect(pushed[0].fieldRevisions.feedingSchedule).toBe(1)
  })

  it('normalizes old cloud records without schedule fields', async () => {
    const legacyRemote: Record<string, unknown> = { ...localPlant }
    delete legacyRemote.wateringSchedule
    delete legacyRemote.feedingSchedule
    legacyRemote.fertilizeEveryDays = 30
    legacyRemote.lastFertilizedAt = '2026-11-01T00:00:00.000Z'
    seedSnapshot('prior-pull-cursor')
    mocks.apiRequest.mockResolvedValue({
      changes: [{
        entityType: 'plant',
        syncId: 'old-1',
        body: legacyRemote,
        fieldRevisions: { name: 1 },
        serverRevision: 1,
        deletedAt: null,
      }],
      nextCursor: 'new-pull-cursor',
      hasMore: false,
    })

    await syncCloud(session)

    expect(mocks.state.plants[0].wateringSchedule).toEqual({
      defaultIntervalDays: 7,
      windows: [],
    })
    expect(mocks.state.plants[0].feedingSchedule).toEqual({
      windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 30 }],
    })
  })

  it('rejects an invalid remote schedule field without dropping other fields', async () => {
    const syncedFields = Object.fromEntries(Object.entries(localPlant).filter(([key]) => key !== 'id'))
    mocks.state.plants.push({ ...localPlant, cloudSyncId: 'plant-1' })
    mocks.state.snapshots.set('account-1:plants:v1', {
      key: 'account-1:plants:v1',
      accountId: 'account-1',
      cursor: 'prior-pull-cursor',
      updatedAt: 1,
      items: {
        'plant-1': {
          fields: syncedFields,
          revisions: Object.fromEntries(Object.keys(syncedFields).map((field) => [field, 1])),
          deletedAt: null,
        },
      },
    })
    mocks.apiRequest.mockResolvedValue({
      changes: [{
        entityType: 'plant',
        syncId: 'plant-1',
        body: {
          name: 'Updated name',
          notes: 'Updated note',
          wateringSchedule: 'not-a-schedule',
        },
        fieldRevisions: { name: 2, notes: 2, wateringSchedule: 2 },
        serverRevision: 2,
        deletedAt: null,
      }],
      nextCursor: 'new-pull-cursor',
      hasMore: false,
    })

    await syncCloud(session)

    expect(mocks.state.plants[0].name).toBe('Updated name')
    expect(mocks.state.plants[0].notes).toBe('Updated note')
    expect(mocks.state.plants[0].wateringSchedule).toEqual(localPlant.wateringSchedule)
    const item = (mocks.state.snapshots.get('account-1:plants:v1') as {
      items: Record<string, { revisions: Record<string, number> }>
    }).items['plant-1']
    expect(item.revisions.wateringSchedule).toBe(1)
  })

  it('uses field revisions for conflicting schedule edits', async () => {
    const remoteSchedule = {
      defaultIntervalDays: 21,
      windows: [{ startDate: '06-01', endDate: '08-31', intervalDays: 5 }],
    }
    const syncedFields = Object.fromEntries(Object.entries(localPlant).filter(([key]) => key !== 'id'))
    mocks.state.plants.push({ ...localPlant, cloudSyncId: 'plant-1' })
    mocks.state.snapshots.set('account-1:plants:v1', {
      key: 'account-1:plants:v1',
      accountId: 'account-1',
      cursor: 'prior-pull-cursor',
      updatedAt: 1,
      items: {
        'plant-1': {
          fields: syncedFields,
          revisions: {
            ...Object.fromEntries(Object.keys(syncedFields).map((field) => [field, 1])),
            wateringSchedule: 4,
          },
          deletedAt: null,
        },
      },
    })
    mocks.apiRequest.mockResolvedValue({
      changes: [{
        entityType: 'plant',
        syncId: 'plant-1',
        body: { wateringSchedule: remoteSchedule },
        fieldRevisions: { wateringSchedule: 3 },
        serverRevision: 5,
        deletedAt: null,
      }],
      nextCursor: 'new-pull-cursor',
      hasMore: false,
    })

    await syncCloud(session)

    expect(mocks.state.plants[0].wateringSchedule).toEqual(localPlant.wateringSchedule)
  })

  it('splits large outbox work into API-safe batches', async () => {
    for (let id = 1; id <= 101; id += 1) {
      mocks.state.plants.push({ ...localPlant, id, name: `Plant ${id}` })
    }
    seedSnapshot('prior-pull-cursor')
    const batchSizes: number[] = []
    mocks.apiRequest.mockImplementation(async (path: string, options: { body?: { changes?: Array<{ changeId: string }> } }) => {
      if (path === '/v1/sync/changes') {
        const changes = options.body?.changes ?? []
        batchSizes.push(changes.length)
        return {
          accepted: changes.map(({ changeId }) => ({ changeId })),
          rejected: [],
          conflicts: [],
        }
      }
      return { changes: [], nextCursor: 'new-pull-cursor', hasMore: false }
    })

    const result = await syncCloud(session)

    expect(result.rejected).toBe(0)
    expect(batchSizes).toEqual([100, 1])
    expect(mocks.state.snapshots.get('account-1:plants:v1')?.cursor).toBe('new-pull-cursor')
  })

  it('applies the server-selected winner when equal field revisions conflict', async () => {
    const syncedFields = Object.fromEntries(Object.entries(localPlant).filter(([key]) => key !== 'id'))
    const syncedRevisions = Object.fromEntries(Object.keys(syncedFields).map((field) => [field, 1]))
    mocks.state.plants.push({ ...localPlant, cloudSyncId: 'plant-1' })
    mocks.state.snapshots.set('account-1:plants:v1', {
      key: 'account-1:plants:v1',
      accountId: 'account-1',
      cursor: 'prior-pull-cursor',
      updatedAt: 1,
      items: {
        'plant-1': { fields: syncedFields, revisions: syncedRevisions, deletedAt: null },
      },
    })
    mocks.apiRequest.mockResolvedValue({
      changes: [{
        entityType: 'plant',
        syncId: 'plant-1',
        body: { notes: 'server-selected winner' },
        fieldRevisions: { notes: 1 },
        serverRevision: 7,
        deletedAt: null,
      }],
      nextCursor: 'new-pull-cursor',
      hasMore: false,
    })

    await syncCloud(session)

    expect(mocks.state.plants[0].notes).toBe('server-selected winner')
    expect(mocks.state.snapshots.get('account-1:plants:v1')?.cursor).toBe('new-pull-cursor')
  })

  it('does not pull over local state when the API rejects a queued change', async () => {
    mocks.state.plants.push({ ...localPlant })
    seedSnapshot('prior-pull-cursor')
    mocks.apiRequest.mockImplementation(async (path: string, options: { body?: { changes?: Array<{ changeId: string }> } }) => {
      if (path === '/v1/sync/changes') {
        return {
          accepted: [],
          rejected: [{ changeId: options.body?.changes?.[0]?.changeId, code: 'INVALID_FIELD' }],
          conflicts: [],
        }
      }
      throw new Error(`Unexpected pull request: ${path}`)
    })

    const result = await syncCloud(session)

    expect(result.rejected).toBe(1)
    expect(mocks.apiRequest).toHaveBeenCalledTimes(1)
    expect(mocks.state.snapshots.get('account-1:plants:v1')?.items).toEqual({})
    expect(mocks.state.outbox).toHaveLength(0)
    expect(mocks.state.plants[0].name).toBe('Monstera')
  })

  it('uploads a dirty photo after the plant push and publishes the new key', async () => {
    const photoKey = 'accounts/account-1/plants/plant-1/photo-1.webp'
    mocks.state.plants.push({
      ...localPlant,
      imageBlob: new Blob(['photo'], { type: 'image/webp' }),
      imageCloudDirty: true,
    })
    seedSnapshot('prior-pull-cursor')
    mocks.photos.isCloudPhotoConfigured.mockReturnValue(true)
    mocks.photos.uploadPlantPhoto.mockImplementation(async (_session: CloudSession, plant: { id?: number }) => {
      const stored = mocks.state.plants.find((row) => row.id === plant.id)
      if (stored) {
        Object.assign(stored, {
          photoKeys: [photoKey],
          imageCloudKey: photoKey,
          imageCloudDirty: false,
        })
      }
      return { photoId: 'photo-1', key: photoKey }
    })
    const changeBatches: Array<Array<{ changeId: string; fields: Record<string, unknown> }>> = []
    mocks.apiRequest.mockImplementation(async (path: string, options: { body?: { changes?: Array<{ changeId: string; fields: Record<string, unknown> }> } }) => {
      if (path === '/v1/sync/changes') {
        const changes = options.body?.changes ?? []
        changeBatches.push(changes)
        return {
          accepted: changes.map((change) => ({ changeId: change.changeId })),
          rejected: [],
          conflicts: [],
        }
      }
      return { changes: [], nextCursor: 'new-pull-cursor', hasMore: false }
    })

    await syncCloud(session)

    expect(mocks.photos.uploadPlantPhoto).toHaveBeenCalledTimes(1)
    expect(changeBatches).toHaveLength(2)
    expect(changeBatches[0][0].fields).not.toHaveProperty('photoKeys')
    expect(changeBatches[1][0].fields.photoKeys).toEqual([photoKey])
    expect(mocks.state.plants[0].imageCloudDirty).toBe(false)
  })

  it('uploads a previously local photo that has no cloud key yet', async () => {
    const photoKey = 'accounts/account-1/plants/plant-1/photo-1.webp'
    mocks.state.plants.push({
      ...localPlant,
      imageBlob: new Blob(['legacy'], { type: 'image/webp' }),
    })
    seedSnapshot('prior-pull-cursor')
    mocks.photos.isCloudPhotoConfigured.mockReturnValue(true)
    mocks.photos.uploadPlantPhoto.mockResolvedValue({ photoId: 'photo-1', key: photoKey })
    mocks.apiRequest.mockImplementation(async (path: string, options: { body?: { changes?: Array<{ changeId: string }> } }) => {
      if (path === '/v1/sync/changes') {
        return {
          accepted: (options.body?.changes ?? []).map((change) => ({ changeId: change.changeId })),
          rejected: [],
          conflicts: [],
        }
      }
      return { changes: [], nextCursor: 'new-pull-cursor', hasMore: false }
    })

    await syncCloud(session)

    expect(mocks.photos.uploadPlantPhoto).toHaveBeenCalledTimes(1)
  })

  it('clears the server photo key when the local photo is removed', async () => {
    const photoKey = 'accounts/account-1/plants/plant-1/photo-1.webp'
    const syncedFields = {
      ...Object.fromEntries(Object.entries(localPlant).filter(([key]) => key !== 'id')),
      photoKeys: [photoKey],
    }
    const syncedRevisions = Object.fromEntries(Object.keys(syncedFields).map((field) => [field, 1]))
    mocks.state.plants.push({ ...localPlant, cloudSyncId: 'plant-1' })
    mocks.state.snapshots.set('account-1:plants:v1', {
      key: 'account-1:plants:v1',
      accountId: 'account-1',
      cursor: 'prior-pull-cursor',
      updatedAt: 1,
      items: {
        'plant-1': { fields: syncedFields, revisions: syncedRevisions, deletedAt: null },
      },
    })
    const changes = vi.fn()
    mocks.apiRequest.mockImplementation(async (path: string, options: { body?: { changes?: unknown[] } }) => {
      if (path === '/v1/sync/changes') {
        changes(options.body?.changes ?? [])
        return {
          accepted: (options.body?.changes ?? []).map((change) => ({ changeId: (change as { changeId: string }).changeId })),
          rejected: [],
          conflicts: [],
        }
      }
      return { changes: [], nextCursor: 'new-pull-cursor', hasMore: false }
    })

    await syncCloud(session)

    const batch = changes.mock.calls[0][0] as Array<{ fields: Record<string, unknown>; fieldRevisions: Record<string, number> }>
    expect(batch).toHaveLength(1)
    expect(batch[0].fields.photoKeys).toEqual([])
    expect(batch[0].fieldRevisions.photoKeys).toBe(2)
  })

  it('clears the cached photo when another device removes it', async () => {
    const photoKey = 'accounts/account-1/plants/plant-1/photo-1.webp'
    const syncedFields = {
      ...Object.fromEntries(Object.entries(localPlant).filter(([key]) => key !== 'id')),
      photoKeys: [photoKey],
    }
    const syncedRevisions = Object.fromEntries(Object.keys(syncedFields).map((field) => [field, 1]))
    mocks.state.plants.push({
      ...localPlant,
      cloudSyncId: 'plant-1',
      imageBlob: new Blob(['cached'], { type: 'image/webp' }),
      imageCloudKey: photoKey,
      photoKeys: [photoKey],
    })
    mocks.state.snapshots.set('account-1:plants:v1', {
      key: 'account-1:plants:v1',
      accountId: 'account-1',
      cursor: 'prior-pull-cursor',
      updatedAt: 1,
      items: {
        'plant-1': { fields: syncedFields, revisions: syncedRevisions, deletedAt: null },
      },
    })
    mocks.photos.isCloudPhotoConfigured.mockReturnValue(true)
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === '/v1/sync/changes') {
        throw new Error('No local change was expected')
      }
      return {
        changes: [{
          entityType: 'plant',
          syncId: 'plant-1',
          body: { photoKeys: [] },
          fieldRevisions: { photoKeys: 2 },
          serverRevision: 2,
          deletedAt: null,
        }],
        nextCursor: 'new-pull-cursor',
        hasMore: false,
      }
    })

    await syncCloud(session)

    expect(mocks.state.plants[0].photoKeys).toEqual([])
    expect(mocks.state.plants[0].imageBlob).toBeUndefined()
    expect(mocks.state.plants[0].imageCloudKey).toBeUndefined()
  })

  it('downloads a remote photo when the local copy is missing', async () => {
    const photoKey = 'accounts/account-1/plants/plant-1/photo-1.webp'
    const blob = new Blob(['photo'], { type: 'image/webp' })
    seedSnapshot('prior-pull-cursor')
    mocks.photos.isCloudPhotoConfigured.mockReturnValue(true)
    mocks.photos.downloadPlantPhoto.mockResolvedValue(blob)
    mocks.apiRequest.mockResolvedValue({
      changes: [{
        entityType: 'plant',
        syncId: 'plant-1',
        body: { ...localPlant, photoKeys: [photoKey] },
        fieldRevisions: { name: 1, photoKeys: 1 },
        serverRevision: 1,
        deletedAt: null,
      }],
      nextCursor: 'new-pull-cursor',
      hasMore: false,
    })

    await syncCloud(session)

    expect(mocks.photos.downloadPlantPhoto).toHaveBeenCalledWith(session, photoKey)
    expect(mocks.state.plants[0].imageBlob).toBe(blob)
    expect(mocks.state.plants[0].imageCloudKey).toBe(photoKey)
  })

  it('adopts cloud as authoritative on first login and backs up local data before replacing it', async () => {
    mocks.state.plants.push({ ...localPlant, id: 1, name: 'Local only' })
    mocks.state.locations.push({ id: 1, name: 'Living room', normalizedName: 'living room' })
    mocks.state.outbox.push({ id: 9, accountId: 'account-1', entityType: 'plant', syncId: 'x', body: { name: 'Local only' } })

    mocks.apiRequest.mockResolvedValue({
      changes: [{
        entityType: 'plant',
        syncId: 'remote-1',
        body: { ...localPlant, name: 'Remote plant', location: 'Balcony' },
        fieldRevisions: { name: 1 },
        serverRevision: 1,
        deletedAt: null,
      }],
      nextCursor: '',
      hasMore: false,
    })

    await adoptCloudSnapshot(session)

    expect(mocks.downloadPlantjesBackup).toHaveBeenCalledTimes(1)
    const calls = mocks.downloadPlantjesBackup.mock.calls as unknown[][]
    const backupPlants = (calls[0]?.[0] ?? []) as Array<{ name: string }>
    expect(backupPlants[0]?.name).toBe('Local only')
    expect(mocks.state.outbox).toHaveLength(0)
    expect(mocks.state.plants).toHaveLength(1)
    expect(mocks.state.plants[0].name).toBe('Remote plant')
    expect(mocks.state.plants[0].cloudSyncId).toBe('remote-1')
    expect(mocks.state.locations[0].name).toBe('Balcony')
    expect(mocks.state.snapshots.get('account-1:plants:v1')).toBeTruthy()
  })

  it('keeps local data when first-login backup fails', async () => {
    mocks.state.plants.push({ ...localPlant, id: 1, name: 'Local only' })
    mocks.downloadPlantjesBackup.mockRejectedValueOnce(new Error('download failed'))

    await expect(adoptCloudSnapshot(session)).rejects.toThrow('download failed')

    expect(mocks.state.plants).toHaveLength(1)
    expect(mocks.state.plants[0].name).toBe('Local only')
    expect(mocks.apiRequest).not.toHaveBeenCalled()
  })

  it('keeps local data when first-login backup is cancelled', async () => {
    mocks.state.plants.push({ ...localPlant, id: 1, name: 'Local only' })
    mocks.downloadPlantjesBackup.mockResolvedValueOnce('cancelled')

    await expect(adoptCloudSnapshot(session)).rejects.toThrow(/not replaced/)

    expect(mocks.state.plants).toHaveLength(1)
    expect(mocks.state.plants[0].name).toBe('Local only')
    expect(mocks.apiRequest).not.toHaveBeenCalled()
  })

  it('does not adopt again when an account snapshot already exists', async () => {
    mocks.state.plants.push({ ...localPlant, id: 1, name: 'Local only' })
    seedSnapshot('existing-cursor')

    await adoptCloudSnapshot(session)

    expect(mocks.downloadPlantjesBackup).not.toHaveBeenCalled()
    expect(mocks.apiRequest).not.toHaveBeenCalled()
    expect(mocks.state.plants[0].name).toBe('Local only')
  })


  it('replaces local data with empty cloud state on first login when cloud has no plants', async () => {
    mocks.state.plants.push({ ...localPlant, id: 1, name: 'Local only' })
    mocks.state.locations.push({ id: 1, name: 'Living room', normalizedName: 'living room' })
    mocks.apiRequest.mockResolvedValue({ changes: [], nextCursor: '', hasMore: false })

    await adoptCloudSnapshot(session)

    expect(mocks.downloadPlantjesBackup).toHaveBeenCalledTimes(1)
    expect(mocks.state.plants).toHaveLength(0)
    expect(mocks.state.locations).toHaveLength(0)
    const snapshot = mocks.state.snapshots.get('account-1:plants:v1') as { items: Record<string, unknown> } | undefined
    expect(snapshot).toBeTruthy()
    expect(Object.keys(snapshot?.items ?? {})).toHaveLength(0)
  })

})
