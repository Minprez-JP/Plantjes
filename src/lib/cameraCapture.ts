import { Camera } from '@capacitor/camera'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES } from './constants'
import { isNativeMobilePlatform } from './platform'

export type CameraPermissionResult = 'granted' | 'denied' | 'unavailable'
export type CameraCaptureFailureReason =
  | 'cancelled'
  | 'denied'
  | 'unavailable'
  | 'invalid-format'
  | 'too-large'
  | 'error'
export type CameraCaptureResult =
  | { ok: true; file: File }
  | { ok: false; reason: CameraCaptureFailureReason }

const MIME_TYPES: Readonly<Record<string, string>> = {
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  jpeg: 'jpg',
  jpg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  bmp: 'bmp',
  gif: 'gif',
}

// The camera plugin writes app-private cache files named PIC_<timestamp>.<ext>.
const CAMERA_FILE_PATTERN = /^PIC_[^\\/]+\.(?:jpe?g|png)$/i

function permissionGranted(state: string): boolean {
  return state === 'granted' || state === 'limited'
}

function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) return ''
  return typeof error.code === 'string' ? error.code : ''
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return typeof error.message === 'string' ? error.message : ''
  }
  return ''
}

function isCancelled(error: unknown): boolean {
  return errorCode(error) === 'OS-PLUG-CAMR-0006' || /cancel/i.test(errorMessage(error))
}

function isDenied(error: unknown): boolean {
  return (
    errorCode(error) === 'OS-PLUG-CAMR-0003'
    || /permission|denied/i.test(errorMessage(error))
  )
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(value)
    const bytes = new Uint8Array(new ArrayBuffer(binary.length))
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return bytes
  } catch {
    return null
  }
}

function captureFileName(uri: string | undefined): string | null {
  if (!uri) return null
  const name = uri.split(/[\\/]/).pop() ?? ''
  return CAMERA_FILE_PATTERN.test(name) ? name : null
}

async function deleteCaptureFile(name: string): Promise<void> {
  try {
    await Filesystem.deleteFile({ path: name, directory: Directory.Cache })
  } catch {
    // The cache file may already be gone; cleanup must never block the form.
  }
}

/** Remove app-private camera files left by a cancelled or interrupted capture. */
async function cleanupCaptureFiles(): Promise<void> {
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
    await Promise.all(
      files
        .filter((entry) => entry.type === 'file' && CAMERA_FILE_PATTERN.test(entry.name))
        .map((entry) => deleteCaptureFile(entry.name)),
    )
  } catch {
    // No cache directory or no access means there is nothing to clean up.
  }
}

export async function ensureCameraPermission(): Promise<CameraPermissionResult> {
  if (!isNativeMobilePlatform()) return 'unavailable'

  try {
    const current = await Camera.checkPermissions()
    if (permissionGranted(current.camera)) return 'granted'
    const requested = await Camera.requestPermissions({ permissions: ['camera'] })
    return permissionGranted(requested.camera) ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}

export async function capturePlantPhoto(): Promise<CameraCaptureResult> {
  if (!isNativeMobilePlatform()) return { ok: false, reason: 'unavailable' }

  // Clear a stale file from an earlier cancel before opening the camera again.
  await cleanupCaptureFiles()

  let result: CameraCaptureResult
  try {
    // takePhoto returns a low-resolution thumbnail on native. The full-resolution
    // capture is an app-private cache file; read it into memory, then delete it so
    // no temp file remains after capture, cancel or retake.
    const media = await Camera.takePhoto({
      quality: 100,
      correctOrientation: true,
      saveToGallery: false,
      editable: 'no',
      includeMetadata: true,
    })

    const fileName = captureFileName(media.uri)
    if (!fileName) return { ok: false, reason: 'invalid-format' }

    const format = (media.metadata?.format ?? fileName.split('.').pop() ?? '')
      .trim()
      .toLowerCase()
      .replace(/^\./, '')
    const mimeType = MIME_TYPES[format]
    if (!mimeType || !ACCEPTED_IMAGE_TYPES.has(mimeType)) {
      return { ok: false, reason: 'invalid-format' }
    }

    const reportedSize = media.metadata?.size
    if (typeof reportedSize === 'number' && reportedSize > MAX_IMAGE_BYTES) {
      return { ok: false, reason: 'too-large' }
    }

    const { data } = await Filesystem.readFile({
      path: fileName,
      directory: Directory.Cache,
    })
    if (typeof data !== 'string') return { ok: false, reason: 'invalid-format' }

    const bytes = decodeBase64(data)
    if (!bytes || bytes.length === 0) return { ok: false, reason: 'invalid-format' }
    if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'too-large' }

    const extension = EXTENSIONS[format] ?? 'jpg'
    result = {
      ok: true,
      file: new File([bytes], `camera-photo-${Date.now()}.${extension}`, { type: mimeType }),
    }
  } catch (error) {
    if (isCancelled(error)) result = { ok: false, reason: 'cancelled' }
    else if (isDenied(error)) result = { ok: false, reason: 'denied' }
    else result = { ok: false, reason: 'error' }
  } finally {
    await cleanupCaptureFiles()
  }

  return result
}
