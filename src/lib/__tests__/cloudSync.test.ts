import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    plants: [] as Array<Record<string, unknown>>,
    snapshots: new Map<string, Record<string, unknown>>(),
    outbox: [] as Array<Record<string, unknown>>,
    nextId: 1,
  }
  const apiRequest = vi.fn()
  const plantDatabase = {
    plants: {
      toArray: vi.fn(async () => state.plants.map((plant) => ({ ...plant }))),
      update: vi.fn(async (id: number, patch: Record<string, unknown>) => {
        const plant = state.plants.find((row) => row.id === id)
        if (plant) Object.assign(plant, patch)
        return 1
      }),
      add: vi.fn(async (plant: Record<string, unknown>) => {
        const id = state.nextId++
        state.plants.push({ ...plant, id })
        return id
      }),
      delete: vi.fn(async (id: number) => {
        state.plants = state.plants.filter((plant) => plant.id !== id)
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
  }
  return { state, apiRequest, plantDatabase }
})

vi.mock('../../db', () => ({ plantDatabase: mocks.plantDatabase }))
vi.mock('../cloudAuth', () => ({ apiRequest: mocks.apiRequest }))

import { syncCloud } from '../cloudSync'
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
  mocks.state.snapshots.clear()
  mocks.state.outbox = []
  mocks.state.nextId = 1
  mocks.apiRequest.mockReset()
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
})
