import {
  clearLegacyWebSession,
  readPersistedSession,
  removePersistedSession,
  writePersistedSession,
} from './sessionStore'

export interface CloudTokens {
  idToken: string
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export interface CloudAccount {
  accountId: string | null
  accountName: string
}

export interface CloudSession {
  tokens: CloudTokens
  account: CloudAccount
  expiresAt: number
}

/**
 * Returned by login when Cognito needs the user to replace a temporary or
 * first password. The session string is Cognito's challenge continuation
 * token; it is short-lived and must only be sent back to the completion route.
 */
export interface CloudPasswordChallenge {
  challenge: 'NEW_PASSWORD_REQUIRED'
  session: string
  accountName: string
}

export type CloudLoginResult = CloudSession | CloudPasswordChallenge

export const MAX_NEW_PASSWORD_LENGTH = 256

export function isPasswordChallenge(value: CloudLoginResult): value is CloudPasswordChallenge {
  return (value as CloudPasswordChallenge).challenge === 'NEW_PASSWORD_REQUIRED'
}

export interface CloudAuthError {
  code: string
  message: string
}

export type CloudAuthIssue = 'offline' | 'revoked' | null

export interface ValidCloudSession {
  session: CloudSession | null
  issue: CloudAuthIssue
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST'
  token?: string
  body?: unknown
  query?: Record<string, string | number>
}

const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PLANTJES_API_BASE ?? '').replace(/\/$/, '')
let runtimeApiBase = API_BASE
const REQUEST_TIMEOUT_MS = 15_000
const MAX_RETRIES = 2

// Tokens stay in memory for the lifetime of the page and fall back to
// sessionStorage on the web so closing the tab clears them. On Android they are
// persisted in an encrypted, backup-excluded store so a cold start stays signed
// in. localStorage is never used again.
let memorySession: CloudSession | null = null
let refreshInFlight: Promise<ValidCloudSession> | null = null
let hydration: Promise<void> | null = null
let hydrated = false
let sessionEpoch = 0
let persistChain: Promise<void> = Promise.resolve()
let persistPending = 0

export function setCloudApiBaseForTests(baseUrl: string): void {
  runtimeApiBase = baseUrl.replace(/\/$/, '')
}

function getApiBase(): string {
  if (runtimeApiBase) return runtimeApiBase
  throw new Error('Cloud API is not configured. Set VITE_PLANTJES_API_BASE.')
}

function isSession(value: unknown): value is CloudSession {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  const tokens = v.tokens as Record<string, unknown> | undefined
  const account = v.account as Record<string, unknown> | undefined
  return !!tokens && !!account
    && typeof tokens.idToken === 'string'
    && typeof tokens.accessToken === 'string'
    && typeof tokens.refreshToken === 'string'
    && typeof tokens.expiresIn === 'number'
    && typeof account.accountName === 'string'
    && typeof v.expiresAt === 'number'
}

function enqueuePersist(task: () => Promise<void>): void {
  // Writes must stay ordered so a fast save-then-clear cannot resurrect a
  // session. An idle queue runs the task immediately, which keeps the web
  // sessionStorage write synchronous for existing callers.
  persistPending += 1
  const run = () => task().catch(() => {
    // Persistence is best-effort; memory state remains authoritative.
  }).finally(() => { persistPending -= 1 })
  if (persistPending === 1) {
    persistChain = run()
    return
  }
  persistChain = persistChain.then(run, run)
}

/**
 * Restore the persisted session once per page load. On Android this reads the
 * encrypted store; on the web it reads sessionStorage. Explicit saves and clears
 * mark the store as hydrated so a late read cannot overwrite newer state.
 */
function hydrateCloudSession(): Promise<void> {
  if (hydrated) return Promise.resolve()
  if (hydration) return hydration
  const epoch = sessionEpoch
  hydration = (async () => {
    clearLegacyWebSession()
    if (memorySession) {
      hydrated = true
      return
    }
    const raw = await readPersistedSession()
    if (memorySession || epoch !== sessionEpoch || !raw) {
      hydrated = true
      return
    }
    try {
      const parsed = JSON.parse(raw) as unknown
      if (isSession(parsed)) memorySession = parsed
    } catch {
      // A corrupt store is treated as signed out; the user can sign in again.
    }
    hydrated = true
  })().finally(() => { hydration = null })
  return hydration
}

export function loadCloudSession(): CloudSession | null {
  // Remove tokens persisted by the earlier localStorage MVP.
  clearLegacyWebSession()
  return memorySession
}

export function saveCloudSession(session: CloudSession): void {
  memorySession = session
  hydrated = true
  const raw = JSON.stringify(session)
  enqueuePersist(() => writePersistedSession(raw))
}

export function clearCloudSession(): void {
  memorySession = null
  hydrated = true
  sessionEpoch += 1
  clearLegacyWebSession()
  enqueuePersist(() => removePersistedSession())
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryDelayMs(response: Response, attempt: number): number {
  const retryAfter = response.headers.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 30_000)
    const date = Date.parse(retryAfter)
    if (!Number.isNaN(date)) return Math.min(Math.max(0, date - Date.now()), 30_000)
  }
  return Math.min(500 * 2 ** attempt, 5_000)
}

function requestError(message: string, code: string, status: number): Error {
  return Object.assign(new Error(message), { code, status })
}

