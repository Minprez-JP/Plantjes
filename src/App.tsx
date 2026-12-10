import { useMemo, useState } from 'react'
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
import { SiteFooter } from './components/SiteFooter'
import { TopBar } from './components/TopBar'
import { useCloudAuth } from './hooks/useCloudAuth'
import { useCloudSync } from './hooks/useCloudSync'
import { usePlantJournal } from './hooks/usePlantJournal'
import { listBackupLocations } from './lib/backup'
import { formatToday } from './lib/dates'
import { isNativeMobilePlatform } from './lib/platform'

function App() {
  const isNativeMobile = isNativeMobilePlatform()
  const {
    rows,
    dueRows,
    dueFeedRows,
    wateredCount,
    feedingTrackedCount,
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
    waterPlant,
    waterPlants,
    fertilizePlant,
    removePlant,
  } = usePlantJournal()
  const cloud = useCloudAuth()
  const cloudSync = useCloudSync(cloud.session, rows, cloud.ensureSession, true, reloadPlants)
  const [accountOpen, setAccountOpen] = useState(false)

  const backupLocationCount = useMemo(
    () => listBackupLocations(rows.map(({ plant }) => plant), locations).length,
    [locations, rows],
  )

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

  if (isNativeMobile) {
    return (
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
      >
        {dialogs}
      </MobileShell>
    )
  }

  return (
    <div className="app-shell">
      <TopBar onAddPlant={openNewPlant} onOpenAccount={openAccount} cloudSignedIn={cloud.session !== null} />

      <main id="top" className="dashboard">
        <section className="welcome-row">
          <div className="date-note"><Sun size={16} /><span>{formatToday()}</span></div>
        </section>

        <OverviewStrip
          plantCount={rows.length}
          dueCount={dueRows.length}
          wateredCount={wateredCount}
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
            onOpenNote={openNote}
            onWater={waterPlant}
            onWaterMany={waterPlants}
            onFertilize={fertilizePlant}
            onDelete={removePlant}
          />
          <CareSidebar
            dueRows={dueRows}
            dueFeedRows={dueFeedRows}
            feedingTrackedCount={feedingTrackedCount}
            onWater={waterPlant}
            onFertilize={fertilizePlant}
          />
        </div>

        <SiteFooter />
      </main>

      {dialogs}
    </div>
  )
}

export default App
