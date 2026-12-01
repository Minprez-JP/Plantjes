import { useEffect, useMemo, useState } from 'react'
import type { CloudSession } from '../lib/cloudAuth'
import { syncCloud } from '../lib/cloudSync'
import type { PlantRow } from '../types'

export interface CloudSyncStatus {
  syncing: boolean
  error: string
  lastSyncedAt: number | null
  conflicts: number
  rejected: number
}

function rowSignature(rows: PlantRow[]): string {
  return rows.map(({ plant }) => [
    plant.id ?? '',
    plant.cloudSyncId ?? '',
    plant.name,
    plant.notes,
    plant.lastWateredAt,
    plant.lastFertilizedAt ?? '',
  ].join(':')).join('|')
}

export function useCloudSync(session: CloudSession | null, rows: PlantRow[]): CloudSyncStatus {
  const [status, setStatus] = useState<CloudSyncStatus>({
    syncing: false,
    error: '',
    lastSyncedAt: null,
    conflicts: 0,
    rejected: 0,
  })
  const signature = useMemo(() => rowSignature(rows), [rows])

  useEffect(() => {
    if (!session) {
      setStatus({ syncing: false, error: '', lastSyncedAt: null, conflicts: 0, rejected: 0 })
      return
    }

    let active = true
    setStatus((current) => ({ ...current, syncing: true, error: '' }))
    void syncCloud(session).then((result) => {
      if (!active) return
      setStatus({
        syncing: false,
        error: result.rejected ? `${result.rejected} change(s) were rejected by the cloud service.` : '',
        lastSyncedAt: result.syncedAt,
        conflicts: result.conflicts,
        rejected: result.rejected,
      })
    }).catch((err: unknown) => {
      if (!active) return
      setStatus((current) => ({
        ...current,
        syncing: false,
        error: err instanceof Error ? err.message : 'Cloud sync failed.',
      }))
    })

    return () => { active = false }
  }, [session, signature])

  return status
}
