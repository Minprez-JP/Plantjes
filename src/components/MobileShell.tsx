import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  Download,
  Droplets,
  KeyRound,
  LayoutGrid,
  Leaf,
  PlantPot,
  Plus,
  RefreshCw,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import type { Plant } from '../db'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { listPlantLocations, selectRoomRows } from '../lib/plants'
import type { PlantRow } from '../types'
import { CollectionSection } from './CollectionSection'
import { FilterSelect } from './FilterSelect'
import { NewPasswordDialog } from './NewPasswordDialog'

const MOBILE_SCREENS = ['collection', 'water', 'feed', 'account'] as const
export type MobileScreen = (typeof MOBILE_SCREENS)[number]

const SCREEN_TITLES: Record<MobileScreen, string> = {
  collection: 'Collection',
  water: 'Water',
  feed: 'Feed',
  account: 'Account',
}

interface MobileHashState {
  screen: MobileScreen
}

/**
 * Hash navigation is used deliberately: unlike pushState alone, a hash change
 * is a real WebView history entry, so browser and Android back gestures can
 * restore the previous screen instead of leaving the app.
 */
function readMobileHash(hash: string): MobileHashState | null {
  const raw = hash.replace(/^#\/?/, '')
  if (!raw) return null

  const [screen] = raw.split('/')
  if (!(MOBILE_SCREENS as readonly string[]).includes(screen)) return null

  return { screen: screen as MobileScreen }
}

function writeMobileHash(screen: MobileScreen, mode: 'push' | 'replace') {
  const next = `#/${screen}`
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
  const [expandedPlantId, setExpandedPlantId] = useState<number | undefined>()

  const selectScreen = useCallback((next: MobileScreen, mode: 'push' | 'replace' = 'push') => {
    writeMobileHash(next, mode)
    setScreen(next)
    if (next !== 'collection') setExpandedPlantId(undefined)
  }, [])

  useEffect(() => {
    const restored = readMobileHash(window.location.hash)
    if (restored) setScreen(restored.screen)
    else writeMobileHash('collection', 'replace')

    const syncFromHash = () => {
      const next = readMobileHash(window.location.hash)
      if (next) setScreen(next.screen)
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
    { id: 'water', label: 'Water', icon: Droplets, count: dueRows.length },
    { id: 'feed', label: 'Feed', icon: Leaf, count: dueFeedRows.length },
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
              onOpenNote={onOpenNote}
              onWater={onWater}
              onWaterMany={onWaterMany}
              onFertilize={onFertilize}
              onDelete={onDeletePlant}
              mobile
              onExpandedPlantChange={setExpandedPlantId}
            />
          )}

          {screen === 'water' && (
            <MobileWaterScreen
              rows={dueRows}
              allRows={rows}
              loading={loading}
              onAction={onWater}
              onWaterMany={onWaterMany}
            />
          )}

          {screen === 'feed' && (
            <MobileCareScreen
              variant="feed"
              rows={dueFeedRows}
              loading={loading}
              feedingTrackedCount={feedingTrackedCount}
              onAction={onFertilize}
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
              {roomRows.map(({ plant, daysLeft }) => {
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
                      {daysLeft <= 0 ? 'Water today' : `Every ${plant.waterEveryDays} days`}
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
                : 'Add a feeding interval in care details to start tracking.'}
          </p>
        </div>
      ) : (
        <ul className="mobile-care-list">
          {rows.map(({ plant }) => (
            <li key={plant.id} className="mobile-care-row">
              <span className="mobile-care-copy">
                <strong>{plant.name}</strong>
                <small>{plant.location || plant.environment}</small>
              </span>
              <span className="mobile-care-detail">
                {isWater
                  ? `Every ${plant.waterEveryDays} days`
                  : `Every ${plant.fertilizeEveryDays} days`}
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
  const [accountName, setAccountName] = useState('')
  const [password, setPassword] = useState('')
  const [localError, setLocalError] = useState('')
  const [resetOpen, setResetOpen] = useState(false)
  const signedIn = cloudSession !== null
  const canLogin = cloudConfigured && !cloudBusy && accountName.trim().length > 0 && password.length > 0

  useEffect(() => {
    if (!cloudPasswordChallenge) return
    // The temporary password is no longer useful once the challenge is shown.
    setPassword('')
    setLocalError('')
  }, [cloudPasswordChallenge])

  useEffect(() => {
    // A successful reset signs out, so the nested dialog must not reopen on the
    // next login. Closing it here also clears its stale fields.
    if (!signedIn) setResetOpen(false)
  }, [signedIn])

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
              <button type="button" className="mobile-account-action" disabled={cloudBusy} onClick={() => { setLocalError(''); setResetOpen(true) }}>
                <KeyRound size={18} aria-hidden="true" /> Reset password
              </button>
              <button type="button" className="mobile-account-action is-primary" disabled={cloudBusy} onClick={() => { void onLogout() }}>
                {cloudBusy ? 'Signing out…' : 'Log out'}
              </button>
            </div>
          </>
        ) : (
          <form
            className="mobile-account-form"
            onSubmit={(event) => {
              event.preventDefault()
              setLocalError('')
              if (!cloudConfigured) { setLocalError('Cloud sync is not configured for this app build.'); return }
              void onLogin(accountName, password).then((ok) => { if (ok) { setPassword(''); setLocalError('') } })
            }}
          >
            <label className="mobile-filter-field"><span>Account name</span><input type="text" autoComplete="username" value={accountName} onChange={(e) => setAccountName(e.target.value)} disabled={cloudBusy} /></label>
            <label className="mobile-filter-field"><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={cloudBusy} /></label>
            {cloudNotice && <p className="mobile-account-footnote mobile-account-success" role="status" aria-live="polite">{cloudNotice}</p>}
            {(localError || cloudError) && <p className="mobile-account-footnote" role="alert">{localError || cloudError}</p>}
            {!cloudConfigured && <p className="mobile-account-footnote">Cloud sync is not configured for this app build.</p>}
            <div className="mobile-account-actions">
              <button type="submit" className="mobile-account-action is-primary" disabled={!canLogin}>
                {cloudBusy ? 'Signing in…' : 'Log in'}
              </button>
            </div>
          </form>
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
