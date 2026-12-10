import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  clearPlants: vi.fn(),
  clearLocations: vi.fn(),
  clearSyncState: vi.fn(),
  clearOutbox: vi.fn(),
  countSyncState: vi.fn(),
}))

vi.mock('../../db', () => ({
  plantDatabase: {
    plants: { clear: mocks.clearPlants },
    locations: { clear: mocks.clearLocations },
    syncState: { clear: mocks.clearSyncState, count: mocks.countSyncState },
    outbox: { clear: mocks.clearOutbox },
    transaction: mocks.transaction,
  },
}))

import { clearLocalJournal, hasSyncedJournal } from '../localJournal'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.transaction.mockImplementation(async (_mode: string, ...args: unknown[]) => {
    const work = args.pop() as () => Promise<void>
    await work()
  })
  mocks.countSyncState.mockResolvedValue(0)
})

describe('clearLocalJournal', () => {
  it('clears every journal table inside one transaction', async () => {
    await clearLocalJournal()

    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(mocks.transaction.mock.calls[0][0]).toBe('rw')
    expect(mocks.clearPlants).toHaveBeenCalledTimes(1)
    expect(mocks.clearLocations).toHaveBeenCalledTimes(1)
    expect(mocks.clearSyncState).toHaveBeenCalledTimes(1)
    expect(mocks.clearOutbox).toHaveBeenCalledTimes(1)
  })

  it('propagates a storage failure so the caller can decide', async () => {
    mocks.clearPlants.mockRejectedValueOnce(new Error('storage unavailable'))

    await expect(clearLocalJournal()).rejects.toThrow('storage unavailable')
  })
})

describe('hasSyncedJournal', () => {
  it('reports whether a cloud snapshot exists on this device', async () => {
    mocks.countSyncState.mockResolvedValueOnce(2)
    await expect(hasSyncedJournal()).resolves.toBe(true)

    mocks.countSyncState.mockResolvedValueOnce(0)
    await expect(hasSyncedJournal()).resolves.toBe(false)
  })

  it('treats an unreadable database as a local-only journal', async () => {
    mocks.countSyncState.mockRejectedValueOnce(new Error('DatabaseClosedError'))

    await expect(hasSyncedJournal()).resolves.toBe(false)
  })
})
