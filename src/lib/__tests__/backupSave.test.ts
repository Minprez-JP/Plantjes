// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  isNative: vi.fn(() => false),
}))

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ save: mocks.save }),
}))
vi.mock('../platform', () => ({ isNativeMobilePlatform: mocks.isNative }))

import { BACKUP_FORMAT, BACKUP_VERSION, downloadPlantjesBackup } from '../backup'
import type { Plant, PlantLocation } from '../../db'

const plants: Plant[] = []
const locations: PlantLocation[] = []

beforeEach(() => {
  mocks.save.mockReset()
  mocks.isNative.mockReset().mockReturnValue(false)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('downloadPlantjesBackup', () => {
  it('writes through the native plugin on Android and reports a real save', async () => {
    mocks.isNative.mockReturnValue(true)
    mocks.save.mockResolvedValue({ status: 'saved' })

    await expect(downloadPlantjesBackup(plants, locations, 'journal.plantjes'))
      .resolves.toBe('saved')

    expect(mocks.save).toHaveBeenCalledTimes(1)
    const request = mocks.save.mock.calls[0]?.[0] as { fileName: string; content: string }
    expect(request.fileName).toBe('journal.plantjes')
    expect(JSON.parse(request.content)).toMatchObject({ format: BACKUP_FORMAT, version: BACKUP_VERSION })
  })

  it('returns cancelled without reporting success when the Save-as picker is dismissed', async () => {
    mocks.isNative.mockReturnValue(true)
    mocks.save.mockResolvedValue({ status: 'cancelled' })

    await expect(downloadPlantjesBackup(plants, locations, 'journal.plantjes'))
      .resolves.toBe('cancelled')
  })

  it('rejects when the native plugin cannot write the file', async () => {
    mocks.isNative.mockReturnValue(true)
    mocks.save.mockResolvedValue({ status: 'failed', reason: 'error' })

    await expect(downloadPlantjesBackup(plants, locations, 'journal.plantjes'))
      .rejects.toThrow('could not be saved')
  })

  it('keeps the browser download flow on the web', async () => {
    vi.useFakeTimers()
    const createObjectURL = vi.fn(() => 'blob:plantjes-backup')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
    const click = vi.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(downloadPlantjesBackup(plants, locations, 'journal.plantjes'))
      .resolves.toBe('saved')

    expect(mocks.save).not.toHaveBeenCalled()
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:plantjes-backup')
  })
})
