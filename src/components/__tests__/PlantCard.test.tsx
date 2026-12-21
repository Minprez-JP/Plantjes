// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Plant } from '../../db'
import { makePlant } from '../../lib/__tests__/helpers'
import { PlantCard } from '../PlantCard'

afterEach(cleanup)

function renderCard(
  notes: string,
  overrides: Partial<Plant> = {},
  cardOverrides: Partial<Parameters<typeof PlantCard>[0]> = {},
) {
  const onEditCare = vi.fn()
  const onEditSchedule = vi.fn()
  render(
    <PlantCard
      plant={makePlant({ notes, ...overrides })}
      daysLeft={3}
      fertilizerDaysLeft={null}
      onWater={vi.fn()}
      onFertilize={vi.fn()}
      onEdit={vi.fn()}
      onEditCare={onEditCare}
      onEditSchedule={onEditSchedule}
      onOpenNote={vi.fn()}
      onDelete={vi.fn()}
      {...cardOverrides}
    />,
  )
  return { onEditCare, onEditSchedule }
}

describe('PlantCard note button', () => {
  it('shows a neutral add-note button when the note is empty', () => {
    renderCard('   ')

    const button = screen.getByRole('button', { name: /add note for test plant/i })
    expect(button.className).toBe('note-action')
    expect(button.querySelector('.note-action-dot')).toBeNull()
  })

  it('shows a prominent view-note button when a note is saved', () => {
    renderCard('Keep pinched')

    const button = screen.getByRole('button', { name: /view note for test plant/i })
    expect(button.className).toContain('has-note')
    expect(button.querySelector('.note-action-dot')).not.toBeNull()
  })
})

describe('PlantCard care details', () => {
  it('opens pruning details from the scissors icon without repeating them on the card', () => {
    const { onEditCare } = renderCard('', {
      pruningTime: 'Late winter',
      expectedHeightCm: 150,
      heightAfterPruningCm: 40,
    })

    expect(screen.queryByText(/prune: late winter/i)).toBeNull()
    expect(screen.queryByText(/grows to 150 cm/i)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /view pruning details for test plant/i }))
    expect(onEditCare).toHaveBeenCalledTimes(1)
  })

  it('omits the pruning icon when when-to-prune is not filled', () => {
    renderCard('', {
      expectedHeightCm: 150,
      heightAfterPruningCm: 40,
    })

    expect(screen.queryByRole('button', { name: /pruning details for test plant/i })).toBeNull()
    expect(screen.queryByText(/grows to 150 cm/i)).toBeNull()
  })
})

describe('PlantCard schedules', () => {
  const wateringSchedule = {
    defaultIntervalDays: 14,
    windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
  }

  it('shows only the interval resolved for the current date', () => {
    const winterNow = new Date(2026, 10, 15, 12).getTime()
    renderCard('', { wateringSchedule }, { now: winterNow })

    expect(screen.getByText('Every 28 days')).toBeTruthy()
    expect(screen.queryByText(/1 September to 31 March/)).toBeNull()
  })

  it('shows the default watering interval outside its override windows', () => {
    const summerNow = new Date(2026, 6, 15, 12).getTime()
    renderCard('', { wateringSchedule }, { now: summerNow })

    expect(screen.getByText('Every 14 days')).toBeTruthy()
  })

  it('shows Not scheduled outside a feeding window and hides the feed action', () => {
    const summerNow = new Date(2026, 6, 15, 12).getTime()
    renderCard('', {
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '05-31', intervalDays: 14 }],
      },
    }, { now: summerNow, fertilizerDaysLeft: null })

    expect(screen.getByText('Not scheduled')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /fertilize|feed now/i })).toBeNull()
  })

  it('shows the active feeding window and feed action during it', () => {
    const springNow = new Date(2026, 3, 15, 12).getTime()
    renderCard('', {
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '05-31', intervalDays: 14 }],
      },
    }, { now: springNow, fertilizerDaysLeft: 5 })

    expect(screen.getByText('Every 14 days')).toBeTruthy()
    expect(screen.queryByText(/1 March to 31 May/)).toBeNull()
    expect(screen.getByRole('button', { name: /fertilize/i })).toBeTruthy()
  })

  it('opens one calendar button for the combined care schedules editor', () => {
    const plantOverrides: Partial<Plant> = {
      wateringSchedule,
      feedingSchedule: {
        windows: [{ startDate: '03-01', endDate: '05-31', intervalDays: 14 }],
      },
    }
    const { onEditSchedule } = renderCard('', plantOverrides)

    expect(screen.getByRole('button', { name: /edit care schedules for test plant/i })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /watering schedule for test plant/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /feeding schedule for test plant/i })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /edit care schedules for test plant/i }))

    expect(onEditSchedule).toHaveBeenCalledTimes(1)
    expect(onEditSchedule.mock.calls[0]?.[1]).toBe('watering')
  })
})
