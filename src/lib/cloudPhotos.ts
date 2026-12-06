import { plantDatabase, type CloudPhotoUpload, type Plant } from '../db'
import { optimizeImageBlob } from '../image'
import { apiRequest, type CloudSession } from './cloudAuth'

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024

const ALLOWED_PHOTO_TYPES = new Set(['image/webp', 'image/jpeg'])
const UPLOAD_EXPIRY_MARGIN_MS = 60_000
const FALLBACK_TYPE = 'image/jpeg'

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}

let uploadOrigin = readOrigin(env.VITE_PLANTJES_PHOTOS_UPLOAD_ORIGIN)
let cdnOrigin = readOrigin(env.VITE_PLANTJES_PHOTOS_CDN_ORIGIN)

function readOrigin(value: string | undefined): string {
  if (!value) return ''
  try {
    const origin = new URL(value).origin
    return origin && origin !== 'null' ? origin : ''
  } catch {
    return ''
  }
}

/**
 * Photo sync needs both the exact S3 upload origin (presigned PUT) and the
 * exact CloudFront origin (signed GET). Without both, the feature stays off so
 * a build cannot accidentally widen CSP or contact an unexpected host.
 */
export function isCloudPhotoConfigured(): boolean {
  return uploadOrigin.length > 0 && cdnOrigin.length > 0
}

export function setCloudPhotoOriginsForTests(nextUploadOrigin: string, nextCdnOrigin: string): void {
  uploadOrigin = readOrigin(nextUploadOrigin)
  cdnOrigin = readOrigin(nextCdnOrigin)
}

function assertOrigin(url: string, expected: string): void {
  let actual: string
  try {
    actual = new URL(url).origin
  } catch {
    throw new Error('The cloud service returned an invalid photo URL.')
  }
  if (!expected || actual !== expected) {
    throw new Error('The cloud service returned a photo URL on an unexpected origin.')
  }
}

function normalizedMime(value: string): string {
  return value.split(';')[0].trim().toLowerCase()
}

/** Re-encodes unsupported camera formats so only the backend allowlist is uploaded. */
async function preparePhotoBlob(blob: Blob): Promise<Blob | null> {
  if (blob.size <= 0 || blob.size > MAX_PHOTO_BYTES) return null
  if (ALLOWED_PHOTO_TYPES.has(blob.type)) return blob

  const converted = await optimizeImageBlob(blob, { forceType: FALLBACK_TYPE })
  if (!ALLOWED_PHOTO_TYPES.has(converted.type) || converted.size <= 0) return null
  if (converted.size > MAX_PHOTO_BYTES) return null
  return converted
}

function isReusableUpload(upload: CloudPhotoUpload | undefined, blob: Blob): upload is CloudPhotoUpload {
  return !!upload
    && upload.expiresAt - Date.now() > UPLOAD_EXPIRY_MARGIN_MS
    && upload.mime === blob.type
    && upload.bytes === blob.size
    && upload.key.length > 0
    && upload.url.length > 0
}

function parseUpload(value: unknown, blob: Blob): CloudPhotoUpload {
  if (!value || typeof value !== 'object') throw new Error('The cloud service returned an invalid upload response.')
  const data = value as Record<string, unknown>
  const headers = data.headers && typeof data.headers === 'object' && !Array.isArray(data.headers)
    ? data.headers as Record<string, unknown>
    : {}

  if (
    typeof data.photoId !== 'string'
    || typeof data.key !== 'string'
    || typeof data.url !== 'string'
    || typeof data.expiresAt !== 'number'
  ) {
    throw new Error('The cloud service returned an invalid upload response.')
  }

  const safeHeaders: Record<string, string> = {}
  for (const [name, headerValue] of Object.entries(headers)) {
    if (typeof headerValue === 'string') safeHeaders[name] = headerValue
  }

  return {
    photoId: data.photoId,
    key: data.key,
    url: data.url,
    headers: safeHeaders,
    expiresAt: data.expiresAt,
    mime: blob.type,
    bytes: blob.size,
  }
}

/**
 * Uploads one plant photo and stores the resulting key. The presigned URL can
 * be reused until it expires, so a failed PUT retries with the same photoId
 * instead of leaving an orphaned intent behind on every attempt.
 */
