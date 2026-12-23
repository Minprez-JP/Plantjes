# Mobile APK risk log

Owner for every item: maintainer unless stated otherwise. Status is reviewed weekly and at each phase gate. Accepted risks need a dated review, never an open-ended waiver.

| ID | Risk | L / I | Mitigation | Trigger / decision | Review | Issue |
| --- | --- | --- | --- | --- | --- | --- |
| R-01 | Android WebView IndexedDB/Dexie behaviour differs from desktop browsers, causing data loss or schema errors | M / H | M1 spike on target WebView; on-device restart and lifecycle tests; keep `.plantjes` export instruction prominent | If persistence fails in spike, M1 is no-go | 2026-12-02 | #33, #36 |
| R-02 | Android cloud API access expands the native network surface | M / H | INTERNET permission is limited to the opt-in cloud build; cleartext is denied; CSP and CORS allow only the configured Plantjes API; verify no third-party requests on device | Cloud pilot build and every mobile networking change | 2026-12-01 | #39, #40, #45 |
| R-03 | `<input type=file>` maps inconsistently to gallery/camera on Android; camera permission may be unexpectedly required | M / H | One **Change image** button opens a native `ACTION_GET_CONTENT` chooser with `ACTION_IMAGE_CAPTURE` as an initial intent; no CAMERA or storage permission is declared, the camera app writes to an app-private cache file via FileProvider, and the plugin reads and deletes it; picked bytes reuse MIME/size checks, downscale and object URLs | M2 photo test and every image-picker change | 2026-12-14 | #37, #128 |
| R-04 | Packaging change introduces a remote third-party runtime asset or call | L / H | Keep all assets local; only explicitly configured Plantjes API origin may be added to `connect-src`; regression test and device network capture verify no third-party requests | Every mobile PR and M4 gate | 2027-01-10 | #35, #39, #43 |
| R-05 | Signing keystore is lost or committed | M / H | Generate outside repo, store in maintainer-controlled secret store, never commit passwords; document rotation/loss impact | Before first release build | 2026-12-30 | #41 |
| R-06 | Desktop and Android platform configuration drift on `main` | H / H | Single protected `main`; shared changes and platform folders reviewed in the same PR; desktop + Android build from the same commit; pre-release build check | Every relevant PR and release build | Weekly | #45 |
| R-07 | Limited device coverage hides API-level or OEM-specific failures | M / M | Minimum matrix: current emulator, one older supported API, one physical device; record accepted gaps with owner/date | M4 planning | 2027-01-08 | #42 |
| R-08 | Backup import/export or data-clearing causes user-perceived data loss | M / H | Verify round trip on device; Android **Export backup** uses the system Save-as picker and reports success only after the file is written; document export before clear/uninstall/rollback; reject malformed files visibly | M2 and M4 | 2027-01-13 | #36, #44, #138 |
| R-09 | Capacitor or Android tooling upgrades break the pinned build | M / M | Pin dependencies and tooling, commit platform project, test from clean clone before release | Dependency update PR | 2026-12-30 | #34, #40, #41 |
| R-10 | Part-time schedule slips past 2027-01-13 | H / M | Apply timeline slip rules; reduce UX polish first; never ship before security/data gates | Weekly board review | Weekly | #32, #42, #43 |
| R-11 | Legacy `archive/v2-mobile` or `archive/mobile-branch` is mistaken for the active branch | M / M | State `main` as canonical in `MOBILE_RELEASE.md`, docs and board; keep both archived branches read-only and delete-protected | Branch setup and docs review | 2026-11-25 | #31, #32 |
| R-12 | The Android cloud refresh token persists on the device, so device compromise or a leaked backup could expose the session | M / H | Store it only in `EncryptedSharedPreferences` backed by the Android Keystore; exclude `plantjes_session.xml` from cloud backup and device transfer; clear it on sign-out, password change and token revocation; the 30-day refresh expiry and global sign-out bound the window | Mobile cloud build and every auth/storage change | 2027-03-08 | #124, #45 |
| R-13 | A shared browser or phone keeps the previous account's journal in IndexedDB after sign-out, or shows it on a signed-out cold start | M / H | Logout and password change clear `plants`, `locations`, `syncState` and `outbox` in one transaction and drop in-memory rows; a start window replaces the shell on every signed-out cloud cold start and offers only **Sign in** / **Use local**; Android also excludes `app_webview/` from backup and transfer so a wipe cannot be undone by a restore | Every auth/storage change and the shared-device test in `docs/cloud-pilot-manual-test.md` | 2027-03-08 | #130, #45 |
| R-14 | Excluding the WebView journal from Android backup means a local-only journal does not follow a device migration | M / M | Keep **Export backup** prominent in both account surfaces and the release notes; Android saves through the system Save-as picker to the user's chosen folder; document that the journal stays on the device unless a `.plantjes` file is exported first | Every backup/restore or backup-rule change | 2027-03-08 | #130, #36, #138 |
| R-16 | Opt-in daily reminder adds a notification permission and could leak plant data through notification text or repeat permission prompts | L / M | `POST_NOTIFICATIONS` is requested only after the user turns the setting on; a denied permission leaves the feature off and points to Android Settings instead of prompting again; the preference and local day/count schedule stay in device-local SharedPreferences; notification copy contains only a plant count; `AlarmManager` schedules one inexact local noon alarm without exact-alarm permission and no FCM, Play services, or third-party notification service is used; the tap extra carries no plant data and routing waits for the start window and session restore | Every reminder or notification change and the manual test plan cases 22-28 | 2027-01-13 | #134, #136, #135, #150 |
| R-17 | Device calendar handoff could request broad calendar permissions, duplicate events, or send plant notes to a third-party calendar app | L / M | `PlantjesCalendarPlugin` uses `ACTION_INSERT` only, so no `READ_CALENDAR`/`WRITE_CALENDAR` permission is added and the user's calendar app owns the save; each tap opens a fresh all-day draft on the resolved due day with only the plant name and care type, no notes, locations, photos, event IDs or background writes; a missing calendar app or cancelled chooser shows a non-blocking notice | Every calendar handoff change and the manual test plan cases 12, 29-30 | 2027-01-13 | #108, #150 |

