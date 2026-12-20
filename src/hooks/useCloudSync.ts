import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CloudSession } from '../lib/cloudAuth'
import { adoptCloudSnapshot, syncCloud } from '../lib/cloudSync'
import type { PlantRow } from '../types'

export interface CloudSyncStatus {
  syncing: boolean
  error: string
  lastSyncedAt: number | null
  conflicts: number
  rejected: number
  syncNow: () => Promise<void>
}

type CloudSyncState = Omit<CloudSyncStatus, 'syncNow'>

const SIGNATURE_FIELDS = [
  'name', 'species', 'environment', 'location', 'light', 'waterEveryDays', 'lastWateredAt',
  'wateringSchedule', 'fertilizerType', 'fertilizeEveryDays', 'lastFertilizedAt',
  'feedingSchedule', 'minTemperature', 'maxTemperature',
  'winterHardy', 'draftSensitive', 'minHumidity', 'maxHumidity', 'notes', 'createdAt',
  'edibility', 'toxicity', 'origin', 'soilDrainage', 'soilComposition', 'soilPh',
  'pruningTime', 'expectedHeightCm', 'heightAfterPruningCm', 'pruningNotes',
  'photoKeys', 'imageCloudDirty', 'imageCloudKey',
] as const

type SyncRunResult = Awaited<ReturnType<typeof syncCloud>> | null

function rowSignature(rows: PlantRow[]): string {
  return JSON.stringify(rows.map(({ plant }) => {
    const source = plant as unknown as Record<string, unknown>
    return [plant.id, plant.cloudSyncId, ...SIGNATURE_FIELDS.map((field) => source[field])]
  }))
}

export function useCloudSync(
  session: CloudSession | null,
  rows: PlantRow[],
  ensureSession: () => Promise<CloudSession | null>,
  enabled = true,
  onSynced?: () => Promise<void> | void,
): CloudSyncStatus {
  const [status, setStatus] = useState<CloudSyncState>({
    syncing: false,
    error: '',
    lastSyncedAt: null,
    conflicts: 0,
    rejected: 0,
  })
  const signature = useMemo(() => rowSignature(rows), [rows])
  const inFlight = useRef<Promise<SyncRunResult> | null>(null)

  const runSync = useCallback(async (isActive: () => boolean = () => true) => {
    setStatus((current) => ({ ...current, syncing: true, error: '' }))

    // Row edits can happen while a request is in flight. Serialize requests and
    // then continue from the latest state instead of racing cursor updates.
    if (inFlight.current) await inFlight.current.catch(() => null)
    if (!isActive()) return

    const request: Promise<SyncRunResult> = (async () => {
      const currentSession = await ensureSession()
      if (!currentSession) return null
      await adoptCloudSnapshot(currentSession)
      try {
        await onSynced?.()
      } catch {
        // A refresh failure must not turn a successful sync into an error.
      }
      return syncCloud(currentSession)
    })()
    inFlight.current = request

    try {
      const result = await request
      if (!isActive()) return
      if (!result) {
        setStatus({
          syncing: false,
          error: 'Your cloud session is no longer valid. Please sign in again.',
          lastSyncedAt: null,
          conflicts: 0,
          rejected: 0,
        })
        return
      }
      setStatus({
        syncing: false,
        error: result.rejected ? `${result.rejected} change(s) were rejected by the cloud service.` : '',
        lastSyncedAt: result.syncedAt,
        conflicts: result.conflicts,
        rejected: result.rejected,
      })
      // Sync writes photos and remote field values straight to Dexie, so the
      // journal state must be re-read for the new images to appear.
      try {
        await onSynced?.()
      } catch {
        // A refresh failure must not turn a successful sync into an error.
      }
    } catch (err) {
      if (!isActive()) return
      setStatus((current) => ({
        ...current,
        syncing: false,
        error: err instanceof Error ? err.message : 'Cloud sync failed.',
      }))
    } finally {
      if (inFlight.current === request) inFlight.current = null
    }
  }, [ensureSession, onSynced])

  useEffect(() => {
    if (!enabled || !session) {
      setStatus({ syncing: false, error: '', lastSyncedAt: null, conflicts: 0, rejected: 0 })
      return
    }

    let active = true
    void runSync(() => active)
    return () => { active = false }
  }, [enabled, session, signature, runSync])

  const syncNow = useCallback(async () => {
    if (!enabled || !session) return
    // Join an in-flight sync instead of queueing a duplicate run. The effect
    // above still runs again for any row change that happened meanwhile.
    if (inFlight.current) {
      await inFlight.current.catch(() => null)
      return
    }
    await runSync()
  }, [enabled, session, runSync])

  return { ...status, syncNow }
}
