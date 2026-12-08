# Mobile APK risk log

Owner for every item: maintainer unless stated otherwise. Status is reviewed weekly and at each phase gate. Accepted risks need a dated review, never an open-ended waiver.

| ID | Risk | L / I | Mitigation | Trigger / decision | Review | Issue |
| --- | --- | --- | --- | --- | --- | --- |
| R-01 | Android WebView IndexedDB/Dexie behaviour differs from desktop browsers, causing data loss or schema errors | M / H | M1 spike on target WebView; on-device restart and lifecycle tests; keep `.plantjes` export instruction prominent | If persistence fails in spike, M1 is no-go | 2026-12-02 | #33, #36 |
| R-02 | Android cloud API access expands the native network surface | M / H | INTERNET permission is limited to the opt-in cloud build; cleartext is denied; CSP and CORS allow only the configured Plantjes API; verify no third-party requests on device | Cloud pilot build and every mobile networking change | 2026-12-01 | #39, #40, #45 |
| R-03 | `<input type=file>` maps inconsistently to gallery/camera on Android; camera permission may be unexpectedly required | M / H | Gallery file input stays unchanged and optional; #51 adds CAMERA only after an in-app rationale and explicit tap, using an app-private cache file that is read in memory and deleted after capture; no gallery/storage permission; captured bytes reuse MIME/size checks, downscale and object URLs | M2 photo test | 2026-12-14 | #37, #51 |
| R-04 | Packaging change introduces a remote third-party runtime asset or call | L / H | Keep all assets local; only explicitly configured Plantjes API origin may be added to `connect-src`; regression test and device network capture verify no third-party requests | Every mobile PR and M4 gate | 2027-01-10 | #35, #39, #43 |
| R-05 | Signing keystore is lost or committed | M / H | Generate outside repo, store in maintainer-controlled secret store, never commit passwords; document rotation/loss impact | Before first release build | 2026-12-30 | #41 |
| R-06 | Desktop and Android platform configuration drift on `main` | H / H | Single protected `main`; shared changes and platform folders reviewed in the same PR; desktop + Android build from the same commit; pre-release build check | Every relevant PR and release build | Weekly | #45 |
| R-07 | Limited device coverage hides API-level or OEM-specific failures | M / M | Minimum matrix: current emulator, one older supported API, one physical device; record accepted gaps with owner/date | M4 planning | 2027-01-08 | #42 |
| R-08 | Backup import/export or data-clearing causes user-perceived data loss | M / H | Verify round trip on device; document export before clear/uninstall/rollback; reject malformed files visibly | M2 and M4 | 2027-01-13 | #36, #44 |
| R-09 | Capacitor or Android tooling upgrades break the pinned build | M / M | Pin dependencies and tooling, commit platform project, test from clean clone before release | Dependency update PR | 2026-12-30 | #34, #40, #41 |
| R-10 | Part-time schedule slips past 2027-01-13 | H / M | Apply timeline slip rules; reduce UX polish first; never ship before security/data gates | Weekly board review | Weekly | #32, #42, #43 |
| R-11 | Legacy `archive/v2-mobile` or `archive/mobile-branch` is mistaken for the active branch | M / M | State `main` as canonical in `MOBILE_RELEASE.md`, docs and board; keep both archived branches read-only and delete-protected | Branch setup and docs review | 2026-11-25 | #31, #32 |
| R-12 | The Android cloud refresh token persists on the device, so device compromise or a leaked backup could expose the session | M / H | Store it only in `EncryptedSharedPreferences` backed by the Android Keystore; exclude `plantjes_session.xml` from cloud backup and device transfer; clear it on sign-out, password change and token revocation; the 30-day refresh expiry and global sign-out bound the window | Mobile cloud build and every auth/storage change | 2027-03-08 | #124, #45 |

## Decision record template

Use this block when a gate is decided or a risk is accepted:

```
Date:
Decision / risk ID:
Evidence (issue, commit, device, command output):
Decision (go / no-go / accepted):
Rationale:
Owner:
Review / expiry date:
Linked issue:
```

Owner: maintainer. Generated: 2026-11-18.

## Decision records

### 2026-12-08 — R-12, persistent Android cloud session (#124)

Date: 2026-12-08
Decision / risk ID: R-12
Evidence (issue, commit, device, command output): #124; `src/lib/sessionStore.ts`, `SecureSessionPlugin.java`, `backup_rules.xml`, `data_extraction_rules.xml`; unit tests in `src/lib/__tests__/sessionStore.test.ts` and `cloudAuthNative.test.ts`; `npm test`, `npm run build`.
Decision (go / accepted): accepted, ship in v1.5.0.
Rationale: a cold start must not ask for the password again (#124). The preferred store was used: a hand-written plugin over `EncryptedSharedPreferences` with an AES-256-GCM Keystore key, not plaintext `@capacitor/preferences`. The full session JSON (ID/access/refresh tokens plus expiry) is persisted so an offline cold start can still show the signed-in state; a refresh happens before the first sync when the access token has expired. The store is excluded from cloud backup and device transfer and cleared on logout, password change and refresh revocation. The 30-day refresh expiry and Cognito global sign-out bound a stolen token.
Owner: maintainer
Review / expiry date: 2027-03-08
Linked issue: #124, #45