async function requestJson<T>(path: string, options: ApiRequestOptions, attempt = 0): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const url = new URL(`${getApiBase()}${path}`)
    for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, String(value))

    const headers: Record<string, string> = {}
    if (options.token) headers.Authorization = `Bearer ${options.token}`
    if (options.body !== undefined) headers['Content-Type'] = 'application/json'

    const response = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    })
    const text = await response.text()
    let data: unknown = null
    try { data = text ? JSON.parse(text) as unknown : null } catch { data = null }

    // API Gateway HTTP API throttling currently surfaces as 503 without Retry-After;
    // Lambda handlers return 429 with a numeric Retry-After. Retry both.
    if ((response.status === 429 || response.status === 503) && attempt < MAX_RETRIES) {
      await wait(retryDelayMs(response, attempt))
      return requestJson<T>(path, options, attempt + 1)
    }
    if (!response.ok) {
      const err = (data as { error?: CloudAuthError } | null)?.error
      throw requestError(err?.message ?? 'Request failed.', err?.code ?? 'REQUEST_FAILED', response.status)
    }
    return data as T
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw requestError('Request timed out. Please try again.', 'TIMEOUT', 0)
    }
    if (err instanceof TypeError && attempt < MAX_RETRIES) {
      await wait(Math.min(500 * 2 ** attempt, 5_000))
      return requestJson<T>(path, options, attempt + 1)
    }
    throw err
  } finally {
    clearTimeout(timeout)
  }
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, { method: 'POST', body })
}

/** Authenticated API call used by sync. Prefer the ID token until the contract is finalized. */
export function apiRequest<T>(path: string, options: ApiRequestOptions): Promise<T> {
  return requestJson<T>(path, options)
}

function expiryFrom(expiresIn: number): number {
  return Date.now() + Math.max(0, expiresIn - 30) * 1000
}

export async function loginCloud(accountName: string, password: string): Promise<CloudLoginResult> {
  const data = await postJson<{
    tokens?: CloudTokens
    account?: CloudAccount
    challenge?: string
    session?: string
    accountName?: string
  }>('/v1/auth/login', { accountName, password })

  if (data.challenge === 'NEW_PASSWORD_REQUIRED') {
    if (!data.session) {
      throw requestError(
        'The password change session could not be started. Please try again.',
        'INVALID_RESPONSE',
        0,
      )
    }
    // No session is stored for a challenge: this login attempt has not
    // authenticated the user yet.
    return {
      challenge: 'NEW_PASSWORD_REQUIRED',
      session: data.session,
      accountName: data.accountName ?? accountName,
    }
  }

  if (!data.tokens || !data.account) {
    throw requestError('The cloud service returned an unexpected response.', 'INVALID_RESPONSE', 0)
  }

  const session: CloudSession = {
    tokens: data.tokens,
    account: data.account,
    expiresAt: expiryFrom(data.tokens.expiresIn),
  }
  saveCloudSession(session)
  return session
}

/**
 * Complete a NEW_PASSWORD_REQUIRED challenge. The server discards the tokens,
 * so this intentionally leaves the app signed out. The caller shows a success
 * message and asks the user to log in with the new password.
 */
export async function completeNewPasswordCloud(params: {
  accountName: string
  session: string
  newPassword: string
}): Promise<void> {
  await postJson<{ ok?: boolean }>('/v1/auth/complete-new-password', params)
  clearCloudSession()
}

/**
 * Change the signed-in user's password. The caller is responsible for revoking
 * the refresh token and clearing local session state after success.
 */
export async function changePasswordCloud(token: string, newPassword: string): Promise<void> {
  await apiRequest<{ ok?: boolean }>('/v1/auth/change-password', {
    method: 'POST',
    token,
    body: { newPassword },
  })
}

async function refreshTokens(session: CloudSession): Promise<CloudSession> {
  const data = await postJson<{ tokens: CloudTokens }>('/v1/auth/refresh', { refreshToken: session.tokens.refreshToken })
  const next: CloudSession = {
    tokens: {
      ...data.tokens,
      refreshToken: data.tokens.refreshToken || session.tokens.refreshToken,
    },
    account: session.account,
    expiresAt: expiryFrom(data.tokens.expiresIn),
  }
  saveCloudSession(next)
  return next
}

export async function refreshCloudSession(session: CloudSession): Promise<CloudSession> {
  return refreshTokens(session)
}

function isOfflineError(err: unknown): boolean {
  const status = (err as { status?: number }).status
  const code = (err as { code?: string }).code
  return status === 0 || code === 'TIMEOUT' || code === 'NETWORK_ERROR'
}

export async function getValidCloudSession(): Promise<ValidCloudSession> {
  await hydrateCloudSession()
  const session = loadCloudSession()
  if (!session) return { session: null, issue: null }
  if (Date.now() < session.expiresAt) return { session, issue: null }
  if (refreshInFlight) return refreshInFlight

  refreshInFlight = refreshTokens(session)
    .then((next): ValidCloudSession => ({ session: next, issue: null }))
    .catch((err): ValidCloudSession => {
      if (isOfflineError(err) || err instanceof TypeError) {
        // Keep the cached tokens: a transient offline refresh should not sign the user out.
        return { session, issue: 'offline' }
      }
      clearCloudSession()
      return { session: null, issue: 'revoked' }
    })
    .finally(() => { refreshInFlight = null })

  return refreshInFlight
}

export async function logoutCloud(refreshToken: string): Promise<void> {
  try {
    await postJson('/v1/auth/logout', { refreshToken })
  } finally {
    clearCloudSession()
  }
}

export function isCloudConfigured(): boolean {
  return runtimeApiBase.length > 0
}
