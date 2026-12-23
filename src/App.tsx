import { useCallback, useEffect, useMemo, useState } from 'react'
import { Sun } from 'lucide-react'
import { AccountDialog } from './components/AccountDialog'
import { CareDialog } from './components/CareDialog'
import { CareSidebar } from './components/CareSidebar'
import { CollectionSection } from './components/CollectionSection'
import { ExportDialog } from './components/ExportDialog'
import { ImportDialog } from './components/ImportDialog'
import { MobileShell } from './components/MobileShell'
import { NoteDialog } from './components/NoteDialog'
import { OverviewStrip } from './components/OverviewStrip'
import { PlantDialog } from './components/PlantDialog'
import { ScheduleDialog } from './components/ScheduleDialog'
import { SiteFooter } from './components/SiteFooter'
import { SplashScreen } from './components/SplashScreen'
import { StartWindow } from './components/StartWindow'
import { TopBar } from './components/TopBar'
import { useCloudAuth } from './hooks/useCloudAuth'
import { useCloudSync } from './hooks/useCloudSync'
import { usePlantJournal } from './hooks/usePlantJournal'
import { listBackupLocations } from './lib/backup'
import { formatToday } from './lib/dates'
import { hasSyncedJournal } from './lib/localJournal'
import { isNativeMobilePlatform } from './lib/platform'
import { syncReminderSchedule, takeReminderOpenRequest } from './lib/reminderSettings'

