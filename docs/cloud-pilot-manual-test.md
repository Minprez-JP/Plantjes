# Cloud pilot manual test plan

**Status:** Ready for the browser and Android plant-data pilot after the client/API changes are merged and deployed. Photos are explicitly excluded from this pilot.  
**Backend:** `https://ekyjjjof79.execute-api.eu-north-1.amazonaws.com`  
**Test account:** Use the existing Cognito test user and its privately held credentials. Never copy credentials, tokens, or real journal data into this file, screenshots, logs, or issues.

## What this test covers

The pilot syncs supported plant fields between browser/Android local Dexie databases and the AWS API. It does not sync photo Blobs, account activation, password changes, or a full backup file. Use the already-provisioned test account.

## Preconditions

- The client change containing cloud auth and sync is merged and installed from `main`.
- Configure `VITE_PLANTJES_API_BASE` to the backend URL (for example via ignored `.env.local`).
- For a local web test, run `npm run dev` from `http://localhost:5173`.
- For Android cloud sync, build with `npm run mobile:cloud-build`. Capacitor's Android WebView origin is `https://localhost`; it must be in API CORS. The deployed pilot CORS allowlist must also include `http://localhost:5173` and `http://localhost` for web development.
- For a hosted web test, add the exact HTTPS site origin to API CORS and redeploy before building/releasing the client.
- Use two clean browser profiles on different sessions, both signing in to the same test account. Do not clear or overwrite any personal browser database.
- Keep DevTools open to the Network and Console panels. Do not record `Authorization` headers, request bodies, passwords, or token values.

## A. Browser login

1. Open the configured web app in browser profile A.
> done
2. Open **Account**. Confirm the cloud login form is available and the local backup controls remain available.
> the cloud form is available, but the cloud sign-in option is greyed out with the message "Cloud login is not configured in this build."
3. Try an intentionally incorrect password. Confirm login fails with a generic error and no token is persisted.
> Sign in not available, test failed.
4. Sign in with the existing test user. Confirm the account name is shown and the session is retained only for the current browser tab/session.
5. In DevTools Network, confirm calls go only to the configured Plantjes API over HTTPS. Confirm there are no calls to third-party origins.
6. Refresh the page. Confirm the session refreshes or remains signed in, and the request does not fail with an expired-token error.

**Pass:** correct login succeeds; incorrect login fails generically; no credential/token is exposed in UI, console, or test evidence.

## B. First-device push

1. In profile A, add a uniquely named plant, for example `Cloud Pilot <date>-A`.
2. Include ordinary supported fields: species, location text, watering interval, notes, and one care detail.
3. Wait for the account sync status to report completion. If it reports an error, record only the error code/status, not the request body or token.
4. Edit the plant's note and save. Wait for sync completion again.
5. Reload profile A and confirm the plant and edit remain present locally.

**Pass:** the plant and edited supported fields upload without a rejected change or unresolved conflict.

## C. New-browser pull and round-trip edit

1. Open the app in clean browser profile B.
2. Sign in to the same test user.
3. Wait for the initial pull to finish. Confirm the plant created in profile A appears with the same supported values.
4. In profile B, change the note and wait for sync completion.
5. Return to profile A and trigger a sync (reload if needed). Confirm the profile-B note appears in profile A.
6. Add a second plant in profile B; verify it appears in profile A after sync.

**Pass:** a fresh browser receives cloud records; an edit made in either browser reaches the other; no duplicate plant is created by reload/retry.

## D. Offline queue and recovery

1. In profile A, disable network access using browser DevTools.
2. Add or edit a plant. Confirm the local save succeeds and cloud sync reports an error without losing the local change.
3. Restore network access.
4. Reload the app or make another edit to trigger another sync attempt.
5. Confirm the queued change reaches AWS and then appears in profile B.

**Pass:** local-first behavior is preserved while offline; retry after reconnection delivers the pending change once.

## E. Logout and re-login

1. Log out of profile A while online.
2. Confirm local plant records remain available and the account UI shows signed out.
3. Sign back in and wait for sync.
4. Confirm records are reconciled without duplicates and no stale session is used.

**Pass:** local journal remains intact; sign-out clears the local cloud session; subsequent sign-in can sync again.

## F. API/CORS smoke checks

For a local web build, verify these expected behaviors:

1. `GET /health` returns `200`.
2. A preflight request from `http://localhost:5173` is accepted and returns that exact `Access-Control-Allow-Origin` value.
3. An Android WebView preflight from `https://localhost` is accepted and returns that exact origin.
4. A preflight request from an unlisted origin is not granted an allow-origin header.
5. With a valid signed-in test session, `/v1/sync/changes` accepts a one-plant update and `GET /v1/sync` returns it to another signed-in client.
6. A malformed or too-large payload is rejected; do not generate large-volume or brute-force traffic against the live pilot.

Never paste token-bearing curl commands or full request/response bodies into the report.

## H. Android cloud sync

1. Build the opt-in Android client with `npm run mobile:cloud-build` using the configured API base, then install the debug APK.
2. In Android Account, sign in with the existing test account. Confirm the login request succeeds and the Account UI shows sync status.
3. Add a uniquely named plant in Android and wait for sync completion.
4. Sign in to the same test account in browser profile B. Confirm the Android-created plant and its supported fields appear.
5. Edit a supported field in browser B. Trigger sync on Android (reload if needed) and confirm the edit appears there.
6. In Android airplane mode, add/edit a plant and confirm it remains locally saved. Restore network and trigger another sync; confirm the queued update reaches the browser.
7. Force-stop and reopen Android. Confirm local plants remain, session recovery behaves safely, and no duplicate is created after another sync.
8. Check the device's network log: calls may go only to the configured HTTPS Plantjes API. There must be no third-party requests.

**Pass:** supported plant fields move both ways between Android and browser, local data survives offline/restart, and network traffic is restricted to the Plantjes API.

## I. Photos: known not supported by this pilot

Photos are `Blob` values in IndexedDB/Dexie, not JSON sync fields. The client omits `imageBlob`; although an S3 bucket exists, photo presign/download API routes currently return 501 and there is no client transfer flow. Add a photo on one device and confirm the plant metadata syncs, but expect the photo itself to remain on that device. Record photo sync as **out of scope**, not a pass. Do not tell users their photos are cloud-backed.

## Results to record

- App commit/build identifier and browser/Android version.
- Test profile labels A/B (not usernames).
- Pass/fail per section and timestamp.
- Error code/status and request ID only, if available.
- Whether any duplicate, missing, or conflicting plant fields appeared.

Do not record credentials, tokens, real plant data, photos, or raw authenticated request/response bodies.
