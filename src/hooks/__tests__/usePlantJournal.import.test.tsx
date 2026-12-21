// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ParsedPlantjesSuccess } from '../../lib/backup'
import { makePlant } from '../../lib/__tests__/helpers'
import { usePlantJournal } from '../usePlantJournal'

const mocks = vi.hoisted(() => ({
  plantsToArray: vi.fn(),
  plantsClear: vi.fn(),
  plantsBulkAdd: vi.fn(),
  plantsBulkPut: vi.fn(),
  plantsPut: vi.fn(),
  plantsUpdate: vi.fn(),
  plantsDelete: vi.fn(),
  locationsToArray: vi.fn(),
  locationsClear: vi.fn(),
  locationsBulkAdd: vi.fn(),
  locationsAdd: vi.fn(),
  locationsWhere: vi.fn(),
  transaction: vi.fn(),
}))

vi.mock('../../db', () => ({
  WINTER_HARDY_THRESHOLD: -10,
  plantDatabase: {
    plants: {
      toArray: mocks.plantsToArray,
      clear: mocks.plantsClear,
      bulkAdd: mocks.plantsBulkAdd,
      bulkPut: mocks.plantsBulkPut,
      put: mocks.plantsPut,
      update: mocks.plantsUpdate,
      delete: mocks.plantsDelete,
    },
    locations: {
      toArray: mocks.locationsToArray,
      clear: mocks.locationsClear,
      bulkAdd: mocks.locationsBulkAdd,
      add: mocks.locationsAdd,
      where: mocks.locationsWhere,
    },
    transaction: mocks.transaction,
  },
}))
vi.mock('../useStoredPhotoBackfill', () => ({ useStoredPhotoBackfill: vi.fn() }))
vi.mock('../image', () => ({ optimizeImageBlob: vi.fn() }))
vi.mock('../../lib/backup', () => ({ downloadPlantjesBackup: vi.fn() }))

const clock = () => Date.parse('2026-01-11T12:00:00.000Z')

beforeEach(() => {
  mocks.plantsToArray.mockResolvedValue([])
  mocks.locationsToArray.mockResolvedValue([])
  mocks.plantsBulkAdd.mockResolvedValue([1, 2])
  mocks.locationsBulkAdd.mockResolvedValue([10, 20, 30])
  mocks.plantsBulkPut.mockResolvedValue(undefined)
  mocks.plantsPut.mockResolvedValue(1)
  mocks.plantsUpdate.mockResolvedValue(1)
  mocks.transaction.mockImplementation(
    async (_mode: string, _plants: unknown, _locations: unknown, callback: () => Promise<unknown>) => callback(),
  )
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('journal locations', () => {
  it('offers rooms stored on plants when the locations table is empty', async () => {
    mocks.plantsToArray.mockResolvedValue([
      makePlant({ id: 1, location: 'Room1' }),
      makePlant({ id: 2, location: 'Room2' }),
    ])
    const { result } = renderHook(() => usePlantJournal(clock))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.locations.map((location) => location.name)).toEqual(['Room1', 'Room2'])
  })

  it('imports saved locations and rooms used by imported plants', async () => {
    const backup: ParsedPlantjesSuccess = {
      ok: true,
      plants: [
        makePlant({ name: 'One', location: 'Room1' }),
        makePlant({ name: 'Two', location: 'Room2' }),
      ],
      locations: [{ name: 'Balcony', normalizedName: 'balcony' }],
      imageCount: 0,
    }
    const { result } = renderHook(() => usePlantJournal(clock))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const ok = await result.current.importJournal(backup)

    expect(ok).toBe(true)
    expect(mocks.locationsBulkAdd).toHaveBeenCalledWith(
      [
        { name: 'Balcony', normalizedName: 'balcony' },
        { name: 'Room1', normalizedName: 'room1' },
        { name: 'Room2', normalizedName: 'room2' },
      ],
      { allKeys: true },
    )
    await waitFor(() => {
      expect(result.current.locations.map((location) => location.name))
        .toEqual(['Balcony', 'Room1', 'Room2'])
    })
  })
})
