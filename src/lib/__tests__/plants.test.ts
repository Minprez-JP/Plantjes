import { describe, expect, it } from 'vitest'
import { formatOverviewDate, nextFertilizedAt, nextWateredAt } from '../dates'
import {
  countTrackedFeeding,
  filterPlantRows,
  formatNextFeeding,
  formatNextWatering,
  listPlantLocations,
  selectDueRows,
  selectFertilizerDueRows,
  selectRoomRows,
  toPlantRows,
} from '../plants'
import type { PlantFilters } from '../../types'
import { NOW, NOW_ISO, makePlant } from './helpers'

const dueFeed = makePlant({
  id: 1,
  name: 'Due feed',
  fertilizeEveryDays: 30,
  lastFertilizedAt: '2025-12-01T12:00:00.000Z',
})
const upcoming = makePlant({
  id: 2,
  name: 'Upcoming',
  fertilizeEveryDays: 30,
  lastFertilizedAt: '2026-01-10T12:00:00.000Z',
})
const untracked = makePlant({ id: 3, name: 'Untracked' })
const missingTimestamp = makePlant({ id: 4, name: 'Missing timestamp', fertilizeEveryDays: 14 })

describe('toPlantRows', () => {
  it('precomputes both countdowns', () => {
    const rows = toPlantRows([dueFeed, upcoming, untracked, missingTimestamp], NOW)

    expect(rows.map((row) => row.fertilizerDaysLeft)).toEqual([-11, 29, null, 0])
  })
})

describe('selectFertilizerDueRows', () => {
  it('includes overdue and missing-timestamp plants, most overdue first', () => {
    const rows = toPlantRows([upcoming, missingTimestamp, untracked, dueFeed], NOW)

    expect(selectFertilizerDueRows(rows).map(({ plant }) => plant.name)).toEqual([
      'Due feed',
      'Missing timestamp',
    ])
  })
})

describe('countTrackedFeeding', () => {
  it('counts every plant with a feeding interval', () => {
    const rows = toPlantRows([dueFeed, upcoming, untracked, missingTimestamp], NOW)
    expect(countTrackedFeeding(rows)).toBe(3)
  })
})

describe('formatNextFeeding', () => {
  it('reports due now when any tracked plant is due', () => {
    const rows = toPlantRows([dueFeed, upcoming], NOW)
    expect(formatNextFeeding(rows, NOW)).toBe('Due now')
  })

  it('reports the earliest upcoming feeding date', () => {
    const rows = toPlantRows([upcoming], NOW)
    const expected = formatOverviewDate(nextFertilizedAt(upcoming, NOW)!)
    expect(formatNextFeeding(rows, NOW)).toBe(expected)
  })

  it('reports no schedule when nothing is tracked', () => {
    const rows = toPlantRows([untracked], NOW)
    expect(formatNextFeeding(rows, NOW)).toBe('Not scheduled')
  })
})

describe('formatNextWatering', () => {
  it('reports due now when any plant is due', () => {
    const plant = makePlant({
      id: 1,
      waterEveryDays: 3,
      lastWateredAt: '2026-01-01T12:00:00.000Z',
    })

    expect(formatNextWatering(toPlantRows([plant], NOW), NOW)).toBe('Due now')
  })

  it('reports the earliest upcoming watering date', () => {
    const plant = makePlant({
      id: 1,
      waterEveryDays: 7,
      lastWateredAt: '2026-01-08T12:00:00.000Z',
    })

    expect(formatNextWatering(toPlantRows([plant], NOW), NOW)).toBe(
      formatOverviewDate(nextWateredAt(plant, NOW)),
    )
  })

  it('reports no plants when the journal is empty', () => {
    expect(formatNextWatering(toPlantRows([], NOW), NOW)).toBe('No plants yet')
  })

  it('uses the active watering window for the next date', () => {
    const now = new Date(2026, 9, 1, 12).getTime()
    const plant = makePlant({
      id: 1,
      lastWateredAt: new Date(2026, 8, 25, 12).toISOString(),
      wateringSchedule: {
        defaultIntervalDays: 14,
        windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
      },
    })

    expect(formatNextWatering(toPlantRows([plant], now), now)).toBe(
      formatOverviewDate(new Date(2026, 9, 23, 12)),
    )
  })
})

describe('scheduled care rows', () => {
  const lastCare = new Date(2026, 0, 1, 12).toISOString()
  const seasonal = makePlant({
    id: 9,
    name: 'Seasonal',
    waterEveryDays: 7,
    lastWateredAt: lastCare,
    wateringSchedule: {
      defaultIntervalDays: 7,
      windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 28 }],
    },
    fertilizeEveryDays: 30,
    lastFertilizedAt: lastCare,
    feedingSchedule: {
      windows: [{ startDate: '09-01', endDate: '03-31', intervalDays: 14 }],
    },
  })

  it('uses window intervals and due lists inside the season', () => {
    const winterNow = new Date(2026, 0, 11, 12).getTime()
    const rows = toPlantRows([seasonal], winterNow)
    const [row] = rows

    expect(row.daysLeft).toBe(18)
    expect(row.fertilizerDaysLeft).toBe(4)
    expect(selectDueRows(rows)).toEqual([])
    expect(selectFertilizerDueRows(rows)).toEqual([])
  })

  it('uses the watering default and projects feeding to the next season', () => {
    const summerNow = new Date(2026, 6, 1, 12).getTime()
    const rows = toPlantRows([seasonal], summerNow)
    const [row] = rows

    expect(row.daysLeft).toBeLessThanOrEqual(0)
    expect(row.fertilizerDaysLeft).toBe(62)
    expect(selectDueRows(rows)).toHaveLength(1)
    expect(selectFertilizerDueRows(rows)).toEqual([])
    expect(formatNextFeeding(rows, summerNow)).toBe(
      formatOverviewDate(new Date(2026, 8, 1, 12)),
    )
  })
})

