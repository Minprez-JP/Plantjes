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
  render(
    <ScheduleDialog
      plant={makePlant(overrides)}
      type={type}
      error=""
      onClose={onClose}
      onSave={onSave}
    />,
  )
  return { onClose, onSave }
}

function windowGroup(index: number) {
  return screen.getByRole('group', { name: `Window ${index}` })
}

function fillWindow(index: number, values: {
  startMonth: string
  startDay: string
  endMonth: string
  endDay: string
  interval: string
}) {
  const group = windowGroup(index)
  fireEvent.change(within(group).getByLabelText('Start month'), { target: { value: values.startMonth } })
  fireEvent.change(within(group).getByLabelText('Start day'), { target: { value: values.startDay } })
  fireEvent.change(within(group).getByLabelText('End month'), { target: { value: values.endMonth } })
  fireEvent.change(within(group).getByLabelText('End day'), { target: { value: values.endDay } })
  fireEvent.change(within(group).getByLabelText(/^every/i), { target: { value: values.interval } })
}

describe('ScheduleDialog', () => {
  it('edits a watering override and adds another annual window', async () => {
    const { onSave } = renderDialog({
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(screen.getByText('Water every 28 days from 1 September to 31 March')).toBeTruthy()
    expect((within(windowGroup(1)).getByLabelText('Start month') as HTMLInputElement).value).toBe('9')
    expect((within(windowGroup(1)).getByLabelText(/^every/i) as HTMLInputElement).value).toBe('28')

    fireEvent.change(within(windowGroup(1)).getByLabelText(/^every/i), { target: { value: '21' } })
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fillWindow(2, {
      startMonth: '5',
      startDay: '1',
      endMonth: '5',
      endDay: '15',
      interval: '10',
    })

    expect(screen.getByText('Water every 21 days from 1 September to 31 March')).toBeTruthy()
    expect(screen.getByText('Water every 10 days from 1 May to 15 May')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      defaultIntervalDays: 14,
      windows: [
        { startDate: '09-01', endDate: '03-31', intervalDays: 21 },
        { startDate: '05-01', endDate: '05-15', intervalDays: 10 },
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

    expect(within(screen.getByRole('list', { name: 'Schedule summary' })).getByText(/feeding is not tracked/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save feeding schedule/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ windows: [] }))
  })

  it('announces an invalid date and focuses that field', async () => {
    const { onSave } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fillWindow(1, {
      startMonth: '2',
      startDay: '30',
      endMonth: '3',
      endDay: '31',
      interval: '10',
    })

    const startDay = within(windowGroup(1)).getByLabelText('Start day') as HTMLInputElement
    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    expect(onSave).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/not valid for the selected month/i)
    await waitFor(() => expect(document.activeElement).toBe(startDay))
    expect(startDay.getAttribute('aria-invalid')).toBe('true')
  })

  it('rejects overlapping windows and focuses the overlapping window', async () => {
    const { onSave } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fillWindow(1, {
      startMonth: '3',
      startDay: '1',
      endMonth: '4',
      endDay: '30',
      interval: '10',
    })
    fillWindow(2, {
      startMonth: '4',
      startDay: '15',
      endMonth: '6',
      endDay: '30',
      interval: '14',
    })

    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    expect(onSave).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/cannot overlap/i)
    expect(within(windowGroup(2)).getByLabelText('Start month').getAttribute('aria-invalid')).toBe('true')
  })

  it('rejects a decimal interval and keeps the dialog open on a save error', async () => {
    const { onSave } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /add window/i }))
    fillWindow(1, {
      startMonth: '3',
      startDay: '1',
      endMonth: '8',
      endDay: '31',
      interval: '12.5',
    })

    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    expect(onSave).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toMatch(/whole number/i)
    expect(within(windowGroup(1)).getByLabelText(/^every/i).getAttribute('aria-invalid')).toBe('true')
  })

  it('closes on Escape and Cancel', () => {
    const { onClose } = renderDialog()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
