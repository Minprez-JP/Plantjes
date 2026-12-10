// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StartWindow } from '../StartWindow'

afterEach(cleanup)

function renderWindow(overrides: Partial<Parameters<typeof StartWindow>[0]> = {}) {
  const onUseLocal = vi.fn()
  render(
    <StartWindow
      busy={false}
      error=""
      notice=""
      offline={false}
      hasSyncedJournal={false}
      challenge={null}
      onLogin={vi.fn().mockResolvedValue(false)}
      onCompleteNewPassword={vi.fn().mockResolvedValue(false)}
      onCancelPasswordChallenge={vi.fn()}
      onUseLocal={onUseLocal}
      {...overrides}
    />,
  )
  return { onUseLocal }
}

describe('StartWindow', () => {
  it('offers sign in and use local, and focuses the primary action', () => {
    renderWindow()

    expect(screen.getByRole('heading', { name: 'Your plant journal' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Use local' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sign in' }))
  })

  it('opens the account form without revealing the journal', () => {
    renderWindow()

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.getByLabelText('Account name')).toBeTruthy()
    expect(screen.getByLabelText('Password')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Use local' })).toBeNull()
  })

  it('returns to the two actions from the form', () => {
    renderWindow()

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(screen.getByRole('button', { name: 'Use local' })).toBeTruthy()
  })

  it('continues into the local journal', () => {
    const { onUseLocal } = renderWindow()

    fireEvent.click(screen.getByRole('button', { name: 'Use local' }))

    expect(onUseLocal).toHaveBeenCalledTimes(1)
  })

  it('labels local mode as offline when the session could not be refreshed', () => {
    renderWindow({ offline: true })

    expect(screen.getByRole('button', { name: 'Continue offline' })).toBeTruthy()
  })

  it('warns when the local copy came from a previous cloud sign-in', () => {
    renderWindow({ hasSyncedJournal: true })

    expect(screen.getByText(/previous cloud sign-in/i)).toBeTruthy()
  })

  it('shows the revoked-session message without opening the form', () => {
    renderWindow({ error: 'Your cloud session was revoked. Please sign in again.' })

    expect(screen.getByRole('status').textContent).toMatch(/revoked/i)
  })

  it('hands a temporary-password challenge to the password dialog', () => {
    renderWindow({
      challenge: {
        challenge: 'NEW_PASSWORD_REQUIRED',
        session: 'cognito-session',
        accountName: 'testuser',
      },
    })

    expect(screen.getByRole('heading', { name: 'Set a new password' })).toBeTruthy()
  })
})
