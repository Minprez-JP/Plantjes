// Injected by Vite from package.json at build time. The runtime guard keeps
// tests and any non-Vite consumer working without the define.
declare const __APP_VERSION__: string | undefined

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : '0.0.0'
