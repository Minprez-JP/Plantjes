// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SplashScreen } from '../SplashScreen'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('SplashScreen', () => {
  it('shows the logo, loading bar and version while the journal loads', () => {
    const { container } = render(<SplashScreen ready={false} minimumVisibleMs={1300} />)

    expect(container.querySelector('.splash-screen')).toBeTruthy()
    expect(container.querySelector('.splash-mark')).toBeTruthy()
    expect(screen.getByText('Plantjes.')).toBeTruthy()
    expect(container.querySelector('.splash-progress')).toBeTruthy()
    expect(container.querySelector('.splash-version')?.textContent).toMatch(/^version \d+\.\d+\.\d+$/)
  })

  it('waits for the minimum time, then fades out and unmounts', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<SplashScreen ready={false} minimumVisibleMs={1300} />)

    rerender(<SplashScreen ready minimumVisibleMs={1300} />)

    act(() => vi.advanceTimersByTime(1299))
    expect(container.querySelector('.splash-screen')).toBeTruthy()

    act(() => vi.advanceTimersByTime(1))
    expect(container.querySelector('.splash-screen.is-leaving')).toBeTruthy()

    act(() => vi.advanceTimersByTime(320))
    expect(container.querySelector('.splash-screen')).toBeNull()
  })

  it('leaves immediately once ready if the minimum already elapsed', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<SplashScreen ready={false} minimumVisibleMs={1300} />)

    act(() => vi.advanceTimersByTime(2000))
    rerender(<SplashScreen ready minimumVisibleMs={1300} />)
    act(() => vi.advanceTimersByTime(0))

    expect(container.querySelector('.splash-screen.is-leaving')).toBeTruthy()
  })
})
