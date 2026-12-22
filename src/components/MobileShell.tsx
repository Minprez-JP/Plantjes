import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Droplets,
  KeyRound,
  LayoutGrid,
  Leaf,
  LogOut,
  PlantPot,
  Plus,
  RefreshCw,
  Sprout,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import type { Plant } from '../db'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useLogoutConfirm } from '../hooks/useLogoutConfirm'
import { formatResolvedCareDetail, resolveFeedingInterval, resolveWateringInterval } from '../lib/careSchedule'
import {
  projectCareCalendar,
  selectCareDayDetail,
  toLocalDayKey,
  type CareDayDetail,
  type CareLocationGroup,
} from '../lib/careCalendar'
import { listPlantLocations, selectRoomRows } from '../lib/plants'
import type { CareType, PlantRow } from '../types'
import { CloudSignInForm } from './CloudSignInForm'
import { CollectionSection } from './CollectionSection'
import { FilterSelect } from './FilterSelect'
import { NewPasswordDialog } from './NewPasswordDialog'

const MOBILE_SCREENS = ['collection', 'care', 'calendar', 'account'] as const
export type MobileScreen = (typeof MOBILE_SCREENS)[number]

const CARE_TABS = ['water', 'feed'] as const
type CareTab = (typeof CARE_TABS)[number]

const SCREEN_TITLES: Record<MobileScreen, string> = {
  collection: 'Collection',
  care: 'Care',
  calendar: 'Calendar',
  account: 'Account',
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const MONTH_TITLE_FORMAT = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
const DAY_TITLE_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})

function pluralPlants(count: number) {
  return `${count} ${count === 1 ? 'plant' : 'plants'}`
}

const CARE_TAB_LABELS: Record<CareTab, string> = {
  water: 'Water',
  feed: 'Feed',
}

interface MobileHashState {
  screen: MobileScreen
  careTab?: CareTab
  legacy?: boolean
}

/**
 * Hash navigation is used deliberately: unlike pushState alone, a hash change
 * is a real WebView history entry, so browser and Android back gestures can
 * restore the previous screen instead of leaving the app.
 */
