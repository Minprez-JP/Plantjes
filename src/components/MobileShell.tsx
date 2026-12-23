import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  Check,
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
} from 'lucide-react'
import type { Plant } from '../db'
import { useLogoutConfirm } from '../hooks/useLogoutConfirm'
import { formatResolvedCareDetail, resolveFeedingInterval, resolveWateringInterval } from '../lib/careSchedule'
import { openDeviceCareEvent } from '../lib/deviceCalendar'
import {
  readReminderStatus,
  reminderBlockedMessage,
  requestReminderPermission,
  setDailyReminderEnabled,
  syncReminderSchedule,
  REMINDER_OFF,
  type ReminderStatus,
} from '../lib/reminderSettings'
import type { CareType, PlantRow } from '../types'
import { CareScheduleCalendar } from './CareScheduleCalendar'
import { CloudSignInForm } from './CloudSignInForm'
import { CollectionSection } from './CollectionSection'
import { NewPasswordDialog } from './NewPasswordDialog'
import { RoomWaterDialog } from './RoomWaterDialog'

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
  openCareWater?: boolean
  onReminderOpenHandled?: () => void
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
  openCareWater = false,
  onReminderOpenHandled,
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

  useEffect(() => {
    // A watering reminder tap lands on the Care tab's Water sub-tab. Replace
    // the current hash so the back gesture still leads to the previous screen.
    if (!openCareWater) return
    selectScreen('care', 'replace', 'water')
    onReminderOpenHandled?.()
  }, [openCareWater, selectScreen, onReminderOpenHandled])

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
            <CareScheduleCalendar
              rows={rows}
              loading={loading}
              onWater={onWater}
              onWaterMany={onWaterMany}
              onFertilize={onFertilize}
            />
          )}

          {screen === 'account' && (
            <MobileAccountScreen
              rows={rows}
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
        <RoomWaterDialog
          rows={allRows}
          onClose={() => setRoomDialogOpen(false)}
          onWaterMany={onWaterMany}
          onWatered={handleWatered}
        />
      )}
    </>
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
  const [calendarNotice, setCalendarNotice] = useState('')

  async function handleCalendarEvent(row: PlantRow) {
    setCalendarNotice('')
    const result = await openDeviceCareEvent(row, isWater ? 'watering' : 'feeding')
    if (result === 'unavailable') {
      setCalendarNotice('No calendar app could open the event. You can still care for your plants here.')
    }
  }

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
          {rows.map((row) => {
            const { plant, now } = row
            return (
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
                <div className="mobile-care-actions">
                  <button
                    type="button"
                    className="mobile-care-calendar"
                    aria-label={`Add ${isWater ? 'watering' : 'feeding'} to calendar for ${plant.name}`}
                    onClick={() => { void handleCalendarEvent(row) }}
                  >
                    <CalendarPlus size={19} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="mobile-care-done"
                    aria-label={isWater ? `Mark ${plant.name} as watered` : `Mark ${plant.name} as fed`}
                    onClick={() => onAction(plant)}
                  >
                    <Check size={17} aria-hidden="true" />
                    <span>{isWater ? 'Watered' : 'Fed'}</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {calendarNotice && <p className="mobile-care-notice" role="status">{calendarNotice}</p>}
    </section>
  )
}

interface MobileAccountScreenProps {
  rows: PlantRow[]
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
  rows, plantCount, onImport, onExport, cloudSession, cloudConfigured, cloudBusy, cloudError, cloudSync,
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
  const [reminder, setReminder] = useState<ReminderStatus>(REMINDER_OFF)
  const [reminderLoaded, setReminderLoaded] = useState(false)
  const [reminderBusy, setReminderBusy] = useState(false)
  const [reminderNotice, setReminderNotice] = useState('')

  useEffect(() => {
    // A successful reset signs out, so the nested dialog must not reopen on the
    // next login. Closing it here also clears its stale fields.
    if (!signedIn) {
      setResetOpen(false)
      cancelLogout()
    }
  }, [signedIn, cancelLogout])

  useEffect(() => {
    let active = true
    void readReminderStatus().then((status) => {
      if (!active) return
      setReminder(status)
      setReminderNotice(status.permission === 'denied' ? reminderBlockedMessage('denied') : '')
      setReminderLoaded(true)
    })
    return () => { active = false }
  }, [])

  async function toggleReminder() {
    if (reminderBusy || !reminderLoaded) return
    setReminderBusy(true)
    if (reminder.enabled) {
      const disabled = await setDailyReminderEnabled(false)
      if (disabled) await syncReminderSchedule(rows)
      setReminder((current) => ({ ...current, enabled: disabled ? false : current.enabled }))
      setReminderNotice(disabled ? '' : 'Daily reminders could not be changed on this device.')
      setReminderBusy(false)
      return
    }

    // Permission is requested only here, after the user asks for the reminder.
    const permission = await requestReminderPermission()
    if (permission !== 'granted') {
      setReminder({ enabled: false, permission })
      setReminderNotice(reminderBlockedMessage(permission))
      setReminderBusy(false)
      return
    }
    const enabled = await setDailyReminderEnabled(true)
    if (enabled) await syncReminderSchedule(rows)
    setReminder({ enabled, permission })
    setReminderNotice(enabled ? '' : 'Daily reminders could not be saved on this device.')
    setReminderBusy(false)
  }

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

      <div className="mobile-account-card">
        <span className="mobile-account-icon"><Bell size={24} aria-hidden="true" /></span>
        <h2>Daily watering reminder</h2>
        <p>
          One local reminder per day when a plant's watering schedule says it is due, including overdue plants. No account, no internet, no third-party service.
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={reminder.enabled}
          aria-label="Daily watering reminder"
          className={reminder.enabled ? 'mobile-reminder-switch is-on' : 'mobile-reminder-switch'}
          disabled={!reminderLoaded || reminderBusy}
          onClick={() => { void toggleReminder() }}
        >
          <span className="mobile-reminder-switch-track" aria-hidden="true">
            <span className="mobile-reminder-switch-thumb" />
          </span>
          <span>{reminder.enabled ? 'On' : 'Off'}</span>
        </button>
        {reminderNotice && <p className="mobile-account-footnote" role="status">{reminderNotice}</p>}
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
