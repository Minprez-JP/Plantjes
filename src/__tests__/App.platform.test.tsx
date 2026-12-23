// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '../App'
import type { Plant } from '../db'
import { usePlantJournal, type PlantJournal } from '../hooks/usePlantJournal'
import { setCloudApiBaseForTests } from '../lib/cloudAuth'
import { isNativeMobilePlatform } from '../lib/platform'
import { toPlantRows } from '../lib/plants'
import type { PlantRow } from '../types'

const calendarMock = vi.hoisted(() => ({
  openDeviceCareEvent: vi.fn(),
}))
const reminderMock = vi.hoisted(() => ({
  readReminderStatus: vi.fn(),
  requestReminderPermission: vi.fn(),
  setDailyReminderEnabled: vi.fn(),
  syncReminderSchedule: vi.fn().mockResolvedValue(undefined),
  takeReminderOpenRequest: vi.fn(),
}))
vi.mock('../lib/platform', () => ({ isNativeMobilePlatform: vi.fn() }))
vi.mock('../hooks/usePlantJournal', () => ({ usePlantJournal: vi.fn() }))
vi.mock('../lib/deviceCalendar', () => ({ openDeviceCareEvent: calendarMock.openDeviceCareEvent }))
vi.mock('../lib/reminderSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/reminderSettings')>()
  return {
    ...actual,
    readReminderStatus: reminderMock.readReminderStatus,
    requestReminderPermission: reminderMock.requestReminderPermission,
    setDailyReminderEnabled: reminderMock.setDailyReminderEnabled,
    syncReminderSchedule: reminderMock.syncReminderSchedule,
    takeReminderOpenRequest: reminderMock.takeReminderOpenRequest,
  }
})

function makePlant(overrides: Partial<Plant> = {}): Plant {
  return {
    id: 1,
    name: 'Monstera',
    species: 'Monstera deliciosa',
    environment: 'Indoor',
    location: 'Living room',
    light: 'Bright indirect',
    waterEveryDays: 7,
    lastWateredAt: '2026-11-01T00:00:00.000Z',
    winterHardy: false,
    draftSensitive: false,
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    edibility: 'No',
    toxicity: 'No',
    origin: 'Mexico',
    ...overrides,
  }
}

const waterRow: PlantRow = {
  plant: makePlant(),
  daysLeft: -2,
  fertilizerDaysLeft: null,
}

const feedRow: PlantRow = {
  plant: makePlant({
    id: 2,
    name: 'Ficus',
    species: 'Ficus elastica',
    fertilizeEveryDays: 30,
    lastFertilizedAt: '2026-10-01T00:00:00.000Z',
  }),
  daysLeft: 3,
  fertilizerDaysLeft: -1,
}

const kitchenRow: PlantRow = {
  plant: makePlant({
    id: 3,
    name: 'Pothos',
    species: 'Epipremnum aureum',
    location: 'Kitchen',
    lastWateredAt: '2026-11-20T00:00:00.000Z',
  }),
  daysLeft: 5,
  fertilizerDaysLeft: null,
}

