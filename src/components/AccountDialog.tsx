import { useEffect, useState } from 'react'
import { Download, KeyRound, LogOut, RefreshCw, Upload, UserRound, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useLogoutConfirm } from '../hooks/useLogoutConfirm'
import type { CloudSyncStatus } from '../hooks/useCloudSync'
import type { CloudPasswordChallenge, CloudSession } from '../lib/cloudAuth'
import { CloudSignInForm } from './CloudSignInForm'
import { NewPasswordDialog } from './NewPasswordDialog'

interface AccountDialogProps {
  onClose: () => void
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

export function AccountDialog({
  onClose, onImport, onExport, cloudSession, cloudConfigured, cloudBusy, cloudError, cloudSync,
  cloudPasswordChallenge, cloudNotice, onLogin, onCompleteNewPassword, onCancelPasswordChallenge, onChangePassword, onLogout,
}: AccountDialogProps) {
  // The challenge/reset dialog owns Escape and focus while it is open.
  const [resetOpen, setResetOpen] = useState(false)
  const dialogRef = useDialogFocus<HTMLElement>(onClose, cloudPasswordChallenge === null && !resetOpen)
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
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="plant-dialog backup-dialog account-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-dialog-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">ACCOUNT</p>
            <h2 id="account-dialog-title">Account</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={19} />
          </button>
        </div>

        <p className="dialog-intro">
          Plantjes is local-first. You can optionally log in to sync supported plant fields and photos across devices. Cloud sync sends account and plant data to Plantjes cloud endpoints; photos are uploaded only while you are signed in.
        </p>

        <div className="account-dialog-card">
          <span className="account-dialog-icon"><UserRound size={24} aria-hidden="true" /></span>
          <div className="account-dialog-copy">
            <h3>{signedIn ? 'Signed in' : 'Cloud sync'}</h3>
            <p>
              {signedIn
                ? `Signed in as ${cloudSession.account.accountName}.`
                : 'Sign in with your Plantjes account to access cloud sync.'}
            </p>
          </div>

          {signedIn ? (
            <div className="account-dialog-login">
              <div className="account-dialog-sync">
                <p className="field-hint account-dialog-hint" aria-live="polite">
                  {cloudSync.syncing
                    ? 'Syncing with the cloud…'
                    : cloudSync.lastSyncedAt
                      ? `Last synced ${new Date(cloudSync.lastSyncedAt).toLocaleTimeString()}.`
                      : 'Cloud sync is starting.'}
                </p>
                <button
                  type="button"
                  className="button button-outline"
                  disabled={cloudSync.syncing || cloudBusy}
                  onClick={() => { void cloudSync.syncNow() }}
                >
                  <RefreshCw size={16} /> {cloudSync.syncing ? 'Syncing…' : 'Sync cloud DB'}
                </button>
              </div>
              {cloudSync.conflicts > 0 && (
                <p className="field-hint account-dialog-hint">{cloudSync.conflicts} sync conflict(s) recorded.</p>
              )}
              {cloudSync.error && <p className="field-hint account-dialog-error" role="alert">{cloudSync.error}</p>}
              {logoutConfirming ? (
                <div className="account-dialog-logout-confirm">
                  <p className="field-hint account-dialog-warning" role="alert">
                    This deletes the journal, photos and sync history saved on this device.
                    Export a backup first if you need it.
                  </p>
                  <div className="account-dialog-session-actions">
                    <button
                      ref={logoutConfirmRef}
                      type="button"
                      className="button button-danger"
                      disabled={cloudBusy}
                      onClick={() => { cancelLogout(); void onLogout() }}
                    >
                      <LogOut size={16} /> {cloudBusy ? 'Signing out…' : 'Log out and delete local data'}
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={cloudBusy}
                      onClick={cancelLogout}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="account-dialog-session-actions">
                  <button
                    type="button"
                    className="button button-outline"
                    disabled={cloudBusy}
                    onClick={() => setResetOpen(true)}
                  >
                    <KeyRound size={16} /> Reset password
                  </button>
                  <button
                    type="button"
                    className="button button-outline"
                    disabled={cloudBusy}
                    onClick={requestLogout}
                  >
                    <LogOut size={16} /> {cloudBusy ? 'Signing out…' : 'Log out'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <CloudSignInForm
              variant="dialog"
              configured={cloudConfigured}
              busy={cloudBusy}
              error={cloudError}
              notice={cloudNotice}
              resetSignal={cloudPasswordChallenge}
              onLogin={onLogin}
            />
          )}
        </div>

        <div className="account-dialog-backup">
          <p className="eyebrow">LOCAL BACKUP</p>
          <p className="dialog-intro">
            Export a <strong>.plantjes</strong> file to keep a backup, or import one to restore a journal.
          </p>
          <div className="account-dialog-actions">
            <button type="button" className="button button-outline" onClick={onImport}>
              <Upload size={16} /> Import backup
            </button>
            <button type="button" className="button button-outline" onClick={onExport}>
              <Download size={16} /> Export backup
            </button>
          </div>
        </div>
      </section>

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
    </div>
  )
}