export async function uploadPlantPhoto(session: CloudSession, plant: Plant): Promise<CloudPhotoUpload | null> {
  if (!isCloudPhotoConfigured() || plant.id === undefined || !plant.cloudSyncId || !plant.imageBlob) {
    return null
  }

  const blob = await preparePhotoBlob(plant.imageBlob)
  if (!blob) return null

  const upload = isReusableUpload(plant.photoUpload, blob)
    ? plant.photoUpload
    : parseUpload(await apiRequest<unknown>('/v1/photos/presign', {
      method: 'POST',
      token: session.tokens.idToken,
      body: {
        plantSyncId: plant.cloudSyncId,
        mime: blob.type,
        bytes: blob.size,
      },
    }), blob)

  assertOrigin(upload.url, uploadOrigin)
  // Persist before the PUT so a network failure can retry this exact intent.
  await plantDatabase.plants.update(plant.id, { photoUpload: upload })

  const headers = { ...upload.headers }
  // Presigned uploads are tagged PENDING so abandoned objects can be cleaned up.
  // Older cached intents may not include this header; S3 rejects the PUT if the
  // signed tag header is missing, and the 403 path below clears the stale intent.
  if (!Object.keys(headers).some((name) => name.toLowerCase() === 'x-amz-tagging')) {
    headers['x-amz-tagging'] = 'plantjes-status=PENDING'
  }

  let response: Response
  try {
    response = await fetch(upload.url, {
      method: 'PUT',
      headers,
      body: blob,
      credentials: 'omit',
    })
  } catch (err) {
    throw err instanceof Error ? err : new Error('The photo upload failed.')
  }

  if (!response.ok) {
    // A 403 commonly means the signature expired or the body no longer matches
    // the signed size/type. Drop the cached intent so the next run presigns.
    if (response.status === 403) await plantDatabase.plants.update(plant.id, { photoUpload: undefined })
    throw new Error(`The photo upload was rejected (${response.status}).`)
  }

  // The user can replace or remove the photo while the request is in flight.
  // Only publish this key when it still describes the stored image.
  // Dexie can return a different Blob instance on re-read, so accept either
  // object identity or the same pending upload intent still attached to a blob.
  const current = await plantDatabase.plants.get(plant.id)
  const sameBlob = current?.imageBlob === plant.imageBlob
  const samePendingUpload = current?.photoUpload?.photoId === upload.photoId && !!current?.imageBlob
  if (!current || (!sameBlob && !samePendingUpload)) return upload

  const patch: Partial<Plant> = {
    photoKeys: [upload.key],
    imageCloudKey: upload.key,
    imageCloudDirty: false,
    photoUpload: undefined,
  }
  await plantDatabase.plants.update(plant.id, patch)
  return upload
}

interface SignedPhotoUrl {
  url: string
  expiresAt: number
}

function parseSignedUrl(value: unknown): SignedPhotoUrl {
  if (!value || typeof value !== 'object') throw new Error('The cloud service returned an invalid photo response.')
  const data = value as Record<string, unknown>
  if (typeof data.url !== 'string' || typeof data.expiresAt !== 'number') {
    throw new Error('The cloud service returned an invalid photo response.')
  }
  return { url: data.url, expiresAt: data.expiresAt }
}

/**
 * Downloads a photo through its short-lived signed URL and returns bytes for
 * local caching. The URL is never stored, so an expired signature can never be
 * reused from IndexedDB.
 */
export async function downloadPlantPhoto(session: CloudSession, key: string): Promise<Blob | null> {
  if (!isCloudPhotoConfigured() || !key) return null

  const signed = parseSignedUrl(await apiRequest<unknown>('/v1/photos/url', {
    method: 'POST',
    token: session.tokens.idToken,
    body: { key },
  }))
  assertOrigin(signed.url, cdnOrigin)

  const response = await fetch(signed.url, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) return null

  const headerType = normalizedMime(response.headers.get('content-type') ?? '')
  const type = ALLOWED_PHOTO_TYPES.has(headerType)
    ? headerType
    : key.endsWith('.webp') ? 'image/webp' : key.endsWith('.jpg') || key.endsWith('.jpeg') ? 'image/jpeg' : ''
  if (!type) return null

  const buffer = await response.arrayBuffer()
  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_PHOTO_BYTES) return null
  return new Blob([buffer], { type })
}
