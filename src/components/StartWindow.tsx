import { useEffect, useRef, useState } from 'react'
import { PlantPot } from 'lucide-react'
import type { CloudPasswordChallenge } from '../lib/cloudAuth'
import { CloudSignInForm } from './CloudSignInForm'
import { NewPasswordDialog } from './NewPasswordDialog'

interface StartWindowProps {
  busy: boolean
  error: string
  notice: string
  offline: boolean
  hasSyncedJournal: boolean
  challenge: CloudPasswordChallenge | null
  onLogin: (accountName: string, password: string) => Promise<boolean>
  onCompleteNewPassword: (newPassword: string) => Promise<boolean>
  onCancelPasswordChallenge: () => void
  onUseLocal: () => void
}

/**
 * Cold-start gate shown when the app is not signed in.
 *
 * The journal is already loaded underneath, but nothing personal is rendered
 * until the person at the device chooses. This keeps a shared browser or phone
 * from showing the previous account's plants before anyone authenticates.
 */
export function StartWindow({
  busy,
  error,
  notice,
  offline,
  hasSyncedJournal,
  challenge,
  onLogin,
  onCompleteNewPassword,
  onCancelPasswordChallenge,
  onUseLocal,
}: StartWindowProps) {
  const [signInOpen, setSignInOpen] = useState(false)
  const primaryRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!signInOpen) primaryRef.current?.focus()
  }, [signInOpen])

  return (
    <div className="start-window">
      <section
        className="start-window-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-window-title"
      >
        <span className="start-window-mark" aria-hidden="true">
          <PlantPot size={36} strokeWidth={1.6} />
        </span>
        <p className="eyebrow">PLANTJES</p>
        <h1 id="start-window-title">Your plant journal</h1>
        <p className="start-window-intro">
          Sign in to load your cloud journal, or open the journal saved on this device.
        </p>

        {signInOpen ? (
          <>
            <CloudSignInForm
              variant="start"
              configured
              busy={busy}
              error={error}
              notice={notice}
              resetSignal={challenge}
              autoFocus
              onLogin={onLogin}
            />
            <button
              type="button"
              className="button button-quiet start-window-back"
              onClick={() => setSignInOpen(false)}
              disabled={busy}
            >
              Back
            </button>
          </>
        ) : (
          <>
            {error && <p className="start-window-note is-error" role="status">{error}</p>}
            {hasSyncedJournal && (
              <p className="start-window-note is-warning">
                This device already holds a journal from a previous cloud sign-in.
                {' '}<strong>Use local</strong> opens that copy.
              </p>
            )}
            <div className="start-window-actions">
              <button
                ref={primaryRef}
                type="button"
                className="button button-primary start-window-primary"
                onClick={() => setSignInOpen(true)}
              >
                Sign in
              </button>
              <button
                type="button"
                className="button button-outline start-window-secondary"
                onClick={onUseLocal}
              >
                {offline ? 'Continue offline' : 'Use local'}
              </button>
            </div>
            <p className="start-window-hint">
              Local mode keeps everything on this device. Signing in loads your cloud journal.
            </p>
          </>
        )}
      </section>

      {challenge && (
        <NewPasswordDialog
          accountName={challenge.accountName}
          busy={busy}
          error={error}
          onSubmit={onCompleteNewPassword}
          onCancel={onCancelPasswordChallenge}
        />
      )}
    </div>
  )
}
