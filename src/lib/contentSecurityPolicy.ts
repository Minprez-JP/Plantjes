/**
 * CSP injected into `index.html` by Vite so the static app needs no host
 * configuration. `frame-ancestors` is intentionally omitted: it is ignored in a
 * meta tag and must be sent as a response header by the host.
 *
 * `connect-src` stays same-origin by default. When a Plantjes API base is
 * configured, its origin is added explicitly so login/sync can reach the API
 * without opening connect-src broadly. Photo upload and delivery origins are
 * honoured only alongside a configured API origin, so a stray environment
 * value cannot widen the policy on its own.
 */
export interface PhotoCspOrigins {
  uploadOrigin?: string
  cdnOrigin?: string
}

function readOrigin(value: string | undefined): string {
  if (!value) return ''
  try {
    const origin = new URL(value).origin
    return origin && origin !== 'null' ? origin : ''
  } catch {
    return ''
  }
}

export function buildContentSecurityPolicy(apiBase = '', photos: PhotoCspOrigins = {}): string {
  const apiOrigin = readOrigin(apiBase)
  const photoUploadOrigin = apiOrigin ? readOrigin(photos.uploadOrigin) : ''
  const photoCdnOrigin = apiOrigin ? readOrigin(photos.cdnOrigin) : ''

  const connectSrc = ["'self'", apiOrigin, photoUploadOrigin, photoCdnOrigin]
    .filter(Boolean)
    .join(' ')
  const imgSrc = ["'self'", 'data:', 'blob:', photoCdnOrigin]
    .filter(Boolean)
    .join(' ')

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src ${imgSrc}`,
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ')
}

export const CONTENT_SECURITY_POLICY = buildContentSecurityPolicy()
