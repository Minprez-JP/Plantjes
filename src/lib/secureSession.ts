import { registerPlugin } from '@capacitor/core'

export interface SecureSessionPlugin {
  read(): Promise<{ value: string | null }>
  write(options: { value: string }): Promise<void>
  remove(): Promise<void>
}

/**
 * Native-only bridge to the Android `EncryptedSharedPreferences` store. It is
 * never called on the web: `sessionStore` gates every call on the platform so a
 * browser build keeps using tab-scoped session storage.
 */
export const SecureSession = registerPlugin<SecureSessionPlugin>('SecureSession')
