import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, Check, Info, Plus, Trash2, X } from 'lucide-react'
import type { CareSchedule, Plant } from '../db'
import { useDialogFocus } from '../hooks/useDialogFocus'
import {
  DEFAULT_WATERING_DAYS,
  MAX_CARE_SCHEDULE_WINDOWS,
} from '../lib/constants'
import {
  formatCareWindow,
  isValidMonthDay,
  parseScheduleForm,
} from '../lib/careSchedule'
import type { CareType } from '../types'

interface ScheduleDialogProps {
  plant: Plant
  type: CareType
  error: string
  onClose: () => void
  onSave: (schedule: CareSchedule) => Promise<void>
}

interface EditorWindow {
  key: number
  startMonth: string
  startDay: string
  endMonth: string
  endDay: string
  intervalDays: string
}

interface ScheduleIssue {
  error: string
  field: string
}

function numberText(value: string) {
  return value ? String(Number(value)) : ''
}

function initialWindows(plant: Plant, type: CareType): EditorWindow[] {
  const stored = type === 'watering'
    ? plant.wateringSchedule?.windows
    : plant.feedingSchedule?.windows
  if (!Array.isArray(stored)) return []

  return stored.map((window, index) => {
    const [startMonth = '', startDay = ''] = window.startDate.split('-')
    const [endMonth = '', endDay = ''] = window.endDate.split('-')
    return {
      key: index + 1,
      startMonth: numberText(startMonth),
      startDay: numberText(startDay),
      endMonth: numberText(endMonth),
      endDay: numberText(endDay),
      intervalDays: String(window.intervalDays),
    }
  })
}

