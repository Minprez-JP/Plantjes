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

export interface CloudAuthError {
  code: string
  message: string
}

const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PLANTJES_API_BASE ?? '').replace(/\/$/, '')
const SESSION_KEY = 'plantjes.cloud.session.v1'
const REQUEST_TIMEOUT_MS = 15_000
const MAX_RETRIES = 2

function getApiBase(): string {
  if (API_BASE) return API_BASE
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

export function loadCloudSession(): CloudSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    return isSession(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveCloudSession(session: CloudSession): void {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearCloudSession(): void {
  window.localStorage.removeItem(SESSION_KEY)
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryDelayMs(response: Response, attempt: number): number {
  const retryAfter = response.headers.get('retry-after')
  const seconds = retryAfter ? Number(retryAfter) : NaN
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 30_000)
  return Math.min(500 * 2 ** attempt, 5_000)
}

async function postJson<T>(path: string, body: unknown, attempt = 0): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${getApiBase()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const text = await response.text()
    let data: unknown = null
    try { data = text ? JSON.parse(text) as unknown : null } catch { data = null }
    if (response.status === 429 && attempt < MAX_RETRIES) {
      await wait(retryDelayMs(response, attempt))
      return postJson<T>(path, body, attempt + 1)
    }
    if (!response.ok) {
      const err = (data as { error?: CloudAuthError } | null)?.error
      throw Object.assign(new Error(err?.message ?? 'Request failed.'), {
        code: err?.code ?? 'REQUEST_FAILED',
        status: response.status,
      })
    }
    return data as T
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw Object.assign(new Error('Request timed out. Please try again.'), { code: 'TIMEOUT', status: 0 })
    }
    if (err instanceof TypeError && attempt < MAX_RETRIES) {
      await wait(Math.min(500 * 2 ** attempt, 5_000))
      return postJson<T>(path, body, attempt + 1)
    }
    throw err
  } finally {
    clearTimeout(timeout)
  }
}

export async function loginCloud(accountName: string, password: string): Promise<CloudSession> {
  const data = await postJson<{ tokens: CloudTokens, account: CloudAccount }>('/v1/auth/login', { accountName, password })
  const session: CloudSession = {
    tokens: data.tokens,
    account: data.account,
    expiresAt: Date.now() + Math.max(0, data.tokens.expiresIn - 30) * 1000,
  }
  saveCloudSession(session)
  return session
}

export async function refreshCloudSession(session: CloudSession): Promise<CloudSession> {
  const data = await postJson<{ tokens: CloudTokens }>('/v1/auth/refresh', { refreshToken: session.tokens.refreshToken })
  const next: CloudSession = {
    tokens: {
      ...data.tokens,
      refreshToken: data.tokens.refreshToken || session.tokens.refreshToken,
    },
    account: session.account,
    expiresAt: Date.now() + Math.max(0, data.tokens.expiresIn - 30) * 1000,
  }
  saveCloudSession(next)
  return next
}

export async function getValidCloudSession(): Promise<CloudSession | null> {
  const session = loadCloudSession()
  if (!session) return null
  if (Date.now() < session.expiresAt) return session
  try {
    return await refreshCloudSession(session)
  } catch {
    clearCloudSession()
    return null
  }
}

export async function logoutCloud(refreshToken: string): Promise<void> {
  try {
    await postJson('/v1/auth/logout', { refreshToken })
  } finally {
    clearCloudSession()
  }
}

export function isCloudConfigured(): boolean {
  return API_BASE.length > 0
}
