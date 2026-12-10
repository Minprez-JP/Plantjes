import { plantDatabase } from '../db'

/**
 * Remove every row that belongs to a journal on this device.
 *
 * Signing out on a shared device must leave nothing readable behind: plants
 * (including their photo blobs), locations, and the cloud cursor/outbox all
 * live in the same Dexie database. The tables are cleared inside one
 * transaction instead of deleting the database, so another open tab cannot
 * block the wipe and no caller has to reopen a closed connection.
 */
export async function clearLocalJournal(): Promise<void> {
  await plantDatabase.transaction(
    'rw',
    plantDatabase.plants,
    plantDatabase.locations,
    plantDatabase.syncState,
    plantDatabase.outbox,
    async () => {
      await plantDatabase.plants.clear()
      await plantDatabase.locations.clear()
      await plantDatabase.syncState.clear()
      await plantDatabase.outbox.clear()
    },
  )
}

/**
 * True when the journal on this device was synced with a cloud account. Used
 * only for the start-window warning: a web tab that was closed while signed in
 * keeps its local copy, and "Use local" would open it.
 */
export async function hasSyncedJournal(): Promise<boolean> {
  try {
    return (await plantDatabase.syncState.count()) > 0
  } catch {
    return false
  }
}