## Decision record template

Use this block when a gate is decided or a risk is accepted:

```text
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

### 2026-12-10 — R-13/R-14, shared-device sign-out and start window (#130)

Date: 2026-12-10
Decision / risk ID: R-13, R-14
Evidence (issue, commit, device, command output): #130; `src/lib/localJournal.ts`, `src/hooks/useCloudAuth.ts`, `src/components/StartWindow.tsx`, `backup_rules.xml`, `data_extraction_rules.xml`; unit tests in `src/lib/__tests__/localJournal.test.ts`, `src/hooks/__tests__/useCloudAuth.test.tsx`, `src/components/__tests__/StartWindow.test.tsx`; `npm test`, `npm run build`, `gradlew assembleDebug`.
Decision (go / accepted): accepted, ship in v1.5.0.
Rationale: on a shared device, a valid cloud session must not leave the previous account's journal readable after sign-out, and a signed-out browser or phone must not paint it before anyone chooses. Logout and password change therefore clear every journal table in one `rw` transaction, and a start window replaces the shell on every signed-out cloud cold start. The local journal is still kept across restarts; only sign-out or password change removes it. A cloud tab closed without logout keeps its copy, but the next start window hides it behind **Use local** and warns when `syncState` exists. `app_webview/` is excluded from Android backup and transfer so a restore cannot resurrect wiped data; the accepted trade-off is that a local-only journal does not migrate with the device unless the user exports a `.plantjes` backup first.
Owner: maintainer
Review / expiry date: 2027-03-08
Linked issue: #130, #36, #45

### 2026-12-12 — R-08/R-14, Android backup export (#138)

Date: 2026-12-12
Decision / risk ID: R-08, R-14
Evidence (issue, commit, device, command output): #138; `android/app/src/main/java/nl/plantjes/app/PlantjesBackupPlugin.java`, `MainActivity.java`, `src/lib/backup.ts`, `src/lib/cloudSync.ts`, `src/hooks/usePlantJournal.ts`; unit tests in `src/lib/__tests__/backupSave.test.ts` and `cloudSync.test.ts`; `npm test`, `npm run build`, `npm run verify:mobile-shell`; OnePlus NE2213 (Android 16) round trip with an 11-plant journal: 1,062,368-byte `.plantjes` file written to the chosen folder, picker cancel kept the dialog open, and `dumpsys activity exit-info`/`dumpsys dropbox` showed no process exit.
Decision (go / accepted): accepted, verified on device.
Rationale: Android WebView ignores blob downloads, so the previous export reported success without writing a file and the first-login safety backup could clear the local journal after a silent no-op. Export now routes native builds to the `PlantjesBackup` plugin, which launches `ACTION_CREATE_DOCUMENT` and writes the UTF-8 JSON through `ContentResolver`. The caller only closes the dialog on `saved`; `cancelled` keeps the dialog open, and `failed` shows the export error. First cloud login aborts adoption unless the safety backup is really saved. The plugin stages the JSON in the app cache and removes it from the pending Capacitor call before opening the picker: Capacitor serialises that call into the activity saved state, and a photo-heavy backup exceeded the Binder limit and killed the process while the picker was open (0-byte file). No storage permission, dependency or network target was added; the web build keeps the browser download.
Owner: maintainer
Review / expiry date: 2027-01-13
Linked issue: #138, #36, #44, #55

### 2026-12-20 - R-15, Android build always embeds the cloud API origin (#159)

Evidence (issue, commit, command output): #159; `vite.config.ts` (`mobile-cloud` is the only Android mode and fails without `VITE_PLANTJES_API_BASE`); `scripts/security/production-build.test.mjs`; `npm run mobile:build` output checked for the API host in `index.html` CSP and bundle; the published v1.5.3 APK had no API host and reported `Cloud API is not configured`.
Decision (go / accepted): accepted by the maintainer.
Rationale: a missing API base silently produced a broken Android build. Every Android build now embeds the configured Plantjes API origin and optional photo origins in `connect-src` and `img-src`, so the default Android CSP is no longer same-origin. The origins are fixed at build time, come only from the configured environment, and carry no third-party requests. The Android start window and sign-in form now appear on Android. Signed-out use stays local, and cloud sync remains opt-in at sign-in.
Owner: maintainer
Review / expiry date: 2027-01-13
Linked issue: #159

### 2026-12-22 - R-16, opt-in daily watering reminder setting (#134)

Evidence (issue, commit, command output): #134; `PlantjesReminderPlugin.java`, `MainActivity.java`, `AndroidManifest.xml`, `src/lib/reminderSettings.ts`, `MobileShell.tsx`; tests in `src/lib/__tests__/reminderSettings.test.ts` and `src/__tests__/App.platform.test.tsx`; `npm test`, `npm run build`.
Decision (go / accepted): accepted for 1.6.
Rationale: reminders are explicitly opt-in and only Android needs a runtime permission (`POST_NOTIFICATIONS` on Android 13+). Requesting it only after the user turns the switch on, persisting the preference in device-local SharedPreferences, and keeping notification copy to a plant count avoids surprising prompts and avoids exposing journal content. A denied permission leaves the feature off and shows the Android Settings path instead of prompting again. No third-party dependency or network request is added.
Owner: maintainer
Review / expiry date: 2027-01-13
Linked issue: #134, #136, #150

### 2026-12-22 - R-16, local daily watering reminder scheduling (#136)

Evidence (issue, commit, command output): #136; `PlantjesReminderReceiver.java`, `PlantjesReminderPlugin.java`, `AndroidManifest.xml`, `res/drawable/ic_reminder_water.xml`, `src/lib/reminderSettings.ts`, `src/App.tsx`, `MobileShell.tsx`; tests in `src/lib/__tests__/reminderSettings.test.ts` and `src/__tests__/App.platform.test.tsx`; `npm test`, `npm run build`.
Decision (go / accepted): accepted for 1.6.
Rationale: the web layer computes watering counts for the next 30 local days with the same `projectCareCalendar` helper as the Care and Calendar tabs and sends only date keys and counts to the native plugin, so overdue plants count today and future tasks land on the right local day. `AlarmManager.setAndAllowWhileIdle` fires at 12:00 local time without requesting the Android 12+ exact-alarm permission, the receiver skips days with count zero and reschedules the next day, and disabling the setting or losing permission cancels the chain. No FCM, Play services, push token, or network request is added, and the notification contains only the plant count.
Owner: maintainer
Review / expiry date: 2027-01-13
Linked issue: #136, #134, #150

### 2026-12-23 - R-16, reminder tap routing after startup gating (#135)

Evidence (issue, commit, command output): #135; `PlantjesReminderReceiver.java`, `PlantjesReminderPlugin.java`, `MainActivity.java`, `src/lib/reminderSettings.ts`, `src/App.tsx`, `MobileShell.tsx`; tests in `src/lib/__tests__/reminderSettings.test.ts` and `src/__tests__/App.platform.test.tsx`; `npm test`, `npm run build`.
Decision (go / accepted): accepted for 1.6.
Rationale: the notification target carries only a boolean extra and `FLAG_ACTIVITY_NEW_TASK` so the broadcast receiver can bring Plantjes to the foreground. `MainActivity` records the destination on cold start and on `onNewIntent`, and `PlantjesReminderPlugin.consumeReminderTap` clears the one-shot flag whenever the shell reads it or receives `plantjes:reminder-open`. `App.tsx` stores the request and passes it to `MobileShell` only after the start window and session restore finish, so a reminder tap never bypasses the sign-in / local choice gate; `selectScreen('care', 'replace', 'water')` keeps the back gesture intact. No new permission, network request, or third-party service is added.
Owner: maintainer
Review / expiry date: 2027-01-13
Linked issue: #135, #134, #136, #150

### 2026-12-23 - R-17, permission-minimal device calendar handoff (#108)

Evidence (issue, commit, command output): #108; `PlantjesCalendarPlugin.java`, `MainActivity.java`, `src/lib/careCalendar.ts`, `src/lib/deviceCalendar.ts`, `MobileShell.tsx`, `src/mobile.css`; tests in `src/lib/__tests__/deviceCalendar.test.ts` and `src/__tests__/App.platform.test.tsx`; `npm test`, `npm run build`, offline `gradlew assembleDebug`.
Decision (go / accepted): accepted for 1.6.
Rationale: `nextCareDayKey` reuses the shared care calendar projection so event dates match the Care tab and stay correct across seasonal windows and DST. `ACTION_INSERT` with all-day UTC midnight start and exclusive next-day end keeps the due day stable across time zones without adding `READ_CALENDAR` or `WRITE_CALENDAR`; each tap opens a new draft owned by the user's calendar app, with only plant name and care type, no Plantjes-side event tracking, and a non-blocking notice when no calendar app is available. Web and desktop builds have no calendar action.
Owner: maintainer
Review / expiry date: 2027-01-13
Linked issue: #108, #169, #150
