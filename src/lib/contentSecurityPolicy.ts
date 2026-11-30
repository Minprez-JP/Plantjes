/**
 * CSP injected into `index.html` by Vite so the static app needs no host
 * configuration. `frame-ancestors` is intentionally omitted: it is ignored in a
 * meta tag and must be sent as a response header by the host.
 *
 * `connect-src` stays same-origin by default. When a Plantjes API base is
 * configured, its origin is added explicitly so login/sync can reach the API
 * without opening connect-src broadly.
 */
export function buildContentSecurityPolicy(apiBase = ''): string {
  let connectSrc = "'self'"
  if (apiBase) {
    try {
      const origin = new URL(apiBase).origin
      if (origin && origin !== 'null') connectSrc = `'self' ${origin}`
    } catch {
      // Ignore invalid config; keep same-origin default.
    }
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ')
}

export const CONTENT_SECURITY_POLICY = buildContentSecurityPolicy()
