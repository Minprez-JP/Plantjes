import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { buildContentSecurityPolicy } from './src/lib/contentSecurityPolicy.ts'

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
  const mobileBuild = mode === 'mobile' || mode === 'mobile-cloud'
  const mobileCloudBuild = mode === 'mobile-cloud'
  const localOnly = mobileBuild && !mobileCloudBuild
  const apiBase = localOnly ? '' : env.VITE_PLANTJES_API_BASE ?? ''
  const photoUploadOrigin = localOnly ? '' : env.VITE_PLANTJES_PHOTOS_UPLOAD_ORIGIN ?? ''
  const photoCdnOrigin = localOnly ? '' : env.VITE_PLANTJES_PHOTOS_CDN_ORIGIN ?? ''
  const localOnlyEnv = {
    'import.meta.env.VITE_PLANTJES_API_BASE': JSON.stringify(''),
    'import.meta.env.VITE_PLANTJES_PHOTOS_UPLOAD_ORIGIN': JSON.stringify(''),
    'import.meta.env.VITE_PLANTJES_PHOTOS_CDN_ORIGIN': JSON.stringify(''),
  }
  return {
    define: localOnly ? localOnlyEnv : undefined,
    plugins: [react(), securityMeta(apiBase, photoUploadOrigin, photoCdnOrigin)],
    build: {
      sourcemap: false,
    },
  }
})
