import { describe, expect, it } from 'vitest'
import { EMPTY_PLANT_FORM } from '../plantForm'
import { buildPlantRecord } from '../plantRecord'
import type { PlantFormValues } from '../../types'
import { NOW_ISO, makePlant } from './helpers'

const FORM: PlantFormValues = {
  ...EMPTY_PLANT_FORM,
  name: 'Monstera',
  environment: 'Outdoor',
  minTemperature: -12,
}

describe('buildPlantRecord feeding fields', () => {
  it('stores a fertilizer type without starting a feeding schedule', () => {
    const record = buildPlantRecord({
      values: { ...FORM, fertilizerType: 'Liquid feed' },
      now: NOW_ISO,
    })

    expect(record.fertilizerType).toBe('Liquid feed')
    expect(record.fertilizeEveryDays).toBeUndefined()
    expect(record.feedingSchedule).toEqual({ windows: [] })
    expect(record.lastFertilizedAt).toBeUndefined()
  })

  it('preserves a legacy feeding schedule while changing only the type', () => {
    const previous = makePlant({
      fertilizeEveryDays: 30,
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
    })

    const record = buildPlantRecord({
      values: { ...FORM, fertilizerType: 'Organic feed' },
      previous,
      now: NOW_ISO,
    })

    expect(record.fertilizerType).toBe('Organic feed')
    expect(record.fertilizeEveryDays).toBe(30)
    expect(record.lastFertilizedAt).toBe('2026-01-01T12:00:00.000Z')
  })

  it('preserves feeding windows and the timestamp while changing only the type', () => {
    const feedingWindows = [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }]
    const previous = makePlant({
      fertilizeEveryDays: 30,
      fertilizerType: 'Liquid feed',
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
      feedingSchedule: { windows: feedingWindows },
    })

    const record = buildPlantRecord({
      values: { ...FORM, fertilizerType: 'Slow-release granules' },
      previous,
      now: NOW_ISO,
    })

    expect(record.fertilizerType).toBe('Slow-release granules')
    expect(record.feedingSchedule).toEqual({ windows: feedingWindows })
    expect(record.fertilizeEveryDays).toBe(14)
    expect(record.lastFertilizedAt).toBe('2026-01-01T12:00:00.000Z')
  })

  it('keeps an explicitly empty feeding schedule untracked while storing a type', () => {
    const previous = makePlant({
      fertilizeEveryDays: 30,
      feedingSchedule: { windows: [] },
    })

    const record = buildPlantRecord({
      values: { ...FORM, fertilizerType: 'Fertilizer spikes' },
      previous,
      now: NOW_ISO,
    })

    expect(record.fertilizerType).toBe('Fertilizer spikes')
    expect(record.feedingSchedule).toEqual({ windows: [] })
    expect(record.fertilizeEveryDays).toBeUndefined()
    expect(record.lastFertilizedAt).toBeUndefined()
  })
})

