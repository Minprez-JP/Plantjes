// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CareSchedule } from '../../db'
import { makePlant } from '../../lib/__tests__/helpers'
import type { CareType } from '../../types'
import { ScheduleDialog } from '../ScheduleDialog'

afterEach(cleanup)

function renderDialog(
  overrides: Parameters<typeof makePlant>[0] = {},
  type: CareType = 'watering',
  onSave = vi.fn<(schedule: CareSchedule) => Promise<void>>().mockResolvedValue(undefined),
) {
  const onClose = vi.fn()
  const onTypeChange = vi.fn()
  render(
    <ScheduleDialog
      plant={makePlant(overrides)}
      type={type}
      error=""
      onTypeChange={onTypeChange}
      onClose={onClose}
      onSave={onSave}
    />,
  )
  return { onClose, onTypeChange, onSave }
}

function monthTrigger(index: number) {
  return screen.getByRole('button', {
    name: new RegExp(`window ${index} months`, 'i'),
  })
}

function chooseMonths(index: number, start: string, end: string) {
  fireEvent.click(monthTrigger(index))
  const panel = screen.getByRole('group', { name: `Window ${index} month range` })
  fireEvent.click(within(panel).getByRole('button', { name: new RegExp(`^${start}(,|$)`) }))
  fireEvent.click(within(panel).getByRole('button', { name: new RegExp(`^${end}(,|$)`) }))
}

describe('ScheduleDialog', () => {
  it('switches between the watering and feeding tabs', () => {
    const { onTypeChange } = renderDialog()

    const wateringTab = screen.getByRole('tab', { name: 'Watering' })
    const feedingTab = screen.getByRole('tab', { name: 'Feeding' })
    expect(wateringTab.getAttribute('aria-selected')).toBe('true')
    expect(feedingTab.getAttribute('aria-selected')).toBe('false')

    fireEvent.click(feedingTab)
    expect(onTypeChange).toHaveBeenCalledWith('feeding')

    feedingTab.focus()
    fireEvent.keyDown(feedingTab, { key: 'ArrowLeft' })
    expect(onTypeChange).toHaveBeenLastCalledWith('watering')
  })

  it('edits a watering override and adds another month range', async () => {
    const { onSave } = renderDialog({
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(screen.getByText('Water every 28 days from 1 September to 31 March')).toBeTruthy()
    expect(screen.getByRole('button', { name: /window 1 months: september – march/i })).toBeTruthy()
    expect(screen.queryByLabelText(/start day|end day/i)).toBeNull()

    fireEvent.change(within(screen.getByRole('group', { name: 'Window 1' })).getByLabelText(/^every/i), {
      target: { value: '21' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    chooseMonths(2, 'May', 'June')
    fireEvent.change(within(screen.getByRole('group', { name: 'Window 2' })).getByLabelText(/^every/i), {
      target: { value: '10' },
    })

    expect(screen.getByText('Water every 21 days from 1 September to 31 March')).toBeTruthy()
    expect(screen.getByText('Water every 10 days from 1 May to 30 June')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      defaultIntervalDays: 14,
      windows: [
        { startDate: '09-01', endDate: '03-31', intervalDays: 21 },
        { startDate: '05-01', endDate: '06-30', intervalDays: 10 },
      ],
    }))
  })

  it('removes feeding windows and saves an untracked schedule when none remain', async () => {
    const { onSave } = renderDialog({
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '08-31', intervalDays: 14 }],
      },
    }, 'feeding')

    expect(screen.queryByLabelText(/default interval/i)).toBeNull()
    expect(screen.getByText('Feed every 14 days from 1 March to 31 August')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /remove window 1 for test plant/i }))

    expect(
      within(screen.getByRole('list', { name: 'Schedule summary' }))
        .getByText(/feeding is not tracked/i),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save feeding schedule/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ windows: [] }))
  })

  it('announces a missing month and focuses the month picker', async () => {
    const { onSave } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    expect(onSave).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/choose a start month/i)
    const trigger = monthTrigger(1)
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(trigger.getAttribute('aria-invalid')).toBe('true')
  })

  it('shows one 12-month grid and keeps the picker open for adjustments', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fireEvent.click(monthTrigger(1))

    const panel = screen.getByRole('group', { name: 'Window 1 month range' })
    expect(within(panel).getAllByRole('button')).toHaveLength(12)

    fireEvent.click(within(panel).getByRole('button', { name: 'February' }))
    expect(
      within(panel).getByRole('button', { name: 'February, start month' }).getAttribute('aria-pressed'),
    ).toBe('true')

    fireEvent.click(within(panel).getByRole('button', { name: 'April' }))
    expect(screen.getByRole('group', { name: 'Window 1 month range' })).toBeTruthy()
    expect(monthTrigger(1).getAttribute('aria-label')).toContain('February – April')

    fireEvent.click(within(panel).getByRole('button', { name: 'May' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'May, start month' }))
    expect(monthTrigger(1).getAttribute('aria-label')).toContain('May – May')
    expect(screen.getByRole('group', { name: 'Window 1 month range' })).toBeTruthy()

    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('group', { name: 'Window 1 month range' })).toBeNull()
  })

  it('marks wrapped ranges and the months between their endpoints', () => {
    renderDialog({
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })
    fireEvent.click(monthTrigger(1))

    const panel = screen.getByRole('group', { name: 'Window 1 month range' })
    expect(
      within(panel).getByRole('button', { name: 'September, start month' }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(
      within(panel).getByRole('button', { name: 'March, end month' }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(
      within(panel).getByRole('button', { name: 'December, in range' }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(within(panel).getByRole('button', { name: 'July' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('rejects overlapping month ranges and focuses the overlapping window', async () => {
    const { onSave } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    chooseMonths(1, 'March', 'April')
    chooseMonths(2, 'April', 'June')
    fireEvent.change(within(screen.getByRole('group', { name: 'Window 1' })).getByLabelText(/^every/i), {
      target: { value: '10' },
    })
    fireEvent.change(within(screen.getByRole('group', { name: 'Window 2' })).getByLabelText(/^every/i), {
      target: { value: '14' },
    })

    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    expect(onSave).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/cannot overlap/i)
    const trigger = monthTrigger(2)
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(trigger.getAttribute('aria-invalid')).toBe('true')
  })

  it('rejects a decimal interval and keeps the dialog open on a save error', async () => {
    const { onSave } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    chooseMonths(1, 'March', 'August')
    fireEvent.change(within(screen.getByRole('group', { name: 'Window 1' })).getByLabelText(/^every/i), {
      target: { value: '12.5' },
    })

    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    expect(onSave).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/whole number/i)
    expect(
      within(screen.getByRole('group', { name: 'Window 1' }))
        .getByLabelText(/^every/i)
        .getAttribute('aria-invalid'),
    ).toBe('true')
  })

  it('closes the picker on Escape before closing the dialog', () => {
    const { onClose } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fireEvent.click(monthTrigger(1))
    const panel = screen.getByRole('group', { name: 'Window 1 month range' })
    const monthButton = within(panel).getByRole('button', { name: 'May' })
    monthButton.focus()

    fireEvent.keyDown(monthButton, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: 'Window 1 month range' })).toBeNull()
    expect(document.activeElement).toBe(monthTrigger(1))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on Cancel', () => {
    const { onClose } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