const basil = makePlant({
  id: 1,
  name: 'Basil',
  species: 'Ocimum basilicum',
  environment: 'Indoor',
  location: 'Kitchen',
  waterEveryDays: 7,
  lastWateredAt: '2026-01-01T12:00:00.000Z',
  fertilizeEveryDays: 30,
  lastFertilizedAt: '2025-12-01T12:00:00.000Z',
})
const fern = makePlant({
  id: 2,
  name: 'Fern',
  species: 'Nephrolepis',
  environment: 'Indoor',
  location: 'Bathroom',
  waterEveryDays: 10,
  lastWateredAt: NOW_ISO,
})
const rose = makePlant({
  id: 3,
  name: 'Rose',
  species: 'Rosa',
  environment: 'Outdoor',
  location: 'Garden',
  waterEveryDays: 5,
  lastWateredAt: '2026-01-09T12:00:00.000Z',
  fertilizeEveryDays: 30,
  lastFertilizedAt: '2026-01-10T12:00:00.000Z',
})
const mint = makePlant({
  id: 4,
  name: 'Mint',
  species: 'Mentha',
  environment: 'Indoor',
  location: ' kitchen ',
  waterEveryDays: 7,
  lastWateredAt: '2026-01-08T12:00:00.000Z',
  fertilizeEveryDays: 14,
  lastFertilizedAt: '2025-12-28T12:00:00.000Z',
})
const orchid = makePlant({
  id: 5,
  name: 'Orchid',
  species: 'Phalaenopsis',
  environment: 'Indoor',
  location: '',
  waterEveryDays: 7,
  lastWateredAt: '2025-12-20T12:00:00.000Z',
})

const filterRows = toPlantRows([basil, fern, rose, mint, orchid], NOW)

function names(filters: Partial<PlantFilters>) {
  return filterPlantRows(filterRows, {
    environment: 'All plants',
    location: '',
    care: 'Any care',
    query: '',
    ...filters,
  }).map(({ plant }) => plant.name)
}

describe('listPlantLocations', () => {
  it('deduplicates case-insensitively, omits empty locations, and sorts', () => {
    expect(listPlantLocations([basil, fern, rose, mint, orchid])).toEqual([
      'Bathroom',
      'Garden',
      'Kitchen',
    ])
  })
})

describe('selectRoomRows', () => {
  it('includes due and upcoming plants in the matching room', () => {
    expect(selectRoomRows(filterRows, 'Kitchen').map(({ plant }) => plant.name)).toEqual([
      'Basil',
      'Mint',
    ])
  })

  it('matches the room name case-insensitively and ignores outer whitespace', () => {
    expect(selectRoomRows(filterRows, '  KITCHEN ').map(({ plant }) => plant.name)).toEqual([
      'Basil',
      'Mint',
    ])
  })

  it('returns no rows for an unknown or empty room', () => {
    expect(selectRoomRows(filterRows, 'Greenhouse')).toEqual([])
    expect(selectRoomRows(filterRows, '  ')).toEqual([])
  })

  it('never includes plants without a room', () => {
    expect(selectRoomRows(filterRows, 'Kitchen').some(({ plant }) => plant.name === 'Orchid'))
      .toBe(false)
  })
})

describe('filterPlantRows', () => {
  it('keeps all plants sorted by soonest watering by default', () => {
    expect(names({})).toEqual(['Orchid', 'Basil', 'Rose', 'Mint', 'Fern'])
  })

  it('combines the environment and location filters', () => {
    expect(names({ environment: 'Indoors', location: 'Kitchen' })).toEqual([
      'Basil',
      'Mint',
    ])
  })

  it('matches locations case-insensitively and ignores surrounding whitespace', () => {
    expect(names({ location: '  KITCHEN ' })).toEqual(['Basil', 'Mint'])
  })

  it('filters plants whose watering is due', () => {
    expect(names({ care: 'Needs water' })).toEqual(['Orchid', 'Basil'])
  })

  it('filters tracked plants whose feeding is due', () => {
    expect(names({ care: 'Needs feeding' })).toEqual(['Basil', 'Mint'])
  })

  it('combines care, environment, location, and search filters', () => {
    expect(names({
      environment: 'Indoors',
      location: 'Kitchen',
      care: 'Needs water',
      query: 'ocimum',
    })).toEqual(['Basil'])
  })

  it('searches name, species, and location', () => {
    expect(names({ query: 'garden' })).toEqual(['Rose'])
    expect(names({ query: 'mentha' })).toEqual(['Mint'])
    expect(names({ query: 'orchid' })).toEqual(['Orchid'])
  })
})

