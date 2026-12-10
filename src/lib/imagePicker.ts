import { registerPlugin } from '@capacitor/core'
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES } from './constants'
import { isNativeMobilePlatform } from './platform'

export type ImagePickFailureReason =
  | 'cancelled'
  | 'unavailable'
  | 'invalid-format'
  | 'too-large'
  | 'error'

export type ImagePickResult =
  | { ok: true; file: File }
  | { ok: false; reason: ImagePickFailureReason }

interface ImagePickerResponse {
  cancelled: boolean
  reason?: string
  data?: string
  mimeType?: string
  fileName?: string
}

interface PlantjesImagePickerPlugin {
  pick(): Promise<ImagePickerResponse>
}

// The native plugin opens one chooser with gallery and camera entries. It is
// registered on both web and native so a missing native implementation fails
// predictably instead of throwing at import time.
const PlantjesImagePicker = registerPlugin<PlantjesImagePickerPlugin>('PlantjesImagePicker')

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

function failureReason(value: string | undefined): ImagePickFailureReason {
  switch (value) {
    case 'cancelled':
    case 'unavailable':
    case 'invalid-format':
    case 'too-large':
    case 'error':
      return value
    default:
      return 'error'
  }
}

/**
 * Ask the native chooser for a photo and return it as a File.
 *
 * The plugin returns base64 because the WebView cannot read a content:// URI.
 * Format and size are re-checked here against the same limits the web file
 * input uses, so a native pick reaches the save path exactly like a gallery
 * upload. The camera app writes into an app-private cache file that the plugin
 * deletes as soon as it has read the bytes.
 */
export async function pickPlantPhoto(): Promise<ImagePickResult> {
  if (!isNativeMobilePlatform()) return { ok: false, reason: 'unavailable' }

  let response: ImagePickerResponse
  try {
    response = await PlantjesImagePicker.pick()
  } catch {
    return { ok: false, reason: 'error' }
  }

  if (response.cancelled) return { ok: false, reason: 'cancelled' }

  if (response.reason) return { ok: false, reason: failureReason(response.reason) }

  const mimeType = response.mimeType ?? ''
  if (!ACCEPTED_IMAGE_TYPES.has(mimeType)) return { ok: false, reason: 'invalid-format' }

  const bytes = response.data ? decodeBase64(response.data) : null
  if (!bytes || bytes.length === 0) return { ok: false, reason: 'invalid-format' }
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'too-large' }

  const extension = response.fileName?.split('.').pop()?.toLowerCase() || 'jpg'
  const name = response.fileName || `picked-photo.${extension}`
  return { ok: true, file: new File([bytes], name, { type: mimeType }) }
}
