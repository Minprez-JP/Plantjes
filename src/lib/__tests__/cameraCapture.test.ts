// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_IMAGE_BYTES } from '../constants'

const cameraMock = vi.hoisted(() => ({
  takePhoto: vi.fn(),
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
}))
const filesystemMock = vi.hoisted(() => ({
  readFile: vi.fn(),
  deleteFile: vi.fn(),
  readdir: vi.fn(),
}))
const nativeMock = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/camera', () => ({
  Camera: {
    takePhoto: cameraMock.takePhoto,
    checkPermissions: cameraMock.checkPermissions,
    requestPermissions: cameraMock.requestPermissions,
  },
}))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: filesystemMock,
}))
vi.mock('../platform', () => ({ isNativeMobilePlatform: nativeMock }))

import { capturePlantPhoto, ensureCameraPermission } from '../cameraCapture'

beforeEach(() => {
  cameraMock.takePhoto.mockReset()
  cameraMock.checkPermissions.mockReset()
  cameraMock.requestPermissions.mockReset()
  filesystemMock.readFile.mockReset()
  filesystemMock.deleteFile.mockReset()
  filesystemMock.readdir.mockReset()
  nativeMock.mockReset()
  nativeMock.mockReturnValue(true)
  filesystemMock.readdir.mockResolvedValue({ files: [] })
  filesystemMock.readFile.mockResolvedValue({ data: 'aGVsbG8=' })
  filesystemMock.deleteFile.mockResolvedValue(undefined)
})

describe('camera capture', () => {
  it('requests only the camera permission when permission is missing', async () => {
    cameraMock.checkPermissions.mockResolvedValue({ camera: 'denied', photos: 'granted' })
    cameraMock.requestPermissions.mockResolvedValue({ camera: 'granted', photos: 'granted' })

    await expect(ensureCameraPermission()).resolves.toBe('granted')
    expect(cameraMock.requestPermissions).toHaveBeenCalledWith({ permissions: ['camera'] })
  })

  it('does not request permission again when it is already granted', async () => {
    cameraMock.checkPermissions.mockResolvedValue({ camera: 'granted', photos: 'granted' })

    await expect(ensureCameraPermission()).resolves.toBe('granted')
    expect(cameraMock.requestPermissions).not.toHaveBeenCalled()
  })

  it('reports denied permission without opening the camera', async () => {
    cameraMock.checkPermissions.mockResolvedValue({ camera: 'denied', photos: 'granted' })
    cameraMock.requestPermissions.mockResolvedValue({ camera: 'denied', photos: 'granted' })

    await expect(ensureCameraPermission()).resolves.toBe('denied')
    expect(cameraMock.takePhoto).not.toHaveBeenCalled()
  })

  it('reads the full-resolution capture and returns a validated File', async () => {
    cameraMock.takePhoto.mockResolvedValue({
      uri: '/data/user/0/app/cache/PIC_20261129_120000.jpg',
      thumbnail: 'small',
      metadata: { format: 'jpg', size: 5 },
      saved: false,
    })

    const result = await capturePlantPhoto()

    expect(cameraMock.takePhoto).toHaveBeenCalledWith({
      quality: 100,
      correctOrientation: true,
      saveToGallery: false,
      editable: 'no',
      includeMetadata: true,
    })
    expect(filesystemMock.readFile).toHaveBeenCalledWith({
      path: 'PIC_20261129_120000.jpg',
      directory: 'CACHE',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.file.name).toMatch(/^camera-photo-\d+\.jpg$/)
    expect(result.file.type).toBe('image/jpeg')
    expect(result.file.size).toBe(5)
  })

  it('removes stale files before and after capture', async () => {
    filesystemMock.readdir
      .mockResolvedValueOnce({
        files: [
          { name: 'PIC_20261129_110000.jpg', type: 'file', size: 10 },
          { name: 'other.txt', type: 'file', size: 1 },
        ],
      })
      .mockResolvedValueOnce({
        files: [{ name: 'PIC_20261129_120000.jpg', type: 'file', size: 5 }],
      })
    cameraMock.takePhoto.mockResolvedValue({
      uri: '/data/user/0/app/cache/PIC_20261129_120000.jpg',
      metadata: { format: 'jpg', size: 5 },
      saved: false,
    })

    await capturePlantPhoto()

    expect(filesystemMock.deleteFile).toHaveBeenCalledTimes(2)
    expect(filesystemMock.deleteFile).toHaveBeenCalledWith({
      path: 'PIC_20261129_110000.jpg',
      directory: 'CACHE',
    })
    expect(filesystemMock.deleteFile).toHaveBeenCalledWith({
      path: 'PIC_20261129_120000.jpg',
      directory: 'CACHE',
    })
  })

  it('treats cancellation as a no-op and still cleans the cache', async () => {
    cameraMock.takePhoto.mockRejectedValue(
      Object.assign(new Error("Couldn't take photo because the process was canceled."), {
        code: 'OS-PLUG-CAMR-0006',
      }),
    )

    await expect(capturePlantPhoto()).resolves.toEqual({ ok: false, reason: 'cancelled' })
    expect(filesystemMock.readFile).not.toHaveBeenCalled()
    expect(filesystemMock.readdir).toHaveBeenCalledTimes(2)
  })

  it('rejects an unsupported format before it reaches the form', async () => {
    cameraMock.takePhoto.mockResolvedValue({
      uri: '/data/user/0/app/cache/PIC_20261129_120000.heic',
      metadata: { format: 'heic', size: 5 },
      saved: false,
    })

    await expect(capturePlantPhoto()).resolves.toEqual({ ok: false, reason: 'invalid-format' })
  })

  it('enforces the same 15 MB cap as gallery uploads', async () => {
    cameraMock.takePhoto.mockResolvedValue({
      uri: '/data/user/0/app/cache/PIC_20261129_120000.jpg',
      metadata: { format: 'jpeg', size: MAX_IMAGE_BYTES + 1 },
      saved: false,
    })

    await expect(capturePlantPhoto()).resolves.toEqual({ ok: false, reason: 'too-large' })
    expect(filesystemMock.readFile).not.toHaveBeenCalled()
  })

  it('does not call the plugins outside a native WebView', async () => {
    nativeMock.mockReturnValue(false)

    await expect(ensureCameraPermission()).resolves.toBe('unavailable')
    await expect(capturePlantPhoto()).resolves.toEqual({ ok: false, reason: 'unavailable' })
    expect(cameraMock.checkPermissions).not.toHaveBeenCalled()
    expect(cameraMock.takePhoto).not.toHaveBeenCalled()
    expect(filesystemMock.readdir).not.toHaveBeenCalled()
  })
})
