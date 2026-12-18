import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarRange, ChevronDown } from 'lucide-react'
import {
  formatMonthRangeLabel,
  MONTH_OPTIONS,
} from '../lib/careSchedule'

interface MonthRangePickerProps {
  index: number
  startMonth: string
  endMonth: string
  onChange: (startMonth: string, endMonth: string) => void
  invalid?: boolean
  describedBy?: string
}

function coversMonth(month: string, start: string, end: string) {
  return start <= end
    ? month >= start && month <= end
    : month >= start || month <= end
}

/**
 * Year-free month range picker for recurring care windows. One 12-month grid
 * handles both clicks: pick a start month, then an end month. The parser turns
 * that range into the first day of the start month and last day of the end
 * month. Wrapped ranges such as September to March are supported.
 */
export function MonthRangePicker({
  index,
  startMonth,
  endMonth,
  onChange,
  invalid = false,
  describedBy,
}: MonthRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [draftStart, setDraftStart] = useState(startMonth)
  const [draftEnd, setDraftEnd] = useState(endMonth)
  const [hoverMonth, setHoverMonth] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const startField = `startMonth-${index}`
  const endField = `endMonth-${index}`
  const hasRange = Boolean(startMonth && endMonth)
  const rangeLabel = formatMonthRangeLabel(startMonth, endMonth)

  const selectingEnd = Boolean(draftStart) && !draftEnd
  const activeEnd = draftEnd || (selectingEnd ? hoverMonth : '')

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  function toggleOpen() {
    if (open) {
      setOpen(false)
      setHoverMonth('')
      return
    }
    setDraftStart(startMonth)
    setDraftEnd(endMonth)
    setHoverMonth('')
    setOpen(true)
  }

  function handleMonthClick(value: string) {
    if (!draftStart || draftEnd) {
      setDraftStart(value)
      setDraftEnd('')
      setHoverMonth('')
      return
    }

    setDraftEnd(value)
    setHoverMonth('')
    onChange(draftStart, value)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    setHoverMonth('')
    triggerRef.current?.focus()
  }

  return (
    <div
      ref={containerRef}
      className={open ? 'month-range-picker is-open' : 'month-range-picker'}
      onKeyDown={handleKeyDown}
    >
      <input type="hidden" name={startField} value={startMonth} />
      <input type="hidden" name={endField} value={endMonth} />
      <button
        ref={triggerRef}
        type="button"
        className={invalid ? 'month-range-trigger is-invalid' : 'month-range-trigger'}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Window ${index + 1} months: ${hasRange ? rangeLabel : 'not set'}`}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? describedBy : undefined}
        data-validation-field={`${startField} ${endField}`}
        onClick={toggleOpen}
      >
        <CalendarRange size={16} aria-hidden />
        <span className={hasRange ? 'month-range-value' : 'month-range-value is-placeholder'}>
          {hasRange ? rangeLabel : 'Choose months'}
        </span>
        <ChevronDown
          size={16}
          className={open ? 'month-range-chevron is-open' : 'month-range-chevron'}
          aria-hidden
        />
      </button>

      {open && (
        <div
          className="month-range-panel"
          id={panelId}
          role="group"
          aria-label={`Window ${index + 1} month range`}
        >
          <div className="month-grid">
            {MONTH_OPTIONS.map((month) => {
              const isStart = month.value === draftStart
              const isEnd = month.value === (draftEnd || (selectingEnd ? '' : ''))
              const inRange = draftStart && activeEnd
                ? coversMonth(month.value, draftStart, activeEnd)
                : isStart
              const isPreviewEnd = selectingEnd && month.value === hoverMonth
              const className = [
                'month-option',
                inRange ? 'is-in-range' : '',
                isStart || isEnd ? 'is-selected' : '',
                isPreviewEnd ? 'is-preview-end' : '',
              ].filter(Boolean).join(' ')
              const rangeDescription = isStart && isEnd
                ? ', selected month'
                : isStart
                  ? ', start month'
                  : isEnd
                    ? ', end month'
                    : inRange
                      ? ', in range'
                      : ''

              return (
                <button
                  key={month.value}
                  type="button"
                  className={className}
                  aria-pressed={inRange}
                  aria-label={`${month.label}${rangeDescription}`}
                  onMouseEnter={() => {
                    if (selectingEnd) setHoverMonth(month.value)
                  }}
                  onMouseLeave={() => {
                    if (selectingEnd) setHoverMonth('')
                  }}
                  onFocus={() => {
                    if (selectingEnd) setHoverMonth(month.value)
                  }}
                  onClick={() => handleMonthClick(month.value)}
                >
                  {month.label}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
