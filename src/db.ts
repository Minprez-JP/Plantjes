import Dexie, { type Table } from 'dexie'

export type PlantEnvironment = 'Indoor' | 'Outdoor'
export type SoilDrainage = 'Well-draining' | 'Moisture-retentive' | 'Slow-draining'
export type SoilComposition =
  | 'Universal potting mix'
  | 'Soil-based mix'
  | 'Peat-free mix'
  | 'Coco coir'
  | 'Orchid bark mix'
  | 'Cactus & succulent mix'
  | 'Loam'
  | 'Sand'
export type SoilPh = 'Acidic' | 'Neutral' | 'Alkaline'
export type FertilizerType =
  | 'Liquid feed'
  | 'Water-soluble powder'
  | 'Slow-release granules'
  | 'Fertilizer spikes'
  | 'Organic feed'
export const WINTER_HARDY_THRESHOLD = -10

export interface PlantLocation {
  id?: number
  name: string
  normalizedName: string
}

export interface CloudPhotoUpload {
  photoId: string
  key: string
  url: string
  headers: Record<string, string>
  expiresAt: number
  mime: string
  bytes: number
}

/**
 * A recurring annual care window. Dates are `MM-DD` strings because the window
 * has no year and repeats; both ends are inclusive. A window whose end date is
 * earlier than its start date wraps over New Year.
 */
export interface CareScheduleWindow {
  startDate: string
  endDate: string
  intervalDays: number
}

/** A default interval plus any seasonal overrides for one care type. */
export interface CareSchedule {
  defaultIntervalDays?: number
  windows: CareScheduleWindow[]
}

export interface Plant {
  id?: number
  name: string
  species: string
  environment: PlantEnvironment
  location: string
  light: string
  waterEveryDays: number
  lastWateredAt: string
  wateringSchedule?: CareSchedule
  fertilizerType?: FertilizerType
  fertilizeEveryDays?: number
  lastFertilizedAt?: string
  /** Feeding is active only inside these windows; an empty list means untracked. */
  feedingSchedule?: CareSchedule
  minTemperature?: number
  maxTemperature?: number
  winterHardy: boolean
  draftSensitive: boolean
  minHumidity?: number
  maxHumidity?: number
  notes: string
  imageBlob?: Blob
  imageOptimized?: boolean
  /**
   * Cloud object keys for this plant, synced as plant metadata. The client
   * never builds S3 or CloudFront URLs from these values.
   */
  photoKeys?: string[]
  /** Local marker: imageBlob changed since the last successful cloud upload. */
  imageCloudDirty?: boolean
  /** Local marker: cloud key currently represented by imageBlob. */
  imageCloudKey?: string
  /** Local retry state for an upload in flight; never synced or exported. */
  photoUpload?: CloudPhotoUpload
  createdAt: string
  edibility: string
  toxicity: string
  origin: string
  soilDrainage?: SoilDrainage
  soilComposition?: SoilComposition
  soilPh?: SoilPh
  pruningTime?: string
  expectedHeightCm?: number
  heightAfterPruningCm?: number
  pruningNotes?: string
  /** Stable cloud identifier. Non-indexed, so it needs no Dexie version bump. */
  cloudSyncId?: string
}

export interface CloudSyncSnapshot {
  key: string
  accountId: string
  cursor: string
  updatedAt: number
  items: Record<string, {
    fields: Record<string, unknown>
    revisions: Record<string, number>
    deletedAt: number | null
  }>
}

export interface CloudOutboxChange {
  id?: number
  changeId: string
  accountId: string
  payload: Record<string, unknown>
  createdAt: number
}

// Retained from the pre-release name so existing journals keep loading.
// Changing this value requires a migration that copies the old database.
const DATABASE_NAME = 'tend-plant-journal'

class PlantDatabase extends Dexie {
  plants!: Table<Plant, number>
  locations!: Table<PlantLocation, number>
  syncState!: Table<CloudSyncSnapshot, string>
  outbox!: Table<CloudOutboxChange, number>

  constructor() {
    super(DATABASE_NAME)
    this.version(1).stores({
      plants: '++id, name, environment, location',
    })
    this.version(2).stores({
      plants: '++id, name, environment, location',
    })
    this.version(3).stores({
      plants: '++id, name, environment, location',
      locations: '++id, &normalizedName',
    })
    this.version(4).stores({
      plants: '++id, name, environment, location',
      locations: '++id, &normalizedName',
      syncState: 'key, accountId',
      outbox: '++id, changeId, accountId, syncId',
    })
  }
}

export const plantDatabase = new PlantDatabase()