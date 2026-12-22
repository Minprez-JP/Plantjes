import { useMemo, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Leaf,
  X,
} from 'lucide-react'
import type { Plant } from '../db'
import { useDialogFocus } from '../hooks/useDialogFocus'
import {
  projectCareCalendar,
  selectCareDayDetail,
  toLocalDayKey,
  type CareDayDetail,
  type CareLocationGroup,
} from '../lib/careCalendar'
import { formatResolvedCareDetail, resolveFeedingInterval, resolveWateringInterval } from '../lib/careSchedule'
import type { PlantRow } from '../types'
import { RoomWaterDialog } from './RoomWaterDialog'

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const MONTH_TITLE_FORMAT = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
const DAY_TITLE_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})

interface CareScheduleCalendarProps {
  rows: PlantRow[]
  loading?: boolean
  onWater: (plant: Plant) => void
  onWaterMany?: (plants: readonly Plant[]) => Promise<boolean>
  onFertilize: (plant: Plant) => void
}

interface CalendarMonthCell {
  key: string
  day: number
  wateringCount: number
  feedingCount: number
}

function pluralPlants(count: number) {
  return `${count} ${count === 1 ? 'plant' : 'plants'}`
}

function describeDayTasks(wateringCount: number, feedingCount: number) {
  const parts: string[] = []
  if (wateringCount > 0) parts.push(`${pluralPlants(wateringCount)} to water`)
  if (feedingCount > 0) parts.push(`${pluralPlants(feedingCount)} to feed`)
  return parts.length ? parts.join(', ') : 'No care tasks'
}

function sameCarePlant(first: Plant, second: Plant) {
  return first === second || (first.id !== undefined && first.id === second.id)
}

/**
 * Shared Care schedule view for the mobile Calendar tab and the desktop
 * sidebar. Both surfaces read the same `projectCareCalendar` totals and
 * `selectCareDayDetail` groups, so week counts, day cells, and care actions
 * cannot drift apart.
 */