function monthDay(month: string, day: string) {
  if (!month || !day) return ''
  return `${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

/**
 * One dialog edits either care schedule. The schedules are the only persisted
 * windows; the hook mirrors the active interval into legacy fields for the
 * surfaces that are still being migrated in #142.
 */
export function ScheduleDialog({ plant, type, error, onClose, onSave }: ScheduleDialogProps) {
  const isWatering = type === 'watering'
  const [defaultIntervalDays, setDefaultIntervalDays] = useState(String(
    plant.wateringSchedule?.defaultIntervalDays ?? plant.waterEveryDays ?? DEFAULT_WATERING_DAYS,
  ))
  const [windows, setWindows] = useState(() => initialWindows(plant, type))
  const [validation, setValidation] = useState<ScheduleIssue | null>(null)
  const [saving, setSaving] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const nextKey = useRef(windows.length + 1)
  const dialogRef = useDialogFocus<HTMLElement>(onClose)
  const message = validation?.error || error

  useEffect(() => {
    if (!validation) return
    const control = formRef.current?.elements.namedItem(validation.field)
    if (control instanceof HTMLElement) control.focus()
  }, [validation])

  function invalidProps(field: string) {
    if (validation?.field !== field) return {}
    return {
      'aria-invalid': true,
      'aria-describedby': 'schedule-dialog-error',
    }
  }

  function updateWindow(key: number, patch: Partial<EditorWindow>) {
    setWindows((current) => current.map((window) => (
      window.key === key ? { ...window, ...patch } : window
    )))
  }

  function addWindow() {
    if (windows.length >= MAX_CARE_SCHEDULE_WINDOWS) return
    setValidation(null)
    setWindows((current) => [...current, {
      key: nextKey.current++,
      startMonth: '',
      startDay: '',
      endMonth: '',
      endDay: '',
      intervalDays: '',
    }])
  }

  function removeWindow(key: number) {
    setValidation(null)
    setWindows((current) => current.filter((window) => window.key !== key))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = parseScheduleForm(type, new FormData(event.currentTarget))
    if (!result.ok) {
      setValidation({ error: result.error, field: result.field })
      return
    }

    setValidation(null)
    setSaving(true)
    try {
      await onSave(result.schedule)
    } finally {
      setSaving(false)
    }
  }

  const summary = windows.flatMap((window) => {
    const start = monthDay(window.startMonth, window.startDay)
    const end = monthDay(window.endMonth, window.endDay)
    if (!isValidMonthDay(start) || !isValidMonthDay(end)) return []
    if (!/^\d+$/.test(window.intervalDays)) return []
    return [formatCareWindow({
      startDate: start,
      endDate: end,
      intervalDays: Number(window.intervalDays),
    }, type)]
  })
  if (summary.length === 0 && isWatering && /^\d+$/.test(defaultIntervalDays)) {
    summary.push(`Water every ${defaultIntervalDays} days all year`)
  }
  if (summary.length === 0 && !isWatering) {
    summary.push('Feeding is not tracked. Add a window to start tracking it.')
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="plant-dialog schedule-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-dialog-title"
        tabIndex={-1}
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">RECURRING CARE</p>
            <h2 id="schedule-dialog-title">{isWatering ? 'Watering schedule' : 'Feeding schedule'}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <p className="dialog-intro">
            {isWatering
              ? `${plant.name} uses a default watering interval. Add windows to override it during part of the year.`
              : `${plant.name} is fed only inside its windows. With no windows, feeding is not tracked.`}
          </p>

          <input type="hidden" name="windowCount" value={windows.length} />

          {isWatering && (
            <div className="form-grid schedule-default">
              <label className="field field-wide">
                <span>Default interval <small>Used outside every window</small></span>
                <span className="input-suffix">
                  <input
                    name="defaultIntervalDays"
                    type="number"
                    min="1"
                    max="365"
                    step="1"
                    value={defaultIntervalDays}
                    data-autofocus
                    onChange={(event) => setDefaultIntervalDays(event.target.value)}
                    {...invalidProps('defaultIntervalDays')}
                  />
                  <span>days</span>
                </span>
              </label>
            </div>
          )}

          <div className="schedule-windows">
            {windows.map((window, index) => (
              <div
                className="schedule-window"
                key={window.key}
                role="group"
                aria-labelledby={`schedule-window-title-${window.key}`}
              >
                <p className="schedule-window-title" id={`schedule-window-title-${window.key}`}>
                  Window {index + 1}
                </p>
                <label className="field">
                  <span>Start month</span>
                  <input
                    name={`startMonth-${index}`}
                    type="number"
                    min="1"
                    max="12"
                    step="1"
                    value={window.startMonth}
                    onChange={(event) => updateWindow(window.key, { startMonth: event.target.value })}
                    {...invalidProps(`startMonth-${index}`)}
                  />
                </label>
                <label className="field">
                  <span>Start day</span>
                  <input
                    name={`startDay-${index}`}
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={window.startDay}
                    onChange={(event) => updateWindow(window.key, { startDay: event.target.value })}
                    {...invalidProps(`startDay-${index}`)}
                  />
                </label>
                <label className="field">
                  <span>End month</span>
                  <input
                    name={`endMonth-${index}`}
                    type="number"
                    min="1"
                    max="12"
                    step="1"
                    value={window.endMonth}
                    onChange={(event) => updateWindow(window.key, { endMonth: event.target.value })}
                    {...invalidProps(`endMonth-${index}`)}
                  />
                </label>
                <label className="field">
                  <span>End day</span>
                  <input
                    name={`endDay-${index}`}
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={window.endDay}
                    onChange={(event) => updateWindow(window.key, { endDay: event.target.value })}
                    {...invalidProps(`endDay-${index}`)}
                  />
                </label>
                <label className="field">
                  <span>Every <small>Days</small></span>
                  <input
                    name={`intervalDays-${index}`}
                    type="number"
                    min="1"
                    max="365"
                    step="1"
                    value={window.intervalDays}
                    onChange={(event) => updateWindow(window.key, { intervalDays: event.target.value })}
                    {...invalidProps(`intervalDays-${index}`)}
                  />
                </label>
                <button
                  type="button"
                  className="button button-quiet schedule-window-remove"
                  aria-label={`Remove window ${index + 1} for ${plant.name}`}
                  onClick={() => removeWindow(window.key)}
                >
                  <Trash2 size={15} /> Remove
                </button>
              </div>
            ))}
          </div>

          <div className="schedule-add-row">
            <button
              type="button"
              className="button button-outline"
              data-autofocus={!isWatering && windows.length === 0 ? true : undefined}
              disabled={windows.length >= MAX_CARE_SCHEDULE_WINDOWS}
              onClick={addWindow}
            >
              <Plus size={16} /> Add window
            </button>
            <span>
              {windows.length} of {MAX_CARE_SCHEDULE_WINDOWS} windows. Equal start and end dates cover the whole year.
            </span>
          </div>

          <div className="schedule-preview">
            <p className="care-view-label">Saved behavior</p>
            <ul className="schedule-summary" aria-label="Schedule summary">
              {summary.map((text, index) => <li key={`${index}-${text}`}>{text}</li>)}
            </ul>
          </div>

          {message && (
            <p className="form-error" id="schedule-dialog-error" role="alert">
              <AlertCircle size={14} aria-hidden />
              <span>{message}</span>
            </p>
          )}

          <div className="dialog-footer">
            <span><Info size={14} /> Saved to this device</span>
            <div>
              <button type="button" className="button button-quiet" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={saving}>
                <Check size={16} /> Save {isWatering ? 'watering' : 'feeding'} schedule
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  )
}
