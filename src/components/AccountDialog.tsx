import { useEffect, useState } from 'react'
import { Download, KeyRound, LogIn, LogOut, RefreshCw, Upload, UserRound, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { CloudSyncStatus } from '../hooks/useCloudSync'
import type { CloudPasswordChallenge, CloudSession } from '../lib/cloudAuth'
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
  const [accountName, setAccountName] = useState('')
  const [password, setPassword] = useState('')
  const [localError, setLocalError] = useState('')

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
              <div className="account-dialog-session-actions">
                <button
                  type="button"
                  className="button button-outline"
                  disabled={cloudBusy}
                  onClick={() => { setLocalError(''); setResetOpen(true) }}
                >
                  <KeyRound size={16} /> Reset password
                </button>
                <button
                  type="button"
                  className="button button-outline"
                  disabled={cloudBusy}
                  onClick={() => { void onLogout() }}
                >
                  <LogOut size={16} /> {cloudBusy ? 'Signing out…' : 'Log out'}
                </button>
              </div>
            </div>
          ) : (
            <form
              className="account-login-form"
              onSubmit={(event) => {
                event.preventDefault()
                setLocalError('')
                if (!cloudConfigured) {
                  setLocalError('Cloud sync is not configured for this app build.')
                  return
                }
                void onLogin(accountName, password).then((ok) => {
                  if (ok) { setPassword(''); setLocalError('') }
                })
              }}
            >
              <label className="field">
                <span>Account name</span>
                <input
                  type="text"
                  autoComplete="username"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  disabled={cloudBusy}
                />
              </label>
              <label className="field">
                <span>Password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={cloudBusy}
                />
              </label>
              {cloudNotice && <p className="field-hint account-dialog-success" role="status" aria-live="polite">{cloudNotice}</p>}
              {(localError || cloudError) && <p className="field-hint account-dialog-error" role="alert">{localError || cloudError}</p>}
              {!cloudConfigured && <p className="field-hint account-dialog-hint">Cloud sync is not configured for this app build.</p>}
              <button type="submit" className="button button-primary account-dialog-login" disabled={!canLogin}>
                <LogIn size={16} /> {cloudBusy ? 'Signing in…' : 'Log in'}
              </button>
            </form>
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
