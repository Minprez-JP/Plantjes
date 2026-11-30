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
}

export interface CloudAuthError {
  code: string
  message: string
}

const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PLANTJES_API_BASE ?? '').replace(/\/$/, '')
const SESSION_KEY = 'plantjes.cloud.session.v1'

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

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${getApiBase()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) as unknown : null
  if (!response.ok) {
    const err = (data as { error?: CloudAuthError } | null)?.error
    throw Object.assign(new Error(err?.message ?? 'Request failed.'), {
      code: err?.code ?? 'REQUEST_FAILED',
      status: response.status,
    })
  }
  return data as T
}

export async function loginCloud(accountName: string, password: string): Promise<CloudSession> {
  const data = await postJson<{ tokens: CloudTokens, account: CloudAccount }>('/v1/auth/login', { accountName, password })
  const session = { tokens: data.tokens, account: data.account }
  saveCloudSession(session)
  return session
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