function readMobileHash(hash: string): MobileHashState | null {
  const raw = hash.replace(/^#\/?/, '')
  if (!raw) return null

  const [screen, subTab] = raw.split('/')
  if (screen === 'water' || screen === 'feed') {
    return { screen: 'care', careTab: screen, legacy: true }
  }
  if (!(MOBILE_SCREENS as readonly string[]).includes(screen)) return null

  if (screen === 'care') {
    return { screen, careTab: subTab === 'feed' ? 'feed' : 'water', legacy: subTab !== 'feed' && subTab !== 'water' }
  }
  return { screen: screen as MobileScreen }
}

function writeMobileHash(
  screen: MobileScreen,
  mode: 'push' | 'replace',
  careTab: CareTab = 'water',
) {
  const next = screen === 'care' ? `#/care/${careTab}` : `#/${screen}`
  if (window.location.hash === next) return

  if (mode === 'push') window.location.hash = next
  else window.history.replaceState(window.history.state, '', next)
}

import type { CloudSyncStatus } from '../hooks/useCloudSync'
import type { CloudPasswordChallenge, CloudSession } from '../lib/cloudAuth'

interface MobileShellProps {
  rows: PlantRow[]
  dueRows: PlantRow[]
  dueFeedRows: PlantRow[]
  feedingTrackedCount: number
  loading: boolean
  error: string
  onAddPlant: () => void
  onEditPlant: (plant: Plant) => void
  onOpenCare: (plant: Plant) => void
  onEditSchedule: (plant: Plant, type: CareType) => void
  onOpenNote: (plant: Plant) => void
  onWater: (plant: Plant) => void
  onWaterMany: (plants: readonly Plant[]) => Promise<boolean>
  onFertilize: (plant: Plant) => void
  onDeletePlant: (plant: Plant) => void
  onImport: () => void
  onExport: () => void
  cloudSession: CloudSession | null
  cloudConfigured: boolean
  cloudBusy: boolean
  cloudError: string
  cloudSync: CloudSyncStatus
  cloudPasswordChallenge: CloudPasswordChallenge | null
  cloudNotice: string
  onCloudLogin: (accountName: string, password: string) => Promise<boolean>
  onCloudCompleteNewPassword: (newPassword: string) => Promise<boolean>
  onCloudCancelPasswordChallenge: () => void
  onCloudChangePassword: (newPassword: string) => Promise<boolean>
  onCloudLogout: () => Promise<void>
  children: ReactNode
}

export function MobileShell({
  rows,
  dueRows,
  dueFeedRows,
  feedingTrackedCount,
  loading,
  error,
  onAddPlant,
  onEditPlant,
  onOpenCare,
  onEditSchedule,
  onOpenNote,
  onWater,
  onWaterMany,
  onFertilize,
  onDeletePlant,
  onImport,
  onExport,
  cloudSession,
  cloudConfigured,
  cloudBusy,
  cloudError,
  cloudSync,
  cloudPasswordChallenge,
  cloudNotice,
  onCloudLogin,
  onCloudCompleteNewPassword,
  onCloudCancelPasswordChallenge,
  onCloudChangePassword,
  onCloudLogout,
  children,
}: MobileShellProps) {
  const [screen, setScreen] = useState<MobileScreen>('collection')
  const [careTab, setCareTab] = useState<CareTab>('water')
  const [expandedPlantId, setExpandedPlantId] = useState<number | undefined>()

  const selectScreen = useCallback((
    next: MobileScreen,
    mode: 'push' | 'replace' = 'push',
    nextCareTab?: CareTab,
  ) => {
    const tab = nextCareTab ?? careTab
    writeMobileHash(next, mode, tab)
    setScreen(next)
    if (next === 'care') setCareTab(tab)
    if (next !== 'collection') setExpandedPlantId(undefined)
  }, [careTab])

  const selectCareTab = useCallback((next: CareTab) => {
    setCareTab(next)
    writeMobileHash('care', 'replace', next)
  }, [])

  useEffect(() => {
    const restored = readMobileHash(window.location.hash)
    if (restored) {
      setScreen(restored.screen)
      if (restored.careTab) setCareTab(restored.careTab)
      if (restored.legacy || restored.screen === 'care' && !restored.careTab) {
        writeMobileHash(restored.screen, 'replace', restored.careTab)
      }
    } else {
      writeMobileHash('collection', 'replace')
    }

    const syncFromHash = () => {
      const next = readMobileHash(window.location.hash)
      if (next) {
        setScreen(next.screen)
        if (next.careTab) setCareTab(next.careTab)
      }
    }

    window.addEventListener('hashchange', syncFromHash)
    window.addEventListener('popstate', syncFromHash)
    return () => {
      window.removeEventListener('hashchange', syncFromHash)
      window.removeEventListener('popstate', syncFromHash)
    }
  }, [])

  // MainActivity forwards the Android hardware back button to this event so
  // the shell can close the topmost UI instead of quitting the app.
  useEffect(() => {
    const handleNativeBack = (event: Event) => {
      const closeDialogButton = document.querySelector<HTMLButtonElement>(
        '[role="dialog"] button[aria-label="Close dialog"]',
      )
      if (closeDialogButton) {
        event.preventDefault()
        closeDialogButton.click()
        return
      }

      if (screen !== 'collection') {
        event.preventDefault()
        selectScreen('collection', 'replace')
      }
    }

    window.addEventListener('plantjes:back', handleNativeBack)
    return () => window.removeEventListener('plantjes:back', handleNativeBack)
  }, [screen, selectScreen])

  const navItems = [
    { id: 'collection', label: 'Collection', icon: LayoutGrid, count: rows.length },
    { id: 'care', label: 'Care', icon: Sprout, count: dueRows.length + dueFeedRows.length },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, count: undefined },
    { id: 'account', label: 'Account', icon: UserRound, count: undefined },
  ] as const

  return (
    <div className="mobile-shell">
      <div className="mobile-content-column">
        <header className="mobile-appbar">
          <span className="mobile-appbar-mark" aria-hidden="true"><PlantPot size={21} /></span>
          <span className="mobile-appbar-title">{SCREEN_TITLES[screen]}</span>
          <span className="mobile-appbar-spacer" aria-hidden="true" />
        </header>

        {error && screen !== 'collection' && (
          <div className="mobile-error-banner" role="alert">{error}</div>
        )}

        <main className="mobile-main" key={screen} aria-label={SCREEN_TITLES[screen]}>
          {screen === 'collection' && (
            <CollectionSection
              rows={rows}
              loading={loading}
              error={error}
              onAdd={onAddPlant}
              onEdit={onEditPlant}
              onEditCare={onOpenCare}
              onEditSchedule={onEditSchedule}
              onOpenNote={onOpenNote}
              onWater={onWater}
              onWaterMany={onWaterMany}
              onFertilize={onFertilize}
              onDelete={onDeletePlant}
              mobile
              onExpandedPlantChange={setExpandedPlantId}
            />
          )}

          {screen === 'care' && (
            <MobileCareTab
              careTab={careTab}
              onCareTabChange={selectCareTab}
              dueRows={dueRows}
              dueFeedRows={dueFeedRows}
              allRows={rows}
              loading={loading}
              feedingTrackedCount={feedingTrackedCount}
              onWater={onWater}
              onWaterMany={onWaterMany}
              onFertilize={onFertilize}
            />
          )}

          {screen === 'calendar' && (
            <MobileCalendarScreen
              rows={rows}
              loading={loading}
              onWater={onWater}
              onWaterMany={onWaterMany}
              onFertilize={onFertilize}
            />
          )}

          {screen === 'account' && (
            <MobileAccountScreen
              plantCount={rows.length}
              onImport={onImport}
              onExport={onExport}
              cloudSession={cloudSession}
              cloudConfigured={cloudConfigured}
              cloudBusy={cloudBusy}
              cloudError={cloudError}
              cloudSync={cloudSync}
              cloudPasswordChallenge={cloudPasswordChallenge}
              cloudNotice={cloudNotice}
              onLogin={onCloudLogin}
              onCompleteNewPassword={onCloudCompleteNewPassword}
              onCancelPasswordChallenge={onCloudCancelPasswordChallenge}
              onChangePassword={onCloudChangePassword}
              onLogout={onCloudLogout}
            />
          )}
        </main>

        {screen === 'collection' && expandedPlantId === undefined && (
          <button type="button" className="mobile-fab" onClick={onAddPlant}>
            <Plus size={22} aria-hidden="true" />
            <span>Add plant</span>
          </button>
        )}
      </div>

      <nav className="mobile-navigation" aria-label="Main navigation">
        <ul className="mobile-nav-list">
          {navItems.map(({ id, label, icon: Icon, count }) => (
            <li key={id}>
              <button
                type="button"
                className={screen === id ? 'mobile-nav-item is-active' : 'mobile-nav-item'}
                aria-current={screen === id ? 'page' : undefined}
                onClick={() => selectScreen(id)}
              >
                <span className="mobile-nav-icon">
                  <Icon size={21} aria-hidden="true" />
                  {count !== undefined && count > 0 && (
                    <span className="mobile-nav-badge" aria-hidden="true">{count}</span>
                  )}
                </span>
                <span className="mobile-nav-label">{label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {children}
    </div>
  )
}

interface MobileWaterScreenProps {
  /** Due watering tasks for the first box. */
  rows: PlantRow[]
  /** Every plant, used to derive rooms and the plants within a room. */
  allRows: PlantRow[]
  loading: boolean
  onAction: (plant: Plant) => void
  onWaterMany: (plants: readonly Plant[]) => Promise<boolean>
}

function MobileWaterScreen({
  rows,
  allRows,
  loading,
  onAction,
  onWaterMany,
}: MobileWaterScreenProps) {
  const [roomDialogOpen, setRoomDialogOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const openRoomDialog = useCallback(() => {
    setNotice('')
    setRoomDialogOpen(true)
  }, [])

  const handleWatered = useCallback((count: number) => {
    setRoomDialogOpen(false)
    setNotice(`Watered ${count} ${count === 1 ? 'plant' : 'plants'}.`)
  }, [])

  return (
    <>
      <MobileCareScreen
        variant="water"
        rows={rows}
        loading={loading}
        onAction={onAction}
      />

      <section className="mobile-water-room-card" aria-labelledby="mobile-water-room-title">
        <span className="mobile-water-room-icon"><Droplets size={22} aria-hidden="true" /></span>
        <div className="mobile-water-room-copy">
          <h2 id="mobile-water-room-title">Room watering</h2>
          <p>Pick a room to water every plant in it. You can leave individual plants out.</p>
        </div>
        <button
          type="button"
          className="mobile-water-room-open"
          aria-haspopup="dialog"
          onClick={openRoomDialog}
        >
          <Droplets size={18} aria-hidden="true" />
          <span>Water a room</span>
        </button>
        {notice && <p className="mobile-water-notice" role="status">{notice}</p>}
      </section>

      {roomDialogOpen && (
        <MobileRoomWaterDialog
          rows={allRows}
          onClose={() => setRoomDialogOpen(false)}
          onWaterMany={onWaterMany}
          onWatered={handleWatered}
        />
      )}
    </>
  )
}

interface MobileRoomWaterDialogProps {
  rows: PlantRow[]
  onClose: () => void
  onWaterMany: (plants: readonly Plant[]) => Promise<boolean>
  onWatered: (count: number) => void
}

function MobileRoomWaterDialog({
  rows,
  onClose,
  onWaterMany,
  onWatered,
}: MobileRoomWaterDialogProps) {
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

interface MobileCareTabProps {
  careTab: CareTab
  onCareTabChange: (tab: CareTab) => void
  dueRows: PlantRow[]
  dueFeedRows: PlantRow[]
  allRows: PlantRow[]
  loading: boolean
  feedingTrackedCount: number
  onWater: (plant: Plant) => void
  onWaterMany: (plants: readonly Plant[]) => Promise<boolean>
  onFertilize: (plant: Plant) => void
}

function MobileCareTab({
  careTab,
  onCareTabChange,
  dueRows,
  dueFeedRows,
  allRows,
  loading,
  feedingTrackedCount,
  onWater,
  onWaterMany,
  onFertilize,
}: MobileCareTabProps) {
  const tabRefs = useRef<Record<CareTab, HTMLButtonElement | null>>({ water: null, feed: null })
  const counts: Record<CareTab, number> = { water: dueRows.length, feed: dueFeedRows.length }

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
    const nextTab = CARE_TABS[nextIndex]
    onCareTabChange(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  return (
    <section className="mobile-care-tab">
      <div className="mobile-care-tabs" role="tablist" aria-label="Care lists">
        {CARE_TABS.map((tab, index) => (
          <button
            key={tab}
            ref={(node) => { tabRefs.current[tab] = node }}
            type="button"
            role="tab"
            id={`mobile-care-tab-${tab}`}
            aria-selected={careTab === tab}
            aria-controls="mobile-care-panel"
            aria-label={`${CARE_TAB_LABELS[tab]} (${counts[tab]} due)`}
            tabIndex={careTab === tab ? 0 : -1}
            className={careTab === tab ? 'mobile-care-tab-button is-active' : 'mobile-care-tab-button'}
            onClick={() => onCareTabChange(tab)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
          >
            <span>{CARE_TAB_LABELS[tab]}</span>
            <span className="mobile-care-tab-count" aria-hidden="true">{counts[tab]}</span>
          </button>
        ))}
      </div>

      <div id="mobile-care-panel" role="tabpanel" aria-labelledby={`mobile-care-tab-${careTab}`}>
        {careTab === 'water' ? (
          <MobileWaterScreen
            rows={dueRows}
            allRows={allRows}
            loading={loading}
            onAction={onWater}
            onWaterMany={onWaterMany}
          />
        ) : (
          <MobileCareScreen
            variant="feed"
            rows={dueFeedRows}
            loading={loading}
            feedingTrackedCount={feedingTrackedCount}
            onAction={onFertilize}
          />
        )}
      </div>
    </section>
  )
}

interface MobileCareScreenProps {
  variant: 'water' | 'feed'
  rows: PlantRow[]
  loading: boolean
  feedingTrackedCount?: number
  onAction: (plant: Plant) => void
}

function MobileCareScreen({
  variant,
  rows,
  loading,
  feedingTrackedCount = 0,
  onAction,
}: MobileCareScreenProps) {
  const isWater = variant === 'water'
  const Icon = isWater ? Droplets : Leaf
  const overdueText = isWater
    ? 'Plants whose watering day has arrived.'
    : 'Plants whose feeding day has arrived.'

  return (
    <section className="mobile-care-screen">
      <header className="mobile-screen-heading">
        <div className="mobile-care-hero">
          <span className={isWater ? 'mobile-care-hero-icon water-icon' : 'mobile-care-hero-icon feed-icon'}>
            <Icon size={26} aria-hidden="true" />
          </span>
          <span className="mobile-care-hero-count">{rows.length.toString().padStart(2, '0')}</span>
        </div>
        <h1>{isWater ? 'Water list' : 'Feed list'}</h1>
        <p>{overdueText}</p>
      </header>

      {loading ? (
        <div className="mobile-loading">Opening your plant journal...</div>
      ) : rows.length === 0 ? (
        <div className="mobile-empty">
          <Icon size={30} aria-hidden="true" />
          <h2>{isWater ? 'All caught up' : feedingTrackedCount > 0 ? 'All fed' : 'No feeding schedule yet'}</h2>
          <p>
            {isWater
              ? 'None of your plants need water right now.'
              : feedingTrackedCount > 0
                ? 'Every tracked plant is on schedule.'
                : 'Add a feeding schedule to start tracking.'}
          </p>
        </div>
      ) : (
        <ul className="mobile-care-list">
          {rows.map(({ plant, now }) => (
            <li key={plant.id} className="mobile-care-row">
              <span className="mobile-care-copy">
                <strong>{plant.name}</strong>
                <small>{plant.location || plant.environment}</small>
              </span>
              <span className="mobile-care-detail">
                {isWater
                  ? formatResolvedCareDetail(resolveWateringInterval(plant, new Date(now ?? Date.now())))
                  : formatResolvedCareDetail(resolveFeedingInterval(plant, new Date(now ?? Date.now())))}
              </span>
              <button
                type="button"
                className="mobile-care-done"
                aria-label={isWater ? `Mark ${plant.name} as watered` : `Mark ${plant.name} as fed`}
                onClick={() => onAction(plant)}
              >
                <Check size={17} aria-hidden="true" />
                <span>{isWater ? 'Watered' : 'Fed'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

interface MobileCalendarScreenProps {
  rows: PlantRow[]
  loading: boolean
  onWater: (plant: Plant) => void
  onWaterMany: (plants: readonly Plant[]) => Promise<boolean>
  onFertilize: (plant: Plant) => void
}

interface CalendarMonthCell {
  key: string
  day: number
  wateringCount: number
  feedingCount: number
}

function describeDayTasks(wateringCount: number, feedingCount: number) {
  const parts: string[] = []
  if (wateringCount > 0) parts.push(`${pluralPlants(wateringCount)} to water`)
  if (feedingCount > 0) parts.push(`${pluralPlants(feedingCount)} to feed`)
  return parts.length ? parts.join(', ') : 'No care tasks'
}

/**
 * The Calendar tab projects the same rows as the Care tab onto local calendar
 * days. Totals stay in the month grid; full plant lists and care actions live
 * in the day detail sheet so the grid never needs per-location rows.
 */
function MobileCalendarScreen({
  rows,
  loading,
  onWater,
  onWaterMany,
  onFertilize,
}: MobileCalendarScreenProps) {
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
    <section className="mobile-calendar-screen">
      <header className="mobile-screen-heading">
        <p className="mobile-eyebrow">CALENDAR</p>
        <h1>Care schedule</h1>
        <p>Projected watering and feeding days for your plants.</p>
      </header>

      <section className="mobile-calendar-week" aria-labelledby="mobile-calendar-week-title">
        <h2 id="mobile-calendar-week-title">Tasks this week</h2>
        <p className="mobile-calendar-week-line is-water">
          <Droplets size={18} aria-hidden="true" />
          <span>{pluralPlants(weekTotals.watering)} {weekTotals.watering === 1 ? 'needs' : 'need'} watering</span>
        </p>
        <p className="mobile-calendar-week-line is-feed">
          <Leaf size={18} aria-hidden="true" />
          <span>{pluralPlants(weekTotals.feeding)} {weekTotals.feeding === 1 ? 'needs' : 'need'} feeding</span>
        </p>
      </section>

      <section className="mobile-calendar-month" aria-labelledby="mobile-calendar-month-title">
        <div className="mobile-calendar-month-header">
          <h2 id="mobile-calendar-month-title">
            {MONTH_TITLE_FORMAT.format(new Date(viewMonth.year, viewMonth.month, 1))}
          </h2>
          <div className="mobile-calendar-month-controls">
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

        <div className="mobile-calendar-weekdays" aria-hidden="true">
          {WEEKDAY_LABELS.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div className="mobile-calendar-grid">
          {monthCells.map((cell, index) => cell ? (
            <button
              key={cell.key}
              type="button"
              className={[
                'mobile-calendar-cell',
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
              <span className="mobile-calendar-day-number">{cell.day}</span>
              {cell.wateringCount > 0 && (
                <span className="mobile-calendar-count is-water">
                  <Droplets size={11} aria-hidden="true" />
                  <span>{cell.wateringCount}</span>
                </span>
              )}
              {cell.feedingCount > 0 && (
                <span className="mobile-calendar-count is-feed">
                  <Leaf size={11} aria-hidden="true" />
                  <span>{cell.feedingCount}</span>
                </span>
              )}
            </button>
          ) : <span key={`blank-${index}`} className="mobile-calendar-blank" aria-hidden="true" />)}
        </div>
        <p className="mobile-calendar-legend">
          <span className="is-water"><Droplets size={13} aria-hidden="true" /> Water</span>
          <span className="is-feed"><Leaf size={13} aria-hidden="true" /> Feed</span>
        </p>
        {loading && <p className="mobile-loading">Opening your plant journal...</p>}
        {notice && <p className="mobile-water-notice" role="status">{notice}</p>}
      </section>

      {dayDetail && (
        <MobileCareDayDialog
          detail={dayDetail}
          todayKey={todayKey}
          onClose={() => setDetailDay(null)}
          onWater={onWater}
          onFertilize={onFertilize}
          onWaterRoom={() => {
            setDetailDay(null)
            setNotice('')
            setRoomDialogOpen(true)
          }}
        />
      )}

      {roomDialogOpen && (
        <MobileRoomWaterDialog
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

interface MobileCareDayDialogProps {
  detail: CareDayDetail
  todayKey: string
  onClose: () => void
  onWater: (plant: Plant) => void
  onFertilize: (plant: Plant) => void
  onWaterRoom: () => void
}

function MobileCareDayDialog({
  detail,
  todayKey,
  onClose,
  onWater,
  onFertilize,
  onWaterRoom,
}: MobileCareDayDialogProps) {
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
        className="plant-dialog mobile-filter-sheet mobile-calendar-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-calendar-day-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">CARE SCHEDULE</p>
            <h2 id="mobile-calendar-day-title">{DAY_TITLE_FORMAT.format(date)}</h2>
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
          <div className="mobile-empty mobile-room-empty">
            <h3>No plants scheduled</h3>
            <p>Nothing needs care on this day.</p>
          </div>
        ) : (
          <div className="mobile-calendar-detail-groups">
            {detail.locations.map((group, index) => (
              <MobileCareDayLocationGroup
                key={group.normalizedName}
                group={group}
                headingId={`mobile-calendar-location-${index}`}
                onWater={onWater}
                onFertilize={onFertilize}
              />
            ))}
          </div>
        )}

        {detail.wateringCount > 0 && detail.day === todayKey && (
          <footer className="dialog-footer">
            <div>
              <button
                type="button"
                className="button button-outline"
                onClick={onWaterRoom}
              >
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

function sameCarePlant(first: Plant, second: Plant) {
  return first === second || (first.id !== undefined && first.id === second.id)
}

function MobileCareDayLocationGroup({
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
    <section className="mobile-calendar-location" aria-labelledby={headingId}>
      <h3 id={headingId}>
        <span>{group.location}</span>
        <small>{summary}</small>
      </h3>
      <ul className="mobile-care-list mobile-calendar-plant-list">
        {group.rows.map(({ plant, now }) => {
          const watering = group.watering.some((row) => sameCarePlant(row.plant, plant))
          const feeding = group.feeding.some((row) => sameCarePlant(row.plant, plant))
          const detail = watering
            ? formatResolvedCareDetail(resolveWateringInterval(plant, new Date(now ?? Date.now())))
            : formatResolvedCareDetail(resolveFeedingInterval(plant, new Date(now ?? Date.now())))
          return (
            <li key={plant.id} className="mobile-care-row">
              <span className="mobile-care-copy">
                <strong>{plant.name}</strong>
                <small>{plant.location || plant.environment}</small>
              </span>
              <span className="mobile-care-detail">
                {[watering ? 'Water today' : '', feeding ? 'Feed today' : ''].filter(Boolean).join(' · ') || detail}
              </span>
              {(watering || feeding) && (
                <span className="mobile-calendar-actions">
                  {watering && (
                    <button
                      type="button"
                      className="mobile-care-done"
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
                      className="mobile-care-done is-feed"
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

interface MobileAccountScreenProps {
  plantCount: number
  onImport: () => void
  onExport: () => void
  cloudSession: CloudSession | null
  cloudConfigured: boolean
  cloudBusy: boolean
  cloudError: string
  cloudSync: CloudSyncStatus
  cloudPasswordChallenge: CloudPasswordChallenge | null
  cloudNotice: string
  onLogin: (accountName: string, password: string) => Promise<boolean>
  onCompleteNewPassword: (newPassword: string) => Promise<boolean>
  onCancelPasswordChallenge: () => void
  onChangePassword: (newPassword: string) => Promise<boolean>
  onLogout: () => Promise<void>
}

function MobileAccountScreen({
  plantCount, onImport, onExport, cloudSession, cloudConfigured, cloudBusy, cloudError, cloudSync,
  cloudPasswordChallenge, cloudNotice, onLogin, onCompleteNewPassword, onCancelPasswordChallenge, onChangePassword, onLogout,
}: MobileAccountScreenProps) {
  const [resetOpen, setResetOpen] = useState(false)
  const {
    confirming: logoutConfirming,
    confirmRef: logoutConfirmRef,
    request: requestLogout,
    cancel: cancelLogout,
  } = useLogoutConfirm()
  const signedIn = cloudSession !== null

  useEffect(() => {
    // A successful reset signs out, so the nested dialog must not reopen on the
    // next login. Closing it here also clears its stale fields.
    if (!signedIn) {
      setResetOpen(false)
      cancelLogout()
    }
  }, [signedIn, cancelLogout])

  return (
    <section className="mobile-account-screen">
      <header className="mobile-screen-heading">
        <p className="mobile-eyebrow">ACCOUNT</p>
        <h1>Your account</h1>
        <p>{signedIn ? 'Supported plant fields and photos sync with your account.' : 'Plantjes is local-first. You can optionally log in to sync supported plant fields and photos across devices.'}</p>
      </header>

      <div className="mobile-account-card">
        <span className="mobile-account-icon"><UserRound size={24} aria-hidden="true" /></span>
        <h2>{signedIn ? 'Signed in' : 'Cloud sync'}</h2>
        <p>{signedIn ? `Signed in as ${cloudSession.account.accountName}.` : 'Sign in with your Plantjes account to access cloud sync.'}</p>
        {signedIn ? (
          <>
            <p className="mobile-account-footnote" aria-live="polite">
              {cloudSync.syncing
                ? 'Syncing with the cloud…'
                : cloudSync.lastSyncedAt
                  ? `Last synced ${new Date(cloudSync.lastSyncedAt).toLocaleTimeString()}.`
                  : 'Cloud sync is starting.'}
            </p>
            {cloudSync.conflicts > 0 && <p className="mobile-account-footnote">{cloudSync.conflicts} sync conflict(s) recorded.</p>}
            {cloudSync.error && <p className="mobile-account-footnote" role="alert">{cloudSync.error}</p>}
            <div className="mobile-account-actions">
              <button type="button" className="mobile-account-action" disabled={cloudSync.syncing || cloudBusy} onClick={() => { void cloudSync.syncNow() }}>
                <RefreshCw size={18} aria-hidden="true" /> {cloudSync.syncing ? 'Syncing…' : 'Sync cloud DB'}
              </button>
              <button type="button" className="mobile-account-action" disabled={cloudBusy} onClick={() => setResetOpen(true)}>
                <KeyRound size={18} aria-hidden="true" /> Reset password
              </button>
              {logoutConfirming ? (
                <>
                  <p className="mobile-account-warning" role="alert">
                    This deletes the journal, photos and sync history saved on this device.
                    Export a backup first if you need it.
                  </p>
                  <button
                    ref={logoutConfirmRef}
                    type="button"
                    className="mobile-account-action is-danger"
                    disabled={cloudBusy}
                    onClick={() => { cancelLogout(); void onLogout() }}
                  >
                    <LogOut size={18} aria-hidden="true" />
                    {cloudBusy ? 'Signing out…' : 'Log out and delete local data'}
                  </button>
                  <button type="button" className="mobile-account-action" disabled={cloudBusy} onClick={cancelLogout}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="mobile-account-action is-primary" disabled={cloudBusy} onClick={requestLogout}>
                  {cloudBusy ? 'Signing out…' : 'Log out'}
                </button>
              )}
            </div>
          </>
        ) : (
          <CloudSignInForm
            variant="mobile"
            configured={cloudConfigured}
            busy={cloudBusy}
            error={cloudError}
            notice={cloudNotice}
            resetSignal={cloudPasswordChallenge}
            onLogin={onLogin}
          />
        )}
      </div>

      <div className="mobile-account-card">
        <h2>Local backup</h2>
        <p>
          Your {plantCount} {plantCount === 1 ? 'plant is' : 'plants are'} saved on this device.
          Export a <code>.plantjes</code> file to keep a backup, or import one to restore a journal.
          Importing replaces the current collection.
        </p>
        <div className="mobile-account-actions">
          <button type="button" className="mobile-account-action" onClick={onImport}>
            <Upload size={18} aria-hidden="true" /> Import backup
          </button>
          <button type="button" className="mobile-account-action" onClick={onExport}>
            <Download size={18} aria-hidden="true" /> Export backup
          </button>
        </div>
      </div>

      {cloudPasswordChallenge && (
        <NewPasswordDialog
          accountName={cloudPasswordChallenge.accountName}
          busy={cloudBusy}
          error={cloudError}
          onSubmit={onCompleteNewPassword}
          onCancel={onCancelPasswordChallenge}
        />
      )}

      {resetOpen && signedIn && (
        <NewPasswordDialog
          mode="reset"
          accountName={cloudSession.account.accountName}
          busy={cloudBusy}
          error={cloudError}
          onSubmit={onChangePassword}
          onCancel={() => setResetOpen(false)}
        />
      )}
    </section>
  )
}
