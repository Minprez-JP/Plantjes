import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { buildContentSecurityPolicy } from './src/lib/contentSecurityPolicy.ts'

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string }

function securityMeta(
  apiBase: string,
  photoUploadOrigin: string,
  photoCdnOrigin: string,
): Plugin {
  return {
    name: 'plantjes-security-meta',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: buildContentSecurityPolicy(apiBase, { uploadOrigin: photoUploadOrigin, cdnOrigin: photoCdnOrigin }),
          },
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiBase = env.VITE_PLANTJES_API_BASE ?? ''
  // The Android build is always cloud-enabled; a missing API base would ship a
  // build that reports "Cloud API is not configured" on every device.
  if (mode === 'mobile-cloud' && !apiBase.trim()) {
    throw new Error('mobile-cloud builds need VITE_PLANTJES_API_BASE. Set it in .env.local or the environment.')
  }
  const photoUploadOrigin = env.VITE_PLANTJES_PHOTOS_UPLOAD_ORIGIN ?? ''
  const photoCdnOrigin = env.VITE_PLANTJES_PHOTOS_CDN_ORIGIN ?? ''
  return {
    // The splash and about surfaces show the same version as package.json.
    define: { __APP_VERSION__: JSON.stringify(version) },
    plugins: [react(), securityMeta(apiBase, photoUploadOrigin, photoCdnOrigin)],
    build: {
      sourcemap: false,
    },
  }
})