export function CareScheduleCalendar({
  rows,
  loading = false,
  onWater,
  onWaterMany,
  onFertilize,
}: CareScheduleCalendarProps) {
  const today = new Date()
  const todayKey = toLocalDayKey(today)
  const [viewMonth, setViewMonth] = useState(() => ({
    year: today.getFullYear(),
    month: today.getMonth(),
  }))
  const [selectedDay, setSelectedDay] = useState(todayKey)
  const [detailDay, setDetailDay] = useState<string | null>(null)
  const [roomDialogOpen, setRoomDialogOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const weekRange = useMemo(() => {
    const [year, month, day] = todayKey.split('-').map(Number)
    const start = new Date(year, month - 1, day)
    return { start, end: new Date(year, month - 1, day + 6) }
  }, [todayKey])

  const weekTotals = useMemo(() => {
    const { days } = projectCareCalendar(rows, weekRange, Date.now())
    let watering = 0
    let feeding = 0
    for (const totals of days.values()) {
      watering += totals.wateringCount
      feeding += totals.feedingCount
    }
    return { watering, feeding }
  }, [rows, weekRange])

  const monthRange = useMemo(() => ({
    start: new Date(viewMonth.year, viewMonth.month, 1),
    end: new Date(viewMonth.year, viewMonth.month + 1, 0),
  }), [viewMonth.year, viewMonth.month])

  const monthCells = useMemo<Array<CalendarMonthCell | null>>(() => {
    const { days } = projectCareCalendar(rows, monthRange, Date.now())
    const leadingBlanks = Array.from(
      { length: new Date(viewMonth.year, viewMonth.month, 1).getDay() },
      () => null,
    )
    const cells: CalendarMonthCell[] = [...days.entries()].map(([key, totals]) => ({
      key,
      day: Number(key.slice(8, 10)),
      wateringCount: totals.wateringCount,
      feedingCount: totals.feedingCount,
    }))
    return [...leadingBlanks, ...cells]
  }, [rows, monthRange, viewMonth.year, viewMonth.month])

  const dayDetail = useMemo(
    () => detailDay ? selectCareDayDetail(rows, detailDay, Date.now()) : null,
    [rows, detailDay],
  )

  function shiftMonth(delta: number) {
    setViewMonth(({ year, month }) => {
      const next = new Date(year, month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  function goToToday() {
    const now = new Date()
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() })
    setSelectedDay(toLocalDayKey(now))
  }

  return (
    <section className="care-calendar-screen" aria-label="Care schedule">
      <header className="care-calendar-heading">
        <p className="eyebrow">CALENDAR</p>
        <h2>Care schedule</h2>
      </header>

      <section className="care-calendar-week" aria-labelledby="care-calendar-week-title">
        <h3 id="care-calendar-week-title">Tasks this week</h3>
        <p className="care-calendar-week-line is-water">
          <Droplets size={18} aria-hidden="true" />
          <span>{pluralPlants(weekTotals.watering)} {weekTotals.watering === 1 ? 'needs' : 'need'} watering</span>
        </p>
        <p className="care-calendar-week-line is-feed">
          <Leaf size={18} aria-hidden="true" />
          <span>{pluralPlants(weekTotals.feeding)} {weekTotals.feeding === 1 ? 'needs' : 'need'} feeding</span>
        </p>
      </section>

      <section className="care-calendar-month" aria-labelledby="care-calendar-month-title">
        <div className="care-calendar-month-header">
          <h3 id="care-calendar-month-title">
            {MONTH_TITLE_FORMAT.format(new Date(viewMonth.year, viewMonth.month, 1))}
          </h3>
          <div className="care-calendar-month-controls">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <button type="button" className="button button-outline" onClick={goToToday}>
              Today
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="care-calendar-weekdays" aria-hidden="true">
          {WEEKDAY_LABELS.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div className="care-calendar-grid">
          {monthCells.map((cell, index) => cell ? (
            <button
              key={cell.key}
              type="button"
              className={[
                'care-calendar-cell',
                cell.key === todayKey ? 'is-today' : '',
                selectedDay === cell.key ? 'is-selected' : '',
              ].filter(Boolean).join(' ')}
              aria-label={`${DAY_TITLE_FORMAT.format(new Date(viewMonth.year, viewMonth.month, cell.day))}: ${describeDayTasks(cell.wateringCount, cell.feedingCount)}`}
              aria-current={cell.key === todayKey ? 'date' : undefined}
              aria-pressed={selectedDay === cell.key}
              onClick={() => {
                setSelectedDay(cell.key)
                setDetailDay(cell.key)
              }}
            >
              <span className="care-calendar-day-number">{cell.day}</span>
              {cell.wateringCount > 0 && (
                <span className="care-calendar-count is-water">
                  <Droplets size={11} aria-hidden="true" />
                  <span>{cell.wateringCount}</span>
                </span>
              )}
              {cell.feedingCount > 0 && (
                <span className="care-calendar-count is-feed">
                  <Leaf size={11} aria-hidden="true" />
                  <span>{cell.feedingCount}</span>
                </span>
              )}
            </button>
          ) : <span key={`blank-${index}`} className="care-calendar-blank" aria-hidden="true" />)}
        </div>
        <p className="care-calendar-legend">
          <span className="is-water"><Droplets size={13} aria-hidden="true" /> Water</span>
          <span className="is-feed"><Leaf size={13} aria-hidden="true" /> Feed</span>
        </p>
        {loading && <p className="mobile-loading">Opening your plant journal...</p>}
        {notice && <p className="care-calendar-notice" role="status">{notice}</p>}
      </section>

      {dayDetail && (
        <CareScheduleDayDialog
          detail={dayDetail}
          todayKey={todayKey}
          onClose={() => setDetailDay(null)}
          onWater={onWater}
          onFertilize={onFertilize}
          onWaterRoom={onWaterMany ? () => {
            setDetailDay(null)
            setNotice('')
            setRoomDialogOpen(true)
          } : undefined}
        />
      )}

      {roomDialogOpen && onWaterMany && (
        <RoomWaterDialog
          rows={rows}
          onClose={() => setRoomDialogOpen(false)}
          onWaterMany={onWaterMany}
          onWatered={(count) => {
            setRoomDialogOpen(false)
            setNotice(`Watered ${count} ${count === 1 ? 'plant' : 'plants'}.`)
          }}
        />
      )}
    </section>
  )
}

interface CareScheduleDayDialogProps {
  detail: CareDayDetail
  todayKey: string
  onClose: () => void
  onWater: (plant: Plant) => void
  onFertilize: (plant: Plant) => void
  onWaterRoom?: () => void
}

function CareScheduleDayDialog({
  detail,
  todayKey,
  onClose,
  onWater,
  onFertilize,
  onWaterRoom,
}: CareScheduleDayDialogProps) {
  const dialogRef = useDialogFocus<HTMLElement>(onClose)
  const [year, month, day] = detail.day.split('-').map(Number)
  const date = new Date(year, month - 1, day)

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="plant-dialog mobile-filter-sheet care-schedule-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="care-calendar-day-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">CARE SCHEDULE</p>
            <h2 id="care-calendar-day-title">{DAY_TITLE_FORMAT.format(date)}</h2>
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

        <p className="dialog-intro">
          {describeDayTasks(detail.wateringCount, detail.feedingCount)}
        </p>

        {detail.locations.length === 0 ? (
          <div className="care-calendar-empty">
            <h3>No plants scheduled</h3>
            <p>Nothing needs care on this day.</p>
          </div>
        ) : (
          <div className="care-calendar-detail-groups">
            {detail.locations.map((group, index) => (
              <CareScheduleLocationGroup
                key={group.normalizedName}
                group={group}
                headingId={`care-calendar-location-${index}`}
                onWater={onWater}
                onFertilize={onFertilize}
              />
            ))}
          </div>
        )}

        {onWaterRoom && detail.wateringCount > 0 && detail.day === todayKey && (
          <footer className="dialog-footer">
            <div>
              <button type="button" className="button button-outline" onClick={onWaterRoom}>
                <Droplets size={16} aria-hidden="true" />
                Water a room
              </button>
            </div>
          </footer>
        )}
      </section>
    </div>
  )
}

function CareScheduleLocationGroup({
  group,
  headingId,
  onWater,
  onFertilize,
}: {
  group: CareLocationGroup
  headingId: string
  onWater: (plant: Plant) => void
  onFertilize: (plant: Plant) => void
}) {
  const summary = [
    `${group.wateringCount} to water`,
    ...(group.feedingCount > 0 ? [`${group.feedingCount} to feed`] : []),
  ].join(', ')

  return (
    <section className="care-calendar-location" aria-labelledby={headingId}>
      <h3 id={headingId}>
        <span>{group.location}</span>
        <small>{summary}</small>
      </h3>
      <ul className="care-calendar-plant-list">
        {group.rows.map(({ plant, now }) => {
          const watering = group.watering.some((row) => sameCarePlant(row.plant, plant))
          const feeding = group.feeding.some((row) => sameCarePlant(row.plant, plant))
          const detail = watering
            ? formatResolvedCareDetail(resolveWateringInterval(plant, new Date(now ?? Date.now())))
            : formatResolvedCareDetail(resolveFeedingInterval(plant, new Date(now ?? Date.now())))
          return (
            <li key={plant.id} className="care-calendar-row">
              <span className="care-calendar-copy">
                <strong>{plant.name}</strong>
                <small>{plant.location || plant.environment}</small>
              </span>
              <span className="care-calendar-detail">
                {[watering ? 'Water today' : '', feeding ? 'Feed today' : ''].filter(Boolean).join(' · ') || detail}
              </span>
              {(watering || feeding) && (
                <span className="care-calendar-actions">
                  {watering && (
                    <button
                      type="button"
                      className="care-calendar-done"
                      aria-label={`Mark ${plant.name} as watered`}
                      onClick={() => onWater(plant)}
                    >
                      <Check size={17} aria-hidden="true" />
                      <span>Watered</span>
                    </button>
                  )}
                  {feeding && (
                    <button
                      type="button"
                      className="care-calendar-done is-feed"
                      aria-label={`Mark ${plant.name} as fed`}
                      onClick={() => onFertilize(plant)}
                    >
                      <Check size={17} aria-hidden="true" />
                      <span>Fed</span>
                    </button>
                  )}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