describe('buildPlantRecord', () => {
  it('preserves metadata when editing an existing plant', () => {
    const previous = makePlant({
      id: 7,
      createdAt: '2025-06-01T12:00:00.000Z',
      lastWateredAt: '2026-01-10T12:00:00.000Z',
      soilPh: 'Neutral',
      fertilizeEveryDays: 30,
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
    })

    const record = buildPlantRecord({
      values: {
        ...FORM,
        fertilizerType: 'Liquid feed',
        soilPh: 'Neutral',
      },
      previous,
      now: NOW_ISO,
    })

    expect(record.id).toBe(7)
    expect(record.createdAt).toBe('2025-06-01T12:00:00.000Z')
    expect(record.lastWateredAt).toBe('2026-01-10T12:00:00.000Z')
    expect(record.lastFertilizedAt).toBe('2026-01-01T12:00:00.000Z')
    expect(record.soilPh).toBe('Neutral')
    expect(record.winterHardy).toBe(true)
    expect(record.imageOptimized).toBe(false)
  })

  it('preserves the note managed by the note dialog', () => {
    const previous = makePlant({ notes: 'Keep pinched\nWater less in winter' })

    const record = buildPlantRecord({
      values: FORM,
      previous,
      now: NOW_ISO,
    })

    expect(record.notes).toBe('Keep pinched\nWater less in winter')
  })

  it('starts a new plant with an empty note', () => {
    const record = buildPlantRecord({ values: FORM, now: NOW_ISO })

    expect(record.notes).toBe('')
  })

  it('writes soil values from the form and can clear them', () => {
    const previous = makePlant({
      id: 7,
      soilComposition: 'Loam',
      soilPh: 'Neutral',
      soilDrainage: 'Well-draining',
    })

    const updated = buildPlantRecord({
      values: { ...FORM, soilPh: 'Acidic' },
      previous,
      now: NOW_ISO,
    })
    const cleared = buildPlantRecord({
      values: FORM,
      previous,
      now: NOW_ISO,
    })

    expect(updated.soilPh).toBe('Acidic')
    expect(updated.soilComposition).toBeUndefined()
    expect(updated.soilDrainage).toBeUndefined()
    expect(cleared.soilPh).toBeUndefined()
    expect(cleared.soilComposition).toBeUndefined()
    expect(cleared.soilDrainage).toBeUndefined()
  })

  it('writes pruning care fields from the form and can clear them', () => {
    const previous = makePlant({
      id: 7,
      pruningTime: 'Winter',
      expectedHeightCm: 100,
      heightAfterPruningCm: 30,
      pruningNotes: 'Old instructions',
    })

    const updated = buildPlantRecord({
      values: {
        ...FORM,
        pruningTime: 'Spring',
        expectedHeightCm: 120,
        heightAfterPruningCm: 50,
        pruningNotes: 'New instructions',
      },
      previous,
      now: NOW_ISO,
    })
    const cleared = buildPlantRecord({ values: FORM, previous, now: NOW_ISO })

    expect(updated.pruningTime).toBe('Spring')
    expect(updated.expectedHeightCm).toBe(120)
    expect(updated.heightAfterPruningCm).toBe(50)
    expect(updated.pruningNotes).toBe('New instructions')
    expect(cleared.pruningTime).toBe('')
    expect(cleared.expectedHeightCm).toBeUndefined()
    expect(cleared.heightAfterPruningCm).toBeUndefined()
    expect(cleared.pruningNotes).toBe('')
  })

  it('initializes timestamps for a new plant', () => {
    const record = buildPlantRecord({
      values: { ...FORM, environment: 'Indoor', minTemperature: undefined },
      now: NOW_ISO,
    })

    expect(record.id).toBeUndefined()
    expect(record.createdAt).toBe(NOW_ISO)
    expect(record.lastWateredAt).toBe(NOW_ISO)
    expect(record.lastFertilizedAt).toBeUndefined()
    expect(record.winterHardy).toBe(false)
    expect(record.imageOptimized).toBe(false)
  })

  it('creates the watering schedule from the form interval and leaves feeding untracked', () => {
    const record = buildPlantRecord({
      values: {
        ...FORM,
        waterEveryDays: 21,
        fertilizerType: 'Liquid feed',
      },
      now: NOW_ISO,
    })

    expect(record.wateringSchedule).toEqual({ defaultIntervalDays: 21, windows: [] })
    expect(record.feedingSchedule).toEqual({ windows: [] })
    expect(record.fertilizerType).toBe('Liquid feed')
    expect(record.fertilizeEveryDays).toBeUndefined()
    expect(record.lastFertilizedAt).toBeUndefined()
  })

  it('preserves watering windows while updating the default interval', () => {
    const wateringWindows = [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }]
    const previous = makePlant({
      waterEveryDays: 14,
      wateringSchedule: { defaultIntervalDays: 14, windows: wateringWindows },
    })

    const record = buildPlantRecord({
      values: { ...FORM, waterEveryDays: 21 },
      previous,
      now: NOW_ISO,
    })

    expect(record.waterEveryDays).toBe(21)
    expect(record.wateringSchedule).toEqual({
      defaultIntervalDays: 21,
      windows: wateringWindows,
    })
  })

  it('preserves feeding windows while the add/edit form updates other fields', () => {
    const feedingWindows = [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }]
    const previous = makePlant({
      fertilizeEveryDays: 30,
      fertilizerType: 'Liquid feed',
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
      feedingSchedule: { windows: feedingWindows },
    })

    const record = buildPlantRecord({
      values: {
        ...FORM,
        waterEveryDays: 7,
        fertilizerType: 'Liquid feed',
      },
      previous,
      now: NOW_ISO,
    })

    expect(record.feedingSchedule).toEqual({ windows: feedingWindows })
    expect(record.fertilizeEveryDays).toBe(14)
    expect(record.lastFertilizedAt).toBe('2026-01-01T12:00:00.000Z')
  })

  it('clears the fertilizer type without changing the saved feeding schedule', () => {
    const feedingWindows = [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }]
    const previous = makePlant({
      fertilizeEveryDays: 30,
      fertilizerType: 'Liquid feed',
      lastFertilizedAt: '2026-01-01T12:00:00.000Z',
      feedingSchedule: { windows: feedingWindows },
    })

    const record = buildPlantRecord({ values: FORM, previous, now: NOW_ISO })

    expect(record.fertilizerType).toBeUndefined()
    expect(record.feedingSchedule).toEqual({ windows: feedingWindows })
    expect(record.fertilizeEveryDays).toBe(14)
    expect(record.lastFertilizedAt).toBe('2026-01-01T12:00:00.000Z')
  })

  it('keeps the optimized flag only while an image is stored', () => {
    const blob = new Blob(['photo'])

    const withImage = buildPlantRecord({
      values: FORM,
      now: NOW_ISO,
      imageBlob: blob,
      imageOptimized: true,
    })
    const withoutImage = buildPlantRecord({
      values: FORM,
      now: NOW_ISO,
      imageOptimized: true,
    })

    expect(withImage.imageOptimized).toBe(true)
    expect(withoutImage.imageOptimized).toBe(false)
  })

  it('preserves the cloud identity and synced photo key when the photo is unchanged', () => {
    const imageBlob = new Blob(['photo'])
    const previous = makePlant({
      id: 7,
      cloudSyncId: 'plant-1',
      imageBlob,
      photoKeys: ['accounts/a/plants/plant-1/photo-1.webp'],
      imageCloudKey: 'accounts/a/plants/plant-1/photo-1.webp',
      imageCloudDirty: false,
      photoUpload: {
        photoId: 'photo-1',
        key: 'accounts/a/plants/plant-1/photo-1.webp',
        url: 'https://uploads.example.test/object',
        headers: { 'content-type': 'image/webp' },
        expiresAt: Date.now() + 60_000,
        mime: 'image/webp',
        bytes: 5,
      },
    })

    const record = buildPlantRecord({
      values: FORM,
      previous,
      now: NOW_ISO,
      imageBlob,
      imageOptimized: true,
    })

    expect(record.cloudSyncId).toBe('plant-1')
    expect(record.photoKeys).toEqual(['accounts/a/plants/plant-1/photo-1.webp'])
    expect(record.imageCloudKey).toBe('accounts/a/plants/plant-1/photo-1.webp')
    expect(record.imageCloudDirty).toBe(false)
    expect(record.photoUpload?.photoId).toBe('photo-1')
  })

  it('marks a replaced photo for upload and keeps the previous key until it succeeds', () => {
    const previous = makePlant({
      id: 7,
      cloudSyncId: 'plant-1',
      imageBlob: new Blob(['old']),
      photoKeys: ['accounts/a/plants/plant-1/photo-1.webp'],
      imageCloudKey: 'accounts/a/plants/plant-1/photo-1.webp',
      imageCloudDirty: false,
    })

    const record = buildPlantRecord({
      values: FORM,
      previous,
      now: NOW_ISO,
      imageBlob: new Blob(['new']),
      imageOptimized: true,
    })

    expect(record.cloudSyncId).toBe('plant-1')
    expect(record.photoKeys).toEqual(['accounts/a/plants/plant-1/photo-1.webp'])
    expect(record.imageCloudDirty).toBe(true)
    expect(record.photoUpload).toBeUndefined()
  })

  it('clears the photo reference when the photo is removed', () => {
    const previous = makePlant({
      id: 7,
      cloudSyncId: 'plant-1',
      imageBlob: new Blob(['old']),
      photoKeys: ['accounts/a/plants/plant-1/photo-1.webp'],
      imageCloudKey: 'accounts/a/plants/plant-1/photo-1.webp',
      imageCloudDirty: true,
    })

    const record = buildPlantRecord({
      values: FORM,
      previous,
      now: NOW_ISO,
      imageOptimized: true,
    })

    expect(record.cloudSyncId).toBe('plant-1')
    expect(record.photoKeys).toBeUndefined()
    expect(record.imageCloudKey).toBeUndefined()
    expect(record.imageCloudDirty).toBeUndefined()
    expect(record.photoUpload).toBeUndefined()
  })
})
