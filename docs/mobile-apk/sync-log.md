# Mobile migration and platform-change log

This log records the move to a single `main` and subsequent platform-affecting changes. See [Process](./process.md) for the workflow and [Tasks](./tasks.md) for issue #45.

## Migration record

| Date | From | To | Scope | Mobile impact | Owner | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-18 | protected `Mobile` branch at `6b6ddae` | protected `main` at `bcca82c` | `MOBILE_RELEASE.md`, all `docs/mobile-apk/*`, README mobile section | Mobile plan docs now live on `main`; no second long-lived mobile branch; `Mobile` retained as `archive/mobile-branch` for history/redirects | maintainer | Docs PR against `main`, `Audit, test, and build` green, clean-clone verification |
| 2026-11-18 | `v2/mobile` at `433f789` | `archive/v2-mobile` at `433f789` | Branch list, `MOBILE_RELEASE.md`, `docs/mobile-apk/*` | Retired the legacy mobile baseline; the archived copy is read-only and delete-protected under the **Lock archive branches** ruleset | maintainer | Branch rename verified, archive ruleset active on both archive branches |
| 2026-11-18 | `main` at `839904c` | `release/mobile` at `839904c` | `MOBILE_RELEASE.md`, `docs/mobile-apk/process.md` | Short-lived feasibility branch for M0/M1 and the go/no-go decision; merge into `main` on a go, retire without merging on a no-go | maintainer | Branch created from `main`, `Audit, test, and build` green |
| 2026-11-23 | `release/mobile` at `b5e3a3a` | `release/mobile` at `cb89c6b` | `android/**`, `capacitor.config.ts`, `package.json`, `package-lock.json`, `MOBILE_RELEASE.md` | M1 GO recorded in #48; integration branch fast-forwarded to `main` plus the Capacitor scaffold and v1.2.0 RC. PR #81 proposes the merge into `main`; retire this branch after merge. | maintainer | Clean-checkout `npm ci`, `security:check`, `mobile:build` and Gradle debug build green; `adb install -r` and launch OK; v1.2.0 pre-release published; PR #81 checks pending |
| 2026-11-23 | `release/mobile` at `3eac4c0` | `main` at `7ab006e` | PR #81 squash merge | Capacitor scaffold and build scripts merged into `main` after all required checks passed; `release/mobile` retired | maintainer | PR #81 merged; `main` ruleset checks green; branch deleted locally and remotely |
| 2026-11-23 | `main` at `7ab006e` | `main` at `4bf04ab` | PR #82 squash merge, launcher icons, version 1.2.1 | Replaced the default launcher icon with the white Lucide plant-pot glyph on transparent background; bumped to `versionCode 121` / `versionName 1.2.1` | maintainer | PR #82 checks green; clean-checkout build and `adb install -r` OK; v1.2.1 pre-release published |
| 2026-11-23 | release tags | rolling tags `v1.2`, `v1` | `MAINTAINING.md`, `MOBILE_RELEASE.md` | Documented rolling minor/major tags alongside immutable per-release tags; `v1.2` points to the 1.2.1 commit, `v1` to the stable 1.1.0 commit | maintainer | Tags created and pushed; convention documented in `MAINTAINING.md` |
| 2026-12-20 | `main` at `ec05774` | `main` after the squash merge of #159 | `vite.config.ts`, `package.json`, `scripts/security/production-build.test.mjs`, `AGENTS.md`, `MOBILE_RELEASE.md`, `DEVELOPER.md`, `SECURITY.md`, `README.md`, `docs/mobile-apk/*`, `docs/cloud-pilot-manual-test.md`, `docs/security-testing/scope.md` | `mobile` mode removed; `mobile-cloud` is the only Android build and always embeds the configured API origin; `mobile:cloud-build` removed; build fails without `VITE_PLANTJES_API_BASE`; R-15 recorded | maintainer | `security:check`, `lint:security`, `verify:ci-gates` green; the API host and the missing-base failure verified locally; release APK rebuild recorded in #159 |

## Controls carried forward from the protected `Mobile` branch

- `src/hooks/useObjectUrl.ts` rejects non-`blob:` URLs and revokes unsafe object URLs (PR #26).
- `src/hooks/__tests__/useObjectUrl.test.ts` covers blob acceptance and non-blob rejection/revocation (PR #26).
- `src/components/PlantCard.tsx` and `PlantDialog.tsx` carry the dated false-positive rationale at image sinks (PR #28).
- `SECURITY_TESTING.md` and `docs/security-testing/*` provide the canonical security process and alert log (PR #27/#29).
- `.github/workflows/ci.yml` blocks on the runtime dependency audit and keeps dev-only advisories non-blocking (PR #26/#49).
- `package.json` exposes `npm run security:check` (PR #27).

These controls remain in force on `main` and must not be weakened by platform work.

## Change entry template

| Date | Commit / PR | Scope | Platform impact | Owner | Verification |
| --- | --- | --- | --- | --- | --- |
| YYYY-MM-DD | `<sha>` / PR # | files or feature | What changes for WebView, storage, photos, UX, permissions or security | maintainer | PR link, desktop + Android build, test/security results |

## Review triggers

- `src/**`, `index.html`, `vite.config.ts`, `package.json`, `package-lock.json`
- CI workflow, Capacitor config, `android/**` or CSP/header changes
- Dexie schema, import/export validation or image/photo pipeline changes
- Any security fix or scanner suppression change

Cadence: every relevant PR, before every mobile release, and same day for High/Critical security fixes.

Owner: maintainer. Generated: 2026-11-18.
