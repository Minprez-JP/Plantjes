// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLogoutConfirm } from '../useLogoutConfirm'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useLogoutConfirm', () => {
  it('arms and cancels the confirmation', () => {
    const { result } = renderHook(() => useLogoutConfirm())

    expect(result.current.confirming).toBe(false)
    act(() => result.current.request())
    expect(result.current.confirming).toBe(true)
    act(() => result.current.cancel())
    expect(result.current.confirming).toBe(false)
  })

  it('reverts after the idle timeout', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useLogoutConfirm(6000))

    act(() => result.current.request())
    act(() => vi.advanceTimersByTime(5999))
    expect(result.current.confirming).toBe(true)

    act(() => vi.advanceTimersByTime(1))
    expect(result.current.confirming).toBe(false)
  })

  it('reverts when the tab is hidden', () => {
    const { result } = renderHook(() => useLogoutConfirm())

    act(() => result.current.request())
    act(() => setVisibility('hidden'))

    expect(result.current.confirming).toBe(false)
    setVisibility('visible')
  })

  it('drops the armed state when the owner unmounts', () => {
    vi.useFakeTimers()
    const { result, unmount } = renderHook(() => useLogoutConfirm())
    act(() => result.current.request())
    unmount()

    expect(vi.getTimerCount()).toBe(0)
  })
})
