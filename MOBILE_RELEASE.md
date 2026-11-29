# Plantjes mobile APK release

Status: **M1 go — scaffold merged; v1.2.3 Android pre-release; mobile-only UX merged (#84, PR #87); native mobile UX pass merged (#38, PR #89); compact browse/dialog polish merged (#93, PR #96); room watering merged (#103, PR #104); in-app camera capture merged (#51, PR #105)** (last updated 2026-11-29)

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

> M1 gate decision: **GO (engineering feasibility)**, recorded in #48 on 2026-11-23. Clean-checkout debug APKs were built and installed, with pre-releases published as [v1.2.0](https://github.com/Minprez-JP/Plantjes/releases/tag/v1.2.0) through [v1.2.3](https://github.com/Minprez-JP/Plantjes/releases/tag/v1.2.3). The scaffold merged into `main` via #81 on 2026-11-23. The rolling `v1.2` tag points to the latest 1.2.x commit; per-release tags remain immutable.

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

The APK requests only `CAMERA`, and only after the user taps **Take photo**, reads the in-app rationale, and confirms. The camera is used solely to add a photo to a plant card. It captures into an app-private cache file that is read into memory and deleted on success, cancel, and retake. It is optional: a plant can be created, watered, edited, imported, and exported with no photo or with camera access denied, and the gallery/file picker remains available. No `INTERNET`, `READ_EXTERNAL_STORAGE`, or `WRITE_EXTERNAL_STORAGE` permission is requested. Photos stay in local IndexedDB and are never uploaded.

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
