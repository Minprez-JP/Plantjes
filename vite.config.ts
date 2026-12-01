import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { buildContentSecurityPolicy } from './src/lib/contentSecurityPolicy.ts'

function securityMeta(apiBase: string): Plugin {
  return {
    name: 'plantjes-security-meta',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: buildContentSecurityPolicy(apiBase) },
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
  const apiBase = mobileBuild && !mobileCloudBuild ? '' : env.VITE_PLANTJES_API_BASE ?? ''
  return {
    define: mobileBuild && !mobileCloudBuild ? { 'import.meta.env.VITE_PLANTJES_API_BASE': JSON.stringify('') } : undefined,
    plugins: [react(), securityMeta(apiBase)],
    build: {
      sourcemap: false,
    },
  }
})
