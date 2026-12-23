import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Droplets, X } from 'lucide-react'
import type { Plant } from '../db'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { formatResolvedCareDetail, resolveWateringInterval } from '../lib/careSchedule'
import { listPlantLocations, selectRoomRows } from '../lib/plants'
import type { PlantRow } from '../types'
import { FilterSelect } from './FilterSelect'

interface RoomWaterDialogProps {
  rows: PlantRow[]
  onClose: () => void
  onWaterMany: (plants: readonly Plant[]) => Promise<boolean>
  onWatered: (count: number) => void
}

/** Review every plant in a picked room, then confirm the ones to water. */
export function RoomWaterDialog({
  rows,
  onClose,
  onWaterMany,
  onWatered,
}: RoomWaterDialogProps) {
  const [room, setRoom] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<number>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const submittingRef = useRef(false)
  const dialogRef = useDialogFocus<HTMLElement>(onClose)

  const rooms = useMemo(
    () => listPlantLocations(rows.map(({ plant }) => plant)),
    [rows],
  )
  const roomOptions = useMemo(() => [
    { value: '', label: 'Choose a room' },
    ...rooms.map((name) => ({ value: name, label: name })),
  ], [rooms])

  const roomRows = useMemo(() => (room ? selectRoomRows(rows, room) : []), [room, rows])
  const targets = useMemo(
    () => roomRows
      .map(({ plant }) => plant)
      .filter((plant) => plant.id !== undefined && !excludedIds.has(plant.id)),
    [excludedIds, roomRows],
  )

  // When the sheet moves from the picker to the review list, the original
  // focused control is gone; keep keyboard focus inside the dialog.
  useEffect(() => {
    if (reviewing) dialogRef.current?.focus()
  }, [dialogRef, reviewing])

  const toggleExclusion = useCallback((plant: Plant) => {
    const id = plant.id
    if (id === undefined) return
    setExcludedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const backToPicker = useCallback(() => {
    setReviewing(false)
    setExcludedIds(new Set())
  }, [])

  const confirm = useCallback(async () => {
    if (submittingRef.current || targets.length === 0) return
    submittingRef.current = true
    setBusy(true)
    const ok = await onWaterMany(targets)
    submittingRef.current = false
    setBusy(false)
    if (ok) onWatered(targets.length)
  }, [onWaterMany, onWatered, targets])

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <section
        className="plant-dialog mobile-filter-sheet mobile-room-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-room-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">WATERING</p>
            <h2 id="mobile-room-title">{reviewing ? room : 'Water a room'}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            data-autofocus
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        {reviewing ? (
          <>
            <p className="dialog-intro">
              Leave out any plants you did not water, then confirm the rest.
            </p>
            <ul className="mobile-care-list mobile-room-list">
              {roomRows.map(({ plant, daysLeft, now }) => {
                const excluded = plant.id !== undefined && excludedIds.has(plant.id)
                return (
                  <li
                    key={plant.id}
                    className={excluded ? 'mobile-care-row is-excluded' : 'mobile-care-row'}
                  >
                    <span className="mobile-care-copy">
                      <strong>{plant.name}</strong>
                      <small>{plant.location || plant.environment}</small>
                    </span>
                    <span className="mobile-care-detail">
                      {daysLeft <= 0 ? 'Water today' : formatResolvedCareDetail(resolveWateringInterval(plant, new Date(now ?? Date.now())))}
                    </span>
                    <span className="mobile-room-status" aria-hidden="true">
                      {excluded ? 'Not watering' : 'Included'}
                    </span>
                    <button
                      type="button"
                      className="mobile-room-exclude"
                      aria-pressed={excluded}
                      aria-label={`Leave out ${plant.name}`}
                      onClick={() => toggleExclusion(plant)}
                    >
                      <X size={16} aria-hidden="true" />
                      <span>Leave out</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {targets.length === 0 && (
              <div className="mobile-empty mobile-room-empty">
                <h3>Nothing left to water</h3>
                <p>Put a plant back, or close this sheet to cancel.</p>
              </div>
            )}
            <footer className="dialog-footer">
              <div>
                <button type="button" className="button button-outline" onClick={backToPicker}>
                  Back
                </button>
                <button
                  type="button"
                  className="button button-primary mobile-room-confirm"
                  disabled={busy || targets.length === 0}
                  onClick={() => void confirm()}
                >
                  <Droplets size={16} aria-hidden="true" />
                  Water plants ({targets.length})
                </button>
              </div>
            </footer>
          </>
        ) : (
          <>
            <p className="dialog-intro">
              Choose a room to see all its plants, including ones that are not due yet.
            </p>
            <div className="mobile-filter-fields">
              <label className="mobile-filter-field">
                <span>Room</span>
                <FilterSelect
                  label="Choose a room"
                  value={room}
                  options={roomOptions}
                  onChange={(value) => setRoom(value)}
                />
              </label>
              {rooms.length === 0 && (
                <p className="mobile-room-empty">Add a room to a plant to water by room.</p>
              )}
            </div>
            <footer className="dialog-footer">
              <div>
                <button type="button" className="button button-outline" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={!room || roomRows.length === 0}
                  onClick={() => {
                    setExcludedIds(new Set())
                    setReviewing(true)
                  }}
                >
                  Review {roomRows.length} {roomRows.length === 1 ? 'plant' : 'plants'}
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  )
}
