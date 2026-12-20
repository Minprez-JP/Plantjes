// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { Plant } from '../../db'
import { makePlant } from '../../lib/__tests__/helpers'
import { usePlantJournal } from '../usePlantJournal'

const mocks = vi.hoisted(() => ({
  toArray: vi.fn(),
  update: vi.fn(),
}))

vi.mock('../../db', () => ({
  WINTER_HARDY_THRESHOLD: -10,
  plantDatabase: {
    plants: {
      toArray: mocks.toArray,
      update: mocks.update,
      bulkPut: vi.fn(),
      put: vi.fn(),
      clear: vi.fn(),
      bulkAdd: vi.fn(),
      delete: vi.fn(),
    },
    locations: {
      toArray: () => Promise.resolve([]),
      add: vi.fn(),
      where: vi.fn(),
    },
    transaction: vi.fn(),
  },
}))
vi.mock('../useStoredPhotoBackfill', () => ({ useStoredPhotoBackfill: vi.fn() }))
vi.mock('../image', () => ({ optimizeImageBlob: vi.fn() }))
vi.mock('../lib/backup', () => ({ downloadPlantjesBackup: vi.fn() }))

const winterNow = Date.parse('2026-01-11T12:00:00.000Z')
const summerNow = Date.parse('2026-07-01T12:00:00.000Z')
const winterClock = () => winterNow
const summerClock = () => summerNow

function makeFeedingPlant(overrides: Partial<Plant> = {}): Plant {
  return makePlant({
    id: 1,
    name: 'Seasonal',
    lastFertilizedAt: '2026-01-01T12:00:00.000Z',
    feedingSchedule: {
      windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 14 }],
    },
    ...overrides,
  })
}

async function renderJournal(plants: Plant[], clock = winterClock) {
  mocks.toArray.mockResolvedValue(plants)
  mocks.update.mockResolvedValue(1)
  const rendered = renderHook(() => usePlantJournal(clock))
  await waitFor(() => expect(rendered.result.current.loading).toBe(false))
  return rendered
}

beforeEach(() => {
  mocks.toArray.mockReset()
  mocks.update.mockReset()
})

afterEach(cleanup)

describe('usePlantJournal feeding action', () => {
  it('marks a plant fertilized inside its feeding window', async () => {
    const plant = makeFeedingPlant()
    const { result } = await renderJournal([plant])

    await result.current.fertilizePlant(plant)

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update).toHaveBeenCalledWith(1, {
      lastFertilizedAt: new Date(winterNow).toISOString(),
    })
  })

  it('leaves a plant untouched outside its feeding window', async () => {
    const plant = makeFeedingPlant()
    const { result } = await renderJournal([plant], summerClock)

    await result.current.fertilizePlant(plant)

    expect(mocks.update).not.toHaveBeenCalled()
    expect(result.current.actionError).toBe('')
  })

  it('leaves a plant with no feeding schedule untouched', async () => {
    const plant = makePlant({ id: 2 })
    const { result } = await renderJournal([plant])

    await result.current.fertilizePlant(plant)

    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('respects empty feeding windows even with a legacy interval', async () => {
    const plant = makePlant({
      id: 2,
      fertilizeEveryDays: 30,
      feedingSchedule: { windows: [] },
    })
    const { result } = await renderJournal([plant])

    await result.current.fertilizePlant(plant)

    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('exposes the next watering label from the resolved schedule', async () => {
    const plant = makePlant({
      id: 3,
      lastWateredAt: '2026-01-01T12:00:00.000Z',
      waterEveryDays: 3,
    })
    const { result } = await renderJournal([plant])

    expect(result.current.nextWateringLabel).toBe('Due now')
  })
})