function App() {
  const isNativeMobile = isNativeMobilePlatform()
  const {
    rows,
    dueRows,
    dueFeedRows,
    feedingTrackedCount,
    nextWateringLabel,
    nextFeedingLabel,
    loading,
    loadError,
    actionError,
    locations,
    formOpen,
    editingPlant,
    saveError,
    carePlant,
    careError,
    schedulePlant,
    scheduleType,
    scheduleError,
    notePlant,
    noteError,
    exportOpen,
    exportError,
    importOpen,
    importError,
    openNewPlant,
    openEditPlant,
    closeForm,
    savePlant,
    addLocation,
    openCareDetails,
    closeCareDetails,
    saveCare,
    openSchedule,
    closeSchedule,
    saveSchedule,
    openNote,
    closeNote,
    saveNote,
    openExport,
    closeExport,
    exportJournal,
    openImport,
    closeImport,
    importJournal,
    reloadPlants,
    clearJournalState,
    waterPlant,
    waterPlants,
    fertilizePlant,
    removePlant,
  } = usePlantJournal()
  const cloud = useCloudAuth(true, clearJournalState)
  const cloudSync = useCloudSync(cloud.session, rows, cloud.ensureSession, true, reloadPlants)
  const [accountOpen, setAccountOpen] = useState(false)
  const [startChoice, setStartChoice] = useState<'local' | null>(null)
  const [syncedJournal, setSyncedJournal] = useState(false)
  const [reminderOpenPending, setReminderOpenPending] = useState(false)

  const booting = cloud.configured && cloud.restoring
  const gateOpen = cloud.configured && !cloud.restoring && cloud.session === null && startChoice === null

  useEffect(() => {
    // A restored or newly created session always wins over the local choice.
    if (cloud.session) setStartChoice(null)
  }, [cloud.session])

  useEffect(() => {
    // The account dialog cannot stay open behind the gate; close it so signing
    // in from the start window does not reveal a stale dialog afterwards.
    if (gateOpen) setAccountOpen(false)
  }, [gateOpen])

  useEffect(() => {
    if (!gateOpen) return
    let active = true
    void hasSyncedJournal().then((value) => {
      if (active) setSyncedJournal(value)
    })
    return () => { active = false }
  }, [gateOpen])

  useEffect(() => {
    // Reschedule after load, plant edits, watering actions and cloud reloads.
    if (!isNativeMobile || loading) return
    void syncReminderSchedule(rows)
  }, [isNativeMobile, loading, rows])

  useEffect(() => {
    // A reminder tap only records the destination here. MobileShell mounts
    // after the start window and session restore, so routing never bypasses
    // the sign-in / local-choice gate.
    if (!isNativeMobile) return
    let active = true
    const consumeTap = () => {
      void takeReminderOpenRequest().then((open) => {
        if (active && open) setReminderOpenPending(true)
      })
    }
    consumeTap()
    window.addEventListener('plantjes:reminder-open', consumeTap)
    return () => {
      active = false
      window.removeEventListener('plantjes:reminder-open', consumeTap)
    }
  }, [isNativeMobile])

  const backupLocationCount = useMemo(
    () => listBackupLocations(rows.map(({ plant }) => plant), locations).length,
    [locations, rows],
  )

  const handleReminderOpenHandled = useCallback(() => setReminderOpenPending(false), [])

  const openAccount = () => setAccountOpen(true)
  const closeAccount = () => setAccountOpen(false)
  const openAccountImport = () => {
    closeAccount()
    openImport()
  }
  const openAccountExport = () => {
    closeAccount()
    openExport()
  }

  const dialogs = (
    <>
      {accountOpen && (
        <AccountDialog
          onClose={closeAccount}
          onImport={openAccountImport}
          onExport={openAccountExport}
          cloudSession={cloud.session}
          cloudConfigured={cloud.configured}
          cloudBusy={cloud.busy}
          cloudError={cloud.error}
          cloudSync={cloudSync}
          cloudPasswordChallenge={cloud.passwordChallenge}
          cloudNotice={cloud.passwordNotice}
          onLogin={cloud.login}
          onCompleteNewPassword={cloud.completeNewPassword}
          onCancelPasswordChallenge={cloud.cancelPasswordChallenge}
          onChangePassword={cloud.changePassword}
          onLogout={cloud.logout}
        />
      )}

      {formOpen && (
        <PlantDialog
          key={editingPlant?.id ?? 'new-plant'}
          plant={editingPlant}
          locations={locations}
          error={saveError}
          onClose={closeForm}
          onSave={savePlant}
          onAddLocation={addLocation}
        />
      )}

      {carePlant && (
        <CareDialog
          key={carePlant.id}
          plant={carePlant}
          error={careError}
          onClose={closeCareDetails}
          onSave={saveCare}
        />
      )}

      {schedulePlant && scheduleType && (
        <ScheduleDialog
          key={`${schedulePlant.id ?? 'unsaved'}-${scheduleType}`}
          plant={schedulePlant}
          type={scheduleType}
          error={scheduleError}
          onTypeChange={(nextType) => openSchedule(schedulePlant, nextType)}
          onClose={closeSchedule}
          onSave={saveSchedule}
        />
      )}

      {notePlant && (
        <NoteDialog
          key={notePlant.id}
          plant={notePlant}
          error={noteError}
          onClose={closeNote}
          onSave={saveNote}
        />
      )}

      {exportOpen && (
        <ExportDialog
          plantCount={rows.length}
          locationCount={backupLocationCount}
          error={exportError}
          onClose={closeExport}
          onExport={exportJournal}
        />
      )}

      {importOpen && (
        <ImportDialog
          currentPlantCount={rows.length}
          currentLocationCount={locations.length}
          error={importError}
          onClose={closeImport}
          onImport={importJournal}
        />
      )}
    </>
  )

  const journalShell = isNativeMobile ? (
    <MobileShell
      rows={rows}
      dueRows={dueRows}
      dueFeedRows={dueFeedRows}
      feedingTrackedCount={feedingTrackedCount}
      loading={loading}
      error={loadError || actionError}
      onAddPlant={openNewPlant}
      onEditPlant={openEditPlant}
      onOpenCare={openCareDetails}
      onEditSchedule={openSchedule}
      onOpenNote={openNote}
      onWater={waterPlant}
      onWaterMany={waterPlants}
      onFertilize={fertilizePlant}
      onDeletePlant={removePlant}
      onImport={openImport}
      onExport={openExport}
      cloudSession={cloud.session}
      cloudConfigured={cloud.configured}
      cloudBusy={cloud.busy}
      cloudError={cloud.error}
      cloudSync={cloudSync}
      cloudPasswordChallenge={cloud.passwordChallenge}
      cloudNotice={cloud.passwordNotice}
      onCloudLogin={cloud.login}
      onCloudCompleteNewPassword={cloud.completeNewPassword}
      onCloudCancelPasswordChallenge={cloud.cancelPasswordChallenge}
      onCloudChangePassword={cloud.changePassword}
      onCloudLogout={cloud.logout}
      openCareWater={reminderOpenPending}
      onReminderOpenHandled={handleReminderOpenHandled}
    >
      {dialogs}
    </MobileShell>
  ) : (
    <div className="app-shell">
      <TopBar onAddPlant={openNewPlant} onOpenAccount={openAccount} cloudSignedIn={cloud.session !== null} />

      <main id="top" className="dashboard">
        <section className="welcome-row">
          <div className="date-note"><Sun size={16} /><span>{formatToday()}</span></div>
        </section>

        <OverviewStrip
          plantCount={rows.length}
          dueCount={dueRows.length}
          nextWateringLabel={nextWateringLabel}
          nextFeedingLabel={nextFeedingLabel}
        />

        <div className="content-layout">
          <CollectionSection
            rows={rows}
            loading={loading}
            error={loadError || actionError}
            onAdd={openNewPlant}
            onEdit={openEditPlant}
            onEditCare={openCareDetails}
            onEditSchedule={openSchedule}
            onOpenNote={openNote}
            onWater={waterPlant}
            onWaterMany={waterPlants}
            onFertilize={fertilizePlant}
            onDelete={removePlant}
          />
          <CareSidebar
            dueRows={dueRows}
            dueFeedRows={dueFeedRows}
            allRows={rows}
            feedingTrackedCount={feedingTrackedCount}
            onWater={waterPlant}
            onWaterMany={waterPlants}
            onFertilize={fertilizePlant}
          />
        </div>

        <SiteFooter />
      </main>

      {dialogs}
    </div>
  )

  return (
    <>
      {booting ? null : gateOpen ? (
        <StartWindow
          busy={cloud.busy}
          error={cloud.error}
          notice={cloud.passwordNotice}
          offline={cloud.issue === 'offline'}
          hasSyncedJournal={syncedJournal}
          challenge={cloud.passwordChallenge}
          onLogin={cloud.login}
          onCompleteNewPassword={cloud.completeNewPassword}
          onCancelPasswordChallenge={cloud.cancelPasswordChallenge}
          onUseLocal={() => setStartChoice('local')}
        />
      ) : journalShell}
      {isNativeMobile && <SplashScreen ready={!loading && !cloud.restoring} />}
    </>
  )
}

export default App
