import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CloudPhotoUpload } from '../../db'
import type { CloudSession } from '../cloudAuth'
import { makePlant } from './helpers'

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  get: vi.fn(),
  update: vi.fn(async () => 1),
}))

vi.mock('../../db', () => ({
  plantDatabase: {
    plants: { get: mocks.get, update: mocks.update },
  },
}))
vi.mock('../cloudAuth', () => ({ apiRequest: mocks.apiRequest }))

import {
  downloadPlantPhoto,
  setCloudPhotoOriginsForTests,
  uploadPlantPhoto,
} from '../cloudPhotos'

const UPLOAD_ORIGIN = 'https://uploads.example.test'
const CDN_ORIGIN = 'https://cdn.example.test'

const session: CloudSession = {
  tokens: { idToken: 'id-token', accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 3600 },
  account: { accountId: 'account-1', accountName: 'gardener' },
  expiresAt: Date.now() + 60_000,
}

function photoBlob() {
  return new Blob(['abc'], { type: 'image/webp' })
}

function storedUpload(overrides: Partial<CloudPhotoUpload> = {}): CloudPhotoUpload {
  return {
    photoId: 'photo-1',
    key: 'accounts/account-1/plants/plant-1/photo-1.webp',
    url: `${UPLOAD_ORIGIN}/object?signature=1`,
    headers: { 'content-type': 'image/webp' },
    expiresAt: Date.now() + 10 * 60_000,
    mime: 'image/webp',
    bytes: 3,
    ...overrides,
  }
}

beforeEach(() => {
  mocks.apiRequest.mockReset()
  mocks.get.mockReset()
  mocks.update.mockClear()
  setCloudPhotoOriginsForTests(UPLOAD_ORIGIN, CDN_ORIGIN)
})

afterEach(() => {
  setCloudPhotoOriginsForTests('', '')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('cloud photo upload', () => {
  it('presigns, uploads the exact blob and stores the returned key', async () => {
    const blob = photoBlob()
    mocks.apiRequest.mockResolvedValue(storedUpload())
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const plant = makePlant({
      id: 1,
      cloudSyncId: 'plant-1',
      imageBlob: blob,
    })
    mocks.get.mockResolvedValue(plant)

    const result = await uploadPlantPhoto(session, plant)

    expect(result?.key).toBe('accounts/account-1/plants/plant-1/photo-1.webp')
    expect(mocks.apiRequest).toHaveBeenCalledWith('/v1/photos/presign', {
      method: 'POST',
      token: 'id-token',
      body: { plantSyncId: 'plant-1', mime: 'image/webp', bytes: 3 },
    })
    expect(fetchMock).toHaveBeenCalledWith(
      `${UPLOAD_ORIGIN}/object?signature=1`,
      expect.objectContaining({
        method: 'PUT',
        headers: { 'content-type': 'image/webp', 'x-amz-tagging': 'plantjes-status=PENDING' },
        body: blob,
      }),
    )
    expect(mocks.update).toHaveBeenCalledWith(1, { photoUpload: expect.objectContaining({ photoId: 'photo-1' }) })
    expect(mocks.update).toHaveBeenLastCalledWith(1, {
      photoKeys: ['accounts/account-1/plants/plant-1/photo-1.webp'],
      imageCloudKey: 'accounts/account-1/plants/plant-1/photo-1.webp',
      imageCloudDirty: false,
      photoUpload: undefined,
    })
  })

  it('does not publish a key when the photo changed during the upload', async () => {
    const blob = photoBlob()
    const plant = makePlant({ id: 1, cloudSyncId: 'plant-1', imageBlob: blob })
    mocks.apiRequest.mockResolvedValue(storedUpload())
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    mocks.get.mockResolvedValue({ ...plant, imageBlob: new Blob(['new'], { type: 'image/webp' }) })

    await uploadPlantPhoto(session, plant)

    expect(mocks.update).not.toHaveBeenCalledWith(1, expect.objectContaining({
      photoKeys: ['accounts/account-1/plants/plant-1/photo-1.webp'],
    }))
  })

  it('retries the same presigned intent until it expires', async () => {
    const blob = photoBlob()
    const upload = storedUpload()
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const plant = makePlant({
      id: 1,
      cloudSyncId: 'plant-1',
      imageBlob: blob,
      photoUpload: upload,
    })
    mocks.get.mockResolvedValue(plant)

    await uploadPlantPhoto(session, plant)

    expect(mocks.apiRequest).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('requests a fresh presign after the stored intent expires', async () => {
    const blob = photoBlob()
    mocks.apiRequest.mockResolvedValue(storedUpload({ photoId: 'photo-2' }))
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const plant = makePlant({
      id: 1,
      cloudSyncId: 'plant-1',
      imageBlob: blob,
      photoUpload: storedUpload({ expiresAt: Date.now() - 1 }),
    })
    mocks.get.mockResolvedValue(plant)

    await uploadPlantPhoto(session, plant)

    expect(mocks.apiRequest).toHaveBeenCalledTimes(1)
  })

  it('refuses an upload URL on an origin that was not configured', async () => {
    mocks.apiRequest.mockResolvedValue(storedUpload({ url: 'https://evil.example.test/object' }))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(uploadPlantPhoto(session, makePlant({
      id: 1,
      cloudSyncId: 'plant-1',
      imageBlob: photoBlob(),
    }))).rejects.toThrow(/unexpected origin/i)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('cloud photo download', () => {
  it('fetches a signed URL and returns a typed blob', async () => {
    const key = 'accounts/account-1/plants/plant-1/photo-1.webp'
    mocks.apiRequest.mockResolvedValue({
      url: `${CDN_ORIGIN}/${key}?signature=1`,
      expiresAt: Date.now() + 15 * 60_000,
    })
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'image/webp' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    const blob = await downloadPlantPhoto(session, key)

    expect(blob?.type).toBe('image/webp')
    expect(blob?.size).toBe(3)
    expect(fetchMock).toHaveBeenCalledWith(
      `${CDN_ORIGIN}/${key}?signature=1`,
      expect.objectContaining({ method: 'GET', cache: 'no-store', credentials: 'omit' }),
    )
  })

  it('refuses a signed URL on an origin that was not configured', async () => {
    mocks.apiRequest.mockResolvedValue({
      url: 'https://evil.example.test/photo.webp',
      expiresAt: Date.now() + 15 * 60_000,
    })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(downloadPlantPhoto(session, 'accounts/a/plants/p/p.webp'))
      .rejects.toThrow(/unexpected origin/i)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stays disabled when either photo origin is missing', async () => {
    setCloudPhotoOriginsForTests(UPLOAD_ORIGIN, '')

    expect(await uploadPlantPhoto(session, makePlant({
      id: 1,
      cloudSyncId: 'plant-1',
      imageBlob: photoBlob(),
    }))).toBeNull()
    expect(await downloadPlantPhoto(session, 'accounts/a/plants/p/p.webp')).toBeNull()
    expect(mocks.apiRequest).not.toHaveBeenCalled()
  })
})