function makeJournal(overrides: Partial<PlantJournal> = {}): PlantJournal {
  return {
    rows: [waterRow, feedRow],
    dueRows: [waterRow],
    dueFeedRows: [feedRow],
    feedingTrackedCount: 1,
    nextWateringLabel: 'Due now',
    nextFeedingLabel: 'Overdue',
    loading: false,
    loadError: '',
    actionError: '',
    locations: [],
    formOpen: false,
    editingPlant: null,
    saveError: '',
    carePlant: null,
    careError: '',
    schedulePlant: null,
    scheduleType: null,
    scheduleError: '',
    notePlant: null,
    noteError: '',
    exportOpen: false,
    exportError: '',
    importOpen: false,
    importError: '',
    openNewPlant: vi.fn(),
    openEditPlant: vi.fn(),
    closeForm: vi.fn(),
    savePlant: vi.fn().mockResolvedValue(undefined),
    addLocation: vi.fn().mockResolvedValue({
      ok: true,
      location: { name: 'Living room', normalizedName: 'living room' },
    }),
    openCareDetails: vi.fn(),
    closeCareDetails: vi.fn(),
    saveCare: vi.fn().mockResolvedValue(undefined),
    openSchedule: vi.fn(),
    closeSchedule: vi.fn(),
    saveSchedule: vi.fn().mockResolvedValue(undefined),
    openNote: vi.fn(),
    closeNote: vi.fn(),
    saveNote: vi.fn().mockResolvedValue(undefined),
    openExport: vi.fn(),
    closeExport: vi.fn(),
    exportJournal: vi.fn().mockResolvedValue(true),
    openImport: vi.fn(),
    closeImport: vi.fn(),
    importJournal: vi.fn().mockResolvedValue(true),
    reloadPlants: vi.fn().mockResolvedValue(undefined),
    clearJournalState: vi.fn(),
    waterPlant: vi.fn().mockResolvedValue(undefined),
    waterPlants: vi.fn().mockResolvedValue(true),
    fertilizePlant: vi.fn().mockResolvedValue(undefined),
    removePlant: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

let journal: PlantJournal

beforeEach(() => {
  journal = makeJournal()
  vi.mocked(usePlantJournal).mockReturnValue(journal)
  vi.mocked(isNativeMobilePlatform).mockReturnValue(false)
  reminderMock.readReminderStatus.mockReset()
  reminderMock.requestReminderPermission.mockReset()
  reminderMock.setDailyReminderEnabled.mockReset()
  reminderMock.syncReminderSchedule.mockReset()
  reminderMock.syncReminderSchedule.mockResolvedValue(undefined)
  reminderMock.takeReminderOpenRequest.mockReset()
  reminderMock.takeReminderOpenRequest.mockResolvedValue(false)
  reminderMock.readReminderStatus.mockResolvedValue({ enabled: false, permission: 'prompt' })
  calendarMock.openDeviceCareEvent.mockReset()
  calendarMock.openDeviceCareEvent.mockResolvedValue('opened')
  reminderMock.requestReminderPermission.mockResolvedValue('prompt')
  reminderMock.setDailyReminderEnabled.mockResolvedValue(false)
  window.history.replaceState(null, '', '/')
  // Vitest loads .env.local. Most tests exercise the journal shell, so keep the
  // default local-only and let the start-window test opt back into cloud mode.
  setCloudApiBaseForTests('')
})

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

function openCareTab(tab: 'water' | 'feed') {
  const nav = screen.getByRole('navigation', { name: /main navigation/i })
  fireEvent.click(within(nav).getByRole('button', { name: /care/i }))
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${tab}`, 'i') }))
}

function openWaterTab() {
  openCareTab('water')
  return screen.getByRole('button', { name: 'Water a room' })
}

function reviewRoom(room: string) {
  const dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Choose a room'), {
    target: { value: room },
  })
  fireEvent.click(within(dialog).getByRole('button', { name: /review \d+ plants?/i }))
  return dialog
}

describe('App platform shell', () => {
  it('keeps the existing desktop layout on the web platform', () => {
    render(<App />)

    expect(screen.queryByRole('navigation', { name: /main navigation/i })).toBeNull()
    expect(screen.getByText('THE COLLECTION')).toBeTruthy()
    expect(screen.getByText('Watering list')).toBeTruthy()
    expect(screen.getByText('Saved on this device')).toBeTruthy()
  })

  it('shows one Care nav item and only water-due plants on its Water sub-tab', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    expect(screen.queryByText('Watering list')).toBeNull()
    expect(screen.queryByRole('button', { name: /water all/i })).toBeNull()

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    expect(within(nav).getAllByRole('button').map((button) => button.textContent?.trim().replace(/^\d+/, '')))
      .toEqual(['Collection', 'Care', 'Calendar', 'Account'])
    expect(within(nav).queryByRole('button', { name: /^water$/i })).toBeNull()
    expect(within(nav).queryByRole('button', { name: /^feed$/i })).toBeNull()

    fireEvent.click(within(nav).getByRole('button', { name: /care/i }))

    expect(window.location.hash).toBe('#/care/water')
    expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy()
    expect(screen.getByText('Monstera')).toBeTruthy()
    expect(screen.queryByText('Ficus')).toBeNull()
    expect(within(nav).getByRole('button', { name: /care/i }).getAttribute('aria-current')).toBe('page')
  })

  it('shows only feeding-due plants on the Care Feed sub-tab', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    openCareTab('feed')

    expect(window.location.hash).toBe('#/care/feed')
    expect(screen.getByRole('heading', { name: /feed list/i })).toBeTruthy()
    expect(screen.getByText('Ficus')).toBeTruthy()
    expect(screen.queryByText('Monstera')).toBeNull()
  })

  it('moves selection and focus between Care sub-tabs with arrow keys', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /care/i }))
    const waterTab = screen.getByRole('tab', { name: /^water/i })
    const feedTab = screen.getByRole('tab', { name: /^feed/i })
    waterTab.focus()

    fireEvent.keyDown(waterTab, { key: 'ArrowRight' })

    expect(feedTab.getAttribute('aria-selected')).toBe('true')
    expect(feedTab.getAttribute('tabIndex')).toBe('0')
    expect(waterTab.getAttribute('tabIndex')).toBe('-1')
    expect(document.activeElement).toBe(feedTab)
    expect(screen.getByRole('heading', { name: /feed list/i })).toBeTruthy()

    fireEvent.keyDown(feedTab, { key: 'ArrowLeft' })
    expect(waterTab.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(waterTab)
  })

  it('shows the combined due count on the Care nav item', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    const careButton = within(nav).getByRole('button', { name: /care/i })
    expect(careButton.textContent).toContain('2')
  })

  it('keeps catalogue filtering on the mobile collection screen', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    fireEvent.change(screen.getByLabelText(/find a plant/i), { target: { value: 'Ficus' } })

    expect(screen.getByText('Ficus')).toBeTruthy()
    expect(screen.queryByText('Monstera')).toBeNull()
  })

  it('shows compact mobile browse rows, scrolls them into view, hides Add plant while expanded, and collapses after watering', async () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    const scrollTo = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    })
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 0
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    render(<App />)

    const monsteraToggle = screen.getByRole('button', { name: /monstera\s*water today/i })
    expect(monsteraToggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('Water today')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /edit monstera/i })).toBeNull()

    fireEvent.click(monsteraToggle)

    const expandedToggle = screen.getByRole('button', { name: /monstera\s*water today/i })
    expect(expandedToggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: /edit monstera/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /add note for monstera/i })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /add plant/i })).toBeNull()
    await waitFor(() => expect(scrollTo).toHaveBeenCalled())

    const waterButtons = screen.getAllByRole('button', { name: /^water$/i })
    const cardWaterButton = waterButtons.find((button) => button.classList.contains('water-button'))
    expect(cardWaterButton).toBeTruthy()
    fireEvent.click(cardWaterButton!)
    expect(screen.getByRole('button', { name: /monstera/i }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByRole('button', { name: /add plant/i })).toBeTruthy()
    vi.restoreAllMocks()
  })

  it('opens the schedule editor from a plant card on the desktop collection', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /edit care schedules for monstera/i }))

    expect(journal.openSchedule).toHaveBeenCalledWith(waterRow.plant, 'watering')
  })

  it('renders the schedule dialog and saves through the journal hook', async () => {
    journal.schedulePlant = waterRow.plant
    journal.scheduleType = 'watering'
    render(<App />)

    expect(screen.getByRole('heading', { name: /care schedules/i })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Watering' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Feeding' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save watering schedule/i }))

    await waitFor(() => expect(journal.saveSchedule).toHaveBeenCalledWith({
      defaultIntervalDays: 7,
      windows: [],
    }))
  })

  it('keeps the compact collection toolbar free of bulk watering controls', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    expect(screen.getByText('2 of 2 plants · 1 needs water')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /water due/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /water all/i })).toBeNull()
    expect(screen.getByRole('button', { name: /open plant filters/i })).toBeTruthy()
  })

  it('applies secondary filters from the mobile filter sheet', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /open plant filters/i }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/filter by care/i), {
      target: { value: 'Needs water' },
    })

    expect(screen.getByText('Monstera')).toBeTruthy()
    expect(screen.queryByText('Ficus')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: /show 1 plant/i }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('exposes account login and backup actions on the account screen', () => {
    // Vitest loads .env.local, so force the local-only state this test asserts.
    setCloudApiBaseForTests('')
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /account/i }))

    expect(screen.getByText(/optionally log in to sync supported plant fields and photos across devices/i)).toBeTruthy()
    const loginButton = screen.getByRole('button', { name: /^log in$/i })
    expect(loginButton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/cloud sync is not configured for this app build/i)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /import backup/i }))
    fireEvent.click(screen.getByRole('button', { name: /export backup/i }))

    expect(journal.openImport).toHaveBeenCalledTimes(1)
    expect(journal.openExport).toHaveBeenCalledTimes(1)
  })

  it('keeps the daily watering reminder off until toggled and asks permission only then', async () => {
    setCloudApiBaseForTests('')
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /account/i }))

    const toggle = await screen.findByRole('switch', { name: 'Daily watering reminder' })
    await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(toggle.textContent).toContain('Off')
    expect(screen.getByText(/one local reminder per day when a plant's watering schedule says it is due/i)).toBeTruthy()
    expect(reminderMock.requestReminderPermission).not.toHaveBeenCalled()

    reminderMock.requestReminderPermission.mockResolvedValue('granted')
    reminderMock.setDailyReminderEnabled.mockResolvedValue(true)
    reminderMock.syncReminderSchedule.mockClear()
    fireEvent.click(toggle)

    await waitFor(() => expect(reminderMock.requestReminderPermission).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'))
    expect(reminderMock.setDailyReminderEnabled).toHaveBeenCalledWith(true)
    expect(reminderMock.syncReminderSchedule).toHaveBeenCalledWith(journal.rows)
    expect(toggle.textContent).toContain('On')

    reminderMock.syncReminderSchedule.mockClear()
    fireEvent.click(toggle)
    await waitFor(() => expect(reminderMock.setDailyReminderEnabled).toHaveBeenCalledWith(false))
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
    expect(reminderMock.syncReminderSchedule).toHaveBeenCalledWith(journal.rows)
  })

  it('reschedules the watering reminder when the journal opens and changes', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    const { rerender } = render(<App />)

    expect(reminderMock.syncReminderSchedule).toHaveBeenCalledWith(journal.rows)

    reminderMock.syncReminderSchedule.mockClear()
    journal.rows = [waterRow]
    rerender(<App />)
    expect(reminderMock.syncReminderSchedule).toHaveBeenCalledWith([waterRow])
  })

  it('does not schedule watering reminders on the web', () => {
    render(<App />)
    expect(reminderMock.syncReminderSchedule).not.toHaveBeenCalled()
    expect(reminderMock.takeReminderOpenRequest).not.toHaveBeenCalled()
  })

  it('opens Care Water after a cold-start reminder tap', async () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    reminderMock.takeReminderOpenRequest.mockResolvedValue(true)
    render(<App />)

    await waitFor(() => expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy())
    expect(window.location.hash).toBe('#/care/water')
    expect(screen.getByRole('tab', { name: /^water/i }).getAttribute('aria-selected')).toBe('true')
    expect(reminderMock.takeReminderOpenRequest).toHaveBeenCalledTimes(1)
  })

  it('opens Care Water when a backgrounded app receives a reminder tap event', async () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /calendar/i }))
    expect(window.location.hash).toBe('#/calendar')

    reminderMock.takeReminderOpenRequest.mockResolvedValue(true)
    fireEvent(window, new CustomEvent('plantjes:reminder-open'))

    await waitFor(() => expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy())
    expect(window.location.hash).toBe('#/care/water')
    expect(reminderMock.takeReminderOpenRequest).toHaveBeenCalledTimes(2)
  })

  it('holds reminder tap routing behind the start window gate', async () => {
    setCloudApiBaseForTests('https://cloud.example.test')
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    reminderMock.takeReminderOpenRequest.mockResolvedValue(true)
    render(<App />)

    expect(await screen.findByRole('heading', { name: /your plant journal/i })).toBeTruthy()
    fireEvent(window, new CustomEvent('plantjes:reminder-open'))
    expect(screen.queryByRole('navigation', { name: /main navigation/i })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^use local$/i }))

    await waitFor(() => expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy())
    expect(window.location.hash).toBe('#/care/water')
  })

  it('leaves the reminder off and explains Android settings when notifications are denied', async () => {
    setCloudApiBaseForTests('')
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /account/i }))

    const toggle = await screen.findByRole('switch', { name: 'Daily watering reminder' })
    await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
    reminderMock.requestReminderPermission.mockResolvedValue('denied')
    fireEvent.click(toggle)

    await waitFor(() => {
      expect(screen.getByRole('status').textContent)
        .toMatch(/Android Settings > Apps > Plantjes > Notifications/)
    })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(toggle.textContent).toContain('Off')
    expect(reminderMock.setDailyReminderEnabled).not.toHaveBeenCalled()
  })

  it('holds the journal behind the start window until a choice is made', async () => {
    setCloudApiBaseForTests('https://cloud.example.test')
    render(<App />)

    expect(await screen.findByRole('heading', { name: /your plant journal/i })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /open plant filters/i })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^use local$/i }))

    expect(await screen.findByRole('heading', { name: /your plants/i })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /your plant journal/i })).toBeNull()
  })

  it('restores the selected screen and Care sub-tab from the hash', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    window.location.hash = '#/care/feed'
    render(<App />)

    expect(screen.getByRole('heading', { name: /feed list/i })).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    expect(within(nav).getByRole('button', { name: /care/i }).getAttribute('aria-current')).toBe('page')
  })

  it('maps legacy water and feed hashes onto the Care sub-tabs', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    window.location.hash = '#/feed'
    const { unmount } = render(<App />)

    expect(screen.getByRole('heading', { name: /feed list/i })).toBeTruthy()
    expect(window.location.hash).toBe('#/care/feed')
    unmount()

    window.location.hash = '#/water'
    render(<App />)
    expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy()
    expect(window.location.hash).toBe('#/care/water')
  })

  it('consumes the Android back event to return from a care screen', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /care/i }))
    expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy()

    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)

    expect(backEvent.defaultPrevented).toBe(true)
    expect(window.location.hash).toBe('#/collection')
    expect(screen.queryByRole('heading', { name: /water list/i })).toBeNull()
    expect(within(nav).getByRole('button', { name: /collection/i }).getAttribute('aria-current')).toBe('page')
  })

  it('leaves the Android back event unhandled on the root screen', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)

    expect(backEvent.defaultPrevented).toBe(false)
  })

  it('consumes the Android back event to close an open dialog', () => {
    journal.importOpen = true
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    expect(screen.getByRole('dialog')).toBeTruthy()
    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)

    expect(backEvent.defaultPrevented).toBe(true)
    expect(journal.closeImport).toHaveBeenCalledTimes(1)
  })

  it('consumes the Android back event to close the mobile filter sheet', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: /open plant filters/i }))
    expect(screen.getByRole('dialog')).toBeTruthy()

    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)

    expect(backEvent.defaultPrevented).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes a dialog before leaving a care screen on Android back', () => {
    journal.importOpen = true
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    window.location.hash = '#/care/water'
    render(<App />)

    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)

    expect(journal.closeImport).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe('#/care/water')
    expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy()
  })

  it('shows the due list and a Water a room action on the mobile water screen', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    openWaterTab()

    expect(screen.getByRole('heading', { name: /water list/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /room watering/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Water a room' })).toBeTruthy()
  })

  it('opens a device calendar draft from a mobile care row and shows a non-blocking fallback', async () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    openCareTab('water')
    fireEvent.click(screen.getByRole('button', { name: 'Add watering to calendar for Monstera' }))
    expect(calendarMock.openDeviceCareEvent).toHaveBeenCalledWith(waterRow, 'watering')
    expect(screen.queryByRole('status')).toBeNull()

    calendarMock.openDeviceCareEvent.mockResolvedValue('unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Add watering to calendar for Monstera' }))
    expect((await screen.findByRole('status')).textContent).toMatch(/No calendar app could open the event/i)
    expect(screen.getByRole('button', { name: 'Mark Monstera as watered' })).toBeTruthy()

    openCareTab('feed')
    fireEvent.click(screen.getByRole('button', { name: 'Add feeding to calendar for Ficus' }))
    expect(calendarMock.openDeviceCareEvent).toHaveBeenCalledWith(feedRow, 'feeding')
  })

  it('shows no device calendar action on the desktop care lists', () => {
    render(<App />)

    expect(screen.queryByRole('button', { name: /add .* to calendar/i })).toBeNull()
    expect(calendarMock.openDeviceCareEvent).not.toHaveBeenCalled()
  })

  it('lists every plant in the picked room and waters the plants that were not left out', async () => {
    journal.rows = [waterRow, feedRow, kitchenRow]
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const trigger = openWaterTab()
    trigger.focus()
    fireEvent.click(trigger)

    const dialog = reviewRoom('Living room')

    expect(within(dialog).getByText('Monstera')).toBeTruthy()
    expect(within(dialog).getByText('Ficus')).toBeTruthy()
    expect(within(dialog).queryByText('Pothos')).toBeNull()

    const leaveOut = within(dialog).getByRole('button', { name: 'Leave out Ficus' })
    expect(leaveOut.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(leaveOut)
    expect(leaveOut.getAttribute('aria-pressed')).toBe('true')
    expect(within(dialog).getByText('Not watering')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: /water plants \(1\)/i }))

    await waitFor(() => expect(journal.waterPlants).toHaveBeenCalledWith([waterRow.plant]))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Watered 1 plant.')
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('disables confirmation and explains the empty state when every plant is left out', () => {
    journal.rows = [waterRow, feedRow]
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    fireEvent.click(openWaterTab())
    const dialog = reviewRoom('Living room')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave out Monstera' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave out Ficus' }))

    const confirm = within(dialog).getByRole('button', { name: /water plants \(0\)/i })
    expect(confirm.hasAttribute('disabled')).toBe(true)
    expect(within(dialog).getByText('Nothing left to water')).toBeTruthy()
    expect(journal.waterPlants).not.toHaveBeenCalled()
  })

  it('cancels room watering with Escape without writing changes', () => {
    journal.rows = [waterRow, feedRow]
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    const trigger = openWaterTab()
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(journal.waterPlants).not.toHaveBeenCalled()
  })

  it('closes the room sheet before leaving water on Android back', () => {
    journal.rows = [waterRow, feedRow]
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    fireEvent.click(openWaterTab())
    fireEvent.click(screen.getByRole('button', { name: 'Water a room' }))
    expect(screen.getByRole('dialog')).toBeTruthy()

    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)

    expect(backEvent.defaultPrevented).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.location.hash).toBe('#/care/water')
    expect(journal.waterPlants).not.toHaveBeenCalled()
  })

  it('keeps the room sheet open when the batch write fails', async () => {
    journal.rows = [waterRow, feedRow]
    journal.waterPlants = vi.fn().mockResolvedValue(false)
    journal.actionError = 'Could not water plants.'
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    render(<App />)

    fireEvent.click(openWaterTab())
    const dialog = reviewRoom('Living room')
    fireEvent.click(within(dialog).getByRole('button', { name: /water plants \(2\)/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Could not water plants.')
    })
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(journal.waterPlants).toHaveBeenCalledTimes(1)
  })
})

describe('mobile Calendar tab', () => {
  const now = new Date(2026, 5, 10, 12, 0, 0).getTime()
  const wholeYearFeeding = {
    windows: [{ startDate: '01-01', endDate: '12-31', intervalDays: 30 }],
  }
  const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString()
  const calendarPlants: Plant[] = [
    makePlant({
      id: 1,
      name: 'Aloe',
      location: 'Kitchen',
      lastWateredAt: daysAgo(7),
      lastFertilizedAt: daysAgo(31),
      fertilizeEveryDays: 30,
      feedingSchedule: wholeYearFeeding,
    }),
    makePlant({
      id: 2,
      name: 'Basil',
      location: ' kitchen ',
      lastWateredAt: daysAgo(6),
      fertilizeEveryDays: undefined,
      feedingSchedule: undefined,
    }),
    makePlant({
      id: 3,
      name: 'Fern',
      location: 'Outdoor',
      lastWateredAt: daysAgo(7),
      fertilizeEveryDays: undefined,
      feedingSchedule: undefined,
    }),
  ]
  const initialRows = toPlantRows(calendarPlants, now)

  function openCalendar() {
    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    fireEvent.click(within(nav).getByRole('button', { name: /calendar/i }))
  }

  function todayCell() {
    return screen.getByRole('button', { name: /2 plants to water, 1 plant to feed/ })
  }

  // The calendar formats day titles in the runtime locale, so match the same
  // formatter instead of assuming day-month or month-day order.
  const dayTitle = (day: number) =>
    new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
      .format(new Date(2026, 5, day))

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    vi.mocked(isNativeMobilePlatform).mockReturnValue(true)
    journal.rows = initialRows
    journal.dueRows = [initialRows[0], initialRows[2]]
    journal.dueFeedRows = [initialRows[0]]
    journal.feedingTrackedCount = 1
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows Care and Calendar next to each other with matching week totals and hash routing', () => {
    render(<App />)

    const nav = screen.getByRole('navigation', { name: /main navigation/i })
    const labels = within(nav).getAllByRole('button').map((button) => button.textContent?.trim().replace(/^\d+/, ''))
    expect(labels).toEqual(['Collection', 'Care', 'Calendar', 'Account'])

    openCalendar()

    expect(window.location.hash).toBe('#/calendar')
    expect(screen.getByRole('heading', { name: /care schedule/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /tasks this week/i })).toBeTruthy()
    expect(screen.getByText('3 plants need watering')).toBeTruthy()
    expect(screen.getByText('1 plant needs feeding')).toBeTruthy()

    // The week totals agree with the Care tab's due counts for today.
    fireEvent.click(within(nav).getByRole('button', { name: /care/i }))
    expect(screen.getByRole('tab', { name: /water \(2 due\)/i })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /feed \(1 due\)/i })).toBeTruthy()
  })

  it('shows only day totals in the month grid and navigates across months', () => {
    render(<App />)
    openCalendar()

    const cell = todayCell()
    expect(cell.getAttribute('aria-current')).toBe('date')
    expect(cell.getAttribute('aria-pressed')).toBe('true')
    expect(cell.textContent).toContain('10')
    expect(cell.textContent).toContain('2')
    expect(cell.textContent).toContain('1')

    const grid = cell.parentElement
    expect(grid).toBeTruthy()
    expect(within(grid as HTMLElement).queryByText('Kitchen')).toBeNull()
    expect(within(grid as HTMLElement).queryByText('Outdoor')).toBeNull()
    expect(screen.getByRole('heading', { name: /june 2026/i })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByRole('heading', { name: /july 2026/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByRole('heading', { name: /june 2026/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByRole('heading', { name: /may 2026/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByRole('heading', { name: /june 2026/i })).toBeTruthy()
    expect(todayCell().getAttribute('aria-pressed')).toBe('true')
  })

  it('opens the grouped day list with care actions and reflects completed tasks', () => {
    const { rerender } = render(<App />)
    openCalendar()

    const cell = todayCell()
    cell.focus()
    fireEvent.click(cell)

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: dayTitle(10) })).toBeTruthy()
    expect(within(dialog).getByText('2 plants to water, 1 plant to feed')).toBeTruthy()
    expect(within(dialog).getByRole('heading', { name: /kitchen/i }).textContent)
      .toContain('1 to water, 1 to feed')
    expect(within(dialog).getByRole('heading', { name: /outdoor/i }).textContent)
      .toContain('1 to water')
    expect(within(dialog).getByRole('button', { name: 'Mark Aloe as watered' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Mark Aloe as fed' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Mark Basil as watered' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Mark Fern as watered' })).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark Aloe as watered' }))
    expect(journal.waterPlant).toHaveBeenCalledWith(initialRows[0].plant)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark Aloe as fed' }))
    expect(journal.fertilizePlant).toHaveBeenCalledWith(initialRows[0].plant)

    // Tomorrow's cell opens Basil with its care action.
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: `${dayTitle(11)}: 1 plant to water` }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark Basil as watered' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })

    journal.rows = toPlantRows([calendarPlants[1], calendarPlants[2]], now)
    journal.dueRows = [initialRows[2]]
    journal.dueFeedRows = []
    rerender(<App />)

    expect(screen.getByText('2 plants need watering')).toBeTruthy()
    expect(screen.getByText('0 plants need feeding')).toBeTruthy()
    expect(screen.getByRole('button', { name: `${dayTitle(10)}: 1 plant to water` })).toBeTruthy()
  })

  it('closes the day sheet on Escape and handles Android back before leaving the screen', () => {
    render(<App />)
    openCalendar()

    const cell = todayCell()
    cell.focus()
    fireEvent.click(cell)
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(cell)

    fireEvent.click(cell)
    const backEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, backEvent)
    expect(backEvent.defaultPrevented).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.location.hash).toBe('#/calendar')

    const leaveEvent = new CustomEvent('plantjes:back', { cancelable: true })
    fireEvent(window, leaveEvent)
    expect(leaveEvent.defaultPrevented).toBe(true)
    expect(window.location.hash).toBe('#/collection')
  })

  it('shows the same care schedule in the desktop sidebar', () => {
    vi.mocked(isNativeMobilePlatform).mockReturnValue(false)
    render(<App />)

    expect(screen.queryByRole('navigation', { name: /main navigation/i })).toBeNull()
    expect(screen.getByRole('region', { name: 'Care schedule' })).toBeTruthy()
    expect(screen.getByText('3 plants need watering')).toBeTruthy()
    expect(screen.getByText('1 plant needs feeding')).toBeTruthy()

    // The desktop due lists carry the same today counts as the Calendar totals.
    const wateringList = screen.getByRole('heading', { name: /watering list/i }).closest('section')
    const feedingList = screen.getByRole('heading', { name: /feeding list/i }).closest('section')
    expect(wateringList?.querySelector('.count-pill')?.textContent).toBe('2')
    expect(feedingList?.querySelector('.count-pill')?.textContent).toBe('1')

    fireEvent.click(todayCell())
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: /kitchen/i }).textContent)
      .toContain('1 to water, 1 to feed')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark Aloe as watered' }))
    expect(journal.waterPlant).toHaveBeenCalledWith(initialRows[0].plant)
  })

  it('offers room watering from today and restores the Calendar hash', () => {
    window.location.hash = '#/calendar'
    const { unmount } = render(<App />)
    expect(screen.getByRole('heading', { name: /care schedule/i })).toBeTruthy()

    fireEvent.click(todayCell())
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /water a room/i }))
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: /water a room/i })).toBeTruthy()
    expect(window.location.hash).toBe('#/calendar')
    unmount()
  })
})
