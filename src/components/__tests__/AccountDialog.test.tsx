// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AccountDialog } from '../AccountDialog'
import type { CloudSyncStatus } from '../../hooks/useCloudSync'
import type { CloudSession } from '../../lib/cloudAuth'

afterEach(cleanup)

const session: CloudSession = {
  tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
  account: { accountId: '1', accountName: 'testuser' },
  expiresAt: Date.now() + 3_600_000,
}

function renderDialog(options: { signedIn?: boolean; syncing?: boolean; lastSyncedAt?: number | null } = {}) {
  const syncNow = vi.fn().mockResolvedValue(undefined)
  const onLogout = vi.fn().mockResolvedValue(undefined)
  const cloudSync: CloudSyncStatus = {
    syncing: options.syncing ?? false,
    error: '',
    lastSyncedAt: options.lastSyncedAt ?? null,
    conflicts: 0,
    rejected: 0,
    syncNow,
  }

  render(
    <AccountDialog
      onClose={vi.fn()}
      onImport={vi.fn()}
      onExport={vi.fn()}
      cloudSession={options.signedIn === false ? null : session}
      cloudConfigured
      cloudBusy={false}
      cloudError=""
      cloudSync={cloudSync}
      cloudPasswordChallenge={null}
      cloudNotice=""
      onLogin={vi.fn().mockResolvedValue(true)}
      onCompleteNewPassword={vi.fn().mockResolvedValue(true)}
      onCancelPasswordChallenge={vi.fn()}
      onChangePassword={vi.fn().mockResolvedValue(true)}
      onLogout={onLogout}
    />,
  )

  return { syncNow, onLogout }
}

describe('AccountDialog cloud sync', () => {
  it('shows the last-synced time and runs a manual sync', () => {
    const { syncNow } = renderDialog({ lastSyncedAt: Date.now() })

    expect(screen.getByText(/last synced/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /sync cloud db/i }))

    expect(syncNow).toHaveBeenCalledTimes(1)
  })

  it('disables the button and shows Syncing… while a sync is running', () => {
    renderDialog({ syncing: true })

    const button = screen.getByRole('button', { name: /syncing…/i })
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Syncing with the cloud…')).toBeTruthy()
  })

  it('does not offer the action when signed out', () => {
    renderDialog({ signedIn: false })

    expect(screen.queryByRole('button', { name: /sync cloud db/i })).toBeNull()
  })
})

describe('AccountDialog sign-out confirmation', () => {
  it('requires a second explicit step before deleting local data', () => {
    const { onLogout } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /^log out$/i }))

    expect(onLogout).not.toHaveBeenCalled()
    expect(screen.getByText(/deletes the journal/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /log out and delete local data/i })).toBeTruthy()
  })

  it('runs the sign-out only from the destructive step', () => {
    const { onLogout } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /^log out$/i }))
    fireEvent.click(screen.getByRole('button', { name: /log out and delete local data/i }))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('cancels the confirmation and keeps the session', () => {
    const { onLogout } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /^log out$/i }))
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }))

    expect(onLogout).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /^log out$/i })).toBeTruthy()
  })
})
