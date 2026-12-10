import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, KeyRound, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { MAX_NEW_PASSWORD_LENGTH } from '../lib/cloudAuth'

interface NewPasswordDialogProps {
  accountName: string
  busy: boolean
  error: string
  mode?: 'first-login' | 'reset'
  onSubmit: (newPassword: string) => Promise<boolean>
  onCancel: () => void
}

/**
 * Shared new/confirm password dialog. Used for the first-password challenge and
 * for the signed-in reset-password flow.
 */
export function NewPasswordDialog({ accountName, busy, error, mode = 'first-login', onSubmit, onCancel }: NewPasswordDialogProps) {
  const dialogRef = useDialogFocus<HTMLElement>(onCancel)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [newError, setNewError] = useState('')
  const [confirmError, setConfirmError] = useState('')

  const canSubmit = !busy
  const newErrorId = 'new-password-error'
  const confirmErrorId = 'confirm-password-error'

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNewError('')
    setConfirmError('')

    if (newPassword.length === 0) {
      setNewError('Enter a new password.')
      return
    }
    if (newPassword.length > MAX_NEW_PASSWORD_LENGTH) {
      setNewError('Password is too long.')
      return
    }
    if (confirmPassword !== newPassword) {
      setConfirmError('The passwords do not match. Re-enter the new password.')
      return
    }

    void onSubmit(newPassword).then((ok) => {
      if (!ok) return
      setNewPassword('')
      setConfirmPassword('')
    })
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <section
        className="plant-dialog new-password-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-password-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">ACCOUNT SECURITY</p>
            <h2 id="new-password-title">Set a new password</h2>
          </div>
          <button className="icon-button" onClick={onCancel} aria-label="Close dialog" disabled={busy}>
            <X size={19} />
          </button>
        </div>

        <p className="dialog-intro">
          {mode === 'reset'
            ? `Choose a new password for ${accountName || 'this account'}. After the change you will be signed out and need to log in again.`
            : `${accountName ? `${accountName} needs a new password before signing in.` : 'Your account needs a new password before signing in.'} Choose a new password, then log in again.`}
        </p>

        <form className="new-password-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="new-password">New password</label>
            <div className="password-input">
              <input
                id="new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={busy}
                aria-invalid={newError ? true : undefined}
                aria-describedby={newError ? newErrorId : undefined}
                data-autofocus
              />
              <button
                type="button"
                className="password-visibility"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
                disabled={busy}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            {newError && <p id={newErrorId} className="field-hint account-dialog-error">{newError}</p>}
          </div>

          <div className="field">
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              id="confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              disabled={busy}
              aria-invalid={confirmError ? true : undefined}
              aria-describedby={confirmError ? confirmErrorId : undefined}
            />
            {confirmError && <p id={confirmErrorId} className="field-hint account-dialog-error">{confirmError}</p>}
          </div>

          {error && <p className="field-hint account-dialog-error" role="alert" aria-live="polite">{error}</p>}

          <div className="new-password-actions">
            <button type="button" className="button button-outline" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={!canSubmit}>
              <KeyRound size={16} /> {busy ? 'Saving…' : 'Save new password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
