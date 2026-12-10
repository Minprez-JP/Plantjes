import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LogIn } from 'lucide-react'

type SignInVariant = 'dialog' | 'mobile' | 'start'

interface CloudSignInFormProps {
  variant: SignInVariant
  configured: boolean
  busy: boolean
  error: string
  notice: string
  /** Change this value to clear a stale password (for example on a challenge). */
  resetSignal?: unknown
  autoFocus?: boolean
  onLogin: (accountName: string, password: string) => Promise<boolean>
}

/**
 * Shared account-name/password form used by the desktop dialog, the mobile
 * account screen and the cold-start window. The surrounding card, dialog
 * chrome and password-challenge handling stay with each owner.
 */
export function CloudSignInForm({
  variant,
  configured,
  busy,
  error,
  notice,
  resetSignal,
  autoFocus = false,
  onLogin,
}: CloudSignInFormProps) {
  const [accountName, setAccountName] = useState('')
  const [password, setPassword] = useState('')
  const [localError, setLocalError] = useState('')
  const accountRef = useRef<HTMLInputElement>(null)

  const isMobile = variant === 'mobile'
  const fieldClass = isMobile ? 'mobile-filter-field' : 'field'
  const formClass = isMobile
    ? 'mobile-account-form'
    : variant === 'dialog'
      ? 'account-login-form'
      : 'start-window-form'
  const hintClass = isMobile ? 'mobile-account-footnote' : 'field-hint account-dialog-error'
  const noticeClass = isMobile
    ? 'mobile-account-footnote mobile-account-success'
    : 'field-hint account-dialog-success'
  const submitClass = isMobile
    ? 'mobile-account-action is-primary'
    : variant === 'dialog'
      ? 'button button-primary account-dialog-login'
      : 'button button-primary start-window-submit'

  useEffect(() => {
    // The temporary password is no longer useful once a challenge is shown.
    setPassword('')
    setLocalError('')
  }, [resetSignal])

  useEffect(() => {
    if (autoFocus) accountRef.current?.focus()
  }, [autoFocus])

  const canLogin = configured && !busy && accountName.trim().length > 0 && password.length > 0

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    if (!configured) {
      setLocalError('Cloud sync is not configured for this app build.')
      return
    }
    void onLogin(accountName, password).then((ok) => {
      if (ok) {
        setPassword('')
        setLocalError('')
      }
    })
  }

  return (
    <form className={formClass} onSubmit={handleSubmit}>
      <label className={fieldClass}>
        <span>Account name</span>
        <input
          ref={accountRef}
          type="text"
          autoComplete="username"
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
          disabled={busy}
        />
      </label>
      <label className={fieldClass}>
        <span>Password</span>
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={busy}
        />
      </label>
      {notice && <p className={noticeClass} role="status" aria-live="polite">{notice}</p>}
      {(localError || error) && <p className={hintClass} role="alert">{localError || error}</p>}
      {!configured && <p className={hintClass}>Cloud sync is not configured for this app build.</p>}
      <button type="submit" className={submitClass} disabled={!canLogin}>
        <LogIn size={16} aria-hidden="true" /> {busy ? 'Signing in…' : 'Log in'}
      </button>
    </form>
  )
}
