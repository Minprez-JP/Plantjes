# Plantjes mobile APK release

Status: **M1 go — v1.4.0 Android cloud pilot pre-release published; v1.5.2 backup-export bug fix verified on device; v1.6 Care/Calendar, opt-in local reminders, and device calendar handoff verified on the Android 17 emulator and ready for release** (last updated 2026-12-23)

This is the canonical entry point for the local-run Android APK work. The shared React/Vite application lives on the protected `main` branch. The Capacitor `android/` scaffold is merged on `main` through #81/#34. Mobile work is done on short-lived topic branches and merged into `main`.

- Active branch: [`main`](https://github.com/Minprez-JP/Plantjes/tree/main) (protected) — shared application and Android platform folder
- Feasibility/integration branch: [`release/mobile`](https://github.com/Minprez-JP/Plantjes/tree/release/mobile) — short-lived branch cut from `main` for M0/M1 APK work and the go/no-go decision; retired after the scaffold merged into `main` on 2026-11-23
- Platform folders: `android/` (Capacitor, committed on `main`); `ios/` can be added later in the same repository
- Migration: mobile plan docs moved from the protected `Mobile` branch to `main` on 2026-11-18; the old branch is retained as `archive/mobile-branch` for history and link redirects
- Epic: [#30 — Publish a local-run Android APK for Plantjes](https://github.com/Minprez-JP/Plantjes/issues/30)
- Board: [Plantjes mobile development #3](https://github.com/users/Minprez-JP/projects/3)
- Merged mobile UX change: [PR #87 — Mobile-only navigation with collection, care and account screens (#84)](https://github.com/Minprez-JP/Plantjes/pull/87), squash commit [`4d60b92`](https://github.com/Minprez-JP/Plantjes/commit/4d60b9226a1bc1c6033432ba9c7f29befcdb17d0)
- Merged native UX pass: [PR #89 — Native-feel UX pass for #38](https://github.com/Minprez-JP/Plantjes/pull/89), squash commit [`c3c2dff`](https://github.com/Minprez-JP/Plantjes/commit/c3c2dff). Acceptance screenshots are in [`docs/mobile-apk/screenshots/issue-38/`](./docs/mobile-apk/screenshots/issue-38/README.md).
- Merged collection-density follow-up: [PR #91 — Compact collection toolbar for #38](https://github.com/Minprez-JP/Plantjes/pull/91), replacing the stacked desktop-style filters and bulk-watering panel with a search-first toolbar and a filter bottom sheet.
- Merged mobile UX polish: [Issue #93 — Compact mobile collection browse and native-quality dialogs](https://github.com/Minprez-JP/Plantjes/issues/93), squash commit [`923e608`](https://github.com/Minprez-JP/Plantjes/commit/923e608), adding compact browse rows with inline expansion and polishing shared mobile dialog/sheet touch quality.
- Merged room watering: [Issue #103 — Water rooms from the mobile Water tab](https://github.com/Minprez-JP/Plantjes/issues/103), squash commit [`8d3e0a6`](https://github.com/Minprez-JP/Plantjes/commit/8d3e0a6).
- Merged in-app camera capture: [Issue #51 — Take photo on mobile](https://github.com/Minprez-JP/Plantjes/issues/51), squash commit [`1c8c291`](https://github.com/Minprez-JP/Plantjes/commit/1c8c291).
- Legacy branches: `archive/v2-mobile` and `archive/mobile-branch` are retained for history but are **not** active baselines. `archive/*` is read-only and delete-protected; fork the repository if you need to work on archived history.

> M1 gate decision: **GO (engineering feasibility)**, recorded in #48 on 2026-11-23. The v1.2.0–v1.2.3 and v1.4.0 Android pre-releases are published. The scaffold merged into `main` via #81 on 2026-11-23. Rolling `v1.2` and `v1.4` tags point to their release lines; immutable per-release tags remain unchanged.

## Platform baseline

- Capacitor 9 (`@capacitor/*` 9.0.0) with AGP 9.4.1, Gradle 9.8.2, compile/target API 37 and a minimum of Android 8.0 (API 26).
- The published v1.4.0 APK predates this upgrade. Rebuild and repeat the device matrix on the Capacitor 9 baseline before treating it as released.

## Canonical documents

| Document | Purpose |
| --- | --- |
| [Scope](./docs/mobile-apk/scope.md) | What the APK release will and will not deliver |
| [Requirements](./docs/mobile-apk/requirements.md) | Functional and non-functional acceptance criteria with issue traceability |
| [Process](./docs/mobile-apk/process.md) | Single-`main` branch protection, topic-branch workflow, build, test and release process |
| [Tasks](./docs/mobile-apk/tasks.md) | Issue register, owners, phases, dates, sizes and dependencies |
| [Timeline](./docs/mobile-apk/timeline.md) | Milestones, checkpoints, gates and slip rules |
| [Risk log](./docs/mobile-apk/risk-log.md) | Technical, privacy, security and schedule risks with mitigations |
| [Sync log](./docs/mobile-apk/sync-log.md) | Record of the branch-model migration and platform-configuration changes |
| [Issue #38 evidence](./docs/mobile-apk/screenshots/issue-38/README.md) | Viewport, safe-area, touch-target and screenshot evidence for the native UX pass |
| [Issue #93 evidence](./docs/mobile-apk/screenshots/issue-93/README.md) | Compact collection browse rows, inline expansion, and dialog polish evidence |
| [Issue #51 evidence](./docs/mobile-apk/screenshots/issue-51/README.md) | Camera rationale, runtime permission state, denial, capture preview and cleanup evidence |

## Android permissions

The APK declares no `CAMERA` or storage permission. **Change image** opens one Android chooser that offers the gallery and the camera; the camera app owns the capture permission, writes into an app-private cache file through the existing FileProvider, and the plugin reads the bytes and deletes the file immediately. The chooser is used solely to add a photo to a plant card. **Export backup** opens Android's system Save-as picker and writes the `.plantjes` file to the folder the user chooses; that picker also needs no storage permission. The manifest also includes `INTERNET` for the opt-in cloud pilot. `POST_NOTIFICATIONS` is declared for the opt-in **Daily watering reminder** and is requested at runtime only when the user turns that setting on (Android 13+); the feature stays off when permission is denied and points to Android Settings instead of prompting again. Notification content contains only a plant count, with no plant names, notes, photos, or personal data. Reminders are scheduled on-device for 12:00 local time through `AlarmManager` and only fire when the day's watering count is above zero; no FCM, Play services, push token, or exact-alarm permission is used. Tapping a watering reminder opens the **Care** tab's **Water** sub-tab after the normal start window and session restore, both when the app is backgrounded and when cold-started. The optional **Add to calendar** action on each Care row uses `ACTION_INSERT` to open an all-day event draft in the user's calendar app for the resolved due day; Plantjes requests no `READ_CALENDAR` or `WRITE_CALENDAR` permission, reads or stores no calendar events, and shows a non-blocking message when no calendar app is available. `mobile:build` (mode `mobile-cloud`, the only Android build) embeds only the configured Plantjes HTTPS API origin plus the optional S3 upload and CloudFront photo origins, and fails if `VITE_PLANTJES_API_BASE` is unset; API CORS is restricted to the Capacitor origin `https://localhost`. No cleartext, telemetry, third-party requests, or storage permissions are used. The tagged v1.4.0 artifact predates photo sync; builds from current `main` upload a photo only while signed in and only when the photo origins are configured.

Signing out or changing the password clears the local journal, photos and sync state. Both `app_webview/` and `plantjes_session.xml` are excluded from cloud backup and device transfer, so a device restore cannot bring wiped data back. The trade-off is that a local-only journal stays on the device unless the user exports a `.plantjes` backup before migrating.

## Current release

| Item | Value |
| --- | --- |
| Pre-release | [v1.4.0 — Plantjes Android cloud pilot](https://github.com/Minprez-JP/Plantjes/releases/tag/v1.4.0) |
| Version | `1.4.0` (`versionCode=140`, Android `versionName=1.4.0`, `package.json` 1.4.0) |
| Tagged source commit | [`91e5279`](https://github.com/Minprez-JP/Plantjes/commit/91e52792140bd4eb8ee644d0e5b74451eaecd6bc) |
| Merged `main` commit | [`91e5279`](https://github.com/Minprez-JP/Plantjes/commit/91e52792140bd4eb8ee644d0e5b74451eaecd6bc) |
| APK | `app-debug.apk`, 8,722,297 bytes, SHA-256 `E4764D8BE58B7F521350E68B6DE0AEB141351954B32367DAE2014AC444E3DA8D` |
| Assets | [`app-debug.apk`](https://github.com/Minprez-JP/Plantjes/releases/download/v1.4.0/app-debug.apk), [`THIRD_PARTY_NOTICES-v1.4.0.md`](https://github.com/Minprez-JP/Plantjes/releases/download/v1.4.0/THIRD_PARTY_NOTICES-v1.4.0.md) |
| Device evidence | Manual cloud pilot validation pending; use [`docs/cloud-pilot-manual-test.md`](./docs/cloud-pilot-manual-test.md). Prior camera evidence: [issue #51](./docs/mobile-apk/screenshots/issue-51/README.md) |
| Signing | Debug-signed engineering prerelease; not a Play Store or production-signed APK |

## Install, backup, uninstall and rollback

Install or upgrade from the pre-release assets:

```powershell
gh release download v1.4.0 --repo Minprez-JP/Plantjes --pattern app-debug.apk
adb install -r app-debug.apk
```

Plant and care data are stored locally in IndexedDB. Backups written by this release use `.plantjes` version 2, which carries watering and feeding schedules. Builds from before this change reject version 2 files, so a rollback needs a backup exported from the older build before upgrading. Before uninstalling or downgrading, use the app's **Export backup** action and keep the exported file outside the app's data directory; uninstalling removes app-local data. On Android the Save-as picker lets you choose **Downloads** or another folder, and the dialog only reports success after the file is written. On the web the button downloads the file to the browser's download location.

```powershell
adb uninstall nl.plantjes.app
```

To roll back to the previous engineering APK while preserving data, download v1.2.3 and allow the lower version code:

```powershell
gh release download v1.2.3 --repo Minprez-JP/Plantjes --pattern app-debug.apk --dir ./rollback-v1.2.3
adb install -r -d .\rollback-v1.2.3\app-debug.apk
```

Rollback is supported only when the old and new APKs use the same signing key and the export/backup has been verified. Debug-signed builds are for local sideloading and are not a store upgrade path.

## Support

Report APK issues with the repository's [new-issue form](https://github.com/Minprez-JP/Plantjes/issues/new/choose), using the `mobile` and `apk` labels and the guidance in [CONTRIBUTING.md](./CONTRIBUTING.md). Include the APK version, device model, Android version, `adb shell dumpsys package nl.plantjes.app` permission state, reproduction steps, and screenshots or logs. Track mobile work on the [Plantjes mobile board](https://github.com/users/Minprez-JP/projects/3); camera-specific source of truth is [#51](https://github.com/Minprez-JP/Plantjes/issues/51), with device evidence linked above.

## Phase summary

| Phase | Dates | Milestone | Outcome |
| --- | --- | --- | --- |
| M0 — Discovery and protected branch | 2026-11-18 → 2026-11-25 | Mobile M0 | Protected branch, synced baseline and this plan published |
| M1 — Packaging feasibility and scaffold | 2026-11-26 → 2026-12-02 | Mobile M1 | Go/no-go decision, Capacitor scaffold, build scripts |
| M2 — WebView compatibility and UX | 2026-12-03 → 2026-12-16 | Mobile M2 | Storage, photos, CSP, permissions and phone UX verified |
| M3 — Build signing and local release | 2026-12-17 → 2026-12-30 | Mobile M3 | Debug APK, signed release APK, versioning and install runbook |
| M4 — Verification and handover | 2026-12-31 → 2027-01-13 | Mobile M4 | Device matrix, security gate, release notes and support process |

## Definition of done

- [ ] All child issues of epic #30 are closed or formally risk-accepted with an owner and review date.
- [ ] The M1 feasibility gate is recorded with evidence in the risk log.
- [ ] `npm test`, `npm run build` and `npm run security:check` pass on `main`.
- [ ] A signed APK is produced from a tagged commit with documented versioning.
- [ ] The APK installs and runs offline on the agreed device matrix.
- [ ] No third-party runtime network request is observed on device.
- [ ] Desktop and Android builds are produced from the same commit on `main`.
- [ ] Release notes, install instructions, backup/uninstall guidance and rollback steps are published.

## Branch rule

Do **not** commit directly to `main`. Create a short-lived topic branch from `main` (for example `feature/mobile-capacitor-scaffold`), open a pull request with base `main`, and make sure `Audit, test, and build` passes before merging. Desktop and Android changes are reviewed together for shared-code impact through the process in [Process](./docs/mobile-apk/process.md).
