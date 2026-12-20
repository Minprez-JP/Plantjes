// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { CloudSession } from '../../lib/cloudAuth'
import type { PlantRow } from '../../types'

const mocks = vi.hoisted(() => ({
  adoptCloudSnapshot: vi.fn(),
  syncCloud: vi.fn(),
}))

vi.mock('../../lib/cloudSync', () => ({
  adoptCloudSnapshot: mocks.adoptCloudSnapshot,
  syncCloud: mocks.syncCloud,
}))

import { useCloudSync } from '../useCloudSync'

const session: CloudSession = {
  tokens: { idToken: 'id', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 },
  account: { accountId: '1', accountName: 'testuser' },
  expiresAt: Date.now() + 3_600_000,
}

const row: PlantRow = {
  plant: {
    id: 1,
    name: 'Monstera',
    species: 'Monstera deliciosa',
    environment: 'Indoor',
    location: 'Living room',
    light: 'Bright indirect',
    waterEveryDays: 7,
    lastWateredAt: '2026-11-01T00:00:00.000Z',
    winterHardy: false,
    draftSensitive: false,
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    edibility: 'No',
    toxicity: 'No',
    origin: 'Mexico',
  },
  daysLeft: 3,
  fertilizerDaysLeft: null,
}

const result = (syncedAt: number) => ({ syncedAt, conflicts: 0, rejected: 0 })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.adoptCloudSnapshot.mockResolvedValue(undefined)
  mocks.syncCloud.mockResolvedValue(result(111))
})

describe('useCloudSync', () => {
  it('syncs automatically on mount and reports the status', async () => {
    const ensureSession = vi.fn(async () => session)
    const { result: hook } = renderHook(() => useCloudSync(session, [row], ensureSession))

    await waitFor(() => expect(mocks.syncCloud).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(hook.current.syncing).toBe(false))

    expect(hook.current.lastSyncedAt).toBe(111)
    expect(hook.current.error).toBe('')
  })

  it('syncs again when only a care schedule changes', async () => {
    const ensureSession = vi.fn(async () => session)
    const { rerender } = renderHook(
      ({ rows }: { rows: PlantRow[] }) => useCloudSync(session, rows, ensureSession),
      { initialProps: { rows: [row] } },
    )

    await waitFor(() => expect(mocks.syncCloud).toHaveBeenCalledTimes(1))

    rerender({
      rows: [{
        ...row,
        plant: {
          ...row.plant,
          wateringSchedule: {
            defaultIntervalDays: 7,
            windows: [{ startDate: '05-01', endDate: '09-30', intervalDays: 3 }],
          },
        },
      }],
    })

    await waitFor(() => expect(mocks.syncCloud).toHaveBeenCalledTimes(2))
  })

  it('syncs on demand even when the row signature has not changed', async () => {
    const ensureSession = vi.fn(async () => session)
    const { result: hook } = renderHook(() => useCloudSync(session, [row], ensureSession))

    await waitFor(() => expect(mocks.syncCloud).toHaveBeenCalledTimes(1))
    await act(async () => { await hook.current.syncNow() })

    expect(mocks.syncCloud).toHaveBeenCalledTimes(2)
    expect(hook.current.lastSyncedAt).toBe(111)
  })

  it('joins an in-flight sync instead of starting a duplicate one', async () => {
    const ensureSession = vi.fn(async () => session)
    let resolveSync: (value: ReturnType<typeof result>) => void = () => {}
    mocks.syncCloud.mockImplementation(() => new Promise((resolve) => { resolveSync = resolve }))
    const { result: hook } = renderHook(() => useCloudSync(session, [row], ensureSession))

    await waitFor(() => expect(mocks.syncCloud).toHaveBeenCalledTimes(1))

    let pending: Array<Promise<void>> = []
    act(() => { pending = [hook.current.syncNow(), hook.current.syncNow()] })
    await act(async () => {
      resolveSync(result(1))
      await Promise.all(pending)
    })

    expect(mocks.syncCloud).toHaveBeenCalledTimes(1)
    expect(hook.current.syncing).toBe(false)
  })

  it('surfaces the existing session error when the session cannot be restored', async () => {
    const ensureSession = vi.fn(async () => null)
    const { result: hook } = renderHook(() => useCloudSync(session, [row], ensureSession))

    await waitFor(() => expect(hook.current.error).toBe('Your cloud session is no longer valid. Please sign in again.'))
    expect(mocks.syncCloud).not.toHaveBeenCalled()
  })

  it('does nothing when there is no session', async () => {
    const ensureSession = vi.fn(async () => session)
    const { result: hook } = renderHook(() => useCloudSync(null, [row], ensureSession))

    await act(async () => { await hook.current.syncNow() })

    expect(ensureSession).not.toHaveBeenCalled()
    expect(mocks.syncCloud).not.toHaveBeenCalled()
  })
})
