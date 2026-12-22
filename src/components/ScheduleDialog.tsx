import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AlertCircle, Check, Info, Plus, Trash2, X } from 'lucide-react'
import type { CareSchedule, Plant } from '../db'
import { useDialogFocus } from '../hooks/useDialogFocus'
import {
  DEFAULT_WATERING_DAYS,
  MAX_CARE_SCHEDULE_WINDOWS,
} from '../lib/constants'
import {
  formatCareWindow,
  monthRangeDates,
  parseScheduleForm,
} from '../lib/careSchedule'
import type { CareType } from '../types'
import { MonthRangePicker } from './MonthRangePicker'

interface ScheduleDialogProps {
  plant: Plant
  type: CareType
  error: string
  onTypeChange: (type: CareType) => void
  onClose: () => void
  onSave: (schedule: CareSchedule) => Promise<void>
}

interface EditorWindow {
  key: number
  startMonth: string
  endMonth: string
  intervalDays: string
}

interface ScheduleIssue {
  error: string
  field: string
}

function initialWindows(plant: Plant, type: CareType): EditorWindow[] {
  const stored = type === 'watering'
    ? plant.wateringSchedule?.windows
    : plant.feedingSchedule?.windows
  if (!Array.isArray(stored)) return []

  return stored.map((window, index) => {
    const wholeYear = window.startDate === window.endDate
      || (window.startDate === '01-01' && window.endDate === '12-31')
    return {
      key: index + 1,
      startMonth: wholeYear ? '01' : window.startDate.slice(0, 2),
      endMonth: wholeYear ? '12' : window.endDate.slice(0, 2),
      intervalDays: String(window.intervalDays),
    }
  })
}

/**
 * One dialog edits either care schedule. The schedules are the only persisted
 * windows; the hook mirrors the active interval into legacy fields for the
 * surfaces that are still being migrated in #142.
 */
const CARE_TABS: readonly CareType[] = ['watering', 'feeding']

function careTabId(type: CareType) {
  return `care-tab-${type}`
}

export function ScheduleDialog({ plant, type, error, onTypeChange, onClose, onSave }: ScheduleDialogProps) {
  const isWatering = type === 'watering'
  const [defaultIntervalDays, setDefaultIntervalDays] = useState(String(
    plant.wateringSchedule?.defaultIntervalDays ?? plant.waterEveryDays ?? DEFAULT_WATERING_DAYS,
  ))
  const [windows, setWindows] = useState(() => initialWindows(plant, type))
  const [validation, setValidation] = useState<ScheduleIssue | null>(null)
  const [saving, setSaving] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const tabRefs = useRef<Record<CareType, HTMLButtonElement | null>>({ watering: null, feeding: null })
  const nextKey = useRef(windows.length + 1)
  const dialogRef = useDialogFocus<HTMLElement>(onClose)
  const message = validation?.error || error

  useEffect(() => {
    if (!validation) return
    const control = formRef.current?.querySelector<HTMLElement>(
      `[data-validation-field~="${validation.field}"]`,
    ) ?? formRef.current?.elements.namedItem(validation.field)
    if (control instanceof HTMLElement) control.focus()
  }, [validation])

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number

    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (index + 1) % CARE_TABS.length
        break
      case 'ArrowLeft':
        nextIndex = (index - 1 + CARE_TABS.length) % CARE_TABS.length
        break
      case 'Home':
        nextIndex = 0
        break
      case 'End':
        nextIndex = CARE_TABS.length - 1
        break
      default:
        return
    }

    event.preventDefault()
    const nextType = CARE_TABS[nextIndex]
    onTypeChange(nextType)
    tabRefs.current[nextType]?.focus()
  }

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
      endMonth: '',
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
    const dates = monthRangeDates(window.startMonth, window.endMonth)
    if (!dates || !/^\d+$/.test(window.intervalDays)) return []
    return [formatCareWindow({
      ...dates,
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
            <h2 id="schedule-dialog-title">Care schedules</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button>
        </div>

        <div className="form-tabs" role="tablist" aria-label="Care schedules">
          {CARE_TABS.map((tab, index) => (
            <button
              key={tab}
              ref={(node) => { tabRefs.current[tab] = node }}
              type="button"
              role="tab"
              id={careTabId(tab)}
              aria-selected={type === tab}
              aria-controls="schedule-dialog-panel"
              tabIndex={type === tab ? 0 : -1}
              className="form-tab"
              onClick={() => onTypeChange(tab)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              {tab === 'watering' ? 'Watering' : 'Feeding'}
            </button>
          ))}
        </div>

        <form
          ref={formRef}
          id="schedule-dialog-panel"
          role="tabpanel"
          aria-labelledby={careTabId(type)}
          onSubmit={handleSubmit}
          noValidate
        >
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
            {windows.map((window, index) => {
              const monthInvalid = validation?.field === `startMonth-${index}`
                || validation?.field === `endMonth-${index}`
              return (
                <div
                  className="schedule-window"
                  key={window.key}
                  role="group"
                  aria-labelledby={`schedule-window-title-${window.key}`}
                >
                  <div className="schedule-window-head">
                    <p className="schedule-window-title" id={`schedule-window-title-${window.key}`}>
                      Window {index + 1}
                    </p>
                    <button
                      type="button"
                      className="button button-quiet schedule-window-remove"
                      aria-label={`Remove window ${index + 1} for ${plant.name}`}
                      onClick={() => removeWindow(window.key)}
                    >
                      <Trash2 size={15} /> Remove
                    </button>
                  </div>

                  <div className="schedule-window-fields">
                    <div className="field schedule-month-field">
                      <span>Months <small>First to last day</small></span>
                      <MonthRangePicker
                        index={index}
                        startMonth={window.startMonth}
                        endMonth={window.endMonth}
                        onChange={(startMonth, endMonth) => updateWindow(window.key, {
                          startMonth,
                          endMonth,
                        })}
                        invalid={monthInvalid}
                        describedBy={monthInvalid ? 'schedule-dialog-error' : undefined}
                      />
                    </div>

                    <label className="field schedule-interval-field">
                      <span>Every <small>Days</small></span>
                      <span className="input-suffix">
                        <input
                          name={`intervalDays-${index}`}
                          type="number"
                          min="1"
                          max="365"
                          step="1"
                          value={window.intervalDays}
                          onChange={(event) => updateWindow(window.key, {
                            intervalDays: event.target.value,
                          })}
                          {...invalidProps(`intervalDays-${index}`)}
                        />
                        <span>days</span>
                      </span>
                    </label>
                  </div>
                </div>
              )
            })}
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
              {windows.length} of {MAX_CARE_SCHEDULE_WINDOWS} windows. A window wraps over New Year when its end month is earlier than its start month.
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
