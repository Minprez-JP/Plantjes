import { useEffect, useRef, useState } from 'react'
import { PlantPot } from 'lucide-react'
import { APP_VERSION } from '../lib/appVersion'

const DEFAULT_MINIMUM_VISIBLE_MS = 1300
const FADE_OUT_MS = 320

interface SplashScreenProps {
  /** True once the local database has loaded and the journal can render. */
  ready: boolean
  /** Overridable so tests do not depend on the production delay. */
  minimumVisibleMs?: number
}

/**
 * Android cold-start overlay shown after the native system splash.
 *
 * The native splash cannot show a version or an animated bar, so this overlay
 * continues the same cream-and-green screen until the local database is ready.
 * A short minimum keeps the hand-off from flashing; it never waits longer than
 * that once the journal has loaded. The component is only mounted on native
 * mobile, so the browser keeps its instant first paint.
 */
export function SplashScreen({
  ready,
  minimumVisibleMs = DEFAULT_MINIMUM_VISIBLE_MS,
}: SplashScreenProps) {
  const mountedAt = useRef(Date.now())
  const [phase, setPhase] = useState<'visible' | 'leaving' | 'done'>('visible')

  useEffect(() => {
    if (!ready || phase !== 'visible') return

    const elapsed = Date.now() - mountedAt.current
    const wait = Math.max(0, minimumVisibleMs - elapsed)
    const timer = window.setTimeout(() => setPhase('leaving'), wait)
    return () => window.clearTimeout(timer)
  }, [minimumVisibleMs, phase, ready])

  useEffect(() => {
    if (phase !== 'leaving') return

    const timer = window.setTimeout(() => setPhase('done'), FADE_OUT_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  if (phase === 'done') return null

  return (
    <div
      className={phase === 'leaving' ? 'splash-screen is-leaving' : 'splash-screen'}
      aria-hidden="true"
    >
      <span className="splash-mark">
        <PlantPot size={42} strokeWidth={1.6} />
      </span>
      <span className="splash-wordmark">Plantjes.</span>
      <span className="splash-progress">
        <span className="splash-progress-fill" />
      </span>
      <span className="splash-version">version {APP_VERSION}</span>
    </div>
  )
}
